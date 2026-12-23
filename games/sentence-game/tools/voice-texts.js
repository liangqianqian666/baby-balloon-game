// 语音文本收集：生成脚本与测试共用，保证游戏说出的每一句都有预录音频
// 直接执行真实的 words/sentences 源码，避免与游戏逻辑漂移
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function loadGameData() {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  vm.runInContext(read('js/words.js'), ctx);
  vm.runInContext(read('js/sentences.js'), ctx);
  return vm.runInContext('({ WORDS, SLOT_DOMAINS, TEMPLATES, buildSentence, enumerateSentences })', ctx);
}

// 游戏可能说出的全部文本：句型模板全枚举 + 每个槽位域词条的单词读音
function collectTexts() {
  const { WORDS, SLOT_DOMAINS, TEMPLATES, enumerateSentences } = loadGameData();
  const texts = new Set();
  Object.keys(TEMPLATES).forEach((tid) => enumerateSentences(tid).forEach((s) => texts.add(s)));
  Object.keys(SLOT_DOMAINS).forEach((domain) => {
    SLOT_DOMAINS[domain].forEach((id) => {
      if (WORDS[id]) texts.add(WORDS[id].en);
    });
  });
  return texts;
}

module.exports = { loadGameData, collectTexts };

// `node tools/voice-texts.js --json` → 给 Python 合成脚本喂句子清单（单一源留在 JS）
if (require.main === module && process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify([...collectTexts()].sort()));
}
