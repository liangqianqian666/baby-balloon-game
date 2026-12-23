// ?words= 串联协议单测：parseWords 解析 + 优先出题 + 无有效词降级
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function loadGame(extra = {}) {
  const ctx = { location: { pathname: '' }, ...extra };
  vm.createContext(ctx);
  for (const f of ['js/config.js', 'js/words.js', 'js/sentences.js', 'js/rounds.js', 'js/state.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  }
  return ctx;
}

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function run(ctx, expr) {
  return JSON.parse(vm.runInContext(`JSON.stringify(${expr})`, ctx));
}

test('parseWords：逗号分隔，保留有效词条 id 顺序', () => {
  const ctx = loadGame();
  assert.deepStrictEqual(run(ctx, `parseWords('cat,apple,dog')`), ['cat', 'apple', 'dog']);
});

test('parseWords：去空白、大小写不敏感、忽略空 token 与重复', () => {
  const ctx = loadGame();
  assert.deepStrictEqual(run(ctx, `parseWords(' CAT , , Apple , cat ')`), ['cat', 'apple']);
});

test('parseWords：未知词忽略；全无效或空输入返回空表', () => {
  const ctx = loadGame();
  assert.deepStrictEqual(run(ctx, `parseWords('cat,unicorn,dog')`), ['cat', 'dog']);
  assert.deepStrictEqual(run(ctx, `parseWords('unicorn,nope')`), []);
  assert.deepStrictEqual(run(ctx, `parseWords('')`), []);
  assert.deepStrictEqual(run(ctx, `parseWords(' , ,')`), []);
  assert.deepStrictEqual(run(ctx, `parseWords(null)`), []);
});

test('parseWords：id 优先——orange 命中水果，颜色用 orange_color', () => {
  const ctx = loadGame();
  assert.deepStrictEqual(run(ctx, `parseWords('orange')`), ['orange']);
  assert.deepStrictEqual(run(ctx, `parseWords('orange_color')`), ['orange_color']);
  assert.deepStrictEqual(run(ctx, `parseWords('ORANGE_COLOR, orange')`), ['orange_color', 'orange']);
});

test('parseWords：en 唯一匹配才命中，歧义 en 忽略', () => {
  const ctx = loadGame();
  vm.runInContext(`
    WORDS.alpha = { id: 'alpha', en: 'shared', cn: '', display: '', tags: [] };
    WORDS.beta  = { id: 'beta',  en: 'shared', cn: '', display: '', tags: [] };
    WORDS.gamma = { id: 'gamma', en: 'unique_en', cn: '', display: '', tags: [] };
  `, ctx);
  assert.deepStrictEqual(run(ctx, `parseWords('shared')`), []);
  assert.deepStrictEqual(run(ctx, `parseWords('unique_en')`), ['gamma']);
});

test('parseWords：URL 编码与空格 id；畸形编码不抛错', () => {
  const ctx = loadGame();
  assert.deepStrictEqual(run(ctx, `parseWords('one%20hundred')`), ['one hundred']);
  assert.deepStrictEqual(run(ctx, `parseWords('%20twenty-one%20,TWENTY-TWO')`), ['twenty-one', 'twenty-two']);
  assert.deepStrictEqual(run(ctx, `parseWords('cat,%E0%A4%A')`), ['cat']);
});

test('parseWords：不命中对象原型键（constructor / toString）', () => {
  const ctx = loadGame();
  assert.deepStrictEqual(run(ctx, `parseWords('constructor,toString,dog')`), ['dog']);
});

test('buildRound：优先选涉及优先词的模板，并让词条占据对应槽位候选', () => {
  const ctx = loadGame();
  for (let seed = 1; seed <= 50; seed++) {
    ctx.__rng = seededRng(seed);
    const items = run(ctx, `buildRound(1, __rng, ['cat', 'red'])`);
    assert.deepStrictEqual(items.slice(0, 2).map((it) => it.templateId).sort(), ['like_color', 'see1'], `seed ${seed}`);
    items.forEach((it) => {
      if (it.templateId === 'see1') {
        assert.strictEqual(it.options.n.length, 3);
        assert.ok(it.options.n.includes('cat'), `seed ${seed}`);
      } else if (it.templateId === 'like_color') {
        assert.ok(it.options.c.includes('red'), `seed ${seed}`);
      } else {
        assert.strictEqual(it.options.n.length, 3);
      }
    });
    for (let i = 1; i < items.length; i++) {
      assert.notStrictEqual(items[i].templateId, items[i - 1].templateId, `seed ${seed} item ${i}`);
    }
  }
});

test('buildRound：同域多个优先词都进候选，剩余从同域补满 3 个', () => {
  const ctx = loadGame();
  ctx.__rng = seededRng(7);
  const items = run(ctx, `buildRound(1, __rng, ['cat', 'dog', 'red', 'apple'])`);
  const see1 = items.find((it) => it.templateId === 'see1');
  assert.ok(see1.options.n.includes('cat') && see1.options.n.includes('dog'));
  assert.strictEqual(see1.options.n.length, 3);
  assert.strictEqual(new Set(see1.options.n).size, 3);
  see1.options.n.forEach((id) => assert.ok(run(ctx, 'SLOT_DOMAINS.pets').includes(id)));
  const likeColor = items.find((it) => it.templateId === 'like_color');
  assert.ok(likeColor.options.c.includes('red'));
  const likeFruit = items.find((it) => it.templateId === 'like_fruit');
  assert.ok(likeFruit.options.n.includes('apple'));
});

test('buildRound：难度 2 配对句——优先水果进 want2 候选，也让配对颜色优先', () => {
  const ctx = loadGame();
  const pairs = run(ctx, 'COLOR_FRUIT_PAIRS');
  for (let seed = 1; seed <= 30; seed++) {
    ctx.__rng = seededRng(seed);
    const items = run(ctx, `buildRound(2, __rng, ['apple'])`);
    items.forEach((it) => {
      if (it.templateId === 'want2') {
        assert.ok(it.options.n.includes('apple'), `seed ${seed}`);
        assert.strictEqual(it.options.n.length, 3);
      } else {
        assert.strictEqual(it.templateId, 'see_color2');
        assert.strictEqual(it.options.c.length, 3);
        assert.ok(it.options.c.includes('red') && it.options.c.includes('green'), `seed ${seed}: ${it.options.c}`);
        it.options.c.forEach((id) => assert.ok(pairs[id] && pairs[id].length, id));
      }
    });
  }
  ctx.__rng = seededRng(3);
  const items = run(ctx, `buildRound(2, __rng, ['one'])`);
  assert.deepStrictEqual(items.slice(0, 1).map((it) => it.templateId), ['want2']);
  assert.ok(items[0].options.num.includes('one'));
});

test('slotOptionsFor：pairedBy 槽位把域内优先词放前面，不在配对表则不受影响', () => {
  const ctx = loadGame();
  const pairs = run(ctx, 'COLOR_FRUIT_PAIRS');
  ctx.__item = { templateId: 'see_color2', options: { c: ['red', 'yellow', 'purple'], n: [] } };
  const opt = (picks, preferred, seed) => {
    ctx.__rng = seededRng(seed);
    ctx.__picks = picks;
    ctx.__preferred = preferred;
    return JSON.parse(vm.runInContext(`JSON.stringify(slotOptionsFor(__item, __picks, 'n', __rng, __preferred))`, ctx));
  };
  const red = opt({ c: 'red' }, ['apple'], 9);
  assert.ok(red.includes('apple'));
  assert.strictEqual(red.length, 3);
  red.forEach((id) => assert.ok(pairs.red.includes(id)));
  assert.deepStrictEqual(opt({ c: 'purple' }, ['apple'], 9), ['grape']);
  const yellow = opt({ c: 'yellow' }, ['apple'], 2);
  assert.ok(!yellow.includes('apple'));
  assert.strictEqual(yellow.length, 3);
  yellow.forEach((id) => assert.ok(pairs.yellow.includes(id)));
  // seed 2 不优先时抽不到 mango；优先 mango 后必须进候选
  const plain = opt({ c: 'yellow' }, ['apple'], 2);
  assert.ok(!plain.includes('mango'));
  const withMango = opt({ c: 'yellow' }, ['mango'], 2);
  assert.ok(withMango.includes('mango'));
  assert.strictEqual(withMango.length, 3);
  withMango.forEach((id) => assert.ok(pairs.yellow.includes(id)));
});

test('SentenceSession：优先词从创建会话带入出题与候选', () => {
  const ctx = loadGame();
  ctx.__rng = seededRng(11);
  const first = run(ctx, `SentenceSession.create(1, __rng, ['cat'])`);
  assert.strictEqual(first.items[0].templateId, 'see1');
  assert.ok(first.items[0].options.n.includes('cat'));
  const opts = run(ctx, `(() => { const s = SentenceSession.create(1, __rng, ['cat']); return SentenceSession.slotOptions(s, 'n'); })()`);
  assert.ok(opts.includes('cat'));
});

test('无有效词 / 有效但该难度用不上：出题与不传完全一致（降级）', () => {
  const ctx = loadGame();
  const eq = (mode, preferredExpr, seed) => {
    ctx.__rng = seededRng(seed);
    const base = JSON.parse(vm.runInContext(`JSON.stringify(buildRound(${mode}, __rng))`, ctx));
    ctx.__rng = seededRng(seed);
    const pref = preferredExpr === null ? undefined : vm.runInContext(preferredExpr, ctx);
    ctx.__rng = seededRng(seed);
    const got = JSON.parse(vm.runInContext(`JSON.stringify(buildRound(${mode}, __rng, __pref))`, Object.assign(ctx, { __pref: pref })));
    assert.deepStrictEqual(got, base, `mode ${mode} seed ${seed} ${preferredExpr}`);
  };
  for (let seed = 1; seed <= 20; seed++) {
    [1, 2].forEach((mode) => {
      eq(mode, '[]', seed);
      eq(mode, null, seed);
      eq(mode, `parseWords('unicorn,constructor')`, seed);
    });
    // white 是有效颜色（难度 1 可用），但难度 2 两个模板都用不上 → 等同没传
    eq(2, `parseWords('white')`, seed);
  }
});
