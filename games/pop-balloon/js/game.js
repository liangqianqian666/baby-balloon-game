// game.js — 游戏主逻辑

// 显式游戏状态机：所有状态变更必须走 Game.setState（按转换表校验，非法转换拦截并告警）
const GameState = {
  IDLE: 'idle',             // 未开局 / 已回首页（update 暂停游戏逻辑）
  PLAYING: 'playing',       // 等待戳中目标
  TRANSITION: 'transition', // 答对反馈中（等语音回调链结束）
  COMPLETE: 'complete',     // 关卡通关
  TRANSITIONS: {
    idle: ['playing'],
    playing: ['transition', 'idle', 'playing'], // playing→playing: 中途换关/重开
    transition: ['playing', 'complete', 'idle'],
    complete: ['playing', 'idle'],
  },
};

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.handCursor = new HandCursor();
    this.balloons = [];
    this.score = 0;
    this.targetItem = null; // 当前目标 item
    this.state = GameState.IDLE; // 状态枚举见 GameState
    this.roundId = 0;         // 回合代际：切换关卡自增，用于拦截过期语音回调
    this._timers = new Set(); // 托管定时器：切关/回首页/销毁时统一清空
    this._speaking = false;   // 语音播报锁
    this.time = 0;
    this.confetti = [];
    this.balloonCount = CONFIG.balloonCount;
    this.tier = null;      // 当前档位（无 Difficulty 层时为 null）
    this.preset = null;    // 本档旋钮（Difficulty.preset('balloon', tier)，按局生效）
    this.reflowQueue = []; // S3 错题回流队列：答错词条优先补球
    this.streak = 0;
    this.inputMode = 'camera'; // 输入模式（touch 时网格布局+大半径），startGame 时覆盖
    this.playMode = 'classic'; // 玩法模式：classic=经典戳戳，shooter=泡泡枪（startGame 时覆盖）
    this._resetShooterState();

    // 正向刺激特效
    this.flyingStars = [];    // 飞向计分板的星星
    this.screenFlash = 0;     // 屏幕闪光 (0~1)
    this.screenFlashColor = '#fbe08a';
    this.comboText = '';      // 连击文字
    this.comboTextTimer = 0;
    this.holdHint = 0;        // "请多按一会儿"提示计时（触屏短按）
    this.ripples = [];        // 彩虹波纹
    this.starRain = [];       // 星星雨
    this.hintTimer = 0;       // 找不到计时器
    this.hintLevel = 0;       // 提示等级 0=无 1=轻提示 2=强提示

    // 星星瓶子（进度可视化）
    this.jarBubbles = [];     // 瓶中气泡

    // 关卡
    this.level = null;
    this.levelItems = [];
    this.starsToWin = CONFIG.starsToWin;

    // 自适应（已禁用跟随）
    this.resize();
    this._onResize = () => this.resize(); // 保存引用，destroy 时解绑
    window.addEventListener('resize', this._onResize);
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  // 状态机唯一入口：非法转换拦截并告警，不改变状态
  setState(next) {
    const allowed = GameState.TRANSITIONS[this.state] || [];
    if (!allowed.includes(next)) {
      console.warn(`[GameState] 非法转换已拦截: ${this.state} → ${next}`);
      return;
    }
    this.state = next;
    // 回首页：清空全部挂起定时器与语音，避免污染下一局
    if (next === GameState.IDLE) {
      this._clearTimers();
      AudioManager.stopSpeech();
      this._speaking = false;
      this.reflowQueue = [];
    }
  }

  // 托管定时器：回合切换/销毁时统一清空，杜绝残留回调
  _setTimeout(fn, ms) {
    const id = setTimeout(() => {
      this._timers.delete(id);
      fn();
    }, ms);
    this._timers.add(id);
    return id;
  }

  _clearTimers() {
    this._timers.forEach(id => clearTimeout(id));
    this._timers.clear();
  }

  // 显式销毁：页面退出时调用，释放监听/定时器/引用
  destroy() {
    this._clearTimers();
    AudioManager.stopSpeech();
    window.removeEventListener('resize', this._onResize);
    this.balloons.forEach(b => b.dispose());
    this.balloons = [];
    this.handCursor.trail = [];
    this.state = GameState.IDLE; // 拆除出口，不走转换表
  }

  // 固定四个位置：左、左上、右上、右
  _getCirclePosition(index, total) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    // 移动端 2×2 网格（避开左上星星瓶、手指不易遮挡）；桌面菱形
    // 泡泡枪模式：底排上移给底部居中炮台让位（顶排不动，避开左上星星瓶）
    const shooterBottomY = Math.min(h * 0.70, h - CONFIG.shooter.muzzleBottom - 140);
    const positions = this.inputMode === 'touch'
      ? [
          { x: w * 0.30, y: h * 0.36 },  // 左上
          { x: w * 0.70, y: h * 0.36 },  // 右上
          { x: w * 0.30, y: this.playMode === 'shooter' ? shooterBottomY : h * 0.70 },  // 左下
          { x: w * 0.70, y: this.playMode === 'shooter' ? shooterBottomY : h * 0.70 },  // 右下
        ]
      : [
          { x: w * 0.12, y: h * 0.45 },  // 左
          { x: w * 0.37, y: h * 0.22 },  // 左上
          { x: w * 0.63, y: h * 0.22 },  // 右上
          { x: w * 0.88, y: h * 0.45 },  // 右
        ];
    return positions[index % positions.length];
  }

  // 泡泡枪炮台转轴位置（底部居中）
  turretPos() {
    return { x: this.canvas.width / 2, y: this.canvas.height - CONFIG.shooter.muzzleBottom };
  }

  // 泡泡枪单局状态重置（构造与每关开局共用）
  _resetShooterState() {
    this.turret = { angle: -Math.PI / 2, recoil: 0, flash: 0 }; // 炮台状态
    this.shot = null;     // 当前单发（瞄准/飞行中；null = 可开火）
    this.splashes = [];   // 水花粒子
  }

  // 找一个空的位置 slot（只统计存活气球，爆裂中的不算占用）
  _findEmptySlot() {
    const usedSlots = this.balloons.filter(b => !b.popping).map(b => b.slot);
    for (let i = 0; i < this.balloonCount; i++) {
      if (!usedSlots.includes(i)) return i;
    }
    return -1;
  }

  // 智能选 item（带生词/熟词配比）；传 level 对象以支持今日推荐的混合词池
  _pickNewItem() {
    const usedIds = this.balloons.filter(b => !b.popping).map(b => b.item.id);
    return SpacedRep.pickWeightedItem(this.level, usedIds);
  }

  // 添加一个新气球
  _addBalloon(slot) {
    // 槽位防撞：目标槽被存活气球占用时改用空槽 —— 结构上杜绝双球同位重叠
    if (this.balloons.some(b => !b.popping && b.slot === slot)) {
      const free = this._findEmptySlot();
      console.warn(`[Game] 槽位防撞: slot=${slot} 被占用，改用 ${free}`);
      slot = free;
      if (slot === -1) return null; // 四槽全满不应发生，保底不叠加
    }
    const pos = this._getCirclePosition(slot, this.balloonCount);
    const picked = this._pickBalloonItem();
    const radius = this.inputMode === 'touch' ? CONFIG.balloonRadiusTouch : CONFIG.balloonRadius;
    const b = new Balloon(pos.x, pos.y, picked.item, radius);
    b.slot = slot;
    b.fadeIn = 0;
    if (picked.reflow) b._reflow = true; // 回流词不被干扰项替换覆盖，确保真的再出现
    if (this.preset && this.preset.dwellFrames) b.dwellThreshold = this.preset.dwellFrames;
    this.balloons.push(b);
    return b;
  }

  // 新气球词条：S3 回流队列优先（每次最多 1 个；还在场上的词留在队列里等下次），否则按当前档词池加权
  // 返回 { item, reflow }：reflow=true 表示来自回流队列
  _pickBalloonItem() {
    if (this.preset && this.preset.reflow && this.reflowQueue.length) {
      const aliveIds = this.balloons.filter(b => !b.popping).map(b => b.item.id);
      for (let i = 0; i < this.reflowQueue.length; i++) {
        const id = this.reflowQueue[i];
        if (aliveIds.indexOf(id) >= 0) continue;
        this.reflowQueue.splice(i, 1);
        if (WORDS[id]) return { item: WORDS[id], reflow: true };
        break;
      }
    }
    return { item: this._pickNewItem(), reflow: false };
  }

  // 选定目标后按干扰项策略替换其余气球（不重播动画）：跨类 / 同类 / 形近近音
  _applyDistractors(target) {
    const mode = this.preset && this.preset.distractorMode;
    if (!mode || !target) return;
    const others = this.balloons.filter(b => !b.popping && b.item && b.item.id !== target.id && !b._reflow);
    if (!others.length) return;
    // 当前专题词池不足时先借同档其他专题的词（allTierItems）
    let pool = this.levelItems.slice();
    if (this.tier && typeof allTierItems === 'function') pool = pool.concat(allTierItems(this.tier));
    const picks = pickDistractors(pool, target, mode, others.length, Math.random);
    const used = {};
    used[target.id] = true;
    picks.forEach((w) => { used[w.id] = true; });
    const next = picks.slice();
    for (let i = 0; i < pool.length && next.length < others.length; i++) {
      const w = pool[i];
      if (!w || !w.id || used[w.id]) continue;
      used[w.id] = true;
      next.push(w);
    }
    others.forEach((b, i) => {
      const w = next[i];
      if (!w || w.id === b.item.id) return;
      b.item = w;
      if (typeof b._resolveDisplay === 'function') b._resolveDisplay();
    });
  }

  // 设置关卡并开始；levelKeyOrLevel 可为关 key 或关卡对象（今日推荐）
  setLevel(levelKeyOrLevel) {
    // 回合切换生命周期：清空挂起定时器/残留语音，推进回合代际使旧回调失效
    this._clearTimers();
    AudioManager.stopSpeech();
    this.roundId++;
    this._speaking = false;

    const isObj = typeof levelKeyOrLevel === 'object' && levelKeyOrLevel !== null;
    const level = isObj ? levelKeyOrLevel : LEVELS[levelKeyOrLevel];
    const key = isObj ? level.key : levelKeyOrLevel;
    // 当前档位（无 Difficulty 层时为 null，行为同历史）：克隆关卡对象挂 tier，词池只在当前档内取
    const tier = typeof Difficulty !== 'undefined' ? Difficulty.current() : null;
    this.tier = tier;
    this.preset = tier ? Difficulty.preset('balloon', tier) : null;
    this.reflowQueue = [];
    this.balloonCount = this.preset ? this.preset.balloonCount : CONFIG.balloonCount;
    if (tier) {
      this.level = Object.assign({}, level, { key: key, tier: tier });
    } else {
      if (!level.key) level.key = key; // SpacedRep 用 level.key 回填原组
      this.level = level;
    }
    this.levelKey = key;
    this.levelItems = resolveLevelItems(this.level, tier);
    this.score = 0;
    this.streak = 0;
    this.starsToWin = CONFIG.starsToWin;
    this.jarBubbles = [];
    this._resetShooterState();
    UI.setScore(0);
    this.startRound();
  }

  // 初始化
  startRound() {
    this.balloons = [];
    for (let i = 0; i < this.balloonCount; i++) {
      this._addBalloon(i);
    }
    this.pickTarget();
  }

  // 选一个新目标（优先选生词/学习中的）
  pickTarget() {
    const aliveItems = this.balloons.filter(b => !b.popping).map(b => b.item);
    if (aliveItems.length === 0) return;

    this.targetItem = SpacedRep.pickTarget(this.level, aliveItems);
    if (!this.targetItem) return;
    this._applyDistractors(this.targetItem); // 按本档策略把非目标气球换成干扰项
    this.setState(GameState.PLAYING);
    this.hintTimer = 0;
    this.hintLevel = 0;

    UI.showTarget(this.targetItem);

    // 用关卡的 prompt 模板生成语音
    const promptText = this.level.prompt(this.targetItem);
    AudioManager.speakGeneric(promptText);
  }

  async update() {
    // 首页/未开局：暂停全部游戏更新（画布隐藏时无意义消耗）
    if (this.state === GameState.IDLE) return;

    this.time++;

    // MediaPipe Hands → 手部光标
    const handsLandmarks = Camera.detectHands();
    if (handsLandmarks) {
      this.handCursor.update(handsLandmarks, this.canvas.width, this.canvas.height);
    }

    // 更新气球
    this.balloons.forEach(b => {
      b.update(this.time);
      // 淡入
      if (b.fadeIn !== undefined && b.fadeIn < 1) {
        b.fadeIn = Math.min(1, b.fadeIn + 0.02);
      }
    });
    this.balloons = this.balloons.filter(b => {
      if (!b.alive) { b.dispose(); return false; } // 显式销毁：释放引用
      return true;
    });

    // 更新撒花
    this.confetti.forEach(c => {
      c.x += c.vx;
      c.y += c.vy;
      c.vy += CONFIG.fx.confettiGravity;
      c.rotation += c.rotSpeed;
      c.life -= 0.01;
    });
    this.confetti = this.confetti.filter(c => c.life > 0);

    // 更新飞行星星
    this.flyingStars.forEach(s => {
      s.x += (s.tx - s.x) * 0.08;
      s.y += (s.ty - s.y) * 0.08;
      s.life -= 0.015;
      s.scale = 0.5 + Math.sin(s.life * Math.PI) * 0.5;
    });
    this.flyingStars = this.flyingStars.filter(s => s.life > 0);

    // 更新屏幕闪光
    if (this.screenFlash > 0) this.screenFlash *= 0.92;

    // 更新连击文字
    if (this.comboTextTimer > 0) this.comboTextTimer--;
    // 更新"请多按一会儿"提示
    if (this.holdHint > 0) this.holdHint--;

    // 更新彩虹波纹
    this.ripples.forEach(r => { r.radius += CONFIG.fx.rippleSpeed; r.life -= 0.02; });
    this.ripples = this.ripples.filter(r => r.life > 0);

    // 更新星星雨
    this.starRain.forEach(s => { s.y += s.vy; s.x += s.vx; s.vy += CONFIG.fx.starRainGravity; s.rotation += 0.05; s.life -= 0.008; });
    this.starRain = this.starRain.filter(s => s.life > 0);

    // 更新星星瓶子
    // 瓶中气泡
    this.jarBubbles.forEach(b => { b.y -= 0.3; b.life -= 0.01; b.x += Math.sin(this.time * 0.05 + b.offset) * 0.3; });
    this.jarBubbles = this.jarBubbles.filter(b => b.life > 0);

    // 泡泡枪模式：单发推进（瞄准→飞行→落地结算）与待机轻摆
    if (this.playMode === 'shooter') this._updateShooter();

    // 找不到提示计时（S1 2s/5s、S2 4s/8s、S3 6s/10s；无档位层用 CONFIG）
    if (this.state === GameState.PLAYING) {
      this.hintTimer++;
      const lightFrames = this.preset ? this.preset.hintLightFrames : CONFIG.hint.lightFrames;
      const strongFrames = this.preset ? this.preset.hintStrongFrames : CONFIG.hint.strongFrames;
      // 轻提示：正确气球开始闪烁 + 提示文字（中文提示是否播报看 showCnHint）；答错播报中先等它说完
      if (this.hintTimer >= lightFrames && this.hintLevel < 1 && !this._speaking) {
        this.hintLevel = 1;
        this._showChineseHint();
      }
      // 强提示：正确气球高亮箭头指向
      if (this.hintTimer >= strongFrames && this.hintLevel < 2 && !this._speaking) {
        this.hintLevel = 2;
        AudioManager.speakGeneric('Here!');
      }
    }

    // 碰撞检测（需要停留才触发；泡泡枪模式走自己的点按开火，不参与停留判定）
    if (this.state === GameState.PLAYING && this.playMode !== 'shooter') {
      const hands = this.handCursor.getActivePositions();
      for (const balloon of this.balloons) {
        if (balloon.popping) continue;
        if (balloon.fadeIn !== undefined && balloon.fadeIn < 0.8) continue;
        if (balloon.immunity > 0) continue;

        let touching = false;
        for (const hand of hands) {
          if (balloon.hitTest(hand.x, hand.y)) {
            touching = true;
            break;
          }
        }

        if (touching) {
          balloon.dwellTime++;
          if (balloon.dwellTime >= balloon.dwellThreshold) {
            if (balloon.item.id === this.targetItem.id) {
              this.onCorrect(balloon);
            } else {
              this.onWrong(balloon);
            }
            balloon.dwellTime = 0;
            break;
          }
        } else {
          balloon.dwellTime = 0;
        }
      }
    }
  }

  onCorrect(balloon) {
    const slot = balloon.slot;
    balloon.pop();
    this.score++;
    UI.setScore(this.score);
    this.setState(GameState.TRANSITION);

    // 更新星星瓶子
    this._addJarBubbles();

    AudioManager.playPop();
    this._setTimeout(() => AudioManager.playCheer(), 150);
    this.spawnConfetti(balloon.x, balloon.y);

    // 立即清掉旧单词
    UI.showStar();

    // 记录学习数据（今日推荐写回词的原组）
    const recordKey = balloon.item._levelKey || this.levelKey;
    SpacedRep.record(recordKey, balloon.item.id, true);
    Analytics.track('correct', { level: recordKey, item: balloon.item.id });

    // 立即说单词
    this.streak++;
    this._triggerStreakEffects(balloon.x, balloon.y);
    this.handCursor.setStreakLevel(this.streak);
    const word = this.level.correctSay(balloon.item);
    const round = this.roundId; // 回合代际：回调触发时若已切关，整条链作废
    // 语音纯装饰：表扬跟在单词后播放，死了也不影响游戏
    AudioManager.speakColor(word, () => {
      if (round === this.roundId) AudioManager.speakPraise(this.streak);
    });
    // 游戏进度由自有托管定时器驱动，与 TTS 回调完全解耦 ——
    // Chrome TTS onend 偶发丢失不再是 bug 源：进度永远按时推进
    this._setTimeout(() => {
      this._progressAfterCorrect(slot, round);
    }, CONFIG.correctProgressDelayMs);
  }

  // 答对后推进：通关检查 → 补气球 → 出新目标
  // （托管定时器在切关/回首页时统一清空，天然防残留；状态+回合双重守卫防重复）
  _progressAfterCorrect(slot, round) {
    if (this.state !== GameState.TRANSITION || round !== this.roundId) return;
    if (this.score >= this.starsToWin) {
      this.onLevelComplete();
      return;
    }
    this._addBalloon(slot);
    this.pickTarget();
  }

  onLevelComplete() {
    this.setState(GameState.COMPLETE);
    // 大撒花
    for (let i = 0; i < 5; i++) {
      this._setTimeout(() => {
        this.spawnConfetti(
          Math.random() * this.canvas.width,
          Math.random() * this.canvas.height * 0.5
        );
      }, i * 200);
    }

    UI.showComplete();

    AudioManager.speakGeneric('You did it! Amazing!');
    this._setTimeout(() => AudioManager.playCheer(), 500);

    // 延迟后回首页
    this._setTimeout(() => {
      startNextLevel();
    }, CONFIG.levelCompleteDelayMs);
  }

  onWrong(balloon) {
    if (balloon.shaking) return;
    if (this._speaking) return; // 语音播报中不触发

    balloon.shake();
    this.streak = 0;
    this.handCursor.downgrade(); // 答错降一级特效，不直接清零
    const wrongKey = balloon.item._levelKey || this.levelKey;
    LearningTracker.record(wrongKey, balloon.item.id, false);
    Analytics.track('wrong', { level: wrongKey, item: balloon.item.id, target: this.targetItem.id });
    // S3 错题回流：答错的词条入队，之后补气球时优先再出一次
    if (this.preset && this.preset.reflow) {
      const id = balloon.item.id;
      if (this.reflowQueue.indexOf(id) < 0) this.reflowQueue.push(id);
    }
    AudioManager.playWrong();
    this._speaking = true;
    const round = this.roundId;
    // S2/S3 平时不念中文，答错时补一句中文释义帮孩子找到目标（S1 提示自带中文，不用补）
    const cnOnWrong = !!(this.targetItem.cn && this.preset && this.preset.showCnHint === false);
    const wrongText = 'No! ' + this.level.wrongSay(balloon.item, this.targetItem) + (cnOnWrong ? ` 意思是${this.targetItem.cn}` : '');
    AudioManager.speakGeneric(wrongText, () => {
      if (round === this.roundId) this._speaking = false; // 过期回调不动新回合的锁
    });
    // 兜底：TTS 回调丢失时自动解锁，避免答错反馈被永久禁用（同类 bug）；补了中文的语音更长
    this._setTimeout(() => {
      if (round === this.roundId) this._speaking = false;
    }, CONFIG.wrongSpeechTimeoutMs + (cnOnWrong ? 2000 : 0));
  }

  // 触屏短按（未蓄满就松手）：提示"多按一会儿"
  onTouchRelease() {
    if (this.inputMode !== 'touch' || this.state !== GameState.PLAYING) return;
    for (const b of this.balloons) {
      if (b.popping || !b.alive) continue;
      if (b.dwellTime > 0 && b.dwellTime < b.dwellThreshold) {
        this._showHoldHint();
        break;
      }
    }
  }

  // === 泡泡枪模式：点按开火 → 瞄准 → 慢飘大泡泡 → 三路结算 ===

  // 当前能否开火（触屏输入绑定用它拦锁定期间的点击）
  canShooterFire() {
    return this.playMode === 'shooter' && this.state === GameState.PLAYING && Shooter.canFire(this.shot);
  }

  // 点按请求开火：宽容选中最近气球（可为空），炮台转向并发射单发
  requestFire(x, y) {
    if (!this.canShooterFire()) return false;
    const s = CONFIG.shooter;
    const factor = (this.preset && this.preset.shooterTapHitFactor) || s.tapHitFactor;
    const balloon = Shooter.pickBalloon(this.balloons, x, y, factor);
    const dest = balloon ? { x: balloon.x, y: balloon.y } : { x, y };
    this.shot = Shooter.newShot({
      angle: this.turret.angle,
      dest,
      balloon,
      flightFrames: s.flightFrames,
      bubbleRadius: s.bubbleRadius,
      wobbleAmp: s.wobbleAmp,
      wobbleSpeed: s.wobbleSpeed,
      trailCount: s.trailCount,
      trailGap: s.trailGap,
      muzzleLength: s.muzzleLength,
    });
    return true;
  }

  _updateShooter() {
    const s = CONFIG.shooter;

    // 水花粒子
    this.splashes.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += s.splashGravity;
      p.life -= 0.025;
    });
    this.splashes = this.splashes.filter(p => p.life > 0);

    if (this.shot) {
      const muzzle = this.turretPos();
      // 落点跟随气球当前位置（气球在轻轻晃动）；气球途中没了就留在原地
      const b = this.shot.balloon;
      const dest = b && !b.popping && b.alive ? { x: b.x, y: b.y } : this.shot.dest;
      const res = Shooter.step(this.shot, {
        aimAngle: Shooter.aimAngle(muzzle, dest),
        dest,
        muzzle,
        turnFactor: s.turnFactor,
        aimTolerance: s.aimTolerance,
        maxAimFrames: s.maxAimFrames,
      });
      this.shot = res.shot;
      if (res.shot) this.turret.angle = res.shot.angle;
      if (res.launched) {
        this.turret.recoil = 1;
        this.turret.flash = 1;
        AudioManager.playFire();
      }
      if (res.landed) this._resolveShot(res.landed);
    } else {
      // 待机：炮口轻微呼吸摆动
      const idle = -Math.PI / 2 + Math.sin(this.time * s.idleSwaySpeed) * s.idleSway;
      this.turret.angle += (idle - this.turret.angle) * 0.05;
    }
    if (this.turret.recoil > 0) this.turret.recoil *= 0.85;
    if (this.turret.flash > 0) this.turret.flash *= 0.88;
  }

  // 泡泡落地：三路结算（对→现有答对流程；错→水花+现有温柔答错；空→只出水花）
  _resolveShot(impact) {
    const b = impact.balloon;
    const alive = b && !b.popping && b.alive ? b : null;
    const kind = Shooter.classify(alive, this.targetItem && this.targetItem.id);
    this._spawnSplash(impact.x, impact.y, kind);
    AudioManager.playSplash();
    if (kind === 'correct') {
      // 命中点闪光：复用现有彩虹波纹（单圈奶油色）+ 现有连击特效（都在 onCorrect 里以命中点为中心）
      this.ripples.push({
        x: impact.x, y: impact.y,
        radius: 10, life: 1, color: '#fff3c9', lineWidth: 6,
      });
      this.onCorrect(alive);
    } else if (kind === 'wrong') {
      this.onWrong(alive);
    }
  }

  _spawnSplash(x, y, kind) {
    const s = CONFIG.shooter;
    // 泡泡只打中了位置（没点中气球）时不需要水花弹得那么高
    const n = kind === 'correct' ? s.hitSplashCount : s.missSplashCount;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.6;
      const sp = 1.5 + Math.random() * 3.5;
      this.splashes.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 1,
        life: 1,
        size: 3 + Math.random() * 4,
        color: kind === 'correct' ? '#a7c8f2' : '#fffdf8',
      });
    }
  }

  _showHoldHint() {
    this.holdHint = 90; // ~1.5s @60fps
  }

  spawnConfetti(x, y) {
    const colors = CONFIG.fx.colors;
    for (let i = 0; i < CONFIG.fx.confettiPerPop; i++) {
      this.confetti.push({
        x, y,
        vx: (Math.random() - 0.5) * 12,
        vy: -Math.random() * 8 - 2,
        size: 5 + Math.random() * 8,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.3,
        life: 1,
      });
    }
  }

  // === 中文提示 ===

  _showChineseHint() {
    const en = this.targetItem.en;
    const cn = this.targetItem.cn;
    const showCn = !(this.preset && this.preset.showCnHint === false);
    UI.setHintHTML(`${this.targetItem.label}<br><span class="hint-sub">Find the ${en}!</span>`);
    if (cn && showCn) {
      AudioManager.speakHint(en, cn);
    } else {
      AudioManager.speakGeneric(`Find the ${en}!`);
    }
  }

  // === 连击语音鼓励（延迟说，不打断当前语音） ===

  _speakStreakCheer(text) {
    this._setTimeout(() => {
      AudioManager.speakGeneric(text);
    }, 1500);
  }

  // === 星星瓶子 ===

  _addJarBubbles() {
    // 答对时在瓶中冒几个气泡
    const jar = CONFIG.starJar;
    for (let i = 0; i < 3; i++) {
      this.jarBubbles.push({
        x: jar.x + 20 + Math.random() * 30,
        y: jar.topY + jar.h - 30 - Math.random() * 30,
        size: 2 + Math.random() * 4,
        life: 1,
        offset: Math.random() * Math.PI * 2,
      });
    }
  }

  // === 正向刺激特效 ===

  _triggerStreakEffects(x, y) {
    const combo = CONFIG.combo;
    // 每次答对：飞星到计分板
    this._spawnFlyingStar(x, y);

    // 每连对 bigFxEvery 个：大撒花 + 金色闪光 + 特效音
    if (this.streak >= combo.bigFxEvery && this.streak % combo.bigFxEvery === 0) {
      this.screenFlash = 0.4;
      this.screenFlashColor = '#fbe08a';
      AudioManager.playStreakBonus();
      for (let i = 0; i < 3; i++) {
        this._setTimeout(() => {
          this.spawnConfetti(
            x + (Math.random() - 0.5) * 200,
            y + (Math.random() - 0.5) * 100
          );
        }, i * 100);
      }
    }

    // 每连对 rainbowEvery 个：彩虹波纹 + 星星雨
    if (this.streak >= combo.rainbowEvery && this.streak % combo.rainbowEvery === 0) {
      this._spawnRipples(x, y);
      this._spawnStarRain();
      this.screenFlash = 0.6;
      this.screenFlashColor = '#a7c8f2';
    }

    // 连击提示：纯语音+文字，两侧星星由渲染层绘制
    if (this.streak >= combo.textStart) {
      this.comboText = `${this.streak}x`;
      this.comboTextTimer = 80;

      // 语音鼓励里程碑（集中在 CONFIG.combo.cheerAt）
      const cheer = combo.cheerAt[this.streak];
      if (cheer) this._speakStreakCheer(cheer);
    }
  }

  _spawnFlyingStar(x, y) {
    // 飞向左上角星星瓶子开口
    for (let i = 0; i < CONFIG.fx.flyingStarsPerPop; i++) {
      this.flyingStars.push({
        x: x + (Math.random() - 0.5) * 40,
        y: y + (Math.random() - 0.5) * 40,
        tx: CONFIG.starJar.mouthX, ty: CONFIG.starJar.mouthY, // 瓶口位置
        life: 1,
        scale: 1,
        size: 16 + Math.random() * 10,
      });
    }
  }

  _spawnRipples(x, y) {
    const colors = CONFIG.fx.colors;
    for (let i = 0; i < CONFIG.fx.ripplesPerCombo; i++) {
      this._setTimeout(() => {
        this.ripples.push({
          x, y,
          radius: 10,
          life: 1,
          color: colors[i % colors.length],
          lineWidth: 4 + i * 2,
        });
      }, i * 80);
    }
  }

  _spawnStarRain() {
    const w = this.canvas.width;
    for (let i = 0; i < CONFIG.fx.starRainCount; i++) {
      this.starRain.push({
        x: Math.random() * w,
        y: -20 - Math.random() * 100,
        vx: (Math.random() - 0.5) * 2,
        vy: 1 + Math.random() * 2,
        size: 12 + Math.random() * 16,
        rotation: Math.random() * Math.PI * 2,
        life: 1,
        fill: ['#fbe08a', '#f5a65b', '#a7c8f2', '#fffdf8'][Math.floor(Math.random() * 4)],
      });
    }
  }

}
