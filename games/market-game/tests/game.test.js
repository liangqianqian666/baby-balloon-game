// 游戏状态机单测：在 Node vm 中加载真实源码，注入假定时器/语音，通过公共动作与快照断言外部行为
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { loadSources, clone } = require('./load');

const SRC = clone(vm.runInContext(
  '({ intro: CONFIG.introDelayMs, advance: CONFIG.orderAdvanceDelayMs, praise: PHRASES.praise })',
  loadSources(['js/config.js', 'js/catalog.js']),
));
const INTRO_MS = SRC.intro;
const ADVANCE_MS = SRC.advance;
const PRAISE = SRC.praise;

function makeFakeScheduler() {
  let nextId = 1;
  let now = 0;
  const active = new Map();
  const captured = [];
  return {
    scheduler: {
      setTimeout(fn, ms) {
        const id = nextId++;
        const entry = { id, fn, ms, at: now + ms };
        active.set(id, entry);
        captured.push(entry);
        return id;
      },
      clearTimeout(id) {
        active.delete(id);
      },
    },
    advance(ms) {
      now += ms;
      const due = [...active.values()]
        .filter((t) => t.at <= now)
        .sort((a, b) => a.at - b.at);
      due.forEach((t) => {
        active.delete(t.id);
        t.fn();
      });
    },
    captured,
    active,
  };
}

function makeSpeaker() {
  return {
    spoken: [],
    preloaded: [],
    stops: 0,
    speak(text) { this.spoken.push(text); },
    preload(orders) { this.preloaded.push(clone(orders)); },
    stop() { this.stops += 1; },
  };
}

function freshGame(options) {
  const opts = options || {};
  const fake = makeFakeScheduler();
  const speaker = makeSpeaker();
  const ctx = loadSources(['js/config.js', 'js/catalog.js', 'js/orders.js', 'js/game.js']);
  ctx.__rng = opts.rng || (() => 0);
  ctx.__scheduler = fake.scheduler;
  ctx.__speaker = speaker;
  ctx.__onChange = opts.onChange || null;
  ctx.__onComplete = opts.onComplete || null;
  ctx.__now = opts.now || (() => 1766476800000);
  ctx.__itemIds = opts.itemIds || null;
  const game = vm.runInContext(
    'new Game({ rng: __rng, scheduler: __scheduler, speaker: __speaker, onChange: __onChange, onComplete: __onComplete, now: __now, itemIds: __itemIds })',
    ctx,
  );
  return { game, fake, speaker };
}

function snapshotOf(game) {
  return clone(game.snapshot());
}

function playCurrentOrder(game, fake) {
  if (game.state === 'order_intro') fake.advance(INTRO_MS);
  assert.strictEqual(game.state, 'picking');
  const line = snapshotOf(game).order.lines[0];
  for (let i = 0; i < line.qty; i++) assert.strictEqual(game.tapItem(line.itemId), true);
  assert.strictEqual(game.state, 'ready');
  assert.strictEqual(game.tapCheckout(), true);
  assert.strictEqual(game.state, 'checkout');
  return line;
}

test('初始状态为 IDLE', () => {
  const { game } = freshGame();
  assert.strictEqual(game.state, 'idle');
  assert.deepStrictEqual(snapshotOf(game), {
    state: 'idle',
    order: null,
    orderText: '',
    slots: 0,
    filled: 0,
    checkoutFeedback: [],
    wrongTaps: 0,
    cue: null,
  });
});

test('最短链路：开始播报 → 点苹果入篮 → 结账反馈 → 约 1.8s 自动下一单', () => {
  const { game, fake, speaker } = freshGame();

  assert.strictEqual(game.startSession(), true);
  assert.strictEqual(game.state, 'order_intro');
  assert.strictEqual(speaker.preloaded.length, 1);
  assert.strictEqual(speaker.preloaded[0].length, 5);
  assert.strictEqual(speaker.spoken[0], 'I want one apple, please.');
  let snap = snapshotOf(game);
  assert.strictEqual(snap.orderText, 'I want one apple, please.');
  assert.strictEqual(snap.slots, 1);

  fake.advance(INTRO_MS);
  assert.strictEqual(game.state, 'picking');

  assert.strictEqual(game.tapItem('apple'), true);
  assert.strictEqual(game.state, 'ready');
  assert.strictEqual(snapshotOf(game).filled, 1);

  assert.strictEqual(game.tapCheckout(), true);
  assert.strictEqual(game.state, 'checkout');
  snap = snapshotOf(game);
  assert.strictEqual(snap.checkoutFeedback.length, 3);
  assert.strictEqual(snap.checkoutFeedback[0], 'Here you are!');
  assert.strictEqual(snap.checkoutFeedback[1], 'Thank you!');
  assert.ok(PRAISE.includes(snap.checkoutFeedback[2]), snap.checkoutFeedback[2]);
  assert.strictEqual(speaker.spoken[speaker.spoken.length - 1], snap.checkoutFeedback.join(' '));

  fake.advance(ADVANCE_MS);
  assert.strictEqual(game.state, 'order_intro');
  snap = snapshotOf(game);
  assert.strictEqual(snap.orderText, 'I want one banana, please.');
  assert.strictEqual(snap.filled, 0);
  assert.deepStrictEqual(snap.checkoutFeedback, []);
  assert.strictEqual(speaker.spoken[speaker.spoken.length - 1], 'I want one banana, please.');
});

test('点错商品：不占坑、温和提示、无限重试并记入 wrongTaps', () => {
  const { game, fake, speaker } = freshGame();
  game.startSession();
  fake.advance(INTRO_MS);

  assert.strictEqual(game.tapItem('banana'), false);
  assert.strictEqual(game.state, 'picking');
  let snap = snapshotOf(game);
  assert.strictEqual(snap.filled, 0);
  assert.strictEqual(snap.wrongTaps, 1);
  assert.deepStrictEqual(
    { kind: snap.cue.kind, itemId: snap.cue.itemId, text: snap.cue.text },
    { kind: 'wrong', itemId: 'banana', text: "Oh, that's a banana!" },
  );
  assert.strictEqual(speaker.spoken[speaker.spoken.length - 1], "Oh, that's a banana!");

  assert.strictEqual(game.tapItem('banana'), false);
  snap = snapshotOf(game);
  assert.strictEqual(snap.filled, 0);
  assert.strictEqual(snap.wrongTaps, 2);

  assert.strictEqual(game.tapItem('apple'), true);
  snap = snapshotOf(game);
  assert.strictEqual(snap.state, 'ready');
  assert.strictEqual(snap.cue, null);
  assert.strictEqual(game.tapCheckout(), true);
  assert.deepStrictEqual(clone(game.getResult()).orders, [
    { lines: [{ itemId: 'apple', qty: 1 }], template: 'want', wrongTaps: 2, firstTry: false },
  ]);
});

test('每单 firstTry 统计：首单有错为 false，次单无错为 true', () => {
  const { game, fake } = freshGame();
  game.startSession();
  fake.advance(INTRO_MS);

  game.tapItem('banana');
  game.tapItem('apple');
  game.tapCheckout();
  fake.advance(ADVANCE_MS);

  assert.strictEqual(game.state, 'order_intro');
  fake.advance(INTRO_MS);
  const line = snapshotOf(game).order.lines[0];
  for (let i = 0; i < line.qty; i++) assert.strictEqual(game.tapItem(line.itemId), true);
  assert.strictEqual(game.tapCheckout(), true);

  const results = clone(game.getResult()).orders;
  assert.strictEqual(results.length, 2);
  assert.strictEqual(results[0].firstTry, false);
  assert.strictEqual(results[0].wrongTaps, 1);
  assert.strictEqual(results[1].firstTry, true);
  assert.strictEqual(results[1].wrongTaps, 0);
});

test('坑位满后再点货架：忽略并给出轻抖动线索', () => {
  const { game, fake, speaker } = freshGame();
  game.startSession();
  fake.advance(INTRO_MS);
  assert.strictEqual(game.tapItem('apple'), true);
  assert.strictEqual(game.state, 'ready');

  const spokenBefore = speaker.spoken.length;
  assert.strictEqual(game.tapItem('tomato'), false);
  assert.strictEqual(game.state, 'ready');
  const snap = snapshotOf(game);
  assert.strictEqual(snap.filled, 1);
  assert.strictEqual(snap.wrongTaps, 0);
  assert.strictEqual(snap.cue.kind, 'full');
  assert.strictEqual(snap.cue.itemId, 'tomato');
  assert.strictEqual(speaker.spoken.length, spokenBefore);
});

test('点顾客气泡重播当前订单句；空闲/结账时不可重播', () => {
  const { game, fake, speaker } = freshGame();
  assert.strictEqual(game.replayOrder(), false);

  game.startSession();
  const text = snapshotOf(game).orderText;
  speaker.spoken.length = 0;

  assert.strictEqual(game.replayOrder(), true);
  assert.deepStrictEqual(speaker.spoken, [text]);
  assert.strictEqual(snapshotOf(game).cue.kind, 'replay');

  fake.advance(INTRO_MS);
  speaker.spoken.length = 0;
  assert.strictEqual(game.replayOrder(), true);
  assert.deepStrictEqual(speaker.spoken, [text]);
  assert.strictEqual(snapshotOf(game).cue.kind, 'replay');

  game.tapItem('apple');
  game.tapCheckout();
  assert.strictEqual(game.replayOrder(), false);
});

test('定时器推进与动作会通知 onChange（UI 重渲染）', () => {
  let calls = 0;
  const { game, fake } = freshGame({ onChange: () => { calls += 1; } });
  game.startSession();
  calls = 0;

  fake.advance(INTRO_MS);
  assert.strictEqual(game.state, 'picking');
  assert.ok(calls >= 1, 'intro 定时器触发后应通知 UI 重渲染');

  game.tapItem('apple');
  game.tapCheckout();
  calls = 0;
  fake.advance(ADVANCE_MS);
  assert.strictEqual(game.state, 'order_intro');
  assert.ok(calls >= 1, '推进定时器触发后应通知 UI 重渲染');
});

test('同一商品需放满 N 个坑位才进入 READY', () => {
  const seq = [0.1, 0.5, 0.1]; // 商品 apple、数量 3、句型 want
  let i = 0;
  const { game, fake } = freshGame({ rng: () => seq[i++ % seq.length] });
  game.startSession();
  fake.advance(INTRO_MS);

  let snap = snapshotOf(game);
  assert.strictEqual(snap.orderText, 'I want three apples, please.');
  assert.strictEqual(snap.slots, 3);

  assert.strictEqual(game.tapItem('apple'), true);
  assert.strictEqual(game.state, 'picking');
  assert.strictEqual(snapshotOf(game).filled, 1);
  assert.strictEqual(game.tapItem('apple'), true);
  assert.strictEqual(game.state, 'picking');
  assert.strictEqual(game.tapItem('apple'), true);
  assert.strictEqual(game.state, 'ready');
  snap = snapshotOf(game);
  assert.strictEqual(snap.filled, 3);
});

test('一局 5 单走完进入完成态', () => {
  const { game, fake } = freshGame();
  game.startSession();

  let completed = 0;
  while (game.state !== 'complete') {
    playCurrentOrder(game, fake);
    completed += 1;
    fake.advance(ADVANCE_MS);
  }

  assert.strictEqual(completed, 5);
  assert.strictEqual(game.state, 'complete');
  const snap = snapshotOf(game);
  assert.strictEqual(snap.order, null);
  assert.strictEqual(snap.orderText, '');
  assert.strictEqual(snap.cue, null);
  assert.strictEqual(clone(game.getResult()).orders.length, 5);
  assert.strictEqual(game.nextOrder(), false);
  assert.strictEqual(game.tapItem('apple'), false);
  assert.strictEqual(game.startSession(), false);
});

test('完成态可重玩：生成新一局并清空上一局结果', () => {
  const { game, fake, speaker } = freshGame();
  game.startSession();
  while (game.state !== 'complete') {
    playCurrentOrder(game, fake);
    fake.advance(ADVANCE_MS);
  }
  assert.strictEqual(game.state, 'complete');
  const preloadsBefore = speaker.preloaded.length;

  assert.strictEqual(game.playAgain(), true);
  assert.strictEqual(game.state, 'order_intro');
  assert.strictEqual(snapshotOf(game).filled, 0);
  assert.strictEqual(clone(game.getResult()).ordersCompleted, 0);
  assert.strictEqual(speaker.preloaded.length, preloadsBefore + 1);
  assert.strictEqual(game.playAgain(), false);
});

test('backToStart：非 IDLE 状态可回开始画面', () => {
  const { game, fake } = freshGame();
  assert.strictEqual(game.backToStart(), false);
  game.startSession();
  fake.advance(INTRO_MS);
  assert.strictEqual(game.backToStart(), true);
  assert.strictEqual(game.state, 'idle');
  assert.strictEqual(game.backToStart(), false);
});

test('items 候选池约束整局订单与 Result.itemsPool', () => {
  const { game, fake } = freshGame({ itemIds: ['banana', 'fish'] });
  game.startSession();
  const seen = [];
  while (game.state !== 'complete') {
    const line = playCurrentOrder(game, fake);
    seen.push(line.itemId);
    fake.advance(ADVANCE_MS);
  }
  assert.strictEqual(seen.length, 5);
  for (const id of seen) assert.ok(['banana', 'fish'].includes(id), id);
  const result = clone(game.getResult());
  assert.deepStrictEqual(result.itemsPool, ['banana', 'fish']);
  assert.strictEqual(result.ordersTotal, 5);
  assert.strictEqual(result.ordersCompleted, 5);
});

test('结算触发 onComplete 一次且 Result 统计正确', () => {
  let calls = 0;
  let completed = null;
  const { game, fake } = freshGame({
    onComplete: (result) => { calls += 1; completed = clone(result); },
  });
  game.startSession();
  fake.advance(INTRO_MS);

  // 首单先点错再点对：wrongTaps=1, firstTry=false
  assert.strictEqual(game.tapItem('banana'), false);
  assert.strictEqual(game.tapItem('apple'), true);
  assert.strictEqual(game.tapCheckout(), true);
  fake.advance(ADVANCE_MS);

  while (game.state !== 'complete') {
    playCurrentOrder(game, fake);
    fake.advance(ADVANCE_MS);
  }

  assert.strictEqual(calls, 1);
  assert.deepStrictEqual(completed, {
    schema: 'market-game/result@1',
    game: 'market-game',
    itemsPool: ['apple', 'banana', 'tomato', 'potato', 'cherry', 'strawberry', 'fish', 'loaf'],
    ordersTotal: 5,
    ordersCompleted: 5,
    perfectOrders: 4,
    orders: [
      { lines: [{ itemId: 'apple', qty: 1 }], template: 'want', wrongTaps: 1, firstTry: false },
      { lines: [{ itemId: 'banana', qty: 1 }], template: 'want', wrongTaps: 0, firstTry: true },
      { lines: [{ itemId: 'apple', qty: 1 }], template: 'want', wrongTaps: 0, firstTry: true },
      { lines: [{ itemId: 'banana', qty: 1 }], template: 'want', wrongTaps: 0, firstTry: true },
      { lines: [{ itemId: 'apple', qty: 1 }], template: 'want', wrongTaps: 0, firstTry: true },
    ],
    finishedAt: 1766476800000,
  });
});

test('托管定时器与代际守卫：回首页后过期开场回调作废', () => {
  const { game, fake, speaker } = freshGame();
  game.startSession();
  const introTimer = fake.captured[fake.captured.length - 1];

  assert.strictEqual(game.setState('idle'), true);
  assert.strictEqual(game.state, 'idle');
  assert.ok(speaker.stops >= 1);
  assert.strictEqual(fake.active.size, 0);

  introTimer.fn();
  assert.strictEqual(game.state, 'idle');
});

test('结账后回首页：推进定时器清空、迟到回调不跳单', () => {
  const { game, fake, speaker } = freshGame();
  game.startSession();
  fake.advance(INTRO_MS);
  game.tapItem('apple');
  game.tapCheckout();
  const advanceTimer = fake.captured[fake.captured.length - 1];

  assert.strictEqual(game.setState('idle'), true);
  assert.strictEqual(game.state, 'idle');
  assert.ok(speaker.stops >= 1);
  assert.strictEqual(fake.active.size, 0);

  advanceTimer.fn();
  assert.strictEqual(game.state, 'idle');
});

test('手动 nextOrder 取消推进定时器，迟到回调不跳单', () => {
  const { game, fake } = freshGame();
  game.startSession();
  fake.advance(INTRO_MS);
  game.tapItem('apple');
  game.tapCheckout();
  const stale = fake.captured[fake.captured.length - 1];

  assert.strictEqual(game.nextOrder(), true);
  assert.strictEqual(game.state, 'order_intro');
  stale.fn();
  assert.strictEqual(game.state, 'order_intro');
  assert.strictEqual(snapshotOf(game).orderText, 'I want one banana, please.');
});

test('destroy：清定时器、停语音、回 IDLE，过期回调无效', () => {
  const { game, fake, speaker } = freshGame();
  game.startSession();
  const introTimer = fake.captured[fake.captured.length - 1];

  game.destroy();
  assert.strictEqual(game.state, 'idle');
  assert.strictEqual(fake.active.size, 0);
  assert.ok(speaker.stops >= 1);

  introTimer.fn();
  assert.strictEqual(game.state, 'idle');
});

test('非法转换与过渡期/错误阶段点击被忽略', () => {
  const { game, fake } = freshGame();
  assert.strictEqual(game.setState('ready'), false);
  assert.strictEqual(game.tapCheckout(), false);
  assert.strictEqual(game.nextOrder(), false);

  game.startSession();
  assert.strictEqual(game.tapItem('apple'), false);
  assert.strictEqual(game.tapCheckout(), false);
  assert.strictEqual(game.nextOrder(), false);

  fake.advance(INTRO_MS);
  assert.strictEqual(game.tapCheckout(), false);
  assert.strictEqual(game.state, 'picking');

  game.tapItem('apple');
  assert.strictEqual(game.tapCheckout(), true);
  assert.strictEqual(game.tapItem('apple'), false);
  assert.strictEqual(game.tapCheckout(), false);
  assert.strictEqual(game.state, 'checkout');
});
