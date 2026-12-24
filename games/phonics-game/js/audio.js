// audio.js — 预录 mp3 播放（音素 / 整词；无 TTS 兜底）+ 庆祝音效
// 音频按 id 固定路径：音素 assets/voices/phonemes/<id>.mp3、整词 assets/voices/words/<wordId>.mp3
// 不用文本 manifest、不用 speechSynthesis（iPad Chrome TTS 静音，且单字母会被读成字母名）。
const AudioManager = {
  _ctx: null,
  _buffers: {},        // 路径 → 解码后的 AudioBuffer
  _pending: {},        // 路径 → 加载中 Promise
  _sources: new Set(), // 正在播放的音源（新播报/stopSpeech 统一停）
  _doneTimers: new Set(), // 拼读完成的兜底定时器
  _token: 0,           // 播报代际：新播报/stopSpeech 自增，旧回调作废

  init() {
    this._unlockAudio();
  },

  _phonemePath(id) { return 'assets/voices/phonemes/' + id + '.mp3'; },
  _wordPath(wordId) { return 'assets/voices/words/' + wordId + '.mp3'; },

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
    };
    ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown'].forEach(evt =>
      document.addEventListener(evt, unlock, { once: true, passive: true })
    );
  },

  _getCtx() {
    if (!this._ctx) this._ctx = new (window.AudioContext || window.webkitAudioContext)();
    // Safari：非手势时创建的 context 可能 suspended，随时尝试恢复
    if (this._ctx.state !== 'running') this._ctx.resume().catch(() => {});
    return this._ctx;
  },

  _loadBuffer(path) {
    if (this._buffers[path]) return Promise.resolve(this._buffers[path]);
    if (this._pending[path]) return this._pending[path];
    const p = fetch(path)
      .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(ab => new Promise((res, rej) => this._getCtx().decodeAudioData(ab, res, rej)))
      .then(buf => { this._buffers[path] = buf; return buf; })
      .catch(() => {
        delete this._pending[path]; // 网络抖动不永久缓存失败，下次重试
        return null;
      });
    this._pending[path] = p;
    return p;
  },

  preloadWord(wordId) {
    if (typeof WORDS === 'undefined' || !WORDS[wordId]) return;
    const w = WORDS[wordId];
    w.phonemes.forEach(p => { this._loadBuffer(this._phonemePath(p)); });
    this._loadBuffer(this._wordPath(wordId));
  },

  _ensureRunning(token) {
    const ctx = this._getCtx();
    if (ctx.state === 'running') return Promise.resolve(token === this._token);
    // iOS 除 suspended 外还会进入 interrupted（来电/切后台）：resume 可能永远不 resolve，加兜底超时免得会话卡在 blending
    return new Promise(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve(token === this._token);
      };
      try { ctx.resume().then(finish, finish); } catch (e) { finish(); }
      setTimeout(finish, 800);
    });
  },

  _startBuffer(buf, offsetSec) {
    const ctx = this._getCtx();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    this._sources.add(src);
    src.onended = () => { this._sources.delete(src); };
    try {
      src.start(ctx.currentTime + offsetSec);
    } catch (e) {
      this._sources.delete(src);
    }
  },

  // 点字母：立即打断当前播报，只播这一个音素；缺失/失败时静默（绝不回退 TTS）
  playPhoneme(phonemeId) {
    const token = ++this._token;
    this._stopAudio();
    this._loadBuffer(this._phonemePath(phonemeId)).then(buf => {
      if (token !== this._token || !buf) return;
      return this._ensureRunning(token).then(ok => {
        if (!ok || token !== this._token) return;
        this._startBuffer(buf, 0);
      });
    });
  },

  // 滑下拼读：三个音素按词序紧排（间隔可配）→ 整词 → onDone；被新播报打断则静默终止
  playBlend(phonemeIds, wordId, onDone) {
    const token = ++this._token;
    this._stopAudio();
    const paths = phonemeIds.map(p => this._phonemePath(p)).concat([this._wordPath(wordId)]);
    Promise.all(paths.map(p => this._loadBuffer(p))).then(bufs => {
      if (token !== this._token) return;
      return this._ensureRunning(token).then(ok => {
        if (!ok || token !== this._token) return;
        const gap = (typeof CONFIG !== 'undefined' && CONFIG.blendGapMs != null ? CONFIG.blendGapMs : 200) / 1000;
        let offset = 0.02;
        let endAt = offset;
        bufs.forEach(buf => {
          if (!buf) return;
          this._startBuffer(buf, offset);
          endAt = offset + buf.duration;
          offset += buf.duration + gap;
        });
        // 整词播完后再揭晓（不算整词之后的间隔）；缺音频时也按空序列完成，避免回调丢失卡住会话
        const waitMs = Math.max(0, endAt - 0.02) * 1000 + 40;
        const timer = setTimeout(() => {
          this._doneTimers.delete(timer);
          if (token === this._token && onDone) onDone();
        }, waitMs);
        this._doneTimers.add(timer);
      });
    });
  },

  stopSpeech() {
    ++this._token;
    this._stopAudio();
  },

  _stopAudio() {
    for (const src of [...this._sources]) {
      try { src.stop(); } catch (e) {}
    }
    for (const timer of [...this._doneTimers]) clearTimeout(timer);
    this._doneTimers.clear();
  },

  // 庆祝音效（上行琶音；与 balloon-game 的 cheer 同一套音色）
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
};
