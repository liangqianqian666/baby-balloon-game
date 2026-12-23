// 泡泡枪纯逻辑单测：不依赖 DOM/Canvas，直接加载 js/shooter.js 断言外部行为
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'shooter.js'), 'utf8');
const Shooter = new Function(src + '\nreturn Shooter;')();

test('瞄准角：从炮口指向目标（正上方 = -π/2、正右 = 0）', () => {
  assert.ok(Math.abs(Shooter.aimAngle({ x: 100, y: 700 }, { x: 100, y: 200 }) + Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(Shooter.aimAngle({ x: 100, y: 700 }, { x: 300, y: 700 })) < 1e-9);
});

test('炮口平滑转向目标：每帧按比例靠近，跨 ±π 不走远路', () => {
  const target = Shooter.aimAngle({ x: 100, y: 700 }, { x: 300, y: 400 });
  const cur = -Math.PI / 2;
  const next = Shooter.turnToward(cur, target, 0.3);
  assert.ok(Math.abs(Shooter.angleDiff(next, target)) < Math.abs(Shooter.angleDiff(cur, target)));
  // 2.5 rad → -3.0 rad：最短差应绕 +π 走 +0.783 rad（而不是 -5.5）
  assert.ok(Math.abs(Shooter.angleDiff(2.5, -3.0) - 0.783) < 0.01);
});

test('单发锁定：未开火可点；瞄准与飞行期间拒绝新点击，落地后解锁', () => {
  const dest = { x: 100, y: 200 };
  const balloon = { item: { id: 'apple' } };
  const muzzle = { x: 200, y: 700 };
  let shot = Shooter.newShot({
    angle: -Math.PI / 2, dest, balloon,
    flightFrames: 4, bubbleRadius: 26, wobbleAmp: 14, wobbleSpeed: 0.4, trailCount: 3, trailGap: 0.08,
  });
  assert.strictEqual(Shooter.canFire(null), true);
  assert.strictEqual(Shooter.canFire(shot), false);

  const ctx = {
    aimAngle: Shooter.aimAngle(muzzle, dest), dest, muzzle,
    turnFactor: 0.3, aimTolerance: 0.05, maxAimFrames: 10,
  };

  // 初次推进：还在转向（目标在左下方，角度差远大于容差）
  let res = Shooter.step(shot, ctx);
  assert.strictEqual(res.launched, false);
  assert.strictEqual(res.landed, null);
  assert.strictEqual(Shooter.canFire(res.shot), false);
  shot = res.shot;

  // 继续推进直到发射
  let launched = false;
  for (let i = 0; i < 10 && !launched; i++) {
    res = Shooter.step(shot, ctx);
    shot = res.shot;
    launched = res.launched;
    assert.strictEqual(res.landed, null);
  }
  assert.strictEqual(launched, true);
  assert.strictEqual(shot.phase, 'flying');
  assert.strictEqual(Shooter.canFire(shot), false);

  // 飞满 flightFrames 帧落地：带回落点与气球，返回的 shot 为空即解锁
  let landed = null;
  for (let i = 0; i < 4 && !landed; i++) {
    res = Shooter.step(shot, ctx);
    shot = res.shot;
    landed = res.landed;
  }
  assert.deepStrictEqual(landed, { x: 100, y: 200, balloon });
  assert.strictEqual(shot, null);
  assert.strictEqual(Shooter.canFire(shot), true);
});

test('瞄准兜底：目标一直对不准也按 maxAimFrames 强制发射', () => {
  const dest = { x: 0, y: 0 };
  const muzzle = { x: 100, y: 100 };
  let shot = Shooter.newShot({
    angle: Math.PI / 2, dest, balloon: null,
    flightFrames: 3, bubbleRadius: 26, wobbleAmp: 0, wobbleSpeed: 0, trailCount: 0, trailGap: 0,
  });
  const ctx = { aimAngle: 0, dest, muzzle, turnFactor: 0, aimTolerance: 0.05, maxAimFrames: 3 };
  let launched = false;
  for (let i = 0; i < 3 && !launched; i++) {
    const res = Shooter.step(shot, ctx);
    shot = res.shot;
    launched = res.launched;
  }
  assert.strictEqual(launched, true);
  assert.strictEqual(shot.phase, 'flying');
});

test('飞行位置：起于炮口、落于目标；中段向侧向摆动并在命中时归位', () => {
  const shot = {
    phase: 'flying', x0: 0, y0: 100, x1: 200, y1: 100,
    frame: 0, flightFrames: 4, wobbleAmp: 14, wobbleSpeed: 0.4, bubbleRadius: 26,
  };
  let p = Shooter.flightPoint(shot);
  assert.deepStrictEqual({ x: p.x, y: p.y }, { x: 0, y: 100 });
  // 中段（t=0.5）：x 走到中点，y 在垂直于弹道方向摆出去
  p = Shooter.flightPoint(Object.assign({}, shot, { frame: 2 }));
  assert.ok(Math.abs(p.x - 100) < 1e-9);
  assert.ok(Math.abs(p.y - 100) > 5);
  // 落地帧（t=1）：回到目标点，摆动归零
  p = Shooter.flightPoint(Object.assign({}, shot, { frame: 4 }));
  assert.ok(Math.abs(p.x - 200) < 1e-9 && Math.abs(p.y - 100) < 1e-9);
});

test('点选气球：宽容半径内取最近的一个；爆裂、保护期、淡入中的不算', () => {
  const balloons = [
    { id: 'a', x: 100, y: 100, radius: 50, popping: false, immunity: 0, fadeIn: 1 },
    { id: 'b', x: 160, y: 100, radius: 50, popping: false, immunity: 0, fadeIn: 1 },
    { id: 'c', x: 100, y: 400, radius: 50, popping: true, immunity: 0, fadeIn: 1 },
    { id: 'd', x: 100, y: 500, radius: 50, popping: false, immunity: 30, fadeIn: 1 },
    { id: 'e', x: 100, y: 600, radius: 50, popping: false, immunity: 0, fadeIn: 0.3 },
  ];
  // 点在 a 中心稍偏右：应选中离得最近的 a
  assert.strictEqual(Shooter.pickBalloon(balloons, 100, 100, 1.6).id, 'a');
  // 点在 b 的位置：选 b
  assert.strictEqual(Shooter.pickBalloon(balloons, 160, 100, 1.6).id, 'b');
  // 点在空白：返回 null
  assert.strictEqual(Shooter.pickBalloon(balloons, 300, 300, 1.6), null);
  // 点在爆裂/保护期/淡入中气球上：都当空白
  assert.strictEqual(Shooter.pickBalloon(balloons, 100, 400, 1.6), null);
  assert.strictEqual(Shooter.pickBalloon(balloons, 100, 500, 1.6), null);
  assert.strictEqual(Shooter.pickBalloon(balloons, 100, 600, 1.6), null);
});

test('三路分类：目标是 correct、错球是 wrong、空白是 empty', () => {
  const target = { item: { id: 'apple' } };
  const other = { item: { id: 'banana' } };
  assert.strictEqual(Shooter.classify(target, 'apple'), 'correct');
  assert.strictEqual(Shooter.classify(other, 'apple'), 'wrong');
  assert.strictEqual(Shooter.classify(null, 'apple'), 'empty');
});

test('拖尾小泡泡：刚发射时不显示，飞行中落后于主泡泡并跟随摆动弹道', () => {
  const shot = {
    phase: 'flying', x0: 0, y0: 100, x1: 200, y1: 100,
    frame: 0, flightFrames: 10, wobbleAmp: 14, wobbleSpeed: 0.4, bubbleRadius: 26,
    trailCount: 3, trailGap: 0.08,
  };
  assert.strictEqual(Shooter.trailPoint(shot, 1).r, 0);
  const mid = Object.assign({}, shot, { frame: 8 });
  const main = Shooter.flightPoint(mid);
  const trail = Shooter.trailPoint(mid, 1);
  assert.ok(trail.r > 0 && trail.r < main.r);
  assert.ok(trail.x < main.x);
  assert.ok(Math.abs(trail.y - 100) > 1);
});

test('发射起点在炮口：距转轴约炮管长度，方向对准目标', () => {
  const dest = { x: 100, y: 200 };
  const muzzle = { x: 200, y: 700 };
  let shot = Shooter.newShot({
    angle: -Math.PI / 2, dest, balloon: null,
    flightFrames: 3, bubbleRadius: 26, wobbleAmp: 0, wobbleSpeed: 0, trailCount: 0, trailGap: 0,
    muzzleLength: 50,
  });
  const ctx = { aimAngle: Shooter.aimAngle(muzzle, dest), dest, muzzle, turnFactor: 0.5, aimTolerance: 0.05, maxAimFrames: 10 };
  let res = null;
  for (let i = 0; i < 10; i++) {
    res = Shooter.step(shot, ctx);
    shot = res.shot;
    if (res.launched) break;
  }
  assert.strictEqual(res.launched, true);
  assert.ok(Math.abs(Math.hypot(shot.x0 - muzzle.x, shot.y0 - muzzle.y) - 50) < 1e-9);
  assert.ok(Math.abs(Shooter.angleDiff(shot.angle, ctx.aimAngle)) < 0.05);
});
