// 拼读数据契约单测：音素 / 词族 / 词条逐位对齐，配图与释义齐全
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/data.js'), 'utf8'), ctx);
// JSON 克隆剥掉 vm 跨 realm 原型（测试只读数据字段）
const { PHONEMES, FAMILIES, WORDS } = JSON.parse(
  vm.runInContext('JSON.stringify({ PHONEMES, FAMILIES, WORDS })', ctx)
);

const EXPECTED_WORDS = [
  'cat', 'hat', 'bat', 'rat',
  'can', 'fan', 'man', 'pan', 'van',
  'pig', 'big', 'dig', 'wig', 'fig',
  'map', 'cap', 'nap', 'tap',
];
const EXPECTED_FAMILY_COUNTS = { at: 4, an: 5, ig: 5, ap: 4 };

test('内容覆盖：4 个词族、18 个词条，词条 id 为小写英文形', () => {
  assert.deepStrictEqual(Object.keys(FAMILIES).sort(), ['an', 'ap', 'at', 'ig']);
  assert.deepStrictEqual(Object.keys(WORDS).sort(), [...EXPECTED_WORDS].sort());
  Object.keys(WORDS).forEach((id) => assert.match(id, /^[a-z]+$/));
});

test('内容顺序与录音说明一致（录音按此顺序，prepare-audio 按此顺序切段）', () => {
  assert.deepStrictEqual(
    Object.keys(PHONEMES),
    ['ae', 'ih', 'k', 'h', 'b', 'r', 't', 'n', 'f', 'm', 'p', 'v', 'g', 'd', 'w']
  );
  assert.deepStrictEqual(Object.keys(WORDS), EXPECTED_WORDS);
});

test('每个词条恰由 3 个单字母字素与 3 个音素逐位对齐（CVC）', () => {
  Object.keys(WORDS).forEach((id) => {
    const w = WORDS[id];
    assert.strictEqual(w.graphemes.length, 3, `${id} 应为 3 个字素`);
    assert.strictEqual(w.phonemes.length, 3, `${id} 应为 3 个音素`);
    w.graphemes.forEach((g) => assert.match(g, /^[a-z]$/, `${id} 的字素应为单个小写字母`));
    w.phonemes.forEach((p) => assert.ok(PHONEMES[p], `${id} 引用了未知音素 ${p}`));
    assert.strictEqual(w.graphemes.join(''), id, '字素拼起来必须等于词条 id');
    assert.strictEqual(PHONEMES[w.phonemes[1]].kind, 'vowel', `${id} 中间应为元音`);
    assert.notStrictEqual(PHONEMES[w.phonemes[0]].kind, 'vowel', `${id} 首音应为辅音`);
    assert.notStrictEqual(PHONEMES[w.phonemes[2]].kind, 'vowel', `${id} 尾音应为辅音`);
  });
});

test('词族韵尾与词条后两位字素/音素一致，且每族词数符合预期', () => {
  const counts = {};
  Object.keys(WORDS).forEach((id) => {
    const w = WORDS[id];
    const fam = FAMILIES[w.family];
    assert.ok(fam, `${id} 引用了未知词族 ${w.family}`);
    assert.deepStrictEqual(w.graphemes.slice(1), fam.graphemes, `${id} 的后两字素应等于词族 ${w.family}`);
    assert.deepStrictEqual(w.phonemes.slice(1), fam.phonemes, `${id} 的后两音素应等于词族 ${w.family}`);
    counts[w.family] = (counts[w.family] || 0) + 1;
  });
  assert.deepStrictEqual(counts, EXPECTED_FAMILY_COUNTS);
});

test('音素表共 15 个：短元音与 c 不与字素共用键', () => {
  assert.deepStrictEqual(
    Object.keys(PHONEMES).sort(),
    ['ae', 'b', 'd', 'f', 'g', 'h', 'ih', 'k', 'm', 'n', 'p', 'r', 't', 'v', 'w']
  );
  assert.strictEqual(PHONEMES.a, undefined);
  assert.strictEqual(PHONEMES.i, undefined);
  assert.strictEqual(PHONEMES.c, undefined);
  assert.strictEqual(PHONEMES.ae.ipa, '/æ/');
  assert.strictEqual(PHONEMES.ih.ipa, '/ɪ/');
  assert.strictEqual(PHONEMES.k.ipa, '/k/');
  Object.keys(PHONEMES).forEach((id) => {
    const p = PHONEMES[id];
    assert.match(p.ipa, /^\/.+\/$/, `${id}.ipa 应为 /…/ 形式`);
    assert.ok(['vowel', 'stop', 'flow'].includes(p.kind), `${id}.kind 非法`);
  });
  assert.strictEqual(PHONEMES.ae.kind, 'vowel');
  assert.strictEqual(PHONEMES.ih.kind, 'vowel');
});

test('每个词条都有配图与中文释义；路径型配图文件存在且非空', () => {
  Object.keys(WORDS).forEach((id) => {
    const w = WORDS[id];
    assert.ok(typeof w.display === 'string' && w.display.length > 0, `${id} 缺 display`);
    assert.ok(typeof w.cn === 'string' && w.cn.length > 0, `${id} 缺 cn`);
    if (w.display.startsWith('assets/')) {
      const file = path.join(root, w.display);
      assert.ok(fs.existsSync(file) && fs.statSync(file).size > 0, `${id} 配图文件不存在: ${w.display}`);
    } else {
      assert.ok(!w.display.includes('/'), `${id} 的 display 应为 emoji 或 assets/ 路径`);
    }
  });
});
