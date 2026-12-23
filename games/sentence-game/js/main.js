// main.js — 入口胶水：初始化、点按流程编排、音频与计时器

// 拦截 iOS/Safari 双指捏合缩放：仅在未缩放时拦截；已放大则放行，允许用户双指捏回 1x
const _zoomed = () => (window.visualViewport && visualViewport.scale > 1.01);
['gesturestart', 'gesturechange'].forEach((ev) => {
  document.addEventListener(ev, (e) => { if (!_zoomed()) e.preventDefault(); }, { passive: false, capture: true });
});
document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1 && !_zoomed()) e.preventDefault();
}, { passive: false, capture: true });

let session = null;
let advanceTimer = null;
let preferredWords = []; // ?words= 解析出的优先词条（URL 解码交给 URLSearchParams，parseWords 仍容错编码）
let currentProfile = Progress.DEFAULT_PROFILE;
let homeFlash = '';      // 回首页/结算的绿色提示条（完成一局点亮档位）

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

function clearAdvanceTimer() {
  if (advanceTimer) {
    clearTimeout(advanceTimer);
    advanceTimer = null;
  }
}

// 读整句；读完后停 nextSentenceDelayMs 再自动下一句（过期回调用 session/index 守卫）
function speakSentence(sess) {
  const s = SentenceSession.sentence(sess);
  if (!s || !SentenceSession.complete(sess)) return;
  const index = sess.index;
  clearAdvanceTimer();
  AudioManager.speak(s.text, () => {
    if (session !== sess || sess.index !== index || !SentenceSession.complete(sess)) return;
    scheduleAdvance();
  });
}

// 自动下一句：录音/回放进行中先让路，结束后由 VoiceRecord 回调恢复
function scheduleAdvance() {
  clearAdvanceTimer();
  if (!session || !SentenceSession.complete(session)) return;
  if (VoiceRecord.active()) return;
  advanceTimer = setTimeout(advanceRound, CONFIG.nextSentenceDelayMs);
}

function resetVoice() {
  VoiceRecord.reset();
}

// 录一句按钮只在游戏画面 + 句子已拼完时出现
function renderRecord() {
  if (!UI.els.play || UI.els.play.hidden || !session || !SentenceSession.complete(session) || !VoiceRecord.supported()) {
    UI.renderRecord({ show: false });
    return;
  }
  UI.renderRecord(VoiceRecord.describe(VoiceRecord.state(), { supported: true, denied: VoiceRecord.denied() }));
}

function replaySentence() {
  if (!session) return;
  resetVoice();
  speakSentence(session);
}

function advanceRound() {
  advanceTimer = null;
  if (!session) return;
  const roundDone = SentenceSession.advance(session);
  if (roundDone) {
    finishRound();
    return;
  }
  renderPlay();
}

function renderPlay() {
  if (!session || !SentenceSession.complete(session)) resetVoice();
  UI.renderPlay(session, {
    onPick: pickWord,
    onSlotTap: tapSlot,
    onReplay: replaySentence,
  });
  renderRecord();
}

function pickWord(wordId) {
  if (!session || SentenceSession.complete(session)) return;
  const key = SentenceSession.pick(session, wordId);
  if (!key) return;
  clearAdvanceTimer();
  const completeNow = SentenceSession.complete(session);
  renderPlay();
  const word = WORDS[wordId] ? WORDS[wordId].en : '';
  if (completeNow) {
    const sess = session;
    // 先读单词，读完再读整句（过期回调按会话/完成态守卫）
    AudioManager.speak(word, () => {
      if (session !== sess || !SentenceSession.complete(sess)) return;
      speakSentence(sess);
    });
  } else {
    AudioManager.speak(word);
  }
}

// 点已填槽位：换词（清空该槽及之后的槽，重新出候选）
function tapSlot(slotKey) {
  if (!session) return;
  clearAdvanceTimer();
  AudioManager.stopSpeech();
  resetVoice();
  SentenceSession.clearSlot(session, slotKey);
  renderPlay();
}

function setSettleFlash(text) {
  const el = document.getElementById('settle-flash');
  if (!el) return;
  el.hidden = !text;
  el.textContent = text || '';
}

function finishRound() {
  clearAdvanceTimer();
  AudioManager.stopSpeech();
  resetVoice();
  UI.renderRecord({ show: false });
  if (session) {
    Progress.recordRound(localStorage, currentProfile, { heard: session.heard, used: session.used });
  }
  const built = session ? session.built.slice() : [];
  let settleFlash = '';
  if (hasDifficulty()) {
    const r = Difficulty.finishRound('sentence');
    if (r.trial) {
      homeFlash = '';
      session = null;
      UI.show('home');
      refreshHome();
      Difficulty.showUnlockCard({ gameId: 'sentence', reason: 'trial' });
      return;
    }
    if (r.flash) {
      homeFlash = r.flash;
      settleFlash = r.flash;
    }
  }
  setSettleFlash(settleFlash);
  UI.renderSettle(built, {
    onReplay: (text) => AudioManager.speak(text),
    onAgain: () => startRound(),
    onHome: goHome,
  });
  UI.show('settle');
}

function tierDesc(tier) {
  const acc = Difficulty.access('sentence', tier);
  if (tier === 'S1') return 'S1 启蒙：填 1 个空 · 每槽 2 个候选词 · 词块显示英文（免费）';
  if (tier === 'S2') return 'S2 基础：填 2 个空 · 每槽 3 个候选词 · 词块显示英文（免费）';
  return acc === 'unlocked'
    ? 'S3 进阶：填 2 个空 · 每槽 4 个候选词 · 听音选图（隐藏英文）（已开通）'
    : 'S3 进阶：填 2 个空 · 每槽 4 个候选词 · 听音选图（隐藏英文）（高阶档 · 可试玩 1 局）';
}

// 首页 = 顶部档位条 + 按当前档的开始卡（原 Level 1/2 选择被档位接管）
function refreshHome() {
  if (!hasDifficulty()) return;
  const tier = Difficulty.current();
  const track = document.getElementById('tier-track');
  const desc = document.getElementById('start-desc');
  const startBtn = document.getElementById('btn-start');
  const modeButtons = document.getElementById('mode-buttons');
  const startCard = document.getElementById('start-card');
  const flash = document.getElementById('home-flash');
  if (track) Difficulty.mountTrack(track, 'sentence');
  if (desc) desc.textContent = tierDesc(tier);
  if (startBtn) startBtn.textContent = Difficulty.startLabel(Difficulty.access('sentence', tier));
  if (modeButtons) modeButtons.style.display = 'none';
  if (startCard) startCard.hidden = false;
  if (flash) { flash.hidden = !homeFlash; flash.textContent = homeFlash || ''; }
}

function startRound(mode) {
  clearAdvanceTimer();
  AudioManager.stopSpeech();
  resetVoice();
  homeFlash = '';
  let m = mode;
  let options = null;
  if (hasDifficulty()) {
    const preset = Difficulty.preset('sentence', Difficulty.current());
    options = { optionsPerSlot: preset.optionsPerSlot, showWordLabel: preset.showWordLabel };
    if (m === undefined || m === null) m = preset.modes[0];
  } else if (m === undefined || m === null) {
    m = 1;
  }
  session = SentenceSession.create(m, Math.random, preferredWords, options);
  const badge = document.getElementById('trial-badge');
  if (badge) {
    const trial = hasDifficulty() && Difficulty.access('sentence', Difficulty.current()) === 'trial';
    badge.hidden = !trial;
  }
  UI.show('play');
  renderPlay();
  AudioManager.preloadRound(session.items);
}

function goHome() {
  clearAdvanceTimer();
  AudioManager.stopSpeech();
  resetVoice();
  UI.renderRecord({ show: false });
  session = null;
  UI.show('home');
  refreshHome();
}

function startFromHome() {
  if (hasDifficulty()) {
    const acc = Difficulty.access('sentence', Difficulty.current());
    if (acc === 'locked') {
      Difficulty.showUnlockCard({ gameId: 'sentence', reason: 'used' });
      return;
    }
  }
  startRound();
}

window.addEventListener('DOMContentLoaded', () => {
  preferredWords = parseWords(new URLSearchParams(location.search).get('words') || '');
  if (hasDifficulty()) Difficulty.resolve({ search: location.search });
  UI.init();
  UI.initRecord({
    onTap: () => {
      if (VoiceRecord.state().phase === 'recording') {
        VoiceRecord.stop();
      } else {
        clearAdvanceTimer();
        VoiceRecord.start();
      }
    },
    onPlay: () => {
      clearAdvanceTimer();
      VoiceRecord.play();
    },
    onAgain: () => {
      clearAdvanceTimer();
      VoiceRecord.start();
    },
  });
  VoiceRecord.init({
    onChange: renderRecord,
    onBeforePlay: () => AudioManager.stopSpeech(),
    onPlayEnd: scheduleAdvance,
    onAbort: scheduleAdvance,
  });
  AudioManager.init();
  refreshProfiles();
  UI.show('home');
  if (hasDifficulty()) {
    Difficulty.onChange(() => {
      homeFlash = '';
      refreshHome();
    });
    document.getElementById('btn-start').addEventListener('click', startFromHome);
    refreshHome();
  } else {
    UI.renderModes(startRound);
  }
  UI.els.btnHome.addEventListener('click', goHome);
  window.addEventListener('pagehide', () => {
    clearAdvanceTimer();
    AudioManager.stopSpeech();
    resetVoice();
  });
});
