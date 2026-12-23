// main.js — 入口，初始化和 UI 胶水

let game;
let renderer;
let rafId = null; // 主循环句柄：显式 start/stop，首页不空转
let inputMode = 'camera'; // 输入模式：camera=桌面挥手/鼠标，touch=移动端手指戳
let levelScreenView = 'home'; // 选关屏视图：home=开始页，shooter=泡泡枪版选主题页
let shooterEntry = false; // 从大厅「泡泡枪打气球」卡进入（?shooter=1）：返回/通关回大厅
let homeFlash = ''; // 回开始页的绿色提示条文案（完成一局点亮档位）

// 兼容旧代码：LearningTracker 指向 SpacedRep
const LearningTracker = {
  init: () => SpacedRep.init(),
  record: (l, i, c) => SpacedRep.record(l, i, c),
  pickNextLevel: () => SpacedRep.pickNextLevel(),
  pickWeightedItem: (l, e) => SpacedRep.pickWeightedItem(l, e),
  getLevelMastery: (l) => SpacedRep._getLevelMastery(l),
};

// 界面图标统一走 assets/icons/ 的品牌 SVG；数据里存相对路径
function iconImg(icon, cls) {
  const c = cls ? ` class="${cls}"` : '';
  if (typeof icon === 'string' && icon.startsWith('assets/')) {
    return `<img${c} src="${icon}" alt="" aria-hidden="true">`;
  }
  return `<span${c} aria-hidden="true">${icon}</span>`;
}

// 页面加载 → 显示关卡选择
// 拦截 iOS/Safari 双指捏合缩放：缩放会导致画布整体放大且被裁切。
// 仅在当前未缩放时拦截；已处于放大状态则放行，允许用户双指捏回 1x。
const _zoomed = () => (window.visualViewport && visualViewport.scale > 1.01);
['gesturestart', 'gesturechange'].forEach(ev => {
  document.addEventListener(ev, (e) => { if (!_zoomed()) e.preventDefault(); }, { passive: false, capture: true });
});
document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1 && !_zoomed()) e.preventDefault();
}, { passive: false, capture: true });

window.addEventListener('DOMContentLoaded', () => {
  // 旧数据迁移：如果没有角色列表但有旧学习数据，迁移到 Luna 名下
  migrateOldData();

  // 恢复当前角色
  const savedProfile = localStorage.getItem('balloon-current-profile');
  if (savedProfile) CONFIG.currentProfile = savedProfile;

  // 全站档位：?s=S2 带入并写回；切换/开通后立即按新档重渲染开始页
  if (typeof Difficulty !== 'undefined') {
    Difficulty.resolve({ search: location.search });
    Difficulty.onChange(() => {
      homeFlash = '';
      showLevelSelect(levelScreenView);
    });
  }

  // 确保角色列表存在
  let profiles = getProfiles();
  if (!profiles.includes(CONFIG.currentProfile)) {
    profiles.push(CONFIG.currentProfile);
    saveProfiles(profiles);
  }

  UI.init(); // DOM 引用缓存，Game/Renderer 不再直接 getElementById
  AudioManager.init();
  SpacedRep.init();
  Analytics.init();

  // 输入模式：手机/平板手指戳，桌面摄像头挥手（?input= 可覆盖）
  inputMode = detectInputMode();
  shooterEntry = new URLSearchParams(location.search).get('shooter') === '1';

  // 从 localStorage 恢复通关星星数
  const savedStars = localStorage.getItem('starsToWin');
  if (savedStars) {
    CONFIG.starsToWin = parseInt(savedStars, 10);
  }

  initProfileSelector();
  initStarsToggle();
  initKeyboardNav();
  VocabPreview.init();
  showLevelSelect(shooterEntry ? 'shooter' : 'home');

  // 泡泡枪选主题页 → 返回（大厅卡进入回大厅，否则回气球开始页）
  document.getElementById('shooter-back-btn').addEventListener('click', () => leaveToStart());

  // 游戏中按钮
  document.getElementById('btn-back').addEventListener('click', () => {
    // 回首页先进 IDLE：暂停游戏更新，避免画布隐藏后仍持续消耗
    if (game) game.setState(GameState.IDLE);
    stopLoop(); // 渲染循环同步停止
    leaveToStart();
  });
  document.getElementById('btn-skip').addEventListener('click', () => {
    // 随机选一个不同的关卡（当前档有词的专题内）
    const tier = typeof Difficulty !== 'undefined' ? Difficulty.current() : null;
    const keys = Object.keys(LEVELS).filter(k => !tier || resolveLevelItems(LEVELS[k], tier).length >= 2);
    const others = keys.filter(k => k !== (game && game.levelKey));
    const next = others[Math.floor(Math.random() * others.length)];
    startGame(next, game && game.playMode === 'shooter' ? 'shooter' : 'classic');
  });
});

// 页面退出：显式拆除，不留定时器/监听/摄像头流
window.addEventListener('pagehide', () => {
  stopLoop();
  if (game) game.destroy();
  Camera.stop();
  Analytics.flush();
});

function showLevelSelect(view) {
  levelScreenView = view === 'shooter' ? 'shooter' : 'home';
  const isShooter = levelScreenView === 'shooter';
  document.getElementById('level-screen').style.display = 'flex';
  document.getElementById('game-canvas').style.display = 'none';
  document.getElementById('score-display').style.display = 'none';
  document.getElementById('color-hint').style.display = 'none';
  document.getElementById('game-buttons').style.display = 'none';

  const tier = typeof Difficulty !== 'undefined' ? Difficulty.current() : null;
  const itemsOf = (key) => resolveLevelItems(LEVELS[key], tier || undefined);

  // 顶部紧凑档位条 + 点亮提示条 + 当前档统计
  const flashEl = document.getElementById('home-flash');
  if (flashEl) {
    flashEl.hidden = !homeFlash;
    flashEl.textContent = homeFlash || '';
  }
  const trackEl = document.getElementById('tier-track');
  if (trackEl) {
    if (tier) {
      trackEl.style.display = '';
      Difficulty.mountTrack(trackEl, 'balloon');
    } else {
      trackEl.style.display = 'none';
    }
  }
  const statsEl = document.getElementById('tier-stats');
  if (statsEl) {
    if (tier) {
      let topicCount = 0;
      let wordCount = 0;
      LEVEL_GROUPS.forEach((g) => {
        g.topics.forEach((k) => {
          const n = itemsOf(k).length;
          if (n >= 2) { topicCount++; wordCount += n; }
        });
      });
      statsEl.style.display = '';
      statsEl.textContent = `当前 ${tier}：${topicCount} 个专题 · ${wordCount} 个词（原来的 36 个专题都在，只显示这一档有词的专题）`;
    } else {
      statsEl.style.display = 'none';
    }
  }

  // 开始页 / 泡泡枪版选主题页：标题、返回按钮、输入提示不同，其余列表完全一致
  document.getElementById('level-title').textContent = isShooter ? '泡泡枪打气球' : 'Pop the Balloon!';
  document.title = isShooter ? '泡泡枪打气球' : 'Pop the Balloon!';
  document.getElementById('shooter-back-btn').style.display = isShooter ? 'inline-flex' : 'none';
  document.getElementById('device-note').innerHTML = isShooter
    ? `${iconImg('assets/icons/ui/touch.svg', 'note-icon')} 手机/平板：点气球，泡泡炮会发射泡泡`
    : (inputMode === 'touch'
      ? `${iconImg('assets/icons/ui/touch.svg', 'note-icon')} 手机/平板：直接用手指戳气球`
      : `${iconImg('assets/icons/ui/mouse.svg', 'note-icon')} 电脑：挥手或用鼠标戳气球`);

  const container = document.getElementById('level-buttons');
  container.innerHTML = '';
  const badge = document.getElementById('trial-badge');
  if (badge) badge.hidden = true;

  // S3 未开通且试玩已用：点专题/开始直接进解锁卡（不绕门）
  const startSelected = (levelOrKey) => {
    if (tier && Difficulty.access('balloon', tier) === 'locked') {
      Difficulty.showUnlockCard({ gameId: 'balloon', reason: 'used' });
      return;
    }
    startGame(levelOrKey, isShooter ? 'shooter' : 'classic');
  };

  function makeBtn(key, icon, name) {
    const level = LEVELS[key];
    const progress = SpacedRep.getLevelProgress(key, tier || undefined);
    const btn = document.createElement('button');
    btn.className = 'level-btn';

    let progressDot = '';
    if (progress && progress.mastered === progress.total) {
      progressDot = '<span class="level-complete">✓</span>';
    } else if (progress && progress.reviewDue > 0) {
      progressDot = `<span class="level-due" title="${progress.reviewDue}个词需要复习">复习${progress.reviewDue}</span>`;
    }

    btn.innerHTML = `<span class="level-icon">${iconImg(icon)}</span><span class="level-name">${name}</span>${progressDot}`;
    btn.onclick = () => startSelected(key);
    return btn;
  }

  // 开始页（仅触屏）：泡泡枪打气球新游戏入口卡
  if (!isShooter && inputMode === 'touch') {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'level-btn shooter-entry-card';
    card.id = 'shooter-entry-card';
    card.innerHTML = `<span class="level-icon shooter-entry-icon">${iconImg('assets/icons/ui/bubble.svg')}</span>` +
      `<span class="shooter-entry-copy">` +
      `<span class="shooter-entry-title">泡泡枪打气球</span>` +
      `<span class="shooter-entry-sub">点一下气球，泡泡炮发射大泡泡</span>` +
      `</span><span class="shooter-entry-go">开玩</span>`;
    card.onclick = () => showLevelSelect('shooter');
    container.appendChild(card);
  }

  // 今日推荐：每次回首页重算（跨组到期复习词 + 1 个推荐组的新词）
  // 说明卡写清「复习几个 / 新词几个来自哪组」+ 新词预览，让人看得懂在推荐什么
  const today = SpacedRep.buildTodayLevel(tier || undefined);
  if (today) {
    const section = document.createElement('section');
    section.className = 'level-group';
    const head = document.createElement('div');
    head.className = 'level-group-head';
    head.innerHTML = `<span class="level-group-title">${iconImg('assets/icons/ui/star.svg', 'group-icon')} 今日推荐</span>` +
      `<span class="level-group-sub">Today's pick · 复习 + 新词</span>`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'level-btn today-btn';

    const catOf = (key) => LEVEL_CATEGORIES.find(c => c.basic === key);
    const reviewItems = today.items.slice(0, today.reviewCount);
    const newItems = today.items.slice(today.reviewCount);
    const reviewGroups = [...new Set(reviewItems.map(it => (catOf(it._levelKey) || {}).topic).filter(Boolean))];
    const newGroups = [...new Set(newItems.map(it => it._levelKey).filter(Boolean))];

    const parts = [];
    if (today.reviewCount) {
      const names = reviewGroups.slice(0, 3).join('、') + (reviewGroups.length > 3 ? ' 等' : '');
      parts.push(`先复习 <b>${today.reviewCount}</b> 个快忘的词（来自 ${names}）`);
    }
    if (today.newCount) {
      const names = newGroups.map(k => {
        const c = catOf(k);
        return c ? `${iconImg(c.icon, 'today-icon')} ${c.topic}` : '';
      }).filter(Boolean).join('、');
      parts.push(`${today.reviewCount ? '再' : ''}学 <b>${today.newCount}</b> 个新词（来自 ${names}）`);
    }
    const preview = (newItems.length ? newItems : reviewItems)
      .map(it => `<span class="today-word">${VocabPreview._pic(it)}${it.en}</span>`)
      .join('');

    btn.innerHTML = `<span class="today-desc">${parts.join('，')}</span>` +
      `<span class="today-words">${preview}</span>`;
    btn.onclick = () => startSelected(SpacedRep.buildTodayLevel(tier || undefined) || today);
    section.appendChild(head);
    section.appendChild(btn);
    container.appendChild(section);
  }

  // 整页按大类分区：大类标题一行 + 该大类的子类卡片一排（全部铺开）
  LEVEL_GROUPS.forEach(group => {
    const cats = group.topics
      .map(key => LEVEL_CATEGORIES.find(c => c.basic === key))
      .filter(cat => cat && LEVELS[cat.basic] && itemsOf(cat.basic).length >= 2);
    if (!cats.length) return;

    const section = document.createElement('section');
    section.className = 'level-group';
    const head = document.createElement('div');
    head.className = 'level-group-head';
    head.innerHTML = `<span class="level-group-title">${iconImg(group.icon, 'group-icon')} ${group.topic}</span>` +
      `<span class="level-group-sub">${group.nameEn} · ${cats.length} 组</span>`;
    const grid = document.createElement('div');
    grid.className = 'level-group-grid';
    cats.forEach(cat => grid.appendChild(makeBtn(cat.basic, cat.icon, cat.topic)));
    section.appendChild(head);
    section.appendChild(grid);
    container.appendChild(section);
  });
}

// 输入模式判定：?input=touch|camera 覆盖，否则按 pointer 类型自动（手机/平板→touch）
function detectInputMode() {
  const q = new URLSearchParams(location.search).get('input');
  if (q === 'touch' || q === 'camera') return q;
  return matchMedia('(pointer: coarse)').matches ? 'touch' : 'camera';
}

// 桌面无摄像头兜底：鼠标位置即光标
function bindMouseInput(game) {
  const canvas = document.getElementById('game-canvas');
  canvas.addEventListener('mousemove', (e) => {
    game.handCursor.leftHand.x = e.clientX;
    game.handCursor.leftHand.y = e.clientY;
    game.handCursor.leftHand.visible = true;
  });
}

// 移动端：只认第一根手指（第二指忽略，避免误触）；touchstart 计 dwell，touchend 隐藏光标
function bindTouchInput(game) {
  const canvas = document.getElementById('game-canvas');
  const hand = game.handCursor.leftHand;
  let primaryId = null;
  const place = (t) => {
    if (t) { hand.x = t.x; hand.y = t.y; hand.visible = true; }
    else hand.visible = false;
  };
  const onStartMove = (e) => {
    e.preventDefault();
    if (game.playMode === 'shooter') return; // 泡泡枪模式走点按开火，不参与经典蓄力
    if (primaryId === null) primaryId = e.touches[0].identifier;
    const t = [...e.touches].find(t => t.identifier === primaryId);
    place(t ? { x: t.clientX, y: t.clientY } : null);
  };
  const onEnd = (e) => {
    if (game.playMode === 'shooter') return;
    for (const t of e.changedTouches) {
      if (t.identifier !== primaryId) continue;
      primaryId = null;
      place(null);
      game.onTouchRelease(); // 短按未蓄满：提示"多按一会儿"
    }
  };
  canvas.addEventListener('touchstart', onStartMove, { passive: false });
  canvas.addEventListener('touchmove', onStartMove, { passive: false });
  canvas.addEventListener('touchend', onEnd);
  canvas.addEventListener('touchcancel', onEnd);
}

// 泡泡枪：点按一次即请求开火（只认第一根手指；瞄准/飞行锁定或经典模式都忽略）
function bindShooterInput(game) {
  const canvas = document.getElementById('game-canvas');
  let primaryId = null;
  const onStart = (e) => {
    e.preventDefault();
    if (game.playMode !== 'shooter') return;
    if (primaryId !== null) return; // 多指忽略
    const t = (e.changedTouches && e.changedTouches.length ? e.changedTouches[0] : e.touches[0]);
    if (!t) return;
    primaryId = t.identifier;
    if (!game.canShooterFire()) return; // 瞄准/飞行/答对过场期间不重复触发
    game.requestFire(t.clientX, t.clientY);
  };
  const onEnd = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier !== primaryId) continue;
      primaryId = null;
      break;
    }
  };
  canvas.addEventListener('touchstart', onStart, { passive: false });
  canvas.addEventListener('touchend', onEnd);
  canvas.addEventListener('touchcancel', onEnd);
}

// levelKeyOrLevel：普通关卡传 key，今日推荐传临时关卡对象
// mode：classic=经典戳戳，shooter=泡泡枪打气球
async function startGame(levelKeyOrLevel, mode) {
  const level = typeof levelKeyOrLevel === 'string' ? LEVELS[levelKeyOrLevel] : levelKeyOrLevel;
  const playMode = mode === 'shooter' ? 'shooter' : 'classic';
  homeFlash = '';
  const tier = typeof Difficulty !== 'undefined' ? Difficulty.current() : null;
  const trialBadge = document.getElementById('trial-badge');
  if (trialBadge) {
    trialBadge.hidden = !(tier && Difficulty.access('balloon', tier) === 'trial');
  }
  // 预载只针对当前档词池（临时关卡自带已过滤 items）
  const levelView = (tier && typeof levelKeyOrLevel === 'string')
    ? Object.assign({}, level, { key: levelKeyOrLevel, tier: tier })
    : level;
  document.getElementById('level-screen').style.display = 'none';
  document.getElementById('game-canvas').style.display = 'block';
  document.getElementById('score-display').style.display = 'block';
  document.getElementById('game-buttons').style.display = 'flex';
  document.getElementById('color-hint').classList.toggle('shooter-top', playMode === 'shooter');

  // 预加载图片
  await preloadLevelImages(levelView);
  AudioManager.preloadLevel(levelView); // 预录语音后台预热，不阻塞开局

  const canvas = document.getElementById('game-canvas');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  if (!game) {
    game = new Game(canvas);
    renderer = new Renderer(game); // 渲染层：只读 game 状态绘制

    game.inputMode = inputMode;
    if (inputMode === 'touch') {
      bindTouchInput(game); // 手机/平板：跳过摄像头，手指戳
      bindShooterInput(game); // 泡泡枪模式：点按开火（与经典互斥，按 playMode 分流）
    } else {
      // 桌面：摄像头挥手；不可用则退鼠标
      try {
        await Camera.init();
      } catch (e) {
        console.warn('Camera not available:', e.message);
        bindMouseInput(game);
      }
    }
  }

  game.playMode = playMode;
  if (playMode === 'shooter') {
    game.handCursor.leftHand.visible = false;
    game.handCursor.rightHand.visible = false;
  }

  startLoop();
  game.setLevel(levelKeyOrLevel);
  Analytics.track('level_start', {
    level: typeof levelKeyOrLevel === 'string' ? levelKeyOrLevel : (level.key || '__today__'),
    mode: playMode,
  });
}

// === 主循环生命周期：显式启停，首页/退出不空转 ===

function loop() {
  game.update();
  renderer.draw();
  rafId = requestAnimationFrame(loop);
}

function startLoop() {
  if (rafId === null) rafId = requestAnimationFrame(loop);
}

function stopLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

// === 角色管理 ===

function getProfiles() {
  try {
    return JSON.parse(localStorage.getItem('balloon-profiles') || '["Luna"]');
  } catch (e) { return ['Luna']; }
}

function saveProfiles(profiles) {
  localStorage.setItem('balloon-profiles', JSON.stringify(profiles));
}

function migrateOldData() {
  // 如果已有角色列表，说明已迁移过
  if (localStorage.getItem('balloon-profiles')) return;
  // 如果有旧的无前缀数据，迁移到 Luna 名下
  const oldData = localStorage.getItem('balloon-learning-data');
  if (oldData) {
    localStorage.setItem('balloon-learning-data-Luna', oldData);
    localStorage.removeItem('balloon-learning-data');
  }
  const oldAnalytics = localStorage.getItem('balloon-analytics');
  if (oldAnalytics) {
    localStorage.setItem('balloon-analytics-Luna', oldAnalytics);
    localStorage.removeItem('balloon-analytics');
  }
  saveProfiles(['Luna']);
}

function switchProfile(name) {
  CONFIG.currentProfile = name;
  localStorage.setItem('balloon-current-profile', name);
  SpacedRep.init();
  Analytics.init();
  homeFlash = '';
  if (typeof Difficulty !== 'undefined') Difficulty.resolve({ search: '' });
  showLevelSelect(levelScreenView);
}

function initProfileSelector() {
  const container = document.getElementById('profile-list');
  const profiles = getProfiles();
  container.innerHTML = '';

  profiles.forEach(name => {
    const btn = document.createElement('button');
    btn.className = 'profile-btn' + (name === CONFIG.currentProfile ? ' active' : '');
    btn.textContent = name;
    btn.onclick = () => {
      switchProfile(name);
      initProfileSelector(); // 刷新高亮
    };

    const wrapper = document.createElement('span');
    wrapper.style.display = 'inline-flex';
    wrapper.style.alignItems = 'center';
    wrapper.style.gap = '2px';
    wrapper.appendChild(btn);

    // 删除按钮（至少保留1个角色）
    if (profiles.length > 1) {
      const del = document.createElement('span');
      del.className = 'profile-del';
      del.textContent = '✕';
      del.title = '删除 ' + name;
      del.onclick = (e) => {
        e.stopPropagation();
        if (!confirm('确定删除玩家「' + name + '」的所有学习记录吗？')) return;
        const newProfiles = profiles.filter(p => p !== name);
        saveProfiles(newProfiles);
        // 删除该角色的数据
        localStorage.removeItem('balloon-learning-data-' + name);
        localStorage.removeItem('balloon-analytics-' + name);
        // 如果删的是当前角色，切到第一个
        if (CONFIG.currentProfile === name) {
          switchProfile(newProfiles[0]);
        }
        initProfileSelector();
      };
      wrapper.appendChild(del);
    }

    container.appendChild(wrapper);
  });

  // 添加按钮
  const addBtn = document.createElement('button');
  addBtn.className = 'profile-add-btn';
  addBtn.textContent = '+';
  addBtn.title = '添加新玩家';
  addBtn.onclick = () => {
    const name = prompt('输入新玩家名字：');
    if (!name || !name.trim()) return;
    const trimmed = name.trim();
    if (profiles.includes(trimmed)) {
      alert('该玩家已存在');
      return;
    }
    profiles.push(trimmed);
    saveProfiles(profiles);
    switchProfile(trimmed);
    initProfileSelector();
  };
  container.appendChild(addBtn);
}

// 通关星星数调整（+/- 按钮 + 滚轮）
function initStarsToggle() {
  const display = document.getElementById('stars-value');
  const minStars = CONFIG.starsRange.min, maxStars = CONFIG.starsRange.max, step = 1;

  function updateDisplay() {
    display.textContent = CONFIG.starsToWin;
  }
  updateDisplay();

  document.getElementById('stars-minus').addEventListener('click', () => {
    CONFIG.starsToWin = Math.max(minStars, CONFIG.starsToWin - step);
    localStorage.setItem('starsToWin', CONFIG.starsToWin);
    updateDisplay();
  });
  document.getElementById('stars-plus').addEventListener('click', () => {
    CONFIG.starsToWin = Math.min(maxStars, CONFIG.starsToWin + step);
    localStorage.setItem('starsToWin', CONFIG.starsToWin);
    updateDisplay();
  });

  // 滚轮调整
  const container = document.getElementById('stars-toggle');
  container.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.deltaY < 0) {
      CONFIG.starsToWin = Math.min(maxStars, CONFIG.starsToWin + step);
    } else {
      CONFIG.starsToWin = Math.max(minStars, CONFIG.starsToWin - step);
    }
    localStorage.setItem('starsToWin', CONFIG.starsToWin);
    updateDisplay();
  }, { passive: false });
}

// 回上一级：大厅卡进入的泡泡枪回大厅，其他回气球开始页
function leaveToStart() {
  if (shooterEntry) {
    location.href = '../../index.html';
    return;
  }
  showLevelSelect('home');
}

// 通关后回到开始页（大厅进入的泡泡枪回大厅）；免费/已开通档位玩完一局点亮该档；试玩局不点亮并弹解锁卡
function startNextLevel() {
  if (typeof Difficulty !== 'undefined') {
    const tier = Difficulty.current();
    const acc = Difficulty.access('balloon', tier);
    if (acc === 'trial') {
      Difficulty.useTrial('balloon');
      homeFlash = '';
      if (shooterEntry) shooterEntry = false; // 试玩结束留在本页展示解锁卡
      leaveToStart();
      Difficulty.showUnlockCard({ gameId: 'balloon', reason: 'trial' });
      return;
    }
    if (acc === 'free' || acc === 'unlocked') {
      const res = Difficulty.markDone('balloon');
      const lv = Difficulty.LEVELS[tier];
      homeFlash = res.tierComplete
        ? '完成一局！戳气球的三档闯关全部点亮啦'
        : `完成一局！${tier} ${lv.name} 这一档已经点亮`;
    }
  }
  leaveToStart();
}

// 首页键盘导航
// 可聚焦区域：starsToggle（星星数）、levels（关卡按钮网格）
function initKeyboardNav() {
  // 当前聚焦区域: 'stars' | 'levels'
  let zone = 'levels';
  let levelIndex = 0;

  function getLevelBtns() {
    return Array.from(document.querySelectorAll('#level-buttons .level-btn'));
  }

  function highlightLevel(idx) {
    const btns = getLevelBtns();
    btns.forEach(b => b.style.outline = '');
    if (btns[idx]) {
      btns[idx].style.outline = '4px solid #133a73';
      btns[idx].scrollIntoView({ block: 'nearest' });
    }
  }
  function highlightStars() {
    document.getElementById('stars-toggle').style.outline = '4px solid #133a73';
  }
  function clearAll() {
    getLevelBtns().forEach(b => b.style.outline = '');
    document.getElementById('stars-toggle').style.outline = '';
  }

  function applyHighlight() {
    clearAll();
    if (zone === 'stars') highlightStars();
    else if (zone === 'levels') highlightLevel(levelIndex);
  }

  // 估算一行有几个按钮（首页按大类分区，同一套 grid 列宽：取第一个分区网格的行位置）
  function getCols() {
    const btns = Array.from(document.querySelectorAll('#level-buttons .level-group-grid .level-btn'));
    if (btns.length < 2) return 1;
    const firstTop = btns[0].offsetTop;
    for (let i = 1; i < btns.length; i++) {
      if (btns[i].offsetTop !== firstTop) return i;
    }
    return btns.length;
  }

  document.addEventListener('keydown', (e) => {
    // 只在首页生效；词汇预览弹层打开时让位给弹层
    if (document.getElementById('level-screen').style.display === 'none') return;
    if (VocabPreview.isOpen()) return;

    const key = e.key;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(key)) return;
    e.preventDefault();

    const levelBtns = getLevelBtns();
    const cols = getCols();

    if (key === 'ArrowUp') {
      if (zone === 'levels') {
        if (levelIndex - cols >= 0) {
          levelIndex -= cols;
        } else {
          zone = 'stars';
        }
      }
    } else if (key === 'ArrowDown') {
      if (zone === 'stars') {
        zone = 'levels';
        levelIndex = Math.min(levelIndex, levelBtns.length - 1);
      } else if (zone === 'levels') {
        if (levelIndex + cols < levelBtns.length) {
          levelIndex += cols;
        }
      }
    } else if (key === 'ArrowLeft') {
      if (zone === 'levels') {
        if (levelIndex > 0) levelIndex--;
      } else if (zone === 'stars') {
        document.getElementById('stars-minus').click();
      }
    } else if (key === 'ArrowRight') {
      if (zone === 'levels') {
        if (levelIndex < levelBtns.length - 1) levelIndex++;
      } else if (zone === 'stars') {
        document.getElementById('stars-plus').click();
      }
    } else if (key === 'Enter' || key === ' ') {
      if (zone === 'levels' && levelBtns[levelIndex]) {
        levelBtns[levelIndex].click();
      }
    }

    applyHighlight();
  });
}

// === 词汇预览：封面入口 → 全屏弹层（分组 + 图片 + 英文 + 中文 + 点击发音） ===

const VocabPreview = {
  _built: false,
  _renderedTier: null,
  _current: null,
  _playingEl: null,
  _playToken: 0,

  init() {
    const btn = document.getElementById('vocab-open-btn');
    if (btn) btn.addEventListener('click', () => this.open());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen()) this.close();
    });
  },

  isOpen() {
    const el = document.getElementById('vocab-preview');
    return !!el && el.classList.contains('open');
  },

  _tier() {
    return typeof Difficulty !== 'undefined' ? Difficulty.current() : null;
  },

  _itemsOf(tier) {
    const cat = this._current;
    if (!cat) return [];
    return resolveLevelItems(LEVELS[cat.basic], tier || undefined);
  },

  _build() {
    if (this._built) return;
    this._built = true;
    const overlay = document.createElement('div');
    overlay.id = 'vocab-preview';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `
      <div class="vocab-panel">
        <header class="vocab-head">
          <div class="vocab-heading">
            <div class="vocab-title">${iconImg('assets/icons/ui/book.svg', 'vocab-title-icon')} 词汇预览</div>
            <div class="vocab-sub" id="vocab-summary"></div>
          </div>
          <button class="vocab-close" id="vocab-close" type="button" title="关闭" aria-label="关闭"><img src="assets/icons/ui/close.svg" alt=""></button>
        </header>
        <div class="vocab-groups" id="vocab-groups"></div>
        <div class="vocab-body">
          <div class="vocab-group-title" id="vocab-group-title"></div>
          <div class="vocab-grid" id="vocab-grid"></div>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    document.getElementById('vocab-close').addEventListener('click', () => this.close());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });
  },

  // 按当前档重建专题分组（词汇预览与首页同池：当前档 < 2 词的专题不显示）
  _renderGroups(tier) {
    const groups = document.getElementById('vocab-groups');
    groups.innerHTML = '';
    let groupCount = 0;
    let wordCount = 0;
    // 按首页同一套两级分组排：大类小标题 + 该大类下的专题
    const catByKey = new Map(LEVEL_CATEGORIES.map((c) => [c.basic, c]));
    LEVEL_GROUPS.forEach((g) => {
      const cats = g.topics.map((k) => catByKey.get(k))
        .filter((cat) => cat && LEVELS[cat.basic] && resolveLevelItems(LEVELS[cat.basic], tier || undefined).length >= 2);
      if (!cats.length) return;
      const head = document.createElement('div');
      head.className = 'vg-head';
      head.innerHTML = `${iconImg(g.icon, 'vg-head-icon')} ${g.topic}`;
      groups.appendChild(head);
      cats.forEach((cat) => {
        const lv = LEVELS[cat.basic];
        const items = resolveLevelItems(lv, tier || undefined);
        groupCount++;
        wordCount += items.length;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'vocab-group-btn';
        b.dataset.key = cat.basic;
        b.innerHTML = `<span class="vg-icon">${iconImg(cat.icon)}</span><span>${cat.topic}</span><span class="vg-count">${items.length}</span>`;
        b.addEventListener('click', () => this._showGroup(cat));
        groups.appendChild(b);
      });
    });
    document.getElementById('vocab-summary').textContent =
      `${groupCount} 组 · ${wordCount} 词 · 点卡片听发音`;
  },

  _pic(item) {
    if (item.display && item.display.startsWith('assets/')) {
      return `<img src="${item.display}" alt="${item.id}" loading="lazy">`;
    }
    if (item.display) {
      const cls = /^[0-9]+$/.test(item.display) ? 'num' : 'emoji';
      return `<span class="${cls}">${item.display}</span>`;
    }
    return `<span class="swatch" style="background:${item.color}"></span>`;
  },

  _showGroup(cat) {
    this._current = cat;
    this._clearPlaying();
    AudioManager.stopSpeech();
    document.querySelectorAll('#vocab-groups .vocab-group-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.key === cat.basic);
    });
    const lv = LEVELS[cat.basic];
    const items = resolveLevelItems(lv, this._tier() || undefined);
    document.getElementById('vocab-group-title').innerHTML =
      `<span class="vocab-group-icon">${iconImg(cat.icon)}</span> ${cat.topic} <small>${items.length} 个词 · 点卡片发音</small>`;

    const grid = document.getElementById('vocab-grid');
    grid.innerHTML = '';
    items.forEach((item) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'vocab-card';
      card.innerHTML = `<span class="vocab-pic">${this._pic(item)}</span>` +
        `<span class="vocab-en">${item.label}</span>` +
        `<span class="vocab-cn">${item.cn || ''}</span>`;
      card.addEventListener('click', () => this._speak(item, lv, card));
      grid.appendChild(card);
    });
    grid.scrollTop = 0;
  },

  _speak(item, lv, card) {
    this._clearPlaying();
    const token = ++this._playToken;
    card.classList.add('playing');
    this._playingEl = card;
    const text = lv.correctSay ? lv.correctSay(item) : item.id;
    AudioManager.speak(text, () => {
      if (token === this._playToken) this._clearPlaying();
    });
  },

  _clearPlaying() {
    if (this._playingEl) this._playingEl.classList.remove('playing');
    this._playingEl = null;
  },

  open() {
    this._build();
    const tier = this._tier();
    const overlay = document.getElementById('vocab-preview');
    overlay.classList.add('open');
    if (this._renderedTier !== tier) {
      this._renderedTier = tier;
      this._current = null;
      this._renderGroups(tier);
    }
    if (!this._current) {
      const first = LEVEL_CATEGORIES.find((c) => LEVELS[c.basic] && resolveLevelItems(LEVELS[c.basic], tier || undefined).length >= 2);
      if (first) this._showGroup(first);
    }
  },

  close() {
    const overlay = document.getElementById('vocab-preview');
    if (overlay) overlay.classList.remove('open');
    this._playToken++;
    this._clearPlaying();
    AudioManager.stopSpeech();
  },
};
