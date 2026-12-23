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

function refreshProfiles() {
  currentProfile = Progress.currentProfile(localStorage);
  UI.renderProfiles(Progress.getProfiles(localStorage), currentProfile, {
    onSwitch: (name) => {
      Progress.setCurrentProfile(localStorage, name);
      refreshProfiles();
    },
    onAdd: () => {
      const input = prompt('输入新玩家名字：');
      if (!input || !input.trim()) return;
      const name = input.trim();
      if (Progress.getProfiles(localStorage).indexOf(name) >= 0) {
        alert('该玩家已存在');
        return;
      }
      if (!Progress.addProfile(localStorage, name)) return;
      Progress.setCurrentProfile(localStorage, name);
      refreshProfiles();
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
    clearAdvanceTimer();
    advanceTimer = setTimeout(advanceRound, CONFIG.nextSentenceDelayMs);
  });
}

function replaySentence() {
  if (!session) return;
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
  UI.renderPlay(session, {
    onPick: pickWord,
    onSlotTap: tapSlot,
    onReplay: replaySentence,
  });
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
  SentenceSession.clearSlot(session, slotKey);
  renderPlay();
}

function finishRound() {
  clearAdvanceTimer();
  AudioManager.stopSpeech();
  if (session) {
    Progress.recordRound(localStorage, currentProfile, { heard: session.heard, used: session.used });
  }
  const built = session ? session.built.slice() : [];
  UI.renderSettle(built, {
    onReplay: (text) => AudioManager.speak(text),
    onAgain: () => startRound(session ? session.mode : 1),
    onHome: goHome,
  });
  UI.show('settle');
}

function startRound(mode) {
  clearAdvanceTimer();
  AudioManager.stopSpeech();
  session = SentenceSession.create(mode, Math.random, preferredWords);
  UI.show('play');
  renderPlay();
  AudioManager.preloadRound(session.items);
}

function goHome() {
  clearAdvanceTimer();
  AudioManager.stopSpeech();
  session = null;
  UI.show('home');
}

window.addEventListener('DOMContentLoaded', () => {
  preferredWords = parseWords(new URLSearchParams(location.search).get('words') || '');
  UI.init();
  AudioManager.init();
  refreshProfiles();
  UI.renderModes(startRound);
  UI.show('home');
  UI.els.btnHome.addEventListener('click', goHome);
  window.addEventListener('pagehide', () => {
    clearAdvanceTimer();
    AudioManager.stopSpeech();
  });
});
