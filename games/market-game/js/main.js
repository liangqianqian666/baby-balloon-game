// main.js — 入口胶水：初始化、事件绑定与清理

let game = null;
let homeFlash = '';       // 回首页/结算的绿色提示条（完成一局点亮档位）
let currentPreset = null; // 本档预设（按局生效，不写回 CONFIG）
let currentPool = null;   // 当前档商品池（?items= ∩ 档位池，<2 回退档位池）

// 拦截 iOS/Safari 双指捏合缩放：仅在未放大时拦截，已放大则允许捏回 1x
const _isZoomed = () => window.visualViewport && visualViewport.scale > 1.01;
['gesturestart', 'gesturechange'].forEach((ev) => {
  document.addEventListener(ev, (e) => { if (!_isZoomed()) e.preventDefault(); }, { passive: false, capture: true });
});
document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1 && !_isZoomed()) e.preventDefault();
}, { passive: false, capture: true });

const hasDifficulty = () => typeof Difficulty !== 'undefined';

function tierOf() {
  return hasDifficulty() ? Difficulty.current() : null;
}

function computePool(preset) {
  const tierPool = tierItemIds(preset.itemTiers);
  return resolveMarketPool(parseItemsParam(location.search), tierPool);
}

function upgradePool(pool) {
  return pool && pool.length ? pool : parseItemsParam(location.search);
}

function applyFlash(state) {
  const home = document.getElementById('home-flash');
  const complete = document.getElementById('complete-flash');
  const showHome = state === GameState.IDLE && !!homeFlash;
  const showComplete = state === GameState.COMPLETE && !!homeFlash;
  if (home) { home.hidden = !showHome; home.textContent = showHome ? homeFlash : ''; }
  if (complete) { complete.hidden = !showComplete; complete.textContent = showComplete ? homeFlash : ''; }
}

function setTrialBadge() {
  const badge = document.getElementById('trial-badge');
  if (!badge) return;
  const trial = hasDifficulty() && Difficulty.access('market', tierOf()) === 'trial';
  badge.hidden = !trial;
}

// 档位条 / 开始按钮按当前点亮与试玩状态刷新（完成一局或试玩后用）
function refreshTrack() {
  if (!hasDifficulty()) return;
  const tier = Difficulty.current();
  const track = document.getElementById('tier-track');
  const startBtn = document.getElementById('btn-start');
  if (track) Difficulty.mountTrack(track, 'market');
  if (startBtn) {
    const acc = Difficulty.access('market', tier);
    startBtn.textContent = acc === 'locked' ? '试玩已用完 · 去解锁' : (acc === 'trial' ? '试玩这一档 →' : '开始玩 →');
  }
}

function renderGame() {
  if (!game) return;
  UI.render(game.snapshot());
  if (game.state === GameState.IDLE) refreshTrack();
  applyFlash(game.state);
  setTrialBadge();
}

function handleComplete(result) {
  MarketTransport.complete(result);
  if (game) applyFlash(game.state);
  if (!hasDifficulty()) return;
  const tier = Difficulty.current();
  const acc = Difficulty.access('market', tier);
  if (acc === 'trial') {
    Difficulty.useTrial('market');
    homeFlash = '';
    if (game && game.state === GameState.COMPLETE) game.backToStart();
    Difficulty.showUnlockCard({ gameId: 'market', reason: 'trial' });
    return;
  }
  if (acc === 'free' || acc === 'unlocked') {
    const res = Difficulty.markDone('market');
    const lv = Difficulty.LEVELS[tier];
    homeFlash = res.tierComplete
      ? '完成一局！迷你超市的三档闯关全部点亮啦'
      : `完成一局！${tier} ${lv.name} 这一档已经点亮`;
    if (game) applyFlash(game.state);
  }
}

function buildGame(pool, preset) {
  if (game) game.destroy();
  const speaker = {
    speak: (text) => AudioManager.speak(text),
    stop: () => AudioManager.stopSpeech(),
    preload: (orders) => AudioManager.preloadSession(orders),
  };
  game = new Game({
    speaker,
    onChange: renderGame,
    itemIds: pool,
    preset: preset || undefined,
    onComplete: handleComplete,
  });
  UI.buildShelf(pool, (itemId) => {
    if (game) game.tapItem(itemId);
  });
}

function tierDesc(tier) {
  const acc = Difficulty.access('market', tier);
  if (tier === 'S1') return 'S1 启蒙：4 个常见商品，每单 1–2 个，只问 "I want … please."（免费）';
  if (tier === 'S2') return 'S2 基础：全部 8 个商品，每单 1–3 个，"I want" / "Can I have" 两种问法（免费）';
  return acc === 'unlocked'
    ? 'S3 进阶：全部 8 个商品，每单 1–5 个，点错的商品下一单还会出现（已开通）'
    : 'S3 进阶：全部 8 个商品，每单 1–5 个，点错的商品下一单还会出现（高阶档 · 可试玩 1 局）';
}

// 首页 = 档位条 + 当前档说明 + 开始按钮 + 当前档货架（切档/开通后重渲染）
function refreshHome() {
  if (!hasDifficulty()) return;
  const tier = Difficulty.current();
  currentPreset = Difficulty.preset('market', tier);
  currentPool = computePool(currentPreset);
  const track = document.getElementById('tier-track');
  const desc = document.getElementById('tier-desc');
  const startBtn = document.getElementById('btn-start');
  if (track) Difficulty.mountTrack(track, 'market');
  if (desc) desc.textContent = tierDesc(tier);
  if (startBtn) {
    const acc = Difficulty.access('market', tier);
    startBtn.textContent = acc === 'locked' ? '试玩已用完 · 去解锁' : (acc === 'trial' ? '试玩这一档 →' : '开始玩 →');
  }
  buildGame(currentPool, currentPreset);
  renderGame();
  applyFlash(GameState.IDLE);
}

function bindTap(id, action) {
  document.getElementById(id).addEventListener('click', () => {
    if (game) action(game);
  });
}

window.addEventListener('DOMContentLoaded', () => {
  UI.init();
  AudioManager.init();
  if (hasDifficulty()) Difficulty.resolve({ search: location.search });

  bindTap('btn-start', (g) => {
    if (hasDifficulty()) {
      const acc = Difficulty.access('market', Difficulty.current());
      if (acc === 'locked') {
        Difficulty.showUnlockCard({ gameId: 'market', reason: 'used' });
        return;
      }
    }
    homeFlash = '';
    g.startSession();
  });
  bindTap('customer-bubble', (g) => g.replayOrder());
  bindTap('btn-checkout', (g) => g.tapCheckout());
  bindTap('btn-play-again', (g) => {
    homeFlash = '';
    g.playAgain();
  });
  bindTap('btn-back', (g) => g.backToStart());
  document.getElementById('customer-bubble').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (game) game.replayOrder();
  });

  if (hasDifficulty()) {
    Difficulty.onChange(() => {
      homeFlash = '';
      refreshHome();
    });
    refreshHome();
  } else {
    const pool = upgradePool(null);
    buildGame(pool, null);
    renderGame();
  }
});

window.addEventListener('pagehide', () => {
  if (game) game.destroy();
});
