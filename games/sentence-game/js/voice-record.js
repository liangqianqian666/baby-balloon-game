// voice-record.js — 录一句自己的声音（纯本机：内存 Blob + object URL，不上传不落盘）
// 纯状态机 + 浏览器录音控制器；DOM 渲染在 ui.js，流程编排在 main.js。
// iPad WebKit：能力缺失/拒绝权限时静默降级，所有异步路径都 try/catch，不打断原有玩法。

const VoiceRecord = {
  MAX_MS: 6000,

  // 能力检测（注入 env 便于单测）：getUserMedia + MediaRecorder 都在才可录
  canRecord(env) {
    const e = env || {};
    const nav = e.navigator || null;
    const mr = e.MediaRecorder || null;
    return !!(nav && nav.mediaDevices && typeof nav.mediaDevices.getUserMedia === 'function' && typeof mr === 'function');
  },

  createState(maxMs) {
    const max = typeof maxMs === 'number' && maxMs > 0 ? maxMs : this.MAX_MS;
    return { phase: 'idle', ms: 0, maxMs: max, error: '' };
  },

  // 纯状态机：返回新状态，不改旧状态
  // 相位 idle → starting → recording → stopping → clip ⇄ playing；fail 回 idle + error
  reduce(state, action) {
    const prev = state || this.createState();
    const a = action || {};
    const s = { phase: prev.phase, ms: prev.ms, maxMs: prev.maxMs, error: prev.error || '' };
    if (a.type === 'reset') return { phase: 'idle', ms: 0, maxMs: s.maxMs, error: '' };
    if (a.type === 'fail') return { phase: 'idle', ms: 0, maxMs: s.maxMs, error: a.reason === 'denied' ? 'denied' : 'error' };
    if (a.type === 'start') {
      if (s.phase === 'idle' || s.phase === 'clip' || s.phase === 'playing') { s.phase = 'starting'; s.ms = 0; s.error = ''; }
      return s;
    }
    if (a.type === 'ready') {
      if (s.phase === 'starting') { s.phase = 'recording'; s.ms = 0; }
      return s;
    }
    if (a.type === 'stop') {
      if (s.phase === 'recording') s.phase = 'stopping';
      return s;
    }
    if (a.type === 'tick') {
      if (s.phase !== 'recording') return s;
      const delta = typeof a.delta === 'number' && a.delta > 0 ? a.delta : 0;
      s.ms += delta;
      if (s.ms >= s.maxMs) { s.ms = s.maxMs; s.phase = 'stopping'; }
      return s;
    }
    if (a.type === 'done') {
      if (s.phase === 'stopping') s.phase = 'clip';
      return s;
    }
    if (a.type === 'play') {
      if (s.phase === 'clip') s.phase = 'playing';
      return s;
    }
    if (a.type === 'playEnd') {
      if (s.phase === 'playing') s.phase = 'clip';
      return s;
    }
    return s;
  },

  // 剩余秒数（向上取整，用于录音中的倒计时标签）
  remaining(state) {
    const s = state || this.createState();
    return Math.max(0, Math.ceil((s.maxMs - s.ms) / 1000));
  },

  // 纯展示模型（ui.js 只负责套用到 DOM）
  describe(state, opts) {
    const o = opts || {};
    const hidden = { show: false, main: false, label: '', mainDisabled: true, recording: false, actions: false, hint: '' };
    if (!o.supported) return hidden;
    const s = state || this.createState();
    if (o.denied || s.error === 'denied') {
      return { show: true, main: false, label: '', mainDisabled: true, recording: false, actions: false, hint: '录一句需要麦克风权限' };
    }
    if (s.error) {
      return { show: true, main: true, label: '再试一次', mainDisabled: false, recording: false, actions: false, hint: '录音没成功，再来一次' };
    }
    if (s.phase === 'starting') {
      return { show: true, main: true, label: '准备录音…', mainDisabled: true, recording: false, actions: false, hint: '' };
    }
    if (s.phase === 'recording') {
      return { show: true, main: true, label: '停 · ' + this.remaining(s) + 's', mainDisabled: false, recording: true, actions: false, hint: '' };
    }
    if (s.phase === 'stopping') {
      return { show: true, main: true, label: '…', mainDisabled: true, recording: false, actions: false, hint: '' };
    }
    if (s.phase === 'clip' || s.phase === 'playing') {
      return { show: true, main: false, label: '', mainDisabled: true, recording: false, actions: true, hint: s.phase === 'playing' ? '正在放你的声音' : '' };
    }
    return { show: true, main: true, label: '录一句', mainDisabled: false, recording: false, actions: false, hint: '' };
  },

  // ---- 控制器（只碰 navigator / MediaRecorder / URL / Audio；DOM 交给外部回调） ----
  _state: null,
  _supported: false,
  _denied: false,
  _onChange: null,
  _onBeforePlay: null,
  _onPlayEnd: null,
  _onAbort: null,
  _token: 0,
  _playToken: 0,
  _stream: null,
  _recorder: null,
  _chunks: [],
  _clipUrl: null,
  _audio: null,
  _timer: null,
  _tickAt: 0,
  _playGuard: null,

  init(opts) {
    const o = opts || {};
    this._onChange = o.onChange || null;
    this._onBeforePlay = o.onBeforePlay || null;
    this._onPlayEnd = o.onPlayEnd || null;
    this._onAbort = o.onAbort || null;
    this._denied = false;
    this._state = this.createState(this.MAX_MS);
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const win = typeof window !== 'undefined' ? window : null;
    const globalRec = typeof MediaRecorder !== 'undefined' ? MediaRecorder : null;
    const mr = (win && win.MediaRecorder) || globalRec;
    this._supported = this.canRecord({ navigator: nav, MediaRecorder: mr });
    this._emit();
  },

  _emit() {
    if (this._onChange) this._onChange(this.state(), { supported: this._supported, denied: this._denied });
  },

  _set(next) {
    this._state = next;
    this._emit();
  },

  state() {
    return this._state || this.createState(this.MAX_MS);
  },

  supported() {
    return this._supported;
  },

  denied() {
    return this._denied;
  },

  // 录音/播放进行中：期间推迟自动下一句，结束后由回调恢复
  active() {
    const p = this.state().phase;
    return p === 'starting' || p === 'recording' || p === 'stopping' || p === 'playing';
  },

  start() {
    if (!this._supported) return;
    const phase = this.state().phase;
    if (phase !== 'idle' && phase !== 'clip' && phase !== 'playing') return;
    const token = ++this._token;
    this._stopTick();
    this._teardownRecorder();
    this._stopPlayback();
    this._stopStream();
    this._clearClip();
    this._set(this.reduce(this.state(), { type: 'start' }));
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    if (!nav || !nav.mediaDevices || typeof nav.mediaDevices.getUserMedia !== 'function') {
      this._fail('error', token);
      return;
    }
    let pending = null;
    try {
      pending = nav.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      this._fail('error', token);
      return;
    }
    Promise.resolve(pending).then((stream) => {
      if (token !== this._token) { this._stopTracks(stream); return; }
      this._beginRecording(stream, token);
    }).catch((e) => {
      if (token !== this._token) return;
      const name = e && e.name;
      const denied = name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError';
      if (denied) this._denied = true;
      this._fail(denied ? 'denied' : 'error', token);
    });
  },

  _beginRecording(stream, token) {
    const win = typeof window !== 'undefined' ? window : null;
    const Rec = (win && win.MediaRecorder) || (typeof MediaRecorder !== 'undefined' ? MediaRecorder : null);
    if (typeof Rec !== 'function') { this._stopTracks(stream); this._fail('error', token); return; }
    let rec = null;
    try {
      rec = new Rec(stream);
    } catch (e) {
      this._stopTracks(stream);
      this._fail('error', token);
      return;
    }
    this._stream = stream;
    this._recorder = rec;
    this._chunks = [];
    rec.ondataavailable = (e) => {
      if (token !== this._token) return;
      if (e && e.data && e.data.size) this._chunks.push(e.data);
    };
    rec.onerror = () => {
      if (token !== this._token) return;
      this._fail('error', token);
    };
    rec.onstop = () => {
      if (token !== this._token) return;
      this._finishRecording(rec, token);
    };
    try {
      rec.start();
    } catch (e) {
      this._stopTracks(stream);
      this._recorder = null;
      this._fail('error', token);
      return;
    }
    this._set(this.reduce(this.state(), { type: 'ready' }));
    this._startTick();
  },

  _finishRecording(rec, token) {
    this._stopTick();
    this._recorder = null;
    this._stopStream();
    const chunks = this._chunks;
    this._chunks = [];
    let blob = null;
    try {
      const type = rec && rec.mimeType ? rec.mimeType : '';
      blob = type ? new Blob(chunks, { type: type }) : new Blob(chunks);
    } catch (e) { blob = null; }
    if (!blob || !blob.size) { this._fail('error', token); return; }
    this._clearClip();
    let url = null;
    try { url = URL.createObjectURL(blob); } catch (e) { url = null; }
    if (!url) { this._fail('error', token); return; }
    this._clipUrl = url;
    this._set(this.reduce(this.state(), { type: 'done' }));
    this.play(); // 停后自动回放
  },

  stop() {
    if (this.state().phase !== 'recording') return;
    this._set(this.reduce(this.state(), { type: 'stop' }));
    this._stopTick();
    this._stopRecorderOnly(this._token);
  },

  // 自动回放 / 点「听我的」：先让外部停掉游戏内 TTS
  play() {
    if (this.state().phase !== 'clip' || !this._clipUrl) return;
    this._stopPlayback();
    if (this._onBeforePlay) {
      try { this._onBeforePlay(); } catch (e) {}
    }
    this._set(this.reduce(this.state(), { type: 'play' }));
    const token = ++this._playToken;
    const ms = this.state().ms || this.MAX_MS;
    this._playGuard = setTimeout(() => this._endPlay(token), ms + 1500);
    try {
      if (typeof Audio === 'undefined') { this._endPlay(token); return; }
      const audio = new Audio(this._clipUrl);
      this._audio = audio;
      audio.onended = () => this._endPlay(token);
      audio.onerror = () => this._endPlay(token);
      const p = audio.play();
      if (p && typeof p.catch === 'function') p.catch(() => this._endPlay(token));
    } catch (e) {
      this._endPlay(token);
    }
  },

  _endPlay(token) {
    if (token !== this._playToken) return;
    this._playToken++;
    if (this._playGuard) { clearTimeout(this._playGuard); this._playGuard = null; }
    const audio = this._audio;
    this._audio = null;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
    }
    if (this.state().phase === 'playing') {
      this._set(this.reduce(this.state(), { type: 'playEnd' }));
    }
    if (this._onPlayEnd) this._onPlayEnd();
  },

  _stopPlayback() {
    this._playToken++;
    if (this._playGuard) { clearTimeout(this._playGuard); this._playGuard = null; }
    const audio = this._audio;
    this._audio = null;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      try { audio.pause(); } catch (e) {}
      try { if (audio.removeAttribute) audio.removeAttribute('src'); } catch (e) {}
    }
  },

  // 离局/切题/离开页面：停录音、track.stop()、revokeObjectURL
  reset() {
    this._token++;
    this._stopTick();
    this._stopPlayback();
    this._teardownRecorder();
    this._stopStream();
    this._clearClip();
    const cur = this._state;
    if (cur && (cur.phase !== 'idle' || cur.error)) {
      this._set(this.reduce(cur, { type: 'reset' }));
    }
  },

  _teardownRecorder() {
    const rec = this._recorder;
    this._recorder = null;
    this._chunks = [];
    if (!rec) return;
    try { rec.ondataavailable = null; rec.onstop = null; rec.onerror = null; } catch (e) {}
    try { if (rec.state !== 'inactive') rec.stop(); } catch (e) {}
  },

  _stopRecorderOnly(token) {
    const rec = this._recorder;
    if (!rec) return;
    try {
      if (rec.state !== 'inactive') rec.stop();
    } catch (e) {
      this._fail('error', token);
    }
  },

  _startTick() {
    this._stopTick();
    this._tickAt = Date.now();
    this._timer = setInterval(() => {
      if (this.state().phase !== 'recording') return;
      const now = Date.now();
      const delta = Math.max(0, now - this._tickAt);
      this._tickAt = now;
      this._tick(delta);
    }, 200);
  },

  _stopTick() {
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
  },

  _tick(delta) {
    if (this.state().phase !== 'recording') return;
    const next = this.reduce(this.state(), { type: 'tick', delta: delta });
    this._set(next);
    if (next.phase === 'stopping') {
      this._stopTick();
      this._stopRecorderOnly(this._token);
    }
  },

  _stopStream() {
    const stream = this._stream;
    this._stream = null;
    if (stream) this._stopTracks(stream);
  },

  _stopTracks(stream) {
    try {
      const tracks = stream && typeof stream.getTracks === 'function' ? stream.getTracks() : [];
      tracks.forEach((t) => { try { if (t && typeof t.stop === 'function') t.stop(); } catch (e) {} });
    } catch (e) {}
  },

  _clearClip() {
    const url = this._clipUrl;
    this._clipUrl = null;
    if (url) {
      try { URL.revokeObjectURL(url); } catch (e) {}
    }
  },

  _fail(reason, token) {
    if (token !== undefined && token !== this._token) return;
    this._stopTick();
    this._stopPlayback();
    this._teardownRecorder();
    this._stopStream();
    this._clearClip();
    this._set(this.reduce(this.state(), { type: 'fail', reason: reason }));
    if (this._onAbort) this._onAbort();
  },
};
