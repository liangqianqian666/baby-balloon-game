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

window.addEventListener('DOMContentLoaded', () => {
  UI.init();
  game = new Game();
  UI.buildShelf((itemId) => {
    if (!game) return;
    game.tapItem(itemId);
    renderGame();
  });
  document.getElementById('btn-start').addEventListener('click', () => {
    if (game && game.startSession()) renderGame();
  });
  document.getElementById('customer-bubble').addEventListener('click', () => {
    if (game && game.replayOrder()) renderGame();
  });
  document.getElementById('btn-checkout').addEventListener('click', () => {
    if (game && game.tapCheckout()) renderGame();
  });
  renderGame();
});

// 页面退出：清掉托管定时器、停止语音
window.addEventListener('pagehide', () => {
  if (game) game.destroy();
});
