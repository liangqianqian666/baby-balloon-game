// shooter.js — 泡泡枪模式纯逻辑（不依赖 DOM/Canvas，供单测）

const Shooter = {
  // 炮口指向目标的弧度角（0 = 正右，-π/2 = 正上）
  aimAngle(from, to) {
    return Math.atan2(to.y - from.y, to.x - from.x);
  },

  // 两个角度间的最短差值（结果落在 [-π, π]）
  angleDiff(from, to) {
    let d = to - from;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  },

  // 平滑转向：朝目标方向转过去当前差值的 factor 比例
  turnToward(current, target, factor) {
    return current + this.angleDiff(current, target) * factor;
  },

  // 单发锁定：shot 为空才允许开火（瞄准、飞行期间都是同一发，拒绝新点击）
  canFire(shot) {
    return !shot;
  },

  // 新建一发：phase = aiming（先转向目标，再发射），balloon 可为 null（点空白）
  newShot(opts) {
    return {
      phase: 'aiming',
      angle: opts.angle,
      aimFrames: 0,
      frame: 0,
      dest: { x: opts.dest.x, y: opts.dest.y },
      balloon: opts.balloon || null,
      flightFrames: opts.flightFrames,
      bubbleRadius: opts.bubbleRadius,
      wobbleAmp: opts.wobbleAmp,
      wobbleSpeed: opts.wobbleSpeed,
      trailCount: opts.trailCount,
      trailGap: opts.trailGap,
    };
  },

  // 推进单发一帧：瞄准（平滑转向，对准或超时即发射）→ 飞行（落点跟随，飞满帧数落地）
  // ctx: { aimAngle, dest:{x,y}, muzzle:{x,y}, turnFactor, aimTolerance, maxAimFrames }
  // 返回 { shot, launched, landed }；landed 时 shot 为 null（已解锁），带 { x, y, balloon }
  step(shot, ctx) {
    if (!shot) return { shot: null, launched: false, landed: null };

    if (shot.phase === 'aiming') {
      const diff = this.angleDiff(shot.angle, ctx.aimAngle);
      const next = Object.assign({}, shot, {
        angle: shot.angle + diff * ctx.turnFactor,
        aimFrames: shot.aimFrames + 1,
      });
      const aligned = Math.abs(diff) < ctx.aimTolerance || next.aimFrames >= ctx.maxAimFrames;
      if (!aligned) return { shot: next, launched: false, landed: null };
      next.phase = 'flying';
      next.frame = 0;
      next.x0 = ctx.muzzle.x;
      next.y0 = ctx.muzzle.y;
      next.x1 = ctx.dest.x;
      next.y1 = ctx.dest.y;
      return { shot: next, launched: true, landed: null };
    }

    // 飞行：落点每帧跟随（气球在轻轻晃动）
    const next = Object.assign({}, shot, {
      x1: ctx.dest.x,
      y1: ctx.dest.y,
      frame: shot.frame + 1,
    });
    if (next.frame >= next.flightFrames) {
      return { shot: null, launched: false, landed: { x: next.x1, y: next.y1, balloon: shot.balloon } };
    }
    return { shot: next, launched: false, landed: null };
  },

  // 飞行中的泡泡位置（含左右摆动；摆动在起落点归零、中段最大）
  flightPoint(shot) {
    if (!shot || shot.phase !== 'flying') return null;
    const t = Math.min(1, shot.frame / shot.flightFrames);
    const dx = shot.x1 - shot.x0;
    const dy = shot.y1 - shot.y0;
    const len = Math.hypot(dx, dy) || 1;
    const wob = Math.sin(shot.frame * shot.wobbleSpeed) * shot.wobbleAmp * Math.sin(t * Math.PI);
    return {
      t,
      x: shot.x0 + dx * t + (-dy / len) * wob,
      y: shot.y0 + dy * t + (dx / len) * wob,
      r: shot.bubbleRadius * (0.7 + 0.3 * Math.sin(t * Math.PI)),
    };
  },

  // 拖尾小泡泡：沿弹道落后于主泡泡的第 i 个位置
  trailPoint(shot, i) {
    const t = Math.max(0, Math.min(1, shot.frame / shot.flightFrames) - i * shot.trailGap);
    return {
      x: shot.x0 + (shot.x1 - shot.x0) * t,
      y: shot.y0 + (shot.y1 - shot.y0) * t,
      r: shot.bubbleRadius * 0.7 - i * 4,
      alpha: 0.45,
    };
  },

  // 点选气球：宽容半径（radius × factor）内离点击点最近的存活气球
  pickBalloon(balloons, x, y, factor) {
    let hit = null;
    let best = Infinity;
    for (const b of balloons) {
      if (b.popping) continue;
      if (b.immunity > 0) continue;
      if (b.fadeIn !== undefined && b.fadeIn < 0.8) continue;
      const d = Math.hypot(x - b.x, y - b.y);
      if (d < b.radius * factor && d < best) {
        best = d;
        hit = b;
      }
    }
    return hit;
  },

  // 三路分类：命中目标 / 打错气球 / 打空
  classify(balloon, targetId) {
    if (!balloon) return 'empty';
    return balloon.item && balloon.item.id === targetId ? 'correct' : 'wrong';
  },
};
