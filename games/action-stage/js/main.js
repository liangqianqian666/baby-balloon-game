// main.js — 入口胶水：初始化、口令流程编排、音频与计时器

// 拦截 iOS/Safari 双指捏合缩放：仅在未缩放时拦截；已放大则放行，允许用户双指捏回 1x
const _zoomed = () => (window.visualViewport && visualViewport.scale > 1.01);
['gesturestart', 'gesturechange'].forEach((ev) => {
  document.addEventListener(ev, (e) => { if (!_zoomed()) e.preventDefault(); }, { passive: false, capture: true });
});
document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1 && !_zoomed()) e.preventDefault();
}, { passive: false, capture: true });

let session = null;
let currentProfile = Progress.DEFAULT_PROFILE;
let homeFlash = '';   // 回首页/结算的绿色提示条（完成一局点亮档位）
let askTimer = null;
let advanceTimer = null;
let flowToken = 0;    // 换局/回首页自增：作废旧的语音回调与动画回调

const hasDifficulty = () => typeof Difficulty !== 'undefined';

function refreshProfiles() {
  currentProfile = Progress.currentProfile(localStorage);
  UI.renderProfiles(Progress.getProfiles(localStorage), currentProfile, {
    onSwitch: (name) => {
      Progress.setCurrentProfile(localStorage, name);
      if (hasDifficulty()) Difficulty.resolve({ search: '' });
      refreshProfiles();
      if (!UI.els.home.hidden) refreshHome();
    },
    onAdd: () => {
      const input = prompt('输入新玩家名字：');
      const name = input ? input.trim() : '';
      if (!name) return;
      if (!Progress.addProfile(localStorage, name)) {
        if (Progress.getProfiles(localStorage).indexOf(name) >= 0) alert('该玩家已存在');
        return;
      }
      Progress.setCurrentProfile(localStorage, name);
      if (hasDifficulty()) Difficulty.resolve({ search: '' });
      refreshProfiles();
      if (!UI.els.home.hidden) refreshHome();
    },
  });
}

function clearTimers() {
  if (askTimer) { clearTimeout(askTimer); askTimer = null; }
  if (advanceTimer) { clearTimeout(advanceTimer); advanceTimer = null; }
}

// 念当前题口令（先 Listen! 再短语）
function askCurrent() {
  if (!session) return;
  UI.renderPlay(session, { onPick: pick });
  const item = ActionSession.current(session);
  if (!item) return;
  const ph = PHRASES[item.targetId];
  AudioManager.stopSpeech();
  clearTimers();
  const epoch = flowToken;
  const index = session.index;
  askTimer = setTimeout(() => {
    askTimer = null;
    if (epoch !== flowToken || !session || session.index !== index || session.revealed) return;
    AudioManager.speak(CONFIG.uiTexts.listen + ' ' + ph.text);
  }, CONFIG.listenLeadMs);
}

function replay() {
  if (!session || session.revealed) return;
  const item = ActionSession.current(session);
  if (!item) return;
  clearTimers();
  AudioManager.speak(PHRASES[item.targetId].text);
}

function advance() {
  clearTimers();
  if (!session) return;
  const epoch = flowToken;
  const done = ActionSession.next(session);
  if (done) { finishRound(); return; }
  if (epoch !== flowToken) return;
  askCurrent();
}

function pick(phraseId) {
  if (!session || session.revealed) return;
  const item = ActionSession.current(session);
  const result = ActionSession.pick(session, phraseId);
  if (result.ignored) return;
  clearTimers();
  AudioManager.stopSpeech();
  if (!result.correct) {
    UI.renderPlay(session, { onPick: pick });
    UI.shakeCard(phraseId);
    // 字幕说明点错的这张是什么（英文 + 中文），帮孩子分辨
    UI.showCaption(phraseId, CONFIG.uiTexts.tryAgain + ' 这张是');
    AudioManager.speak(CONFIG.uiTexts.tryAgain + ' ' + PHRASES[item.targetId].text);
    return;
  }
  const epoch = flowToken;
  const index = session.index;
  const ph = PHRASES[item.targetId];
  UI.renderPlay(session, { onPick: pick });
  // 点对：CC 演动作动图 + 语音 Great! 和短语同时进行；两者都放完再短停 revealDelayMs 自动下一题
  const epochOk = () => epoch === flowToken && session && session.index === index;
  let animDone = false;
  let speechDone = false;
  const tryNext = () => {
    if (animDone && speechDone && epochOk()) {
      advanceTimer = setTimeout(advance, CONFIG.revealDelayMs);
    }
  };
  const stepMs = CONFIG.stepAnimMs * (ph.steps.length > 1 ? 1 : CONFIG.stepLoops);
  UI.playAction(ph.steps, stepMs, () => { animDone = true; tryNext(); });
  AudioManager.speak(CONFIG.uiTexts.great + ' ' + ph.text, () => { speechDone = true; tryNext(); });
}

// 换一个：跳过当前题，不记练习
function skipCurrent() {
  if (!session || session.revealed) return;
  clearTimers();
  AudioManager.stopSpeech();
  const done = ActionSession.skip(session);
  if (done) { finishRound(); return; }
  askCurrent();
}

function setSettleFlash(text) {
  const el = document.getElementById('settle-flash');
  if (!el) return;
  el.hidden = !text;
  el.textContent = text || '';
}

function finishRound() {
  clearTimers();
  AudioManager.stopSpeech();
  flowToken += 1;
  if (session) Progress.recordRound(localStorage, currentProfile, session.practiced, Date.now());
  const practiced = session ? session.practiced.slice() : [];
  session = null;
  let settleFlash = '';
  if (hasDifficulty()) {
    const r = Difficulty.finishRound('action');
    if (r.trial) {
      homeFlash = '';
      UI.show('home');
      refreshHome();
      Difficulty.showUnlockCard({ gameId: 'action', reason: 'trial' });
      return;
    }
    if (r.flash) {
      homeFlash = r.flash;
      settleFlash = r.flash;
    }
  }
  setSettleFlash(settleFlash);
  UI.renderSettle(practiced);
  UI.show('settle');
}

function tierDesc(tier) {
  const acc = Difficulty.access('action', tier);
  if (tier === 'S1') return 'S1 启蒙：单步动作 · 2 张动作卡里点出听到的那张（免费）';
  if (tier === 'S2') return 'S2 基础：12 条单步动作 · 3 张动作卡里点出听到的那张（免费）';
  return acc === 'unlocked'
    ? 'S3 进阶：两连指令（拍手再跳）· 3 张动作卡（已开通）'
    : 'S3 进阶：两连指令（拍手再跳）· 3 张动作卡（高阶档 · 可试玩 1 局）';
}

function refreshHome() {
  if (!hasDifficulty()) return;
  const tier = Difficulty.current();
  const track = document.getElementById('tier-track');
  const desc = document.getElementById('start-desc');
  const startBtn = document.getElementById('btn-start');
  const flash = document.getElementById('home-flash');
  if (track) Difficulty.mountTrack(track, 'action');
  if (desc) desc.textContent = tierDesc(tier);
  if (startBtn) startBtn.textContent = Difficulty.startLabel(Difficulty.access('action', tier));
  if (flash) { flash.hidden = !homeFlash; flash.textContent = homeFlash || ''; }
}

function startRound() {
  clearTimers();
  AudioManager.stopSpeech();
  flowToken += 1;
  homeFlash = '';
  const tier = hasDifficulty() ? Difficulty.current() : 'S1';
  let options = null;
  if (hasDifficulty()) {
    const preset = Difficulty.preset('action', tier);
    options = { optionsPerQuestion: preset.optionsPerQuestion, distractorMode: preset.distractorMode };
  }
  session = ActionSession.create(tier, Math.random, options);
  const badge = document.getElementById('trial-badge');
  if (badge) badge.hidden = !(hasDifficulty() && Difficulty.access('action', tier) === 'trial');
  UI.show('play');
  AudioManager.preloadRound(session.items);
  askCurrent();
}

function goHome() {
  clearTimers();
  AudioManager.stopSpeech();
  flowToken += 1;
  session = null;
  UI.show('home');
  refreshHome();
}

function startFromHome() {
  if (hasDifficulty()) {
    const acc = Difficulty.access('action', Difficulty.current());
    if (acc === 'locked') {
      Difficulty.showUnlockCard({ gameId: 'action', reason: 'used' });
      return;
    }
  }
  startRound();
}

window.addEventListener('DOMContentLoaded', () => {
  if (hasDifficulty()) Difficulty.resolve({ search: location.search });
  UI.init();
  AudioManager.init();
  refreshProfiles();
  UI.show('home');
  refreshHome();
  if (hasDifficulty()) {
    Difficulty.onChange(() => {
      homeFlash = '';
      refreshHome();
    });
  }
  document.getElementById('btn-start').addEventListener('click', startFromHome);
  UI.els.btnHome.addEventListener('click', goHome);
  UI.els.replay.addEventListener('click', replay);
  UI.els.skip.addEventListener('click', skipCurrent);
  UI.els.btnAgain.addEventListener('click', startRound);
  UI.els.btnSettleHome.addEventListener('click', goHome);
  // 点对揭晓后点屏幕任意处跳过等待直接下一题（动作卡自身已 stopPropagation）
  UI.els.play.addEventListener('click', () => {
    if (session && session.revealed) advance();
  });
  window.addEventListener('pagehide', () => {
    clearTimers();
    AudioManager.stopSpeech();
  });
});
