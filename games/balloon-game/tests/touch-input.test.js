// 触屏输入单测：用纯 Node 模拟 TouchEvent，防止再犯坐标字段取错（clientX vs x）这类错误
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'main.js'), 'utf8');
const fnSrc = src.match(/function bindTouchInput[\s\S]*?\n\}\n/)[0];

function setup() {
  const listeners = {};
  const canvas = { addEventListener: (t, f) => { listeners[t] = f; } };
  let released = 0;
  const game = {
    handCursor: { leftHand: {}, rightHand: {} },
    onTouchRelease() { released++; },
  };
  const document = { getElementById: () => canvas };
  // 与 main.js 同作用域执行，注入 document/game
  const bind = new Function('document', 'game', `${fnSrc}; bindTouchInput(game);`);
  bind(document, game);
  const ev = (touches, changed) => ({
    preventDefault() {},
    touches,
    changedTouches: changed || touches,
  });
  return { listeners, game, ev, released: () => released };
}

test('单指按下/移动/抬起：坐标与可见性正确', () => {
  const { listeners, game, ev, released } = setup();
  listeners.touchstart(ev([{ identifier: 7, clientX: 100, clientY: 200 }]));
  assert.deepStrictEqual(game.handCursor.leftHand, { x: 100, y: 200, visible: true });
  listeners.touchmove(ev([{ identifier: 7, clientX: 120, clientY: 210 }]));
  assert.deepStrictEqual(game.handCursor.leftHand, { x: 120, y: 210, visible: true });
  listeners.touchend(ev([], [{ identifier: 7 }]));
  assert.strictEqual(game.handCursor.leftHand.visible, false);
  assert.strictEqual(released(), 1);
});

test('第二根手指被忽略，只跟随第一根手指', () => {
  const { listeners, game, ev } = setup();
  listeners.touchstart(ev([{ identifier: 1, clientX: 10, clientY: 20 }]));
  listeners.touchstart(ev([
    { identifier: 1, clientX: 10, clientY: 20 },
    { identifier: 2, clientX: 300, clientY: 400 },
  ]));
  assert.strictEqual(game.handCursor.leftHand.x, 10);
  assert.strictEqual(game.handCursor.leftHand.y, 20);
  // 抬起第二根手指不影响光标与 onTouchRelease
  listeners.touchend(ev([{ identifier: 1, clientX: 10, clientY: 20 }], [{ identifier: 2 }]));
  assert.strictEqual(game.handCursor.leftHand.visible, true);
});
