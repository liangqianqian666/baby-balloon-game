// 档位契约单测：商品带档、三档预设合法、数量/句型注入、?items= 交集兜底、S3 错题回流
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadSources, clone } = require('./load');

const root = path.join(__dirname, '..');
const sharedPath = path.join(root, '..', '..', 'shared', 'difficulty.js');

function loadPresets() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(sharedPath, 'utf8'), ctx);
  return JSON.parse(vm.runInContext('JSON.stringify(Difficulty._PRESETS.market)', ctx));
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function loadGameModules() {
  const ctx = loadSources(['js/config.js', 'js/catalog.js', 'js/orders.js', 'js/game.js']);
  return {
    ctx,
    ITEMS: JSON.parse(vm.runInContext('JSON.stringify(ITEMS)', ctx)),
    templates: JSON.parse(vm.runInContext('JSON.stringify(Object.keys(ORDER_TEMPLATES))', ctx)),
    numberWords: JSON.parse(vm.runInContext('JSON.stringify(NUMBER_WORDS)', ctx)),
    tierItemIds: vm.runInContext('tierItemIds', ctx),
    generateSession: vm.runInContext('generateSession', ctx),
    resolveMarketPool: vm.runInContext('resolveMarketPool', ctx),
  };
}

test('商品带档：8 个商品都有合法档位，S1 = apple/banana/cherry/strawberry，S2 = tomato/potato/fish/loaf', () => {
  const { ITEMS, tierItemIds } = loadGameModules();
  Object.values(ITEMS).forEach((it) => {
    assert.ok(['S1', 'S2'].includes(it.tier), `${it.id}: ${it.tier}`);
  });
  assert.deepStrictEqual(clone(tierItemIds(['S1'])).sort(), ['apple', 'banana', 'cherry', 'strawberry']);
  assert.deepStrictEqual(clone(tierItemIds(['S2'])).sort(), ['fish', 'loaf', 'potato', 'tomato']);
  assert.strictEqual(tierItemIds(['S1', 'S2']).length, 8);
  assert.strictEqual(clone(tierItemIds(['S1'])).every((id) => ITEMS[id].tier === 'S1'), true);
});

test('三档预设覆盖且引用合法：itemTiers / qtyRange / templates / introDelayMs / wrongReflow', () => {
  const presets = loadPresets();
  const { ITEMS, templates, numberWords, tierItemIds } = loadGameModules();
  ['S1', 'S2', 'S3'].forEach((t) => {
    const p = presets[t];
    assert.ok(p, t);
    p.itemTiers.forEach((it) => assert.ok(['S1', 'S2'].includes(it), `${t}: ${it}`));
    assert.ok(tierItemIds(p.itemTiers).length > 0, t);
    assert.ok(p.qtyRange.min >= 1 && p.qtyRange.max <= 5 && p.qtyRange.min <= p.qtyRange.max, t);
    assert.ok(numberWords[p.qtyRange.min] && numberWords[p.qtyRange.max], t);
    p.templates.forEach((tpl) => assert.ok(templates.includes(tpl), `${t}: ${tpl}`));
    assert.ok(p.introDelayMs > 0, t);
    assert.strictEqual(typeof p.wrongReflow, 'boolean');
  });
  assert.deepStrictEqual(presets.S1.itemTiers, ['S1']);
  assert.deepStrictEqual(presets.S2.itemTiers, ['S1', 'S2']);
  assert.deepStrictEqual(presets.S1.qtyRange, { min: 1, max: 2 });
  assert.deepStrictEqual(presets.S2.qtyRange, { min: 1, max: 3 });
  assert.deepStrictEqual(presets.S3.qtyRange, { min: 1, max: 5 });
  assert.deepStrictEqual(presets.S1.templates, ['want']);
  assert.deepStrictEqual(presets.S2.templates, ['want', 'can']);
  assert.deepStrictEqual(presets.S3.templates, ['want', 'can']);
  assert.strictEqual(presets.S1.introDelayMs, 1200);
  assert.strictEqual(presets.S2.introDelayMs, 800);
  assert.strictEqual(presets.S3.introDelayMs, 500);
  assert.strictEqual(presets.S1.wrongReflow, false);
  assert.strictEqual(presets.S2.wrongReflow, false);
  assert.strictEqual(presets.S3.wrongReflow, true);
  Object.keys(presets).forEach((t) => presets[t].itemTiers.forEach((it) => assert.ok(ITEMS[Object.keys(ITEMS)[0]])));
});

test('generateSession 注入数量区间与句型子集：结果只在注入范围内，缺省仍走 CONFIG', () => {
  const { generateSession, tierItemIds } = loadGameModules();
  const opts = { qtyRange: { min: 1, max: 2 }, templates: ['want'] };
  for (let seed = 0; seed < 20; seed++) {
    const orders = clone(generateSession(makeRng(seed), tierItemIds(['S1']), opts));
    assert.strictEqual(orders.length, 5);
    orders.forEach((o) => {
      const line = o.lines[0];
      assert.ok(['apple', 'banana', 'cherry', 'strawberry'].includes(line.itemId), line.itemId);
      assert.ok(line.qty >= 1 && line.qty <= 2, `qty=${line.qty}`);
      assert.strictEqual(o.template, 'want');
    });
  }
  // 缺省：数量 1–5 且两种句型都会出现
  const seen = new Set();
  for (let seed = 0; seed < 30; seed++) {
    clone(generateSession(makeRng(seed))).forEach((o) => seen.add(o.template));
  }
  assert.deepStrictEqual([...seen].sort(), ['can', 'want']);
});

test('resolveMarketPool：?items= 与档位池取交集，交集 < 2 回退档位池', () => {
  const { resolveMarketPool, tierItemIds } = loadGameModules();
  const s1 = tierItemIds(['S1']);
  const all = tierItemIds(['S1', 'S2']);
  assert.deepStrictEqual(clone(resolveMarketPool(all, s1)).sort(), ['apple', 'banana', 'cherry', 'strawberry']);
  assert.deepStrictEqual(clone(resolveMarketPool(['banana', 'apple', 'fish'], s1)), ['banana', 'apple']);
  assert.deepStrictEqual(clone(resolveMarketPool(['fish', 'loaf'], s1)).sort(), ['apple', 'banana', 'cherry', 'strawberry']);
  assert.deepStrictEqual(clone(resolveMarketPool(['apple', 'fish', 'loaf'], s1)).sort(), ['apple', 'banana', 'cherry', 'strawberry']);
  assert.deepStrictEqual(clone(resolveMarketPool(['apple', 'fish'], all)), ['apple', 'fish']);
  assert.deepStrictEqual(clone(resolveMarketPool([], s1)).sort(), ['apple', 'banana', 'cherry', 'strawberry']);
});

function makeFakeScheduler() {
  let nextId = 1;
  let now = 0;
  const active = new Map();
  return {
    scheduler: {
      setTimeout(fn, ms) {
        const id = nextId++;
        active.set(id, { id, fn, at: now + ms });
        return id;
      },
      clearTimeout(id) { active.delete(id); },
    },
    advance(ms) {
      now += ms;
      const due = [...active.values()].filter((t) => t.at <= now).sort((a, b) => a.at - b.at);
      due.forEach((t) => { active.delete(t.id); t.fn(); });
    },
  };
}

function makeSpeaker() {
  return { preloaded: [], spoken: [], stops: 0, speak(t) { this.spoken.push(t); }, preload(o) { this.preloaded.push(o); }, stop() { this.stops += 1; } };
}

function freshGame(opts) {
  const o = opts || {};
  const fake = makeFakeScheduler();
  const speaker = makeSpeaker();
  const ctx = loadSources(['js/config.js', 'js/catalog.js', 'js/orders.js', 'js/game.js']);
  ctx.__rng = o.rng || (() => 0);
  ctx.__scheduler = fake.scheduler;
  ctx.__speaker = speaker;
  ctx.__itemIds = o.itemIds || null;
  ctx.__preset = o.preset || null;
  const game = vm.runInContext(
    'new Game({ rng: __rng, scheduler: __scheduler, speaker: __speaker, itemIds: __itemIds, preset: __preset })',
    ctx,
  );
  return { game, fake, speaker };
}

const S3 = { qtyRange: { min: 1, max: 5 }, templates: ['want', 'can'], introDelayMs: 500, wrongReflow: true };
const ALL = ['apple', 'banana', 'cherry', 'strawberry', 'tomato', 'potato', 'fish', 'loaf'];

test('预设按局生效：introDelayMs 用预设值，不写回 CONFIG', () => {
  const { game, fake } = freshGame({ preset: { introDelayMs: 1200, qtyRange: { min: 1, max: 2 }, templates: ['want'] } });
  assert.strictEqual(game.startSession(), true);
  fake.advance(800);
  assert.strictEqual(game.state, 'order_intro', '800ms 时还没到 1200ms 展示时间');
  fake.advance(400);
  assert.strictEqual(game.state, 'picking');
  assert.strictEqual(vm.runInContext('CONFIG.introDelayMs', loadSources(['js/config.js', 'js/catalog.js', 'js/orders.js', 'js/game.js'])), 800);
});

test('S3 错题回流：本单点错商品替换下一单；与下一单同品 / 不在池内 / 会撞邻单则不动', () => {
  const setup = () => {
    const { game, fake } = freshGame({ itemIds: ALL, preset: S3 });
    game.startSession();
    fake.advance(500);
    game.orders = [
      { lines: [{ itemId: 'apple', qty: 1 }], template: 'want' },
      { lines: [{ itemId: 'fish', qty: 2 }], template: 'can' },
      { lines: [{ itemId: 'loaf', qty: 1 }], template: 'want' },
      { lines: [{ itemId: 'banana', qty: 1 }], template: 'want' },
      { lines: [{ itemId: 'cherry', qty: 1 }], template: 'want' },
    ];
    game.order = game.orders[0];
    game.filled = 0;
    game.wrongTaps = 0;
    return { game, fake };
  };
  const finishCurrent = (game, fake) => {
    game.tapItem(game.order.lines[0].itemId);
    game.tapCheckout();
    fake.advance(1800);
  };

  // 回流替换成功
  let { game, fake } = setup();
  assert.strictEqual(game.tapItem('tomato'), false); // 点错
  finishCurrent(game, fake);
  assert.strictEqual(game.state, 'order_intro');
  assert.strictEqual(game.order.lines[0].itemId, 'tomato');
  assert.strictEqual(game.order.lines[0].qty, 2, '数量保持合法不变');
  assert.strictEqual(game.order.template, 'can', '句型保持合法不变');

  // 错点商品与下一单同品：不动
  ({ game, fake } = setup());
  game.tapItem('fish');
  finishCurrent(game, fake);
  assert.strictEqual(game.order.lines[0].itemId, 'fish');

  // 错点商品不在池内：不动
  ({ game, fake } = setup());
  game.tapItem('egg'); // 不在 ITEMS/池内，点错记录但不会用于回流
  finishCurrent(game, fake);
  assert.strictEqual(game.order.lines[0].itemId, 'fish');

  ({ game, fake } = setup());
  game.tapItem('fish');
  // 直接把下一单设为池外商品不会发生（生成自池），改用窄池测试：错点 fish 但池只有 S1
  ({ game, fake } = freshGame({ itemIds: ['apple', 'banana', 'cherry', 'strawberry'], preset: S3 }));
  game.startSession();
  fake.advance(500);
  game.orders = [
    { lines: [{ itemId: 'apple', qty: 1 }], template: 'want' },
    { lines: [{ itemId: 'banana', qty: 1 }], template: 'want' },
    { lines: [{ itemId: 'cherry', qty: 1 }], template: 'want' },
    { lines: [{ itemId: 'strawberry', qty: 1 }], template: 'want' },
    { lines: [{ itemId: 'apple', qty: 1 }], template: 'want' },
  ];
  game.order = game.orders[0];
  assert.strictEqual(game.tapItem('fish'), false);
  finishCurrent(game, fake);
  assert.strictEqual(game.order.lines[0].itemId, 'banana');

  // 会与再下一单撞品：不动（保持相邻不同商品）
  ({ game, fake } = setup());
  game.orders = [
    { lines: [{ itemId: 'apple', qty: 1 }], template: 'want' },
    { lines: [{ itemId: 'fish', qty: 1 }], template: 'want' },
    { lines: [{ itemId: 'tomato', qty: 1 }], template: 'want' },
    { lines: [{ itemId: 'banana', qty: 1 }], template: 'want' },
    { lines: [{ itemId: 'cherry', qty: 1 }], template: 'want' },
  ];
  game.order = game.orders[0];
  game.tapItem('tomato');
  finishCurrent(game, fake);
  assert.strictEqual(game.order.lines[0].itemId, 'fish');
});

test('S1/S2（wrongReflow=false）：点错商品不回流', () => {
  const s2 = { qtyRange: { min: 1, max: 5 }, templates: ['want', 'can'], introDelayMs: 800, wrongReflow: false };
  const { game, fake } = freshGame({ itemIds: ALL, preset: s2 });
  game.startSession();
  fake.advance(800);
  game.orders = [
    { lines: [{ itemId: 'apple', qty: 1 }], template: 'want' },
    { lines: [{ itemId: 'fish', qty: 1 }], template: 'want' },
    { lines: [{ itemId: 'loaf', qty: 1 }], template: 'want' },
    { lines: [{ itemId: 'banana', qty: 1 }], template: 'want' },
    { lines: [{ itemId: 'cherry', qty: 1 }], template: 'want' },
  ];
  game.order = game.orders[0];
  game.tapItem('tomato');
  game.tapItem('apple');
  game.tapCheckout();
  fake.advance(1800);
  assert.strictEqual(game.order.lines[0].itemId, 'fish');
});
