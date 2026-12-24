// main.js — 入口胶水：拼读会话 ↔ 音频 ↔ 词条进度 ↔ UI
(function () {
  // 拦截 iOS/Safari 双指捏合缩放（缩放会导致布局被裁切）；已放大时放行让双指捏回 1x
  function blockPinchZoom() {
    const zoomed = () => (window.visualViewport && window.visualViewport.scale > 1.01);
    ['gesturestart', 'gesturechange'].forEach(ev => {
      document.addEventListener(ev, (e) => { if (!zoomed()) e.preventDefault(); }, { passive: false, capture: true });
    });
    document.addEventListener('touchmove', (e) => {
      if (e.touches.length > 1 && !zoomed()) e.preventDefault();
    }, { passive: false, capture: true });
  }

  window.addEventListener('DOMContentLoaded', () => {
    blockPinchZoom();
    if (typeof Difficulty !== 'undefined') Difficulty.resolve();
    // 站 3 会拼读是 VIP 内容：读同域账号权益；未注册 → 注册引导，已注册到期 → 解锁卡
    if (typeof Vip !== 'undefined') Vip.enforce('phonics', { fallbackHref: '../../games.html' });
    AudioManager.init();

    let session = null;
    let wasRevealed = false;
    let wasRoundComplete = false;

    // 接同一后台难度层：拼读三档预设目前同内容（roundSize 6）
    const preset = (typeof Difficulty !== 'undefined') ? Difficulty.preset('phonics', Difficulty.current()) : null;
    const sessionConfig = preset ? Object.assign({}, CONFIG, { roundSize: preset.roundSize || CONFIG.roundSize }) : CONFIG;
    session = createSlideSession({
      words: WORDS,
      config: sessionConfig,
      audio: AudioManager,
      timers: {
        setTimeout: (fn, ms) => window.setTimeout(fn, ms),
        clearTimeout: (id) => window.clearTimeout(id),
      },
      rand: Math.random,
      onUpdate: (snap) => {
        if (snap.revealed && !wasRevealed) {
          AudioManager.playCheer();
          PhonicsProgress.record(snap.wordId);
        }
        if (snap.roundComplete && !wasRoundComplete) {
          AudioManager.playCheer();
          if (typeof Difficulty !== 'undefined') Difficulty.finishRound('phonics');
        }
        wasRevealed = snap.revealed;
        wasRoundComplete = snap.roundComplete;
        PhonicsUI.render(snap);
      },
    });

    PhonicsUI.init({
      onLetter: (i) => { PhonicsUI.stopHint(); session.tapLetter(i); },
      onSlide: () => { PhonicsUI.stopHint(); session.slide(); },
      onSkip: () => { PhonicsUI.stopHint(); session.skip(); },
      onReplay: () => { wasRevealed = false; wasRoundComplete = false; session.replay(); },
    });

    session.startRound();
    window.addEventListener('pagehide', () => { session.destroy(); });
  });
})();
