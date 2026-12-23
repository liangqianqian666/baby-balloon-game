// 订单生成契约单测：随机源可注入、相邻不同商品、数量 1–5、一局 5 单
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { loadSources, clone } = require('./load');

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function loadOrders() {
  const ctx = loadSources(['js/config.js', 'js/catalog.js', 'js/orders.js']);
  return {
    itemIds: JSON.parse(vm.runInContext('JSON.stringify(Object.keys(ITEMS))', ctx)),
    templateKeys: JSON.parse(vm.runInContext('JSON.stringify(Object.keys(ORDER_TEMPLATES))', ctx)),
    generateOrder: vm.runInContext('generateOrder', ctx),
    generateSession: vm.runInContext('generateSession', ctx),
    parseItemsParam: vm.runInContext('parseItemsParam', ctx),
    buildResult: vm.runInContext('buildResult', ctx),
  };
}

test('generateSession 默认生成 5 单：数量 1–5、商品在目录内、相邻两单不同商品', () => {
  const { itemIds, templateKeys, generateSession } = loadOrders();
  for (let seed = 0; seed < 20; seed++) {
    const orders = clone(generateSession(makeRng(seed)));
    assert.strictEqual(orders.length, 5);
    let prev = null;
    for (const order of orders) {
      assert.strictEqual(order.lines.length, 1);
      const line = order.lines[0];
      assert.ok(itemIds.includes(line.itemId), line.itemId);
      assert.ok(Number.isInteger(line.qty) && line.qty >= 1 && line.qty <= 5, `qty=${line.qty}`);
      assert.ok(templateKeys.includes(order.template), order.template);
      if (prev !== null) assert.notStrictEqual(line.itemId, prev, '相邻两单不能同商品');
      prev = line.itemId;
    }
  }
});

test('随机源可注入：同一 seed 结果可复现', () => {
  const { generateSession } = loadOrders();
  const a = clone(generateSession(makeRng(123)));
  const b = clone(generateSession(makeRng(123)));
  assert.deepStrictEqual(a, b);
});

test('数量边界：随机源取 0 得 1，取近 1 得 5', () => {
  const { generateOrder } = loadOrders();
  const low = clone(generateOrder(() => 0, null));
  assert.strictEqual(low.lines[0].qty, 1);
  const high = clone(generateOrder(() => 0.999, null));
  assert.strictEqual(high.lines[0].qty, 5);
});

test('generateSession 的候选池约束商品范围', () => {
  const { generateSession } = loadOrders();
  const pool = ['banana', 'fish'];
  for (let seed = 0; seed < 10; seed++) {
    const orders = clone(generateSession(makeRng(seed), pool));
    assert.strictEqual(orders.length, 5);
    for (const order of orders) {
      assert.ok(pool.includes(order.lines[0].itemId), order.lines[0].itemId);
    }
  }
});

test('parseItemsParam：逗号分隔、小写去重、过滤未知、空回退默认 8 个', () => {
  const { itemIds, parseItemsParam } = loadOrders();
  assert.deepStrictEqual(clone(parseItemsParam('')), itemIds);
  assert.deepStrictEqual(clone(parseItemsParam('?items=apple,banana')), ['apple', 'banana']);
  assert.deepStrictEqual(clone(parseItemsParam('?items= Apple , banana,apple,unknown,')), ['apple', 'banana']);
  assert.deepStrictEqual(clone(parseItemsParam('?foo=1&items=fish,loaf')), ['fish', 'loaf']);
  assert.deepStrictEqual(clone(parseItemsParam('?items=nope,also-nope')), itemIds);
  assert.deepStrictEqual(clone(parseItemsParam('?items=apple%2Cbanana')), ['apple', 'banana']);
});

test('buildResult：版本化 Result 结构汇总正确', () => {
  const { buildResult } = loadOrders();
  const result = clone(buildResult({
    itemIds: ['apple', 'banana'],
    ordersTotal: 5,
    results: [
      { lines: [{ itemId: 'apple', qty: 2 }], template: 'want', wrongTaps: 0, firstTry: true },
      { lines: [{ itemId: 'banana', qty: 1 }], template: 'can', wrongTaps: 2, firstTry: false },
    ],
    finishedAt: 1766476800000,
  }));
  assert.deepStrictEqual(result, {
    schema: 'market-game/result@1',
    game: 'market-game',
    itemsPool: ['apple', 'banana'],
    ordersTotal: 5,
    ordersCompleted: 2,
    perfectOrders: 1,
    orders: [
      { lines: [{ itemId: 'apple', qty: 2 }], template: 'want', wrongTaps: 0, firstTry: true },
      { lines: [{ itemId: 'banana', qty: 1 }], template: 'can', wrongTaps: 2, firstTry: false },
    ],
    finishedAt: 1766476800000,
  });
});
