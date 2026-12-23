// audio.js — 预录语音播放（manifest 查表 + Web Audio 解码缓存）+ TTS 兜底 + 手势解锁
// iPad Chrome（WKWebView）的 speechSynthesis 静音，所以游戏语音必须走预录音频；
// TTS 只在预录缺失时兜底。播放复用已解锁的 AudioContext。

// 按句切分：预录以句为单位拼接；生成脚本与运行期共用这一条规则
// 不用后行断言正则（iOS < 16.4 不支持，整份 audio.js 会解析失败导致黑屏）
function splitSentences(text) {
  const s = String(text);
  const out = [];
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if ((ch === '.' || ch === '!' || ch === '?') && (i + 1 >= s.length || /\s/.test(s[i + 1]))) {
      const part = s.slice(start, i + 1).trim();
      if (part) out.push(part);
      start = i + 1;
    }
  }
  const rest = s.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

const AudioManager = {
  _ttsReady: false,
  _preferredVoice: null,
  _manifest: null,
  _manifestPromise: null,
  _buffers: {},        // 句子文本 → 解码后的 AudioBuffer
  _bufferPending: {},  // 句子文本 → 加载中 Promise
  _sources: new Set(), // 正在播放的预录音源（stopSpeech 统一停）
  _speakToken: 0,      // 播报代际：新播报/stopSpeech 自增，旧队列作废
  _ctx: null,

  init() {
    this._loadManifest();

    const findVoice = () => {
      if (typeof speechSynthesis === 'undefined') return;
      const voices = speechSynthesis.getVoices();
      const preferred = ['Samantha', 'Karen', 'Google UK English Female', 'Google US English'];
      for (const name of preferred) {
        const v = voices.find((item) => item.name.includes(name));
        if (v) { this._preferredVoice = v; break; }
      }
      if (!this._preferredVoice) {
        this._preferredVoice = voices.find((item) => item.lang.startsWith('en')) || null;
      }
      this._ttsReady = true;
    };
    if (typeof speechSynthesis !== 'undefined') {
      if (speechSynthesis.getVoices().length) findVoice();
      else speechSynthesis.onvoiceschanged = findVoice;
    }

    // Safari/iOS：AudioContext 必须在用户手势内 resume，否则音效与预录语音全程静音
    this._unlockAudio();
  },

  _loadManifest() {
    if (this._manifestPromise) return this._manifestPromise;
    this._manifestPromise = fetch('assets/voices/manifest.json?v=1')
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((m) => (this._manifest = m || {}))
      .catch(() => {
        this._manifestPromise = null; // 网络抖动不永久缓存失败，下次播报重试
        return null;
      });
    return this._manifestPromise;
  },

  _unlockAudio() {
    const unlock = () => {
      const ctx = this._getCtx();
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      // 播放 1 采样静音：iOS 只认「手势内真正出过声」才算解锁
      try {
        const silent = ctx.createBufferSource();
        silent.buffer = ctx.createBuffer(1, 1, 22050);
        silent.connect(ctx.destination);
        silent.start(0);
      } catch (e) {}
      try {
        if (typeof speechSynthesis !== 'undefined') {
          const u = new SpeechSynthesisUtterance(' ');
          u.volume = 0;
          speechSynthesis.speak(u);
        }
      } catch (e) {}
    };
    ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown'].forEach((evt) =>
      document.addEventListener(evt, unlock, { once: true, passive: true })
    );
  },

  // 会话开始前预载：本局订单句 + 所有放错提示 + 结账短语
  preloadSession(orders) {
    const texts = new Set();
    const add = (t) => splitSentences(t).forEach((s) => texts.add(s));
    (orders || []).forEach((order) => add(orderText(order)));
    wrongHintTexts().forEach(add);
    phrasePoolTexts().forEach(add);
    texts.forEach((t) => { this._getBuffer(t); });
  },

  // 取句子音频：manifest 命中 → fetch + decode 并缓存；未命中/失败返回 null（调用方退回 TTS）
  _getBuffer(text) {
    if (this._buffers[text]) return Promise.resolve(this._buffers[text]);
    if (this._bufferPending[text]) return this._bufferPending[text];
    const p = this._loadManifest().then((manifest) => {
      const file = manifest && manifest[text];
      if (!file) return null;
      return fetch('assets/voices/phrases/' + file)
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then((ab) => new Promise((res, rej) => this._getCtx().decodeAudioData(ab, res, rej)))
        .then((buf) => { this._buffers[text] = buf; return buf; })
        .catch(() => null);
    }).then((buf) => {
      if (!buf) delete this._bufferPending[text]; // 允许后续重试
      return buf;
    });
    this._bufferPending[text] = p;
    return p;
  },

  async _playBuffer(buf, token) {
    if (token !== this._speakToken) return false;
    const ctx = this._getCtx();
    if (ctx.state !== 'running') { // iOS 除 suspended 外还会进入 interrupted（来电/切后台）
      // resume 在后台可能一直挂起：限时等待，避免播报队列卡死
      try {
        const resumed = ctx.resume();
        const ready = resumed && resumed.catch ? resumed.catch(() => {}) : Promise.resolve();
        await Promise.race([ready, new Promise((resolve) => setTimeout(resolve, 500))]);
      } catch (e) {}
      if (token !== this._speakToken) return false;
    }
    return new Promise((resolve) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      this._sources.add(src);
      let done = false;
      let guard = null;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(guard);
        this._sources.delete(src);
        resolve(true);
      };
      src.onended = finish;
      // 兜底：音频会话被系统打断时 onended 可能不触发，避免队列卡死
      guard = setTimeout(() => { try { src.stop(); } catch (e) {} finish(); }, (buf.duration + 2) * 1000);
      try { src.start(0); } catch (e) { clearTimeout(guard); this._sources.delete(src); resolve(false); }
    });
  },

  // 后备 TTS 单句：等播完（或估时兜底，TTS 回调丢失时队列不死锁）
  _speakTTSAndWait(text) {
    return new Promise((resolve) => {
      if (typeof speechSynthesis === 'undefined') return resolve(false);
      const u = new SpeechSynthesisUtterance(text);
      u.lang = /[㐀-鿿]/.test(text) ? 'zh-CN' : 'en-US';
      u.rate = 0.7;
      u.pitch = 1.4;
      if (this._preferredVoice) u.voice = this._preferredVoice;
      let done = false;
      let guard = null;
      const finish = () => {
        if (done) return;
        done = true;
        if (guard) clearTimeout(guard);
        resolve(true);
      };
      u.onend = finish;
      u.onerror = finish;
      guard = setTimeout(finish, Math.max(1200, text.length * 90));
      try { speechSynthesis.speak(u); } catch (e) { finish(); }
    });
  },

  // 依次播放：预录音频优先，缺失/解码失败退回 TTS；被新播报或 stopSpeech 打断则静默终止
  _speakParts(parts, onDone) {
    const token = ++this._speakToken;
    this._stopAudio();
    try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (e) {}
    (async () => {
      for (const part of parts) {
        if (token !== this._speakToken) return;
        const buf = await this._getBuffer(part);
        if (token !== this._speakToken) return;
        if (buf) await this._playBuffer(buf, token);
        else await this._speakTTSAndWait(part);
      }
      if (token === this._speakToken && onDone) onDone();
    })();
  },

  speak(text, onDone) {
    this._speakParts(splitSentences(text), onDone);
  },

  // 打断当前播报（切单/回首页/销毁）；配合 Game 的 orderId 守卫
  stopSpeech() {
    ++this._speakToken;
    this._stopAudio();
    try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (e) {}
  },

  _stopAudio() {
    for (const src of [...this._sources]) {
      try { src.stop(); } catch (e) {}
    }
  },

  _getCtx() {
    if (!this._ctx) this._ctx = new (window.AudioContext || window.webkitAudioContext)();
    // Safari：非手势时创建的 context 可能 suspended，随时尝试恢复
    if (this._ctx.state !== 'running') this._ctx.resume().catch(() => {});
    return this._ctx;
  },
};
