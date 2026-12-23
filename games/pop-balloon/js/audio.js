// audio.js — 语音播报（预录 mp3 优先，TTS 兜底）+ 合成音效
// iPad Chrome（WKWebView）的 speechSynthesis 静音，所以游戏语音全部走预录音频，
// 播放复用已解锁的 AudioContext（与 pop 音效同一通道）；TTS 只作缺失兜底。

// 表扬语分级（tools/voice-texts.js 生成预录时也读这份）
const PRAISE_TIERS = [
  { maxStreak: 1, texts: ['Good!', 'Yes!', 'Nice!'] },
  { maxStreak: 3, texts: ['Great job!', 'Well done!', 'Awesome!'] },
  { maxStreak: 5, texts: ['Amazing!', 'Fantastic!', 'Brilliant!'] },
  { maxStreak: Infinity, texts: ['Incredible!', 'Superstar!', 'You are on fire!', 'Unstoppable!'] },
];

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

  init() {
    this._loadManifest();

    // 后备 TTS 语音查询（仅在预录缺失时用）
    const findVoice = () => {
      const voices = speechSynthesis.getVoices();
      const preferred = ['Samantha', 'Karen', 'Google UK English Female', 'Google US English'];
      for (const name of preferred) {
        const v = voices.find(v => v.name.includes(name));
        if (v) { this._preferredVoice = v; break; }
      }
      if (!this._preferredVoice) {
        this._preferredVoice = voices.find(v => v.lang.startsWith('en')) || null;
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
    this._manifestPromise = fetch('assets/voices/manifest.json')
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(m => (this._manifest = m || {}))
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
        const u = new SpeechSynthesisUtterance(' ');
        u.volume = 0;
        speechSynthesis.speak(u);
      } catch (e) {}
    };
    ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown'].forEach(evt =>
      document.addEventListener(evt, unlock, { once: true, passive: true })
    );
  },

  // 预载某关全部语音，避免首个指令/答错语音等待网络
  preloadLevel(level) {
    const texts = new Set();
    const add = (t) => splitSentences(t).forEach(s => texts.add(s));
    const items = resolveLevelItems(level);
    for (const it of items) {
      add(level.prompt(it));
      add(level.correctSay(it));
      for (const other of items) {
        if (other === it) continue;
        add(`No! ${level.wrongSay(it, other)}`);
      }
      add(`Find the ${it.en}!`);
      if (it.cn) texts.add(`意思是${it.cn}`);
    }
    texts.forEach(t => { this._getBuffer(t); });
  },

  // 取句子音频：manifest 命中 → fetch + decode 并缓存；未命中/失败返回 null（调用方退回 TTS）
  _getBuffer(text) {
    if (this._buffers[text]) return Promise.resolve(this._buffers[text]);
    if (this._bufferPending[text]) return this._bufferPending[text];
    const p = this._loadManifest().then(manifest => {
      const file = manifest && manifest[text];
      if (!file) return null;
      return fetch('assets/voices/phrases/' + file)
        .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then(ab => new Promise((res, rej) => this._getCtx().decodeAudioData(ab, res, rej)))
        .then(buf => { this._buffers[text] = buf; return buf; })
        .catch(() => null);
    }).then(buf => {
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
      try { await ctx.resume(); } catch (e) {}
      if (token !== this._speakToken) return false;
    }
    return new Promise(resolve => {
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
    return new Promise(resolve => {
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
    try { speechSynthesis.cancel(); } catch (e) {}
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

  // 打断当前播报（切关/回首页/销毁）；配合 roundId 守卫防止过期回调
  stopSpeech() {
    ++this._speakToken;
    this._stopAudio();
    try { speechSynthesis.cancel(); } catch (e) {}
  },

  _stopAudio() {
    for (const src of [...this._sources]) {
      try { src.stop(); } catch (e) {}
    }
  },

  // --- 游戏语音接口 ---

  // 通用语音朗读（关卡指令、错误提示、通关庆祝等，按句自动拼接）
  speakGeneric(text, onDone) {
    this.speak(text, onDone);
  },

  // 答对：说颜色/单词
  speakColor(color, onDone) {
    this.speak(color, onDone);
  },

  // 提示：单词 → 中文释义 → 再给一次指令
  speakHint(en, cn) {
    this._speakParts([en, `意思是${cn}`, `Find the ${en}!`]);
  },

  // 表扬（根据连击等级递进）
  speakPraise(streak, onDone) {
    const tier = PRAISE_TIERS.find(t => streak <= t.maxStreak) || PRAISE_TIERS[PRAISE_TIERS.length - 1];
    const text = tier.texts[Math.floor(Math.random() * tier.texts.length)];
    this.speak(text, onDone);
  },

  // --- 合成音效 ---

  _ctx: null,
  _getCtx() {
    if (!this._ctx) this._ctx = new (window.AudioContext || window.webkitAudioContext)();
    // Safari：非手势时创建的 context 可能 suspended，随时尝试恢复
    if (this._ctx.state !== 'running') this._ctx.resume().catch(() => {});
    return this._ctx;
  },

  playPop() {
    const ctx = this._getCtx();
    const t = ctx.currentTime;

    const bufferSize = ctx.sampleRate * 0.08;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 3);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2000;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.08);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(t);
    noise.stop(t + 0.08);

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1200, t);
    osc.frequency.exponentialRampToValueAtTime(800, t + 0.1);
    oscGain.gain.setValueAtTime(0.15, t);
    oscGain.gain.exponentialRampToValueAtTime(0.01, t + 0.1);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  },

  playCheer() {
    const ctx = this._getCtx();
    const t = ctx.currentTime;
    const notes = [784, 988, 1175, 1568];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      const start = t + i * 0.1;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.2, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.01, start + 0.3);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  },

  playWrong() {
    const ctx = this._getCtx();
    const t = ctx.currentTime;
    [0, 0.25].forEach((delay, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = i === 0 ? 440 : 370;
      gain.gain.setValueAtTime(0.12, t + delay);
      gain.gain.exponentialRampToValueAtTime(0.01, t + delay + 0.18);
      osc.start(t + delay);
      osc.stop(t + delay + 0.18);
    });
  },

  // 连击特效音（上行琶音，比 cheer 更华丽）
  playStreakBonus() {
    const ctx = this._getCtx();
    const t = ctx.currentTime;
    const notes = [523, 659, 784, 1047, 1319, 1568]; // C5-E5-G5-C6-E6-G6
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      const start = t + i * 0.07;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.15, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.01, start + 0.4);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  },

  // 泡泡枪开火：短促充气 "噗"（上滑正弦 + 带通噪声）
  playFire() {
    const ctx = this._getCtx();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, t);
    osc.frequency.exponentialRampToValueAtTime(620, t + 0.09);
    oscGain.gain.setValueAtTime(0.16, t);
    oscGain.gain.exponentialRampToValueAtTime(0.01, t + 0.14);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.14);

    const bufferSize = Math.floor(ctx.sampleRate * 0.07);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 2);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.8;
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.18, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, t + 0.07);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(t);
    noise.stop(t + 0.07);
  },

  // 泡泡落地水花：高频噪声 + 下滑 "啵"（命中/打错/打空通用）
  playSplash() {
    const ctx = this._getCtx();
    const t = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 0.14);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.5);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1200;
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.14, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, t + 0.14);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(t);
    noise.stop(t + 0.14);

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(700, t);
    osc.frequency.exponentialRampToValueAtTime(380, t + 0.12);
    oscGain.gain.setValueAtTime(0.1, t);
    oscGain.gain.exponentialRampToValueAtTime(0.01, t + 0.12);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.12);
  }
};
