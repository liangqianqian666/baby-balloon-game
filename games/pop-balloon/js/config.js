// config.js — 全局配置常量（所有可调参数的唯一来源）

// staging 与正式站同域（liangqianqian666.github.io）共享 localStorage，测试会污染孩子的学习记录；
// 命中 staging 路径时给读写统一加前缀隔离（config.js 最先加载，调用点零改动）
// 必须转发全部参数：setItem 丢第二个参数会在 WebKit 抛 "Not enough arguments"
if (location.pathname.includes('freegame-dev')) {
  for (const m of ['getItem', 'setItem', 'removeItem']) {
    const orig = Storage.prototype[m];
    Storage.prototype[m] = function () {
      const args = Array.prototype.slice.call(arguments);
      args[0] = 'stag:' + args[0];
      return orig.apply(this, args);
    };
  }
}

const CONFIG = {
  // === 核心玩法 ===
  starsToWin: 10,
  starsRange: { min: 1, max: 50 },   // 首页"通关星星"可调范围
  balloonCount: 4,
  balloonRadius: 65,
  balloonRadiusTouch: 58,       // 移动端触屏气球半径（桌面 65；实测偏大，逐步缩到 58）
  balloonImmunityFrames: 60,         // 新气球生成保护帧数（~1s @60fps）
  dwellThresholdFrames: 12,          // 停留多少帧算一次命中（~200ms @60fps）
  hitRadiusFactor: 2.5,              // 命中判定面积 = 半径² × 系数
  levelCompleteDelayMs: 3500,        // 通关后回首页延迟
  correctProgressDelayMs: 1800,      // 答对后推进延迟：游戏进度由自有定时器驱动，与 TTS 回调完全解耦
  wrongSpeechTimeoutMs: 3000,        // 答错语音锁兜底：回调丢失时自动解锁

  // === 生词/熟词配比 ===
  newItemRatio: 0.4,       // 40% 概率选全新词
  reviewItemRatio: 0.4,    // 40% 概率选需复习的词
  masteredItemRatio: 0.2,  // 20% 概率选已掌握的词

  // === 掌握度阈值 ===
  thresholds: {
    mastered: { minCorrect: 5, minAccuracy: 0.85, minStreak: 3 },
    reviewing: { minCorrect: 2, minAccuracy: 0.5 },
    // 不满足以上条件的为 'learning'；从未见过的为 'new'
  },

  // === 艾宾浩斯遗忘曲线参数 ===
  forgetting: {
    baseStability: 1,          // 基础稳定性（小时）
    masteryStabilityBonus: 48, // 掌握度对稳定性的加成（小时）
    accuracyStabilityBonus: 24, // 正确率对单词稳定性的加成
  },

  // target 选择偏好：70% 概率从生词/学习中选
  targetPreferNew: 0.7,

  // 今日推荐：混合关卡里复习词/新词的数量上限
  today: {
    reviewMax: 8,   // 到期或最近学过的词（跨组）
    newMax: 6,      // 新词（只来自 1 个推荐组）
  },

  // === 提示系统（帧 @60fps）===
  hint: {
    lightFrames: 240,   // ~4s → 轻提示（目标气球闪烁 + 中文提示）
    strongFrames: 480,  // ~8s → 强提示（高亮箭头 + 语音）
  },

  // === 连击 ===
  combo: {
    textStart: 2,    // 连对 N 个起显示 combo 文字
    bigFxEvery: 3,   // 每连对 N 个：大撒花 + 金色闪光 + 特效音
    rainbowEvery: 5, // 每连对 N 个：彩虹波纹 + 星星雨
    cheerAt: {       // 语音鼓励里程碑
      3: 'You did it! Three in a row!',
      5: 'Five in a row! Can you keep going?',
      7: 'Seven in a row! Wow!',
      10: 'Ten in a row! That is a lot!',
    },
  },

  // === 特效参数 ===
  fx: {
    confettiPerPop: 30,    // 撒花粒子数/次
    balloonParticles: 12,  // 气球爆裂粒子数
    flyingStarsPerPop: 3,  // 答对飞星数
    ripplesPerCombo: 4,    // 大连击彩虹波纹数
    starRainCount: 20,     // 星星雨粒子数
    confettiGravity: 0.15,
    rippleSpeed: 6,        // 波纹半径每帧增量
    starRainGravity: 0.08,
    colors: ['#f5a65b', '#fbe08a', '#a7c8f2', '#e2873a', '#133a73', '#fff3c9'], // CCmama 品牌色
  },

  // === 星星瓶几何 ===
  starJar: { x: 20, topY: 70, w: 60, h: 220, cornerR: 12, starSize: 16, cols: 3, mouthX: 55, mouthY: 80 },

  // === 泡泡枪射击模式（pop-balloon 低龄变体）===
  shooter: {
    muzzleBottom: 118,       // 炮台转轴中心距屏幕底部高度
    muzzleLength: 52,        // 炮管长度（泡泡从炮口而不是炮身圆心喷出）
    idleSway: 0.06,          // 待机枪口摆动幅度（弧度）
    idleSwaySpeed: 0.03,
    turnFactor: 0.3,         // 炮口每帧向目标转过的角度比例
    aimTolerance: 0.08,      // 对准容差（弧度）
    maxAimFrames: 10,        // 瞄准最多等多少帧（~0.17s）后强制发射
    flightFrames: 30,        // 大泡泡飞行帧数（~0.5s @60fps）
    bubbleRadius: 26,        // 大泡泡半径
    trailCount: 3,           // 拖尾小泡泡个数
    trailGap: 0.08,          // 拖尾间距（进度比）
    wobbleAmp: 14,           // 飞行左右摆动幅度（px）
    wobbleSpeed: 0.25,       // 飞行摆动速度
    tapHitFactor: 1.6,       // 点选气球的宽容命中倍数（× 气球半径）
    splashGravity: 0.14,     // 水花粒子重力
    hitSplashCount: 16,      // 命中目标的水花粒子数
    missSplashCount: 8,      // 打错/打空的水花粒子数
  },

  // === 用户偏好（localStorage 可覆盖）===
  currentProfile: 'Luna',
};
