// render.js — 渲染层：只读取游戏状态绘制，绝不修改状态。
// UI 垫片接管所有 DOM 显示，Game 不再直接操作 DOM。

const UI = {
  els: null,

  init() {
    this.els = {
      score: document.getElementById('score'),
      hint: document.getElementById('color-hint'),
      video: document.getElementById('pose-video'),
    };
  },

  setScore(n) { this.els.score.textContent = n; },

  showTarget(item) {
    const hint = this.els.hint;
    hint.textContent = item.label;
    hint.style.color = item.color;
    hint.style.display = 'block';
  },

  // 答对后、新目标选出前的占位
  showStar() {
    this.els.hint.innerHTML = '<img class="hint-icon" src="assets/icons/ui/star.svg" alt="">';
    this.els.hint.style.color = '#e2873a';
  },

  showComplete() {
    this.els.hint.innerHTML = '<img class="hint-icon" src="assets/icons/ui/star.svg" alt=""> Great!';
    this.els.hint.style.color = '#e2873a';
  },

  setHintHTML(html) { this.els.hint.innerHTML = html; },
};

// Canvas 特效用品牌五角星/箭头，替代 emoji 文本
function traceStarPath(ctx, cx, cy, outerR, innerR, rotation) {
  const rot = rotation === undefined ? -Math.PI / 2 : rotation;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = rot + (Math.PI / 5) * i;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawBrandStar(ctx, cx, cy, outerR, fill) {
  traceStarPath(ctx, cx, cy, outerR, outerR * 0.45, -Math.PI / 2);
  ctx.fillStyle = fill || '#fbe08a';
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, outerR * 0.16);
  ctx.strokeStyle = '#133a73';
  ctx.stroke();
}

function drawBrandArrowDown(ctx, cx, cy, size) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(-0.22 * size, -0.95 * size);
  ctx.lineTo(0.22 * size, -0.95 * size);
  ctx.lineTo(0.22 * size, -0.45 * size);
  ctx.lineTo(0.6 * size, -0.45 * size);
  ctx.lineTo(0, 0.3 * size);
  ctx.lineTo(-0.6 * size, -0.45 * size);
  ctx.lineTo(-0.22 * size, -0.45 * size);
  ctx.closePath();
  ctx.fillStyle = '#f5a65b';
  ctx.strokeStyle = '#133a73';
  ctx.lineWidth = Math.max(3, size * 0.12);
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

class Renderer {
  constructor(game) {
    this.game = game; // 只读引用：渲染所需的全部状态都在 game 上
  }

  draw() {
    const g = this.game;
    const ctx = g.ctx;
    const w = g.canvas.width;
    const h = g.canvas.height;
    ctx.clearRect(0, 0, w, h);

    this._drawBackground(ctx, w, h);

    // 星星瓶子
    this._drawStarJar(ctx);

    // 气球（支持淡入 + 提示闪烁）
    g.balloons.forEach(b => {
      if (b.fadeIn !== undefined && b.fadeIn < 1 && !b.popping) {
        ctx.globalAlpha = b.fadeIn;
      }
      b.draw(ctx, g.time);
      ctx.globalAlpha = 1;

      // 提示高亮：正确气球闪烁光圈
      if (g.hintLevel >= 1 && g.targetItem && b.item.id === g.targetItem.id && !b.popping) {
        ctx.save();
        const pulse = Math.sin(g.time * 0.1) * 0.3 + 0.5;
        ctx.globalAlpha = pulse;
        ctx.strokeStyle = '#f5a65b';
        ctx.lineWidth = g.hintLevel >= 2 ? 8 : 4;
        ctx.shadowColor = '#e2873a';
        ctx.shadowBlur = g.hintLevel >= 2 ? 25 : 12;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius * 1.3, 0, Math.PI * 2);
        ctx.stroke();

        // 强提示：画品牌箭头指向（上下轻跳）
        if (g.hintLevel >= 2) {
          ctx.globalAlpha = pulse;
          const bob = Math.sin(g.time * 0.2) * 5;
          drawBrandArrowDown(ctx, b.x, b.y - b.radius * 1.5 + bob, 46);
        }
        ctx.restore();
      }
    });

    // 撒花
    g.confetti.forEach(c => {
      ctx.save();
      ctx.globalAlpha = c.life;
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rotation);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.size / 2, -c.size / 2, c.size, c.size * 0.6);
      ctx.restore();
    });

    // 正向刺激特效
    this._drawEffects(ctx);

    // 泡泡枪：飞行中的大泡泡 + 拖尾，然后画炮台
    if (g.playMode === 'shooter') {
      this._drawShooterShot(ctx);
      this._drawShooterTurret(ctx);
    }

    // 手部高亮光标
    g.handCursor.draw(ctx);
  }

  // === 泡泡枪：飞行大泡泡 + 拖尾小泡泡 ===

  _drawBubble(ctx, x, y, r, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(255,253,248,0.55)';
    ctx.strokeStyle = '#a7c8f2';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245,166,91,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.72, 0.6, 2.2);
    ctx.stroke();
    ctx.restore();
  }

  _drawShooterShot(ctx) {
    const shot = this.game.shot;
    if (!shot || shot.phase !== 'flying') return;
    for (let i = 1; i <= shot.trailCount; i++) {
      const tp = Shooter.trailPoint(shot, i);
      if (tp.r <= 0) continue;
      this._drawBubble(ctx, tp.x, tp.y, tp.r, tp.alpha);
    }
    const p = Shooter.flightPoint(shot);
    if (p) this._drawBubble(ctx, p.x, p.y, p.r, 0.95);
  }

  // === 泡泡枪炮台：圆顶带轮简易绘制（品牌描边扁平画风） ===

  _drawShooterTurret(ctx) {
    const g = this.game;
    const m = g.turretPos();
    const t = g.turret;
    ctx.save();
    ctx.translate(m.x, m.y);

    // 两个小轮子（浅色轮面 + 深蓝描边，深色山丘背景上也看得清）
    ctx.fillStyle = '#fffdf8';
    ctx.strokeStyle = '#133a73';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(-46, 46, 20, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(46, 46, 20, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fbe08a';
    ctx.beginPath(); ctx.arc(-46, 46, 7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(46, 46, 7, 0, Math.PI * 2); ctx.fill();

    // 圆顶炮身
    ctx.fillStyle = '#f5a65b';
    ctx.strokeStyle = '#133a73';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 58, Math.PI, 0);
    ctx.lineTo(58, 44);
    ctx.lineTo(-58, 44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 泡泡窗
    ctx.fillStyle = '#a7c8f2';
    ctx.beginPath(); ctx.arc(0, 4, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.arc(-7, -3, 6, 0, Math.PI * 2); ctx.fill();

    // 炮口短管（跟随目标角度旋转，开火时后坐）
    ctx.rotate(t.angle);
    ctx.translate(t.recoil * -10, 0);
    ctx.fillStyle = '#a7c8f2';
    ctx.strokeStyle = '#133a73';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, -18);
    ctx.lineTo(52, -14);
    ctx.lineTo(52, 14);
    ctx.lineTo(-6, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fbe08a';
    ctx.beginPath(); ctx.arc(56, 0, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // 开火闪光
    if (t.flash > 0.05) {
      ctx.globalAlpha = t.flash;
      ctx.fillStyle = '#fff3c9';
      ctx.beginPath(); ctx.arc(66, 0, 14 + (1 - t.flash) * 16, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // === 背景渲染：有摄像头就全屏镜像，无摄像头（移动端/权限拒绝）降级童趣背景 ===

  _drawBackground(ctx, w, h) {
    const video = UI.els.video;
    if (video.readyState >= 2) {
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, w, h);
      ctx.restore();
    } else {
      this._drawCartoonScene(ctx, w, h);
    }
  }

  // CCmama 夜空场景：深蓝渐变天幕（与首页同一套夜空色板）+ 星点 + 黄色月牙 + 描边纸云 / 深蓝山丘
  _drawCartoonScene(ctx, w, h) {
    const g = this.game;
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#1e4d8f');
    bg.addColorStop(0.45, '#133a73');
    bg.addColorStop(1, '#0f2f5e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 星点（固定伪随机位置 + 缓慢闪烁）
    ctx.save();
    ctx.fillStyle = '#fff3c9';
    for (let i = 0; i < 54; i++) {
      const sx = (i * 197.3 + 31) % w;
      const sy = (i * 131.7 + 17) % (h * 0.72);
      const tw = 0.35 + 0.35 * Math.sin(g.time * 0.03 + i * 1.7);
      ctx.globalAlpha = Math.max(0.15, tw);
      ctx.beginPath();
      ctx.arc(sx, sy, i % 5 === 0 ? 2.2 : 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 月牙（右上，咬痕用同一渐变填充以无缝贴合夜空）
    ctx.save();
    ctx.fillStyle = '#fbe08a';
    ctx.beginPath();
    ctx.arc(w - 140, h * 0.2, 54, 0, Math.PI * 2);
    ctx.fill();
    const cut = ctx.createLinearGradient(0, 0, 0, h);
    cut.addColorStop(0, '#1e4d8f');
    cut.addColorStop(0.45, '#133a73');
    cut.addColorStop(1, '#0f2f5e');
    ctx.fillStyle = cut;
    ctx.beginPath();
    ctx.arc(w - 140 - 24, h * 0.2 - 14, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 纸云（浅蓝描边）
    this._drawCloud(ctx, ((g.time * 0.12) % (w + 260)) - 130, h * 0.14, 64, '#a7c8f2');
    this._drawCloud(ctx, ((g.time * 0.08 + w * 0.5) % (w + 260)) - 130, h * 0.24, 46, '#a7c8f2');

    // 远丘
    ctx.beginPath();
    ctx.moveTo(0, h * 0.86);
    for (let x = 0; x <= w; x += w / 8) {
      ctx.quadraticCurveTo(x + w / 16, h * 0.82 + Math.sin(x * 0.004 + g.time * 0.01) * 6, x + w / 8, h * 0.86);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = '#1b4685';
    ctx.fill();
    ctx.strokeStyle = 'rgba(167,200,242,.7)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // 近丘
    ctx.beginPath();
    ctx.moveTo(0, h * 0.94);
    for (let x = 0; x <= w; x += w / 6) {
      ctx.quadraticCurveTo(x + w / 12, h * 0.91 + Math.sin(x * 0.005 + 1 + g.time * 0.01) * 5, x + w / 6, h * 0.94);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = '#133a73';
    ctx.fill();
    ctx.strokeStyle = '#fbe08a';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  _drawCloud(ctx, x, y, size, outline) {
    const blobs = [
      [x, y, size * 0.5],
      [x + size * 0.4, y - size * 0.2, size * 0.4],
      [x + size * 0.8, y, size * 0.45],
      [x + size * 0.35, y + size * 0.15, size * 0.35],
    ];
    ctx.save();
    ctx.fillStyle = outline || '#133a73';
    blobs.forEach(([bx, by, br]) => { ctx.beginPath(); ctx.arc(bx, by, br + 2.5, 0, Math.PI * 2); ctx.fill(); });
    ctx.fillStyle = '#fffdf8';
    blobs.forEach(([bx, by, br]) => { ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill(); });
    ctx.restore();
  }

  // === 星星瓶子 ===

  _drawStarJar(ctx) {
    const g = this.game;
    const total = g.starsToWin;
    const filled = g.score;

    // 瓶子位置和尺寸（集中在 CONFIG.starJar）
    const jarX = CONFIG.starJar.x;
    const jarTopY = CONFIG.starJar.topY;
    const jarW = CONFIG.starJar.w;
    const jarH = CONFIG.starJar.h;
    const jarBottomY = jarTopY + jarH;
    const cornerR = CONFIG.starJar.cornerR;

    // 瓶口
    ctx.save();
    ctx.fillStyle = 'rgba(255,253,248,0.92)';
    ctx.strokeStyle = '#133a73';
    ctx.lineWidth = 2.5;

    // 瓶身（圆角矩形）
    const bx = jarX, by = jarTopY, bw = jarW, bh = jarH;
    ctx.beginPath();
    ctx.moveTo(bx + cornerR, by);
    ctx.lineTo(bx + bw - cornerR, by);
    ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + cornerR);
    ctx.lineTo(bx + bw, by + bh - cornerR);
    ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - cornerR, by + bh);
    ctx.lineTo(bx + cornerR, by + bh);
    ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - cornerR);
    ctx.lineTo(bx, by + cornerR);
    ctx.quadraticCurveTo(bx, by, bx + cornerR, by);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 星星网格：从下往上排列
    const cols = CONFIG.starJar.cols;
    const starSize = CONFIG.starJar.starSize;
    const padX = (jarW - cols * starSize) / (cols + 1);
    const padY = 4;
    const rows = Math.ceil(total / cols);

    for (let i = 0; i < total; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const sx = jarX + padX + col * (starSize + padX) + starSize / 2;
      // 从底部往上排
      const sy = jarBottomY - cornerR - padY - (row + 0.5) * (starSize + padY);

      const isLit = i < filled;
      const wobble = isLit ? Math.sin(g.time * 0.05 + i) * 1.5 : 0;
      const starR = starSize * 0.45;

      if (isLit) {
        // 金色星星 — 带发光
        ctx.save();
        ctx.shadowColor = '#f5a65b';
        ctx.shadowBlur = 8;
        drawBrandStar(ctx, sx, sy + wobble, starR, '#fbe08a');
        ctx.restore();
      } else {
        // 未点亮星星
        ctx.save();
        ctx.globalAlpha = 0.3;
        drawBrandStar(ctx, sx, sy, starR, '#a7c8f2');
        ctx.restore();
      }
    }

    // 瓶中气泡
    g.jarBubbles.forEach(b => {
      ctx.globalAlpha = b.life * 0.5;
      ctx.fillStyle = '#f5a65b';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // 进度数字
    ctx.font = 'bold 18px Arial Rounded MT Bold, Nunito, Arial';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2873a';
    ctx.shadowColor = 'rgba(19,58,115,0.35)';
    ctx.shadowBlur = 4;
    ctx.fillText(`${filled}/${total}`, jarX + jarW / 2, jarBottomY + 20);
    ctx.shadowBlur = 0;

    // 满瓶闪光
    if (filled >= total) {
      const glow = Math.sin(g.time * 0.1) * 0.2 + 0.3;
      ctx.globalAlpha = glow;
      ctx.strokeStyle = '#f5a65b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(bx + cornerR, by);
      ctx.lineTo(bx + bw - cornerR, by);
      ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + cornerR);
      ctx.lineTo(bx + bw, by + bh - cornerR);
      ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - cornerR, by + bh);
      ctx.lineTo(bx + cornerR, by + bh);
      ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - cornerR);
      ctx.lineTo(bx, by + cornerR);
      ctx.quadraticCurveTo(bx, by, bx + cornerR, by);
      ctx.closePath();
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  // === 正向刺激特效 ===

  _drawEffects(ctx) {
    const g = this.game;
    const w = g.canvas.width;
    const h = g.canvas.height;

    // 屏幕闪光
    if (g.screenFlash > 0.01) {
      ctx.save();
      ctx.globalAlpha = g.screenFlash;
      ctx.fillStyle = g.screenFlashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // 彩虹波纹
    g.ripples.forEach(r => {
      ctx.save();
      ctx.globalAlpha = r.life * 0.6;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * r.life;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    // 飞行星星
    g.flyingStars.forEach(s => {
      ctx.save();
      ctx.globalAlpha = Math.min(1, s.life * 2);
      drawBrandStar(ctx, s.x, s.y, Math.max(6, s.size * s.scale * 0.62), '#fbe08a');
      ctx.restore();
    });

    // 星星雨
    g.starRain.forEach(s => {
      ctx.save();
      ctx.globalAlpha = s.life;
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rotation);
      drawBrandStar(ctx, 0, 0, s.size * 0.6, s.fill);
      ctx.restore();
    });

    // 连击文字（两侧品牌星）
    if (g.comboTextTimer > 0) {
      ctx.save();
      const alpha = Math.min(1, g.comboTextTimer / 20);
      const scale = 1 + (1 - alpha) * 0.3;
      ctx.globalAlpha = alpha;
      ctx.translate(w / 2, h * 0.25);
      ctx.scale(scale, scale);
      ctx.font = 'bold 52px "Arial Rounded MT Bold", Nunito, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff3c9';
      ctx.shadowColor = '#133a73';
      ctx.shadowBlur = 8;
      ctx.fillText(g.comboText, 0, 0);
      ctx.shadowBlur = 0;
      const half = ctx.measureText(g.comboText).width / 2 + 30;
      drawBrandStar(ctx, -half, 0, 18, '#fbe08a');
      drawBrandStar(ctx, half, 0, 18, '#fbe08a');
      ctx.restore();
    }

    // 泡泡枪水花粒子
    if (g.splashes) {
      g.splashes.forEach(p => {
        ctx.save();
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    }

    // "请多按一会儿"提示（触屏短按未蓄满）
    if (g.holdHint > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, g.holdHint / 20);
      ctx.font = 'bold 40px "PingFang SC", "Arial Rounded MT Bold", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff3c9';
      ctx.shadowColor = '#133a73';
      ctx.shadowBlur = 8;
      ctx.fillText('请多按一会儿～', w / 2, h * 0.18);
      ctx.restore();
    }
  }
}
