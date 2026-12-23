// 语音文本收集：生成脚本与测试共用，保证游戏可能说出的每一句都有预录音频
// 直接执行真实源码，避免与游戏逻辑漂移
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function loadGameData() {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  for (const f of ['js/config.js', 'js/catalog.js', 'js/orders.js', 'js/audio.js']) {
    vm.runInContext(read(f), ctx);
  }
  return vm.runInContext(
    '({ CONFIG, ITEMS, ORDER_TEMPLATES, orderText, wrongHintTexts, phrasePoolTexts, splitSentences })',
    ctx,
  );
}

function collectTexts() {
  const { CONFIG, ITEMS, ORDER_TEMPLATES, orderText, wrongHintTexts, phrasePoolTexts, splitSentences } = loadGameData();
  const texts = new Set();
  const add = (t) => splitSentences(t).forEach((s) => texts.add(s));
  const range = CONFIG.qtyRange;

  for (const id of Object.keys(ITEMS)) {
    for (let qty = range.min; qty <= range.max; qty++) {
      for (const template of Object.keys(ORDER_TEMPLATES)) {
        add(orderText({ lines: [{ itemId: id, qty }], template }));
      }
    }
  }
  wrongHintTexts().forEach(add);
  phrasePoolTexts().forEach(add);
  return texts;
}

module.exports = { loadGameData, collectTexts };

// `node tools/voice-texts.js --json` → 给 Python 合成脚本喂句子清单（单一源留在 JS）
if (require.main === module && process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify([...collectTexts()].sort()));
}
