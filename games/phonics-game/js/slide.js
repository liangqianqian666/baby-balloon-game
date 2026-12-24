// slide.js — 拼读会话纯逻辑：选词 / 点音 / 滑下 / 切词 / 轮次
// 不碰 DOM、不碰 AudioContext 与真实计时器（由调用方注入）；测试驱动最高缝。

function shuffleList(list, rand) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

// 一轮选词：每个词族先取 1 个，再从剩余词条随机补满（四族混合、不重复）
function pickRoundWords(words, size, rand) {
  const ids = Object.keys(words);
  if (!ids.length || size <= 0) return [];
  const byFamily = {};
  ids.forEach(id => {
    const f = words[id].family;
    if (!byFamily[f]) byFamily[f] = [];
    byFamily[f].push(id);
  });
  const picked = [];
  Object.keys(byFamily).forEach(f => {
    if (picked.length >= size) return;
    const pool = byFamily[f];
    picked.push(pool[Math.floor(rand() * pool.length)]);
  });
  const rest = shuffleList(ids.filter(id => picked.indexOf(id) === -1), rand);
  while (picked.length < size && rest.length) picked.push(rest.shift());
  return shuffleList(picked, rand);
}

function createSlideSession(options) {
  const o = options || {};
  const words = o.words || {};
  const cfg = o.config || {};
  const roundSize = cfg.roundSize || 6;
  const celebrateMs = cfg.celebrateMs != null ? cfg.celebrateMs : 1200;
  const rand = o.rand || Math.random;
  const timers = o.timers || {
    setTimeout: function (fn, ms) { return setTimeout(fn, ms); },
    clearTimeout: function (id) { clearTimeout(id); },
  };
  const audio = o.audio || {};

  let destroyed = false;
  let state = 'ready';   // ready | blending | celebrating | roundEnd
  let round = [];
  let index = 0;
  let pool = [];         // 本轮未用过的词条 id（换一个时从这里补）
  let revealed = false;
  let gen = 0;           // 滑下/切词代际：过期回调不得推进
  let timerId = null;

  function snapshot() {
    const wordId = round[index] || null;
    return {
      state: state,
      wordId: wordId,
      word: wordId ? words[wordId] : null,
      revealed: revealed,
      roundIndex: index,
      roundSize: round.length,
      roundWords: round.slice(),
      roundComplete: state === 'roundEnd',
    };
  }

  function emit() {
    if (typeof o.onUpdate === 'function') o.onUpdate(snapshot());
  }

  function cancelPending() {
    gen++;
    if (timerId !== null) {
      timers.clearTimeout(timerId);
      timerId = null;
    }
  }

  function preloadAround() {
    if (typeof audio.preloadWord !== 'function') return;
    if (round[index]) audio.preloadWord(round[index]);
    if (round[index + 1]) audio.preloadWord(round[index + 1]);
  }

  function beginWord() {
    state = 'ready';
    revealed = false;
    cancelPending();
    preloadAround();
    emit();
  }

  function advance() {
    if (index + 1 >= round.length) {
      state = 'roundEnd';
      emit();
      return;
    }
    index++;
    beginWord();
  }

  function startRound() {
    destroyed = false;
    round = pickRoundWords(words, roundSize, rand);
    index = 0;
    const usedIds = {};
    round.forEach(id => { usedIds[id] = true; });
    pool = Object.keys(words).filter(id => !usedIds[id]);
    revealed = false;
    state = 'ready';
    cancelPending();
    preloadAround();
    emit();
  }

  // 点字母：随时可点、可反复点；若正在滑下/庆祝，打断并回到 ready 重听
  function tapLetter(letterIndex) {
    if (destroyed || state === 'roundEnd') return false;
    const wordId = round[index];
    const word = wordId ? words[wordId] : null;
    if (!word || letterIndex < 0 || letterIndex >= word.graphemes.length) return false;
    if (state === 'blending' || state === 'celebrating') {
      state = 'ready';
      revealed = false;
      cancelPending();
    }
    if (typeof audio.playPhoneme === 'function') audio.playPhoneme(word.phonemes[letterIndex]);
    emit();
    return true;
  }

  // 滑下：无前置门槛；三音按词序 → 整词 → 揭晓 → 停留 → 自动切下一个
  function slide() {
    if (destroyed || state !== 'ready') return false;
    const wordId = round[index];
    const word = wordId ? words[wordId] : null;
    if (!word) return false;
    state = 'blending';
    revealed = false;
    const myGen = ++gen;
    if (timerId !== null) {
      timers.clearTimeout(timerId);
      timerId = null;
    }
    emit();
    const finish = function () {
      if (destroyed || myGen !== gen) return;
      revealed = true;
      state = 'celebrating';
      emit();
      timerId = timers.setTimeout(function () {
        timerId = null;
        if (destroyed || myGen !== gen) return;
        advance();
      }, celebrateMs);
    };
    if (typeof audio.playBlend === 'function') {
      audio.playBlend(word.phonemes.slice(), wordId, finish);
    } else {
      finish();
    }
    return true;
  }

  // 换一个：替换当前词（不重复本轮已出现过的词条，且不等于当前词）；并停掉旧播报
  function skip() {
    if (destroyed || state === 'roundEnd' || !round.length) return false;
    const currentId = round[index];
    cancelPending();
    if (typeof audio.stopSpeech === 'function') audio.stopSpeech();
    const candidates = pool.filter(id => id !== currentId);
    let replacement = null;
    if (candidates.length) {
      replacement = candidates[Math.floor(rand() * candidates.length)];
      pool = pool.filter(id => id !== replacement);
    } else {
      // 池用光了：从不在当前 round 里的词条补（保证 round 内仍不重复）
      const inRound = {};
      round.forEach(id => { inRound[id] = true; });
      const others = Object.keys(words).filter(id => !inRound[id]);
      if (!others.length) return false;
      replacement = others[Math.floor(rand() * others.length)];
    }
    round[index] = replacement;
    beginWord();
    return true;
  }

  function replay() {
    startRound();
  }

  function destroy() {
    destroyed = true;
    cancelPending();
    if (typeof audio.stopSpeech === 'function') audio.stopSpeech();
  }

  return {
    startRound: startRound,
    replay: replay,
    tapLetter: tapLetter,
    slide: slide,
    skip: skip,
    destroy: destroy,
    getState: snapshot,
  };
}
