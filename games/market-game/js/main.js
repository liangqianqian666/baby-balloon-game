// main.js — 入口胶水：初始化、事件绑定与清理

let game = null;
let introTimer = null;
let advanceTimer = null;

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

function clearTimers() {
  if (introTimer) clearTimeout(introTimer);
  if (advanceTimer) clearTimeout(advanceTimer);
  introTimer = null;
  advanceTimer = null;
}

function scheduleIntro() {
  if (introTimer) clearTimeout(introTimer);
  introTimer = setTimeout(() => {
    introTimer = null;
    if (game && game.beginPicking()) renderGame();
  }, CONFIG.introDelayMs);
}

function startSession() {
  if (!game || !game.startSession()) return;
  clearTimers();
  renderGame();
  scheduleIntro();
}

function onCheckout() {
  if (!game || !game.tapCheckout()) return;
  renderGame();
  if (advanceTimer) clearTimeout(advanceTimer);
  advanceTimer = setTimeout(() => {
    advanceTimer = null;
    if (!game || !game.nextOrder()) return;
    renderGame();
    if (game.state === GameState.ORDER_INTRO) scheduleIntro();
  }, CONFIG.orderAdvanceDelayMs);
}

window.addEventListener('DOMContentLoaded', () => {
  UI.init();
  game = new Game();
  UI.buildShelf((itemId) => {
    if (game && game.tapItem(itemId)) renderGame();
  });
  document.getElementById('btn-start').addEventListener('click', startSession);
  document.getElementById('btn-checkout').addEventListener('click', onCheckout);
  renderGame();
});

window.addEventListener('pagehide', clearTimers);
