// 订单生成契约单测：随机源可注入、相邻不同商品、数量 1–5、一局 5 单
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { loadSources } = require('./load');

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
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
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
