// 定级小测试单测：加载真实气球词库 + shared/placement.js（Node vm，无 DOM）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const LEVELS_SRC = fs.readFileSync(path.join(root, 'games', 'pop-balloon', 'js', 'levels.js'), 'utf8');
const PLACEMENT_SRC = fs.readFileSync(path.join(root, 'shared', 'placement.js'), 'utf8');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(root, 'games', 'pop-balloon', 'assets', 'voices', 'manifest.json'), 'utf8'));

function load() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(LEVELS_SRC, ctx);
  vm.runInContext(PLACEMENT_SRC, ctx);
  return {
    P: vm.runInContext('Placement', ctx),
    words: vm.runInContext('WORDS', ctx),
    wordTier: vm.runInContext('wordTier', ctx),
  };
}

// 可注入的有种子随机源（mulberry32）
function seeded(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const plain = (v) => JSON.parse(JSON.stringify(v));

test('选题分布：8 题，2 S1 / 2 S1–S2 / 2 S2 / 2 S3；不重复词，词条都有图和录音', () => {
  const { P, words, wordTier } = load();
  const pool = P.buildPool(words, wordTier, MANIFEST);
  assert.ok(pool.length > 100, `候选池过小: ${pool.length}`);
  const qs = P.buildQuestions(pool, { rng: seeded(7) });
  assert.strictEqual(qs.length, 8);
  assert.strictEqual(P.TOTAL, 8);
  const count = { S1: 0, S1S2: 0, S2: 0, S3: 0 };
  const ids = new Set();
  qs.forEach((q) => {
    count[q.band]++;
    assert.ok(!ids.has(q.target.id), `重复目标词: ${q.target.id}`);
    ids.add(q.target.id);
    assert.strictEqual(q.band, q.target.band);
    assert.ok(String(q.target.image).startsWith('assets/'), `${q.target.id} 缺图`);
    assert.ok(q.target.voiceFile && MANIFEST[q.target.voice], `${q.target.id} 缺录音`);
    assert.strictEqual(q.prompt, 'Find the ' + q.target.en + '!');
    assert.strictEqual(q.options.length, 3);
    const optIds = new Set();
    let correctCount = 0;
    q.options.forEach((o, i) => {
      assert.ok(!optIds.has(o.id), `同题选项重复: ${o.id}`);
      optIds.add(o.id);
      assert.ok(String(o.image).startsWith('assets/'), `${o.id} 缺图`);
      assert.strictEqual(o.correct, i === q.answerIndex);
      if (o.correct) correctCount++;
    });
    assert.strictEqual(correctCount, 1);
    assert.ok(optIds.has(q.target.id));
    assert.strictEqual(q.options[q.answerIndex].id, q.target.id);
  });
  assert.deepStrictEqual(plain(count), { S1: 2, S1S2: 2, S2: 2, S3: 2 });
});

test('档带判断：S1 词 / S1–S2 过渡词 / S2 词 / S3 词各归其位', () => {
  const { P, words, wordTier } = load();
  const pool = P.buildPool(words, wordTier, MANIFEST);
  const byId = {};
  pool.forEach((w) => { byId[w.id] = w; });
  assert.strictEqual(byId.cat.band, 'S1');
  assert.strictEqual(byId.happy.band, 'S1');
  assert.strictEqual(byId.excited.band, 'S1S2');
  assert.strictEqual(byId.knee.band, 'S2');
  assert.strictEqual(byId.surprised.band, 'S3');
});

test('随机源可注入：同种子出同一套题，换种子换题；多次抽题都不重复词', () => {
  const { P, words, wordTier } = load();
  const pool = P.buildPool(words, wordTier, MANIFEST);
  const a = P.buildQuestions(pool, { rng: seeded(42) });
  const b = P.buildQuestions(pool, { rng: seeded(42) });
  const c = P.buildQuestions(pool, { rng: seeded(43) });
  assert.deepStrictEqual(plain(a), plain(b));
  assert.notDeepStrictEqual(plain(a.map((q) => q.target.id)), plain(c.map((q) => q.target.id)));
  for (let seed = 1; seed <= 30; seed++) {
    const qs = P.buildQuestions(pool, { rng: seeded(seed) });
    assert.strictEqual(qs.length, 8);
    const ids = new Set(qs.map((q) => q.target.id));
    assert.strictEqual(ids.size, 8, `seed ${seed} 目标词重复`);
  }
});

test('干扰项：池子充足时全部同档；同档不足时借相邻档且不重复、不崩', () => {
  const { P, words, wordTier } = load();
  const pool = P.buildPool(words, wordTier, MANIFEST);
  const qs = P.buildQuestions(pool, { rng: seeded(9) });
  qs.forEach((q) => {
    q.options.forEach((o) => {
      if (o.correct) return;
      assert.strictEqual(o.band, q.band, `${q.target.id} 的干扰项 ${o.id} 应同档`);
    });
  });

  // 退化池：每档只有 2 个词 → 仍出 8 题，干扰项从别档补齐，选项 3 张不重复
  const tiny = pool.filter((w) => w.band === 'S1').slice(0, 2)
    .concat(pool.filter((w) => w.band === 'S1S2').slice(0, 2))
    .concat(pool.filter((w) => w.band === 'S2').slice(0, 2))
    .concat(pool.filter((w) => w.band === 'S3').slice(0, 2));
  const qsTiny = P.buildQuestions(tiny, { rng: seeded(3) });
  assert.strictEqual(qsTiny.length, 8);
  qsTiny.forEach((q) => {
    const ids = new Set(q.options.map((o) => o.id));
    assert.strictEqual(ids.size, 3, `${q.target.id} 选项应 3 张不重复`);
    assert.ok(ids.has(q.target.id));
  });

  // 极简池：每档 1 个词 → 不崩，题数随可用目标词减少
  const one = ['S1', 'S1S2', 'S2', 'S3'].map((b) => pool.filter((w) => w.band === b)[0]);
  const qsOne = P.buildQuestions(one, { rng: seeded(5) });
  assert.strictEqual(qsOne.length, 4);
  assert.deepStrictEqual(plain(P.buildQuestions([], {})), []);
});

test('计分阈值集中一处：0–3 → S1，4–6 → S2，7–8 → S3（边界 3/4、6/7）', () => {
  const { P } = load();
  assert.strictEqual(P.THRESHOLDS.S3, 7);
  assert.strictEqual(P.THRESHOLDS.S2, 4);
  const cases = [[0, 'S1'], [1, 'S1'], [3, 'S1'], [4, 'S2'], [5, 'S2'], [6, 'S2'], [7, 'S3'], [8, 'S3']];
  cases.forEach(([n, want]) => {
    assert.strictEqual(P.recommend(n), want, `${n} 题应推荐 ${want}`);
  });
  assert.strictEqual(P.recommend(undefined), 'S1');
  assert.strictEqual(P.recommend(NaN), 'S1');
});

test('整卷计分：全对 S3、对 4 题 S2、对 3 题 S1；未答/非法下标按错', () => {
  const { P, words, wordTier } = load();
  const pool = P.buildPool(words, wordTier, MANIFEST);
  const qs = P.buildQuestions(pool, { rng: seeded(11) });
  const all = qs.map((q) => q.answerIndex);
  assert.deepStrictEqual(plain(P.score(qs, all)), { correct: 8, total: 8, tier: 'S3' });

  const four = qs.map((q, i) => (i < 4 ? q.answerIndex : (q.answerIndex + 1) % 3));
  assert.deepStrictEqual(plain(P.score(qs, four)), { correct: 4, total: 8, tier: 'S2' });

  const three = qs.map((q, i) => (i < 3 ? q.answerIndex : (q.answerIndex + 1) % 3));
  assert.deepStrictEqual(plain(P.score(qs, three)), { correct: 3, total: 8, tier: 'S1' });

  const blanks = qs.map((q, i) => (i < 6 ? q.answerIndex : null));
  assert.deepStrictEqual(plain(P.score(qs, blanks)), { correct: 6, total: 8, tier: 'S2' });

  const junk = qs.map((q, i) => (i < 5 ? q.answerIndex : 99));
  assert.deepStrictEqual(plain(P.score(qs, junk)), { correct: 5, total: 8, tier: 'S2' });

  assert.deepStrictEqual(plain(P.score([], [])), { correct: 0, total: 0, tier: 'S1' });
});

test('降级：没有 manifest 也能出 8 题（都有图、题面英文可读），无图/无录音词不进池', () => {
  const { P, words, wordTier } = load();
  const pool = P.buildPool(words, wordTier, null);
  assert.ok(pool.length > 100, `降级候选池过小: ${pool.length}`);
  pool.forEach((w) => {
    assert.ok(String(w.image).startsWith('assets/'), `${w.id} 缺图却进池`);
    assert.strictEqual(w.voiceFile, '');
    assert.ok(w.voice, `${w.id} 缺兜底音频键`);
  });
  const qs = P.buildQuestions(pool, { rng: seeded(21) });
  assert.strictEqual(qs.length, 8);
  qs.forEach((q) => {
    assert.ok(q.prompt.length > 0);
    assert.ok(q.options.length === 3);
  });

  // 假词库：无图词、manifest 里没录音的词都不进池
  const fakeWords = [
    { id: 'ok', en: 'ok', display: 'assets/images/a.svg', tags: ['x'] },
    { id: 'noimg', en: 'noimg', display: '', tags: ['x'] },
    { id: 'novoice', en: 'novoice', display: 'assets/images/b.svg', tags: ['x'] },
  ];
  const fakeTier = () => 'S1';
  const fakeManifest = {};
  fakeManifest['Find the ok!'] = 'ok.mp3';
  const fakePool = P.buildPool(fakeWords, fakeTier, fakeManifest);
  assert.strictEqual(fakePool.length, 1);
  assert.strictEqual(fakePool[0].id, 'ok');
  assert.strictEqual(fakePool[0].voiceFile, 'ok.mp3');
  assert.strictEqual(P.promptText({ en: 'cat' }), 'Find the cat!');
});
