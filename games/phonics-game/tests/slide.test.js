// 拼读会话状态机单测：注入假音频 / 假计时器 / 确定性随机；离线、不等真实时间
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/data.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/slide.js'), 'utf8'), ctx);
const { WORDS, pickRoundWords, createSlideSession } = vm.runInContext(
  '({ WORDS: JSON.parse(JSON.stringify(WORDS)), pickRoundWords, createSlideSession })',
  ctx
);

const plain = (x) => JSON.parse(JSON.stringify(x));

function makeRand(seed) {
  let s = seed || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function fakeTimers() {
  let next = 0;
  const jobs = new Map();
  return {
    setTimeout(fn, ms) { const id = ++next; jobs.set(id, { fn, ms }); return id; },
    clearTimeout(id) { jobs.delete(id); },
    flush() {
      const list = Array.from(jobs.entries());
      jobs.clear();
      list.forEach((entry) => entry[1].fn());
    },
    pending() { return jobs.size; },
  };
}

function fakeAudio() {
  const calls = [];
  const blendCallbacks = [];
  return {
    calls,
    playPhoneme(p) { calls.push(['phoneme', p]); },
    playBlend(ps, wid, cb) { calls.push(['blend', ps, wid]); blendCallbacks.push(cb); },
    preloadWord(id) { calls.push(['preload', id]); },
    stopSpeech() { calls.push(['stop']); },
    lastBlendCallback() { return blendCallbacks[blendCallbacks.length - 1]; },
    finishLast() {
      const cb = blendCallbacks[blendCallbacks.length - 1];
      if (cb) cb();
    },
  };
}

function makeSession(opts) {
  const o = opts || {};
  const audio = o.audio || fakeAudio();
  const timers = o.timers || fakeTimers();
  const rand = o.rand || makeRand(o.seed || 7);
  const updates = [];
  const session = createSlideSession({
    words: WORDS,
    config: { roundSize: 6, celebrateMs: 1200 },
    audio,
    timers,
    rand,
    onUpdate: (snap) => updates.push(plain(snap)),
  });
  return { session, audio, timers, updates };
}

test('pickRoundWords：每轮 6 个不重复词条，覆盖四个词族', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const picked = pickRoundWords(WORDS, 6, makeRand(seed));
    assert.strictEqual(picked.length, 6);
    assert.strictEqual(new Set(picked).size, 6);
    picked.forEach((id) => assert.ok(WORDS[id], `未知词条 ${id}`));
    const families = new Set(picked.map((id) => WORDS[id].family));
    assert.deepStrictEqual([...families].sort(), ['an', 'ap', 'at', 'ig']);
  }
});

test('点字母：任意顺序、可反复点，播对应音素（不是字母名）', () => {
  const { session, audio } = makeSession({ seed: 3 });
  session.startRound();
  const w = session.getState().word;

  assert.strictEqual(session.tapLetter(2), true);
  assert.deepStrictEqual(audio.calls[audio.calls.length - 1], ['phoneme', w.phonemes[2]]);
  session.tapLetter(0);
  assert.deepStrictEqual(audio.calls[audio.calls.length - 1], ['phoneme', w.phonemes[0]]);
  session.tapLetter(0);
  assert.deepStrictEqual(audio.calls[audio.calls.length - 1], ['phoneme', w.phonemes[0]]);

  assert.strictEqual(session.tapLetter(-1), false);
  assert.strictEqual(session.tapLetter(3), false);
});

test('滑下无前置门槛：三音按词序 → 整词 → 揭晓 → 自动切下一个', () => {
  const { session, audio, timers } = makeSession({ seed: 5 });
  session.startRound();
  const before = session.getState();
  const word = before.word;
  const wordId = before.wordId;

  assert.strictEqual(session.slide(), true);
  assert.strictEqual(session.getState().state, 'blending');
  assert.strictEqual(session.getState().revealed, false);
  const blends = audio.calls.filter((c) => c[0] === 'blend');
  assert.strictEqual(blends.length, 1);
  assert.deepStrictEqual(blends[0][1], word.phonemes);
  assert.strictEqual(blends[0][2], wordId);

  assert.strictEqual(session.slide(), false, 'blending 中不能再次滑下');
  audio.finishLast();
  assert.strictEqual(session.getState().state, 'celebrating');
  assert.strictEqual(session.getState().revealed, true);
  assert.strictEqual(timers.pending(), 1);

  timers.flush();
  const after = session.getState();
  assert.strictEqual(after.state, 'ready');
  assert.strictEqual(after.revealed, false);
  assert.strictEqual(after.roundIndex, 1);
  assert.notStrictEqual(after.wordId, wordId);
});

test('滑下中点字母：打断拼读回到 ready；旧回调不揭晓不推进', () => {
  const { session, audio, timers } = makeSession({ seed: 9 });
  session.startRound();
  const w = session.getState().word;

  session.slide();
  const stale = audio.lastBlendCallback();
  assert.strictEqual(session.tapLetter(1), true);
  assert.strictEqual(session.getState().state, 'ready');
  assert.strictEqual(session.getState().revealed, false);
  assert.deepStrictEqual(audio.calls[audio.calls.length - 1], ['phoneme', w.phonemes[1]]);

  stale();
  assert.strictEqual(session.getState().state, 'ready');
  assert.strictEqual(session.getState().revealed, false);
  assert.strictEqual(timers.pending(), 0);
});

test('一轮 6 词：拼完自动推进，6 词后进入 roundEnd，可再玩一轮', () => {
  const { session, audio, timers } = makeSession({ seed: 11 });
  session.startRound();
  const seen = [];
  for (let i = 0; i < 6; i++) {
    const st = session.getState();
    assert.strictEqual(st.state, 'ready');
    seen.push(st.wordId);
    assert.strictEqual(session.slide(), true);
    audio.finishLast();
    assert.strictEqual(session.getState().state, 'celebrating');
    timers.flush();
  }
  assert.strictEqual(new Set(seen).size, 6);
  const end = session.getState();
  assert.strictEqual(end.state, 'roundEnd');
  assert.strictEqual(end.roundComplete, true);
  assert.strictEqual(session.slide(), false);
  assert.strictEqual(session.tapLetter(0), false);
  assert.strictEqual(session.skip(), false);

  session.replay();
  const again = session.getState();
  assert.strictEqual(again.state, 'ready');
  assert.strictEqual(again.roundWords.length, 6);
  assert.strictEqual(new Set(again.roundWords).size, 6);
});

test('换一个：替换成未出现的词、本轮不重复，并停掉旧播报、作废进行中的拼读', () => {
  const { session, audio, timers } = makeSession({ seed: 13 });
  session.startRound();
  const oldId = session.getState().wordId;

  session.slide();
  const stale = audio.lastBlendCallback();
  assert.strictEqual(session.skip(), true);
  assert.ok(audio.calls.some((c) => c[0] === 'stop'), '换一个必须停掉旧播报');
  const after = session.getState();
  assert.strictEqual(after.state, 'ready');
  assert.notStrictEqual(after.wordId, oldId);
  assert.strictEqual(after.roundWords.length, 6);
  assert.strictEqual(new Set(after.roundWords).size, 6);

  stale();
  assert.strictEqual(session.getState().state, 'ready');
  assert.strictEqual(session.getState().revealed, false);
  assert.strictEqual(timers.pending(), 0);

  let last = session.getState().wordId;
  for (let i = 0; i < 15; i++) {
    assert.strictEqual(session.skip(), true);
    const cur = session.getState();
    assert.notStrictEqual(cur.wordId, last, '换一个不能连续停在同一个词');
    assert.strictEqual(cur.roundWords.length, 6);
    assert.strictEqual(new Set(cur.roundWords).size, 6, '换再多次本轮也不能重复');
    last = cur.wordId;
  }
});

test('destroy：停止音频，过期回调与后续操作都不再推进', () => {
  const { session, audio } = makeSession({ seed: 17 });
  session.startRound();
  session.slide();
  const stale = audio.lastBlendCallback();
  session.destroy();
  assert.ok(audio.calls.some((c) => c[0] === 'stop'));
  stale();
  assert.strictEqual(session.getState().state, 'blending');
  assert.strictEqual(session.tapLetter(0), false);
  assert.strictEqual(session.slide(), false);
});
