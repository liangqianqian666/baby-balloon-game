// 语音预录覆盖单测：游戏可能说出的句子必须都有 manifest 条目与对应 mp3
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { collectTexts } = require('../tools/voice-texts');

const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'assets/voices/manifest.json'), 'utf8'));
const phrasesDir = path.join(root, 'assets/voices/phrases');

test('所有游戏语音句子都有预录音频文件', () => {
  const missing = [...collectTexts()].filter((t) => !manifest[t]);
  assert.deepStrictEqual(missing, []);
  for (const file of Object.values(manifest)) {
    const p = path.join(phrasesDir, file);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 0, `缺少音频文件 ${file}`);
  }
});

test('preloadLevel 请求的文本都在 manifest 内（不会退回 TTS）', () => {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  for (const f of ['js/levels.js', 'js/audio.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  }
  const requested = new Set();
  vm.runInContext(`
    AudioManager._getBuffer = (t) => { __req.add(t); return Promise.resolve(null); };
  `, Object.assign(ctx, { __req: requested }));
  vm.runInContext(`
    for (const k of Object.keys(LEVELS)) AudioManager.preloadLevel(LEVELS[k]);
  `, ctx);
  const missing = [...requested].filter((t) => !manifest[t]);
  assert.deepStrictEqual(missing, []);
});
