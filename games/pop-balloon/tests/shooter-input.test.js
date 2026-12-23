// 泡泡枪触屏输入单测：正则取 main.js 的 bindShooterInput 注入假事件，验证点按开火/多指/锁定
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'main.js'), 'utf8');
const fnSrc = src.match(/function bindShooterInput[\s\S]*?\n\}\n/)[0];

function setup(opts) {
  const o = opts || {};
  const listeners = {};
  const canvas = { addEventListener: (t, f) => { listeners[t] = f; } };
  const fires = [];
  const game = {
    playMode: o.playMode || 'shooter',
    locked: !!o.locked,
    canShooterFire() { return !this.locked; },
    requestFire(x, y) { fires.push({ x, y }); },
  };
  const document = { getElementById: () => canvas };
  const bind = new Function('document', 'game', `${fnSrc}; bindShooterInput(game);`);
  bind(document, game);
  const ev = (touches, changed) => ({
    preventDefault() {},
    touches,
    changedTouches: changed || touches,
  });
  return { listeners, game, ev, fires };
}

test('单指点按一次触发一次开火；抬手后再点是下一次', () => {
  const { listeners, ev, fires } = setup();
  listeners.touchstart(ev([{ identifier: 1, clientX: 100, clientY: 300 }]));
  assert.deepStrictEqual(fires, [{ x: 100, y: 300 }]);
  listeners.touchend(ev([], [{ identifier: 1 }]));
  listeners.touchstart(ev([{ identifier: 2, clientX: 200, clientY: 400 }]));
  assert.deepStrictEqual(fires, [{ x: 100, y: 300 }, { x: 200, y: 400 }]);
});

test('第二根手指被忽略：按下不触发，抬起不影响第一指', () => {
  const { listeners, ev, fires } = setup();
  listeners.touchstart(ev([
    { identifier: 1, clientX: 100, clientY: 300 },
    { identifier: 2, clientX: 250, clientY: 500 },
  ], [{ identifier: 1, clientX: 100, clientY: 300 }]));
  assert.deepStrictEqual(fires, [{ x: 100, y: 300 }]);
  // 第二指落下（changedTouches 是第二指）忽略
  listeners.touchstart(ev([
    { identifier: 1, clientX: 100, clientY: 300 },
    { identifier: 2, clientX: 250, clientY: 500 },
  ], [{ identifier: 2, clientX: 250, clientY: 500 }]));
  assert.strictEqual(fires.length, 1);
  // 第二指抬起不影响第一指；第一指还按着时再点也不触发
  listeners.touchend(ev([{ identifier: 1, clientX: 100, clientY: 300 }], [{ identifier: 2 }]));
  listeners.touchstart(ev([{ identifier: 3, clientX: 50, clientY: 50 }], [{ identifier: 3, clientX: 50, clientY: 50 }]));
  assert.strictEqual(fires.length, 1);
  // 第一指抬起后恢复
  listeners.touchend(ev([], [{ identifier: 1 }]));
  listeners.touchstart(ev([{ identifier: 4, clientX: 60, clientY: 60 }]));
  assert.strictEqual(fires.length, 2);
});

test('锁定期不触发开火；经典模式不触发开火', () => {
  const locked = setup({ locked: true });
  locked.listeners.touchstart(locked.ev([{ identifier: 1, clientX: 100, clientY: 300 }]));
  assert.strictEqual(locked.fires.length, 0);

  const classic = setup({ playMode: 'classic' });
  classic.listeners.touchstart(classic.ev([{ identifier: 1, clientX: 100, clientY: 300 }]));
  assert.strictEqual(classic.fires.length, 0);
});
