// main.js — 入口胶水：初始化、事件绑定与清理

let game = null;

// 拦截 iOS/Safari 双指捏合缩放：仅在未放大时拦截，已放大则允许捏回 1x
const _isZoomed = () => window.visualViewport && visualViewport.scale > 1.01;
['gesturestart', 'gesturechange'].forEach((ev) => {
  document.addEventListener(ev, (e) => { if (!_isZoomed()) e.preventDefault(); }, { passive: false, capture: true });
});
document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1 && !_isZoomed()) e.preventDefault();
}, { passive: false, capture: true });

function renderGame() {
  if (game) UI.render(game.snapshot());
}

function bindTap(id, action) {
  document.getElementById(id).addEventListener('click', () => {
    if (game) action(game);
  });
}

window.addEventListener('DOMContentLoaded', () => {
  const pool = parseItemsParam(location.search);
  UI.init();
  AudioManager.init();
  const speaker = {
    speak: (text) => AudioManager.speak(text),
    stop: () => AudioManager.stopSpeech(),
    preload: (orders) => AudioManager.preloadSession(orders),
  };
  game = new Game({
    speaker,
    onChange: renderGame,
    itemIds: pool,
    onComplete: (result) => MarketTransport.complete(result),
  });
  UI.buildShelf(pool, (itemId) => {
    if (game) game.tapItem(itemId);
  });
  bindTap('btn-start', (g) => g.startSession());
  bindTap('customer-bubble', (g) => g.replayOrder());
  bindTap('btn-checkout', (g) => g.tapCheckout());
  bindTap('btn-play-again', (g) => g.playAgain());
  bindTap('btn-home', (g) => g.setState(GameState.IDLE));
  document.getElementById('customer-bubble').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (game) game.replayOrder();
  });
  renderGame();
});

window.addEventListener('pagehide', () => {
  if (game) game.destroy();
});
