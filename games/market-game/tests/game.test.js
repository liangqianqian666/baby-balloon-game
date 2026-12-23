// 游戏状态机单测：在 Node vm 中加载真实源码，只通过公共动作与快照断言外部行为
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { loadSources } = require('./load');

function freshGame(rng) {
  const ctx = loadSources(['js/config.js', 'js/catalog.js', 'js/orders.js', 'js/game.js']);
  ctx.__rng = rng || (() => 0);
  return vm.runInContext('new Game({ rng: __rng })', ctx);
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

test('最短链路：开始 → 点苹果入篮 → 结账 → 下一单', () => {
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

  assert.strictEqual(game.nextOrder(), true);
  assert.strictEqual(game.state, 'order_intro');
  snap = snapshotOf(game);
  assert.strictEqual(snap.orderText, 'I want one banana, please.');
  assert.strictEqual(snap.filled, 0);
  assert.deepStrictEqual(snap.checkoutFeedback, []);
});

test('同一商品需放满 N 个坑位才进入 READY', () => {
  const seq = [0.1, 0.5, 0.1]; // 商品 apple、数量 3、句型 want
  let i = 0;
  const game = freshGame(() => seq[i++ % seq.length]);

  assert.strictEqual(game.startSession(), true);
  let snap = snapshotOf(game);
  assert.strictEqual(snap.orderText, 'I want three apples, please.');
  assert.strictEqual(snap.slots, 3);

  assert.strictEqual(game.beginPicking(), true);
  assert.strictEqual(game.tapItem('apple'), true);
  assert.strictEqual(game.state, 'picking');
  assert.strictEqual(snapshotOf(game).filled, 1);
  assert.strictEqual(game.tapItem('apple'), true);
  assert.strictEqual(game.state, 'picking');
  assert.strictEqual(game.tapItem('apple'), true);
  assert.strictEqual(game.state, 'ready');
});

test('一局 5 单走完进入完成态', () => {
  const game = freshGame();
  assert.strictEqual(game.startSession(), true);

  let completed = 0;
  let prevItem = null;
  while (game.state !== 'complete') {
    if (game.state === 'order_intro') assert.strictEqual(game.beginPicking(), true);
    assert.strictEqual(game.state, 'picking');

    const snap = snapshotOf(game);
    const line = snap.order.lines[0];
    if (prevItem !== null) assert.notStrictEqual(line.itemId, prevItem);
    prevItem = line.itemId;
    assert.ok(line.qty >= 1 && line.qty <= 5, `qty=${line.qty}`);

    for (let i = 0; i < line.qty; i++) {
      assert.strictEqual(game.tapItem(line.itemId), true);
    }
    assert.strictEqual(game.state, 'ready');
    assert.strictEqual(game.tapCheckout(), true);
    assert.strictEqual(game.state, 'checkout');

    completed += 1;
    assert.strictEqual(game.nextOrder(), true);
  }

  assert.strictEqual(completed, 5);
  assert.strictEqual(game.state, 'complete');
  const snap = snapshotOf(game);
  assert.strictEqual(snap.order, null);
  assert.strictEqual(snap.orderText, '');
  assert.deepStrictEqual(snap.checkoutFeedback, []);
  assert.strictEqual(game.nextOrder(), false);
  assert.strictEqual(game.tapItem('apple'), false);
  assert.strictEqual(game.startSession(), false);
});

test('非法状态转换与错误阶段的操作被拦截', () => {
  const game = freshGame();
  assert.strictEqual(game.setState('ready'), false);
  assert.strictEqual(game.state, 'idle');
  assert.strictEqual(game.tapCheckout(), false);
  assert.strictEqual(game.nextOrder(), false);

  assert.strictEqual(game.startSession(), true);
  assert.strictEqual(game.tapItem('apple'), false);
  assert.strictEqual(game.state, 'order_intro');
  assert.strictEqual(game.tapCheckout(), false);
  assert.strictEqual(game.state, 'order_intro');
  assert.strictEqual(game.nextOrder(), false);
  assert.strictEqual(game.state, 'order_intro');

  assert.strictEqual(game.beginPicking(), true);
  assert.strictEqual(game.tapCheckout(), false);
  assert.strictEqual(game.state, 'picking');
});
