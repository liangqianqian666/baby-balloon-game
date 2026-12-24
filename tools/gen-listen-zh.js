#!/usr/bin/env node
// tools/gen-listen-zh.js — 生成听单「句子」中英对照表 shared/listen-zh.json
// 复用现有 761 句音源，中文由词库中文释义 + 句子模式拼出（只显示不播报）；改了词库/句子模板后重跑
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
function load(files, expr) {
  const ctx = { console };
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  return vm.runInContext(expr, ctx);
}

const Listen = load(['shared/listen.js'], 'Listen');
const sentenceWords = load(['games/sentence-game/js/words.js'], 'WORDS');
const marketItems = load(['games/market-game/js/catalog.js'], 'ITEMS');
const phrases = load(['games/action-stage/js/phrases.js'], 'PHRASES');
const actionByText = {};
Object.keys(phrases).forEach((id) => { actionByText[phrases[id].text] = phrases[id].cn || ''; });
const ACTION_UI_ZH = { 'Great!': '太棒了！', 'Listen!': '听！', 'Try again!': '再试一次！' };
const MARKET_UI_ZH = { 'Here you are!': '给你！', 'Thank you!': '谢谢！', 'Great job!': '太棒了！', 'Well done!': '做得好！', 'You did it!': '你做到了！' };

const out = {};
const report = {};
const manifests = [
  ['sentence', 'games/sentence-game/assets/voices/manifest.json', (t) => Listen.zhForSentenceGameSentence(t, sentenceWords) || (t === 'one hundred' ? '一百' : '')],
  ['market', 'games/market-game/assets/voices/manifest.json', (t) => Listen.zhForMarketSentence(t, marketItems) || MARKET_UI_ZH[t] || ''],
  ['action', 'games/action-stage/assets/voices/manifest.json', (t) => actionByText[t] || ACTION_UI_ZH[t] || ''],
];
manifests.forEach(([name, rel, zh]) => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
  let missing = 0;
  Object.keys(manifest).forEach((text) => {
    const cn = zh(text);
    if (cn) out[text] = cn; else missing++;
  });
  report[name] = { total: Object.keys(manifest).length, missing };
});
const target = path.join(root, 'shared', 'listen-zh.json');
fs.writeFileSync(target, JSON.stringify(out, null, 0) + '\n');
console.log('mapped', Object.keys(out).length, JSON.stringify(report));
