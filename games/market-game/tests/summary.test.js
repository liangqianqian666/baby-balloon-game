// 家长页摘要格式化单测：纯函数，无 DOM
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { loadSources, clone } = require('./load');

function loadSummary() {
  const ctx = loadSources(['js/catalog.js', 'js/summary.js']);
  return vm.runInContext('summarizeResult', ctx);
}

const SAMPLE = {
  schema: 'market-game/result@1',
  game: 'market-game',
  itemsPool: ['apple', 'banana'],
  ordersTotal: 5,
  ordersCompleted: 2,
  perfectOrders: 1,
  orders: [
    { lines: [{ itemId: 'apple', qty: 1 }], template: 'want', wrongTaps: 0, firstTry: true },
    { lines: [{ itemId: 'loaf', qty: 2 }], template: 'can', wrongTaps: 2, firstTry: false },
  ],
  finishedAt: 1766476800000,
};

test('summarizeResult：单复数文案、统计与说明正确', () => {
  const summarizeResult = loadSummary();
  assert.deepStrictEqual(clone(summarizeResult(SAMPLE)), {
    ordersCompleted: 2,
    ordersTotal: 5,
    perfectOrders: 1,
    rows: [
      { orderNo: 1, label: '1 apple', note: '一次做对' },
      { orderNo: 2, label: '2 loaves', note: '错点 2 次' },
    ],
    finishedAt: 1766476800000,
  });
});

test('summarizeResult：无记录、schema 不匹配或内容损坏返回 null', () => {
  const summarizeResult = loadSummary();
  assert.strictEqual(summarizeResult(null), null);
  assert.strictEqual(summarizeResult({}), null);
  assert.strictEqual(summarizeResult({ schema: 'other@1' }), null);
  assert.strictEqual(summarizeResult({ schema: 'market-game/result@1' }), null);
});
