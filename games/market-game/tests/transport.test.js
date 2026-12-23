// 结算结果透传单测：本机存储 + CustomEvent + iframe postMessage
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { loadSources } = require('./load');

const RESULT = {
  schema: 'market-game/result@1',
  game: 'market-game',
  itemsPool: ['apple'],
  ordersTotal: 5,
  ordersCompleted: 5,
  perfectOrders: 5,
  orders: [{ lines: [{ itemId: 'apple', qty: 1 }], template: 'want', wrongTaps: 0, firstTry: true }],
  finishedAt: 1766476800000,
};

function setup() {
  const ctx = loadSources(['js/transport.js']);
  ctx.__result = RESULT;
  return ctx;
}

test('complete：写 market-last-result、派发 CustomEvent、iframe 下向 parent postMessage', () => {
  const ctx = setup();
  vm.runInContext(`
    __storage = { data: {}, setItem(k, v) { this.data[k] = v; } };
    __events = [];
    __messages = [];
    __parent = { postMessage(msg, origin) { __messages.push({ msg, origin }); } };
    __win = { dispatchEvent(ev) { __events.push(ev); }, parent: __parent };
    CustomEvent = function (type, init) { this.type = type; this.detail = init && init.detail; };
    MarketTransport.complete(__result, { storage: __storage, window: __win });
  `, ctx);
  const out = JSON.parse(vm.runInContext(
    'JSON.stringify({ key: MarketTransport.RESULT_KEY, stored: __storage.data[MarketTransport.RESULT_KEY], events: __events, messages: __messages })',
    ctx,
  ));
  assert.strictEqual(out.key, 'market-last-result');
  assert.deepStrictEqual(JSON.parse(out.stored), RESULT);
  assert.strictEqual(out.events.length, 1);
  assert.strictEqual(out.events[0].type, 'market-game:complete');
  assert.deepStrictEqual(out.events[0].detail, RESULT);
  assert.strictEqual(out.messages.length, 1);
  assert.strictEqual(out.messages[0].msg.type, 'market-game:complete');
  assert.deepStrictEqual(out.messages[0].msg.result, RESULT);
  assert.strictEqual(out.messages[0].origin, '*');
});

test('顶层窗口（parent === window）不 postMessage', () => {
  const ctx = setup();
  vm.runInContext(`
    __messages = [];
    __win = { dispatchEvent() {}, parent: null };
    __win.parent = __win;
    __win.parentPost = function (msg, origin) { __messages.push({ msg, origin }); };
    // 自身即 parent 时 postMessage 不应被调用
    __win.postMessage = function (msg, origin) { __messages.push({ msg, origin }); };
    MarketTransport.complete(__result, { storage: null, window: __win });
  `, ctx);
  const count = vm.runInContext('__messages.length', ctx);
  assert.strictEqual(count, 0);
});

test('没有存储或窗口时优雅降级不抛错', () => {
  const ctx = setup();
  const ok = vm.runInContext(
    'Boolean(MarketTransport.complete(__result, { storage: null, window: null }))',
    ctx,
  );
  assert.strictEqual(ok, true);
});
