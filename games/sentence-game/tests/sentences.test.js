// 句型与组句纯函数单测：槽位形态、模板、句子枚举
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function loadGame() {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  for (const f of ['js/words.js', 'js/sentences.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  }
  return ctx;
}

function run(ctx, expr) {
  return JSON.parse(vm.runInContext(`JSON.stringify(${expr})`, ctx));
}

const ctx = loadGame();

test('see1：I see a cat.', () => {
  const r = run(ctx, `buildSentence('see1', { n: 'cat' })`);
  assert.strictEqual(r.text, 'I see a cat.');
  assert.strictEqual(r.parts.length, 3);
  assert.strictEqual(r.parts[0].text, 'I see ');
  assert.strictEqual(r.parts[1].slot, 'n');
  assert.strictEqual(r.parts[1].wordId, 'cat');
  assert.strictEqual(r.parts[1].text, 'a cat');
  assert.strictEqual(r.parts[2].text, '.');
});

test('未填槽位时 buildSentence 给出空占位，不抛错', () => {
  const r = run(ctx, `buildSentence('see1', {})`);
  assert.strictEqual(r.parts[1].slot, 'n');
  assert.strictEqual(r.parts[1].wordId, null);
  assert.strictEqual(r.parts[1].text, null);
});

test('enumerateSentences(see1) 枚举 pets 域全部 8 句', () => {
  const sentences = run(ctx, `enumerateSentences('see1')`);
  assert.strictEqual(sentences.length, 8);
  assert.ok(sentences.includes('I see a cat.'));
  assert.ok(sentences.includes('I see a turtle.'));
  assert.strictEqual(new Set(sentences).size, 8);
});

test('possibleSentences(item) 只枚举该题候选组合', () => {
  const sentences = run(ctx, `possibleSentences({ templateId: 'see1', options: { n: ['cat','dog','fish'] } })`);
  assert.deepStrictEqual(sentences, ['I see a cat.', 'I see a dog.', 'I see a fish.']);
});

test('like_fruit：I like apples.（复数）', () => {
  const r = run(ctx, `buildSentence('like_fruit', { n: 'apple' })`);
  assert.strictEqual(r.text, 'I like apples.');
  assert.strictEqual(r.parts[1].text, 'apples');
});

test('like_color：I like red.（裸色名）', () => {
  const r = run(ctx, `buildSentence('like_color', { c: 'red' })`);
  assert.strictEqual(r.text, 'I like red.');
  assert.strictEqual(r.parts[1].text, 'red');
});

test('enumerateSentences：like_fruit 17 句、like_color 10 句', () => {
  const fruits = run(ctx, `enumerateSentences('like_fruit')`);
  assert.strictEqual(fruits.length, 17);
  assert.ok(fruits.includes('I like apples.'));
  assert.ok(fruits.includes('I like strawberries.'));
  assert.ok(fruits.includes('I like oranges.'));
  const colors = run(ctx, `enumerateSentences('like_color')`);
  assert.strictEqual(colors.length, 10);
  assert.ok(colors.includes('I like red.'));
  assert.ok(colors.includes('I like orange.'));
  assert.strictEqual(new Set(colors).size, 10);
});

test('want2：counted 形态按数字定单复数', () => {
  const text = (picks) => run(ctx, `buildSentence('want2', ${JSON.stringify(picks)})`).text;
  assert.strictEqual(text({ num: 'one', n: 'apple' }), 'I want one apple.');
  assert.strictEqual(text({ num: 'two', n: 'apple' }), 'I want two apples.');
  assert.strictEqual(text({ num: 'twenty-one', n: 'strawberry' }), 'I want twenty-one strawberries.');
  assert.strictEqual(text({ num: 'one hundred', n: 'melon' }), 'I want one hundred melons.');
});

test('enumerateSentences(want2) = 31 × 17 = 527 句', () => {
  const sentences = run(ctx, `enumerateSentences('want2')`);
  assert.strictEqual(sentences.length, 527);
  assert.strictEqual(new Set(sentences).size, 527);
  ['I want one apple.', 'I want two apples.', 'I want ten bananas.', 'I want thirty kiwis.', 'I want one hundred watermelons.'].forEach((s) => {
    assert.ok(sentences.includes(s), s);
  });
});

test('want2 两槽按顺序填：先数字槽 num、再水果槽 n', () => {
  const keys = run(ctx, `slotKeys('want2')`);
  assert.deepStrictEqual(keys, ['num', 'n']);
  const r = run(ctx, `buildSentence('want2', { num: 'two' })`);
  assert.strictEqual(r.parts[1].text, 'two');
  assert.strictEqual(r.parts[3].slot, 'n');
  assert.strictEqual(r.parts[3].text, null);
});

test('COLOR_FRUIT_PAIRS：只含域内词条，共 20 对现实配色', () => {
  const pairs = run(ctx, 'COLOR_FRUIT_PAIRS');
  const colors = run(ctx, 'SLOT_DOMAINS.colors');
  const fruits = run(ctx, 'SLOT_DOMAINS.fruits');
  let total = 0;
  Object.keys(pairs).forEach((c) => {
    assert.ok(colors.includes(c), `${c} 不是颜色词条`);
    assert.ok(pairs[c].length > 0, `${c} 无配对`);
    pairs[c].forEach((f) => {
      assert.ok(fruits.includes(f), `${f} 不是水果词条`);
      total++;
    });
  });
  assert.strictEqual(total, 20);
});

test('see_color2：冠词按颜色首字母，只允许表内配对', () => {
  const text = (picks) => run(ctx, `buildSentence('see_color2', ${JSON.stringify(picks)})`).text;
  assert.strictEqual(text({ c: 'red', n: 'apple' }), 'I see a red apple.');
  assert.strictEqual(text({ c: 'orange_color', n: 'mango' }), 'I see an orange mango.');
  assert.strictEqual(text({ c: 'brown', n: 'coconut' }), 'I see a brown coconut.');
  assert.throws(() => vm.runInContext(`buildSentence('see_color2', { c: 'red', n: 'banana' })`, ctx));
  assert.throws(() => vm.runInContext(`buildSentence('see_color2', { c: 'white', n: 'apple' })`, ctx));
});

test('enumerateSentences(see_color2) = 20 句', () => {
  const all = run(ctx, `enumerateSentences('see_color2')`);
  assert.strictEqual(all.length, 20);
  assert.strictEqual(new Set(all).size, 20);
  assert.ok(all.includes('I see a red apple.'));
  assert.ok(all.includes('I see an orange orange.'));
  assert.ok(all.includes('I see a green watermelon.'));
});

test('possibleSentences(see_color2)：按颜色候选展开合法配对', () => {
  const sentences = run(ctx, `possibleSentences({ templateId: 'see_color2', options: { c: ['red', 'purple'], n: [] } })`);
  assert.deepStrictEqual(sentences.sort(), [
    'I see a purple grape.',
    'I see a red apple.',
    'I see a red cherry.',
    'I see a red strawberry.',
  ].sort());
});

test('模板引用的槽位域都存在', () => {
  const templates = run(ctx, 'TEMPLATES');
  const domains = run(ctx, 'SLOT_DOMAINS');
  const bad = [];
  Object.keys(templates).forEach((tid) => {
    Object.keys(templates[tid].slots).forEach((k) => {
      if (!domains[templates[tid].slots[k].domain]) bad.push(`${tid}.${k}`);
    });
  });
  assert.deepStrictEqual(bad, []);
});
