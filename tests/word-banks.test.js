// 词库分层单测：基础词库（S1+S2，免费）/ 进阶词库（S3，VIP）契约与分类
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const WB_SRC = fs.readFileSync(path.join(root, 'shared', 'word-banks.js'), 'utf8');
const LEVELS_SRC = fs.readFileSync(path.join(root, 'games', 'pop-balloon', 'js', 'levels.js'), 'utf8');

function load() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(LEVELS_SRC, ctx);
  vm.runInContext(WB_SRC, ctx);
  return {
    WordBanks: vm.runInContext('WordBanks', ctx),
    WORDS: vm.runInContext('WORDS', ctx),
    wordTier: vm.runInContext('wordTier', ctx),
  };
}

const plain = (v) => JSON.parse(JSON.stringify(v));

test('词库分层契约：基础（S1+S2）+ 进阶（S3）= 全词库，不重不漏', () => {
  const { WordBanks, WORDS, wordTier } = load();
  assert.deepStrictEqual(plain(WordBanks.BASE_TIERS), ['S1', 'S2']);
  assert.deepStrictEqual(plain(WordBanks.ADVANCED_TIERS), ['S3']);

  const split = plain(WordBanks.split(WORDS, wordTier));
  const total = Object.keys(WORDS).length;
  assert.strictEqual(split.base.length + split.advanced.length, total, '两库合起来应等于全词库');
  const overlap = split.base.filter((id) => split.advanced.indexOf(id) >= 0);
  assert.deepStrictEqual(overlap, [], '基础与进阶不得重叠');
  assert.ok(split.base.length >= 300, '基础词库约 313 词');
  assert.ok(split.advanced.length >= 170, '进阶词库约 177 词');

  split.base.forEach((id) => assert.ok(['S1', 'S2'].includes(wordTier(id)), id));
  split.advanced.forEach((id) => assert.strictEqual(wordTier(id), 'S3', id));

  const counts = plain(WordBanks.counts(WORDS, wordTier));
  assert.strictEqual(counts.base, split.base.length);
  assert.strictEqual(counts.advanced, split.advanced.length);
});

test('新增词归类约定：S1/S2 → base，S3 → advanced；未知档位按 base', () => {
  const { WordBanks } = load();
  assert.strictEqual(WordBanks.tierBank('S1'), 'base');
  assert.strictEqual(WordBanks.tierBank('S2'), 'base');
  assert.strictEqual(WordBanks.tierBank('S3'), 'advanced');
  assert.strictEqual(WordBanks.isAdvanced('S3'), true);
  assert.strictEqual(WordBanks.isAdvanced('S2'), false);
  assert.strictEqual(WordBanks.isAdvanced(''), false);

  const words = { a: {}, b: {}, c: {} };
  const tiers = { a: 'S1', b: 'S2', c: 'S3' };
  assert.deepStrictEqual(plain(WordBanks.split(words, (id) => tiers[id])), {
    base: ['a', 'b'],
    advanced: ['c'],
  });
});

test('页面接线：听单两栏（词+短语 / 句子 VIP）与气球进阶词库锁态', () => {
  const listen = fs.readFileSync(path.join(root, 'listen.html'), 'utf8');
  assert.ok(/shared\/word-banks\.js\?v=\d+/.test(listen), 'listen 应加载 word-banks.js');
  assert.ok(/shared\/vip\.js\?v=\d+/.test(listen), 'listen 应加载 vip.js');
  assert.ok(listen.includes('id="tab-words"') && listen.includes('id="tab-sentences"'), '听单应有词+短语 / 句子两栏');
  assert.ok(listen.includes('id="sentence-cn"'), '听单应有中文小字行（不播报）');
  assert.ok(listen.includes('listen-zh.json'), '句子听单应读中文对照表');
  assert.ok(listen.includes("'advanced-words'") && listen.includes("'sentence-listen'"), '听单应对进阶词库与句子听单挂 VIP 门');

  const balloon = fs.readFileSync(path.join(root, 'games', 'pop-balloon', 'index.html'), 'utf8');
  assert.ok(/shared\/word-banks\.js\?v=\d+/.test(balloon), '气球页应加载 word-banks.js');
  assert.ok(/shared\/vip\.js\?v=\d+/.test(balloon), '气球页应加载 vip.js');
  const balloonMain = fs.readFileSync(path.join(root, 'games', 'pop-balloon', 'js', 'main.js'), 'utf8');
  assert.ok(balloonMain.includes("'advanced-words'"), '气球/泡泡枪进阶词库应挂 VIP 门');
});
