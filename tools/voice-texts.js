// 语音文本收集：生成脚本与测试共用，保证游戏说出的每一句都有预录音频
// 直接执行真实的 levels/config/audio 源码，避免与游戏逻辑漂移
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function loadGameData() {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  vm.runInContext(read('js/levels.js'), ctx);
  vm.runInContext(read('js/config.js'), ctx);
  vm.runInContext(read('js/audio.js'), ctx);
  return vm.runInContext('({ LEVELS, resolveLevelItems, CONFIG, PRAISE_TIERS, splitSentences })', ctx);
}

function collectTexts() {
  const { LEVELS, resolveLevelItems, CONFIG, PRAISE_TIERS, splitSentences } = loadGameData();
  const texts = new Set();
  const add = (t) => splitSentences(t).forEach((s) => texts.add(s));

  for (const key of Object.keys(LEVELS)) {
    const lv = LEVELS[key];
    const items = resolveLevelItems(lv);
    for (const it of items) {
      add(lv.prompt(it));
      add(lv.correctSay(it));
      add(`Find the ${it.en}!`);
      if (it.cn) texts.add(`意思是${it.cn}`);
      for (const other of items) {
        if (other === it) continue;
        add(`No! ${lv.wrongSay(it, other)}`);
      }
    }
  }
  PRAISE_TIERS.forEach((tier) => tier.texts.forEach(add));
  ['Here!', 'You did it! Amazing!'].forEach(add);
  Object.values(CONFIG.combo.cheerAt).forEach(add);

  return texts;
}

module.exports = { loadGameData, collectTexts };

// `node tools/voice-texts.js --json` → 给 Python 合成脚本喂句子清单（单一源留在 JS）
if (require.main === module && process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify([...collectTexts()].sort()));
}
