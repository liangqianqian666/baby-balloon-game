// main.js — 入口胶水：初始化、事件绑定与清理

let game = null;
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

function computePool(preset) {
  const tierPool = tierItemIds(preset.itemTiers);
  return resolveMarketPool(parseItemsParam(location.search), tierPool);
}

function renderGame() {
  if (!game) return;
  UI.render(game.snapshot());
}

function handleComplete(result) {
  MarketTransport.complete(result);
  if (hasDifficulty()) Difficulty.finishRound('market');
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

// 首页 = 开始按钮 + 按当前自动难度的货架（难度变了重渲染）
function refreshHome() {
  if (!hasDifficulty()) return;
  currentPreset = Difficulty.preset('market', Difficulty.current());
  currentPool = computePool(currentPreset);
  buildGame(currentPool, currentPreset);
  renderGame();
}

function bindTap(id, action) {
  document.getElementById(id).addEventListener('click', () => {
    if (game) action(game);
  });
}

window.addEventListener('DOMContentLoaded', () => {
  UI.init();
  AudioManager.init();
  if (hasDifficulty()) Difficulty.resolve();

  bindTap('btn-start', (g) => {
    g.startSession();
  });
  bindTap('customer-bubble', (g) => g.replayOrder());
  bindTap('btn-checkout', (g) => g.tapCheckout());
  bindTap('btn-play-again', (g) => {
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
      refreshHome();
    });
    refreshHome();
  } else {
    buildGame(parseItemsParam(location.search), null);
    renderGame();
  }
});

window.addEventListener('pagehide', () => {
  if (game) game.destroy();
});
