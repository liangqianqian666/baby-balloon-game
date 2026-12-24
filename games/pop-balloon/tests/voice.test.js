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

test('预录音频 fetch 路径指向实际 phrases 目录', async () => {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  for (const f of ['js/levels.js', 'js/audio.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  }
  const requested = [];
  ctx.__manifest = manifest;
  ctx.__requested = requested;
  vm.runInContext(`
    fetch = (url) => {
      __requested.push(url);
      if (url.endsWith('manifest.json')) return Promise.resolve({ ok: true, json: () => Promise.resolve(__manifest) });
      return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)) });
    };
    AudioManager._getCtx = () => ({ decodeAudioData: (ab, res) => res({ duration: 0.1 }) });
  `, ctx);
  await vm.runInContext(`AudioManager._getBuffer('red')`, ctx);
  const mp3 = requested.find((u) => u.endsWith('.mp3'));
  assert.ok(mp3, '应请求 mp3');
  assert.ok(fs.existsSync(path.join(root, mp3)), `mp3 路径不存在: ${mp3}`);
});

test('S2/S3 答错补中文释义：拆句后每句都在 manifest 内', () => {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  for (const f of ['js/levels.js', 'js/audio.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  }
  ctx.__manifest = manifest;
  const missing = JSON.parse(vm.runInContext(`
    JSON.stringify((() => {
      const out = [];
      for (const k of Object.keys(LEVELS)) {
        const items = resolveLevelItems(LEVELS[k]);
        if (items.length < 2) continue;
        const target = items.find((it) => it.cn) || items[0];
        const wrong = items[0] === target ? items[1] : items[0];
        const text = 'No! ' + LEVELS[k].wrongSay(wrong, target) + ' 意思是' + target.cn;
        splitSentences(text).forEach((s) => { if (!__manifest[s]) out.push(s); });
      }
      return out;
    })())
  `, ctx));
  assert.deepStrictEqual(missing, []);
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
