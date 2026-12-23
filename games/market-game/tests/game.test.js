// 游戏状态机单测：在 Node vm 中加载真实源码，只通过公共动作与快照断言外部行为
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function loadGame() {
  const ctx = { console };
  vm.createContext(ctx);
  for (const f of ['js/config.js', 'js/catalog.js', 'js/orders.js', 'js/game.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  }
  return ctx;
}

function freshGame() {
  const ctx = loadGame();
  return vm.runInContext('new Game()', ctx);
}

function snapshotOf(game) {
  return JSON.parse(JSON.stringify(game.snapshot()));
}

test('初始状态为 IDLE', () => {
  const game = freshGame();
  assert.strictEqual(game.state, 'idle');
  assert.deepStrictEqual(snapshotOf(game), {
    state: 'idle',
    order: null,
    orderText: '',
    slots: 0,
    filled: 0,
    checkoutFeedback: [],
  });
});

test('最短链路：开始 → 点苹果入篮 → 结账', () => {
  const game = freshGame();

  assert.strictEqual(game.startSession(), true);
  assert.strictEqual(game.state, 'order_intro');
  let snap = snapshotOf(game);
  assert.strictEqual(snap.orderText, 'I want one apple, please.');
  assert.strictEqual(snap.slots, 1);
  assert.strictEqual(snap.filled, 0);

  assert.strictEqual(game.beginPicking(), true);
  assert.strictEqual(game.state, 'picking');

  assert.strictEqual(game.tapItem('apple'), true);
  assert.strictEqual(game.state, 'ready');
  snap = snapshotOf(game);
  assert.strictEqual(snap.filled, 1);

  assert.strictEqual(game.tapCheckout(), true);
  assert.strictEqual(game.state, 'checkout');
  snap = snapshotOf(game);
  assert.deepStrictEqual(snap.checkoutFeedback, ['Here you are!', 'Thank you!']);
});

test('非法状态转换与错误阶段的操作被拦截', () => {
  const game = freshGame();
  assert.strictEqual(game.setState('ready'), false);
  assert.strictEqual(game.state, 'idle');
  assert.strictEqual(game.tapCheckout(), false);

  assert.strictEqual(game.startSession(), true);
  assert.strictEqual(game.tapItem('apple'), false);
  assert.strictEqual(game.state, 'order_intro');
  assert.strictEqual(game.tapCheckout(), false);
  assert.strictEqual(game.state, 'order_intro');

  assert.strictEqual(game.beginPicking(), true);
  assert.strictEqual(game.tapCheckout(), false);
  assert.strictEqual(game.state, 'picking');
});
