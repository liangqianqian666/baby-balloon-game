// 语音文本收集：生成脚本与测试共用，保证游戏说出的每一句都有预录音频
// 直接执行真实的 config/actions/phrases 源码，避免与游戏逻辑漂移
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function loadGameData() {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  vm.runInContext(read('js/config.js'), ctx);
  vm.runInContext(read('js/actions.js'), ctx);
  vm.runInContext(read('js/phrases.js'), ctx);
  return vm.runInContext('({ CONFIG, ACTIONS, PHRASES })', ctx);
}

// 游戏可能说出的全部文本：18 条动作短语 + CONFIG.uiTexts（Listen!/Great!/Try again!）
function collectTexts() {
  const { CONFIG, PHRASES } = loadGameData();
  const texts = new Set();
  Object.keys(PHRASES).forEach((id) => texts.add(PHRASES[id].text));
  Object.keys(CONFIG.uiTexts || {}).forEach((k) => texts.add(CONFIG.uiTexts[k]));
  return texts;
}

module.exports = { loadGameData, collectTexts };

// `node tools/voice-texts.js --json` → 给 Python 合成脚本喂句子清单（单一源留在 JS）
if (require.main === module && process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify([...collectTexts()].sort()));
}
