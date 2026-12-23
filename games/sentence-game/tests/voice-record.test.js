// 录一句单测：能力检测 + 纯状态机/倒计时/展示模型 + 本机控制器清理（track.stop + revokeObjectURL）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'js', 'voice-record.js'), 'utf8');

function loadVoice(extra) {
  const ctx = Object.assign({ console: console, Date: Date, Promise: Promise }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return ctx;
}

const run = (ctx, expr) => JSON.parse(vm.runInContext(`JSON.stringify(${expr})`, ctx));
const exec = (ctx, expr) => vm.runInContext(expr, ctx);
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('能力检测：getUserMedia + MediaRecorder 缺一不可', () => {
  const ctx = loadVoice();
  const nav = { mediaDevices: { getUserMedia() {} } };
  const rec = function () {};
  assert.strictEqual(run(ctx, `VoiceRecord.canRecord({ navigator: ${JSON.stringify({})}, MediaRecorder: null })`), false);
  assert.strictEqual(run(ctx, `VoiceRecord.canRecord({ navigator: { mediaDevices: {} }, MediaRecorder: function () {} })`), false);
  assert.strictEqual(run(ctx, `VoiceRecord.canRecord({ navigator: { mediaDevices: { getUserMedia: function () {} } }, MediaRecorder: null })`), false);
  ctx.__nav = nav;
  ctx.__rec = rec;
  assert.strictEqual(run(ctx, 'VoiceRecord.canRecord({ navigator: __nav, MediaRecorder: __rec })'), true);
});

test('纯状态机：idle→starting→recording→stopping→clip⇄playing，满 6s 自动停', () => {
  const ctx = loadVoice();
  const initial = run(ctx, 'VoiceRecord.createState()');
  assert.deepStrictEqual(initial, { phase: 'idle', ms: 0, maxMs: 6000, error: '' });

  const step = (state, action) => {
    ctx.__s = state;
    ctx.__a = action;
    return run(ctx, 'VoiceRecord.reduce(__s, __a)');
  };

  let s = step(initial, { type: 'start' });
  assert.strictEqual(s.phase, 'starting');
  s = step(s, { type: 'ready' });
  assert.strictEqual(s.phase, 'recording');
  assert.strictEqual(s.ms, 0);

  s = step(s, { type: 'tick', delta: 2400 });
  assert.strictEqual(s.phase, 'recording');
  assert.strictEqual(s.ms, 2400);
  ctx.__s = s;
  assert.strictEqual(run(ctx, 'VoiceRecord.remaining(__s)'), 4);

  // 到 6s 自动进入 stopping，并夹在 maxMs
  s = step(s, { type: 'tick', delta: 4000 });
  assert.strictEqual(s.phase, 'stopping');
  assert.strictEqual(s.ms, 6000);
  ctx.__s = s;
  assert.strictEqual(run(ctx, 'VoiceRecord.remaining(__s)'), 0);

  s = step(s, { type: 'done' });
  assert.strictEqual(s.phase, 'clip');
  s = step(s, { type: 'play' });
  assert.strictEqual(s.phase, 'playing');
  s = step(s, { type: 'playEnd' });
  assert.strictEqual(s.phase, 'clip');
  s = step(s, { type: 'start' });
  assert.strictEqual(s.phase, 'starting');

  // 仅 recording 可手动 stop；fail 回 idle 并带 error；reset 清空
  s = step(initial, { type: 'stop' });
  assert.strictEqual(s.phase, 'idle');
  s = step({ phase: 'recording', ms: 1200, maxMs: 6000, error: '' }, { type: 'stop' });
  assert.strictEqual(s.phase, 'stopping');
  s = step(s, { type: 'fail', reason: 'denied' });
  assert.deepStrictEqual(s, { phase: 'idle', ms: 0, maxMs: 6000, error: 'denied' });
  s = step(s, { type: 'reset' });
  assert.deepStrictEqual(s, { phase: 'idle', ms: 0, maxMs: 6000, error: '' });

  // 不修改传入的旧状态
  const before = { phase: 'idle', ms: 0, maxMs: 6000, error: '' };
  ctx.__s = before;
  ctx.__a = { type: 'start' };
  vm.runInContext('VoiceRecord.reduce(__s, __a)', ctx);
  assert.strictEqual(before.phase, 'idle');
});

test('展示模型：不支持隐藏；拒绝权限只出一行小提示；各相位文案', () => {
  const ctx = loadVoice();
  const desc = (state, opts) => {
    ctx.__s = state;
    ctx.__o = opts;
    return run(ctx, 'VoiceRecord.describe(__s, __o)');
  };
  const idle = { phase: 'idle', ms: 0, maxMs: 6000, error: '' };
  assert.strictEqual(desc(idle, { supported: false }).show, false);

  const denied = desc(idle, { supported: true, denied: true });
  assert.strictEqual(denied.show, true);
  assert.strictEqual(denied.main, false);
  assert.strictEqual(denied.actions, false);
  assert.ok(denied.hint.length > 0);

  const idleView = desc(idle, { supported: true });
  assert.strictEqual(idleView.main, true);
  assert.strictEqual(idleView.label, '录一句');

  const rec = desc({ phase: 'recording', ms: 2000, maxMs: 6000, error: '' }, { supported: true });
  assert.strictEqual(rec.recording, true);
  assert.ok(rec.label.indexOf('4s') >= 0);

  const clip = desc({ phase: 'clip', ms: 2000, maxMs: 6000, error: '' }, { supported: true });
  assert.strictEqual(clip.main, false);
  assert.strictEqual(clip.actions, true);

  const err = desc({ phase: 'idle', ms: 0, maxMs: 6000, error: 'error' }, { supported: true });
  assert.strictEqual(err.main, true);
  assert.ok(err.hint.length > 0);
});

function makeEnv(opts) {
  const log = { tracksStopped: 0, created: [], revoked: [], played: [], events: [], recs: [], audios: [] };
  const stream = {
    getTracks() { return [{ stop() { log.tracksStopped++; } }]; },
  };
  const Recorder = function (s) {
    this.stream = s;
    this.state = 'inactive';
    this.mimeType = 'audio/webm';
    log.recs.push(this);
  };
  Recorder.prototype.start = function () { this.state = 'recording'; };
  Recorder.prototype.stop = function () {
    this.state = 'inactive';
    if (this.onstop) this.onstop();
  };
  const blobSeq = [];
  const BlobFake = function (parts, o) {
    this.size = parts.reduce((n, p) => n + (p.size || 0), 0);
    this.type = (o && o.type) || '';
    blobSeq.push(this);
  };
  const AudioFake = function (url) {
    this.url = url;
    this.onended = null;
    this.onerror = null;
    log.audios.push(this);
  };
  AudioFake.prototype.play = function () {
    log.played.push(this.url);
    return Promise.resolve();
  };
  AudioFake.prototype.pause = function () {};
  AudioFake.prototype.removeAttribute = function () {};

  const nav = {
    mediaDevices: {
      getUserMedia() {
        if (opts && opts.deny) {
          const err = new Error('denied');
          err.name = 'NotAllowedError';
          return Promise.reject(err);
        }
        return Promise.resolve(stream);
      },
    },
  };
  const ctx = loadVoice({
    navigator: nav,
    window: { MediaRecorder: Recorder },
    Blob: BlobFake,
    Audio: AudioFake,
    URL: {
      createObjectURL(blob) { log.created.push(blob); return 'blob:mock-' + log.created.length; },
      revokeObjectURL(url) { log.revoked.push(url); },
    },
    __log: log,
    setInterval: setInterval,
    clearInterval: clearInterval,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
  });
  return { ctx, log };
}

test('控制器：录音 → 自动回放 → reset 停 track 并 revoke objectURL', async () => {
  const { ctx, log } = makeEnv();
  vm.runInContext(`VoiceRecord.init({
    onChange: function (s) { __log.events.push(s.phase); },
    onBeforePlay: function () { __log.events.push('beforePlay'); },
    onPlayEnd: function () { __log.events.push('playEnd'); },
    onAbort: function () { __log.events.push('abort'); },
  })`, ctx);
  assert.strictEqual(run(ctx, 'VoiceRecord.supported()'), true);

  exec(ctx, 'VoiceRecord.start()');
  assert.strictEqual(run(ctx, 'VoiceRecord.state().phase'), 'starting');
  await tick();
  assert.strictEqual(run(ctx, 'VoiceRecord.state().phase'), 'recording');
  assert.strictEqual(log.recs.length, 1);
  assert.strictEqual(log.recs[0].state, 'recording');

  ctx.__rec = log.recs[0];
  vm.runInContext('__rec.ondataavailable({ data: { size: 16 } })', ctx);
  exec(ctx, 'VoiceRecord.stop()');
  assert.strictEqual(log.created.length, 1);
  assert.strictEqual(run(ctx, 'VoiceRecord.state().phase'), 'playing');
  assert.strictEqual(log.played.length, 1, '停后自动回放');
  assert.ok(log.events.indexOf('beforePlay') >= 0, '回放前通知外部停 TTS');
  assert.strictEqual(log.tracksStopped, 1, '录完立即松开麦克风');

  ctx.__audio = log.audios[0];
  vm.runInContext('__audio.onended()', ctx);
  assert.strictEqual(run(ctx, 'VoiceRecord.state().phase'), 'clip');
  assert.ok(log.events.indexOf('playEnd') >= 0);

  // 再录一次 / 切题离开：清理旧 objectURL + 新录音 track
  exec(ctx, 'VoiceRecord.start()');
  await tick();
  assert.strictEqual(log.recs.length, 2);
  ctx.__rec = log.recs[1];
  exec(ctx, 'VoiceRecord.reset()');
  assert.strictEqual(run(ctx, 'VoiceRecord.state().phase'), 'idle');
  assert.deepStrictEqual(log.revoked, ['blob:mock-1']);
  assert.strictEqual(log.tracksStopped, 2);
});

test('控制器：拒绝权限不报错弹出，只在展示模型里给一行提示并回调恢复流程', async () => {
  const { ctx, log } = makeEnv({ deny: true });
  vm.runInContext(`VoiceRecord.init({
    onChange: function (s) { __log.events.push(s.error || s.phase); },
    onAbort: function () { __log.events.push('abort'); },
  })`, ctx);
  exec(ctx, 'VoiceRecord.start()');
  await tick();
  const st = run(ctx, 'VoiceRecord.state()');
  assert.strictEqual(st.phase, 'idle');
  assert.strictEqual(st.error, 'denied');
  assert.strictEqual(run(ctx, 'VoiceRecord.denied()'), true);
  assert.ok(log.events.indexOf('abort') >= 0);
  assert.strictEqual(log.created.length, 0);
  const view = (() => { ctx.__o = { supported: true, denied: true }; return run(ctx, 'VoiceRecord.describe(VoiceRecord.state(), __o)'); })();
  assert.strictEqual(view.main, false);
  assert.ok(view.hint.length > 0);
});
