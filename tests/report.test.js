// 本周报告单测：vm 加载真实 shared/report.js + mock storage，覆盖空数据/周界/排序/建议/moments
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(root, 'shared', 'report.js'), 'utf8');

// 2026-12-23（周三）12:00；本周起点 = 2026-12-21（周一）00:00 本地时间
const NOW = new Date(2026, 11, 23, 12, 0, 0).getTime();
const WEEK_START = new Date(2026, 11, 21, 0, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;

function makeStorage(initial) {
  const store = Object.assign({}, initial || {});
  return {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; },
    _store: store,
  };
}

function put(storage, key, value) {
  storage.setItem(key, JSON.stringify(value));
}

function load(initial) {
  const storage = makeStorage(initial);
  const ctx = { localStorage: storage, console };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { R: vm.runInContext('GrowthReport', ctx), storage };
}

const plain = (v) => JSON.parse(JSON.stringify(v));

test('空数据：各计数为 0、列表为空、建议仍有 2–3 句、moments 首次只建基线', () => {
  const { R, storage } = load();
  const model = R.collect(storage, 'Luna', { now: NOW });
  assert.strictEqual(R.weekStart(NOW), WEEK_START);
  assert.strictEqual(model.weekStart, WEEK_START);
  assert.deepStrictEqual(plain(model.rounds), { balloon: 0, sentence: 0, action: 0, market: 0, total: 0 });
  assert.deepStrictEqual(plain(model.newWords), []);
  assert.deepStrictEqual(plain(model.hardWords), []);
  assert.deepStrictEqual(plain(model.masteredWords), []);
  assert.deepStrictEqual(plain(model.counts), { newWords: 0, hardWords: 0, mastered: 0 });

  const saved = R.updateMoments(storage, 'Luna', model, NOW);
  assert.strictEqual(saved.created, true);
  assert.deepStrictEqual(plain(saved.added), []);
  assert.deepStrictEqual(plain(saved.moments), []);
  assert.ok(storage.getItem('freegame-moments-Luna'));

  const sug = R.buildSuggestions(model);
  assert.ok(sug.length >= 2 && sug.length <= 3);
  sug.forEach((s) => {
    assert.ok(s.cn && s.en, '建议需中英对照');
  });
});

test('周界过滤：只把本周 lastSeen 的词算进新学/最常错；已掌握统计全量', () => {
  const { R, storage } = load();
  put(storage, 'balloon-learning-data-Luna', {
    fruits: {
      apple: { correct: 6, wrong: 1, lastSeen: NOW - HOUR, streak: 3 },
      banana: { correct: 6, wrong: 0, lastSeen: WEEK_START - HOUR, streak: 4 },
      cat: { correct: 2, wrong: 5, lastSeen: NOW - 2 * HOUR, streak: 0 },
      dog: { correct: 1, wrong: 0, lastSeen: WEEK_START + 1000, streak: 1 },
    },
  });
  const model = R.collect(storage, 'Luna', {
    now: NOW,
    words: { apple: { en: 'apple', cn: '苹果', label: 'APPLE', display: 'assets/images/fruits/apple.svg' } },
  });
  assert.deepStrictEqual(plain(model.newWords.map((it) => it.id)), ['apple', 'cat', 'dog']);
  assert.deepStrictEqual(plain(model.hardWords.map((it) => it.id)), ['cat', 'apple']);
  assert.deepStrictEqual(plain(model.masteredWords.map((it) => it.id)), ['apple', 'banana']);
  assert.strictEqual(model.counts.newWords, 3);
  assert.strictEqual(model.counts.mastered, 2);
  const apple = model.newWords[0];
  assert.strictEqual(apple.label, 'APPLE');
  assert.strictEqual(apple.cn, '苹果');
  assert.strictEqual(apple.en, 'apple');
  assert.strictEqual(apple.display, 'assets/images/fruits/apple.svg');
  // 未命中词库回退 itemId 原文
  assert.strictEqual(model.newWords[1].label, 'cat');
});

test('最常错排序：错次降序 → 正确率升序 → 最近时间降序', () => {
  const { R, storage } = load();
  put(storage, 'balloon-learning-data-Luna', {
    lv: {
      a: { correct: 1, wrong: 5, lastSeen: NOW - 3 * 1000, streak: 0 },
      b: { correct: 2, wrong: 3, lastSeen: NOW - 1000, streak: 0 },
      c: { correct: 1, wrong: 3, lastSeen: NOW - 2000, streak: 0 },
      d: { correct: 1, wrong: 1, lastSeen: NOW - 500, streak: 0 },
    },
  });
  const model = R.collect(storage, 'Luna', { now: NOW });
  assert.deepStrictEqual(plain(model.hardWords.map((it) => it.id)), ['a', 'c', 'b', 'd']);
});

test('本周局数：气球取 analytics 本周 level_start，句型/动作取累计 rounds，超市看最近完成时间', () => {
  const { R, storage } = load();
  put(storage, 'sentence-progress-Luna', { rounds: 3, words: {} });
  put(storage, 'action-progress-Luna', { rounds: 2, phrases: {} });
  put(storage, 'balloon-analytics-Luna', [
    { events: [{ event: 'level_start', time: NOW - 1000 }, { event: 'level_start', time: WEEK_START - 1 }] },
    { events: [{ event: 'level_start', time: WEEK_START + 1000 }, { event: 'correct', time: NOW }] },
  ]);
  put(storage, 'market-last-result', { finishedAt: NOW, schema: 2 });
  const model = R.collect(storage, 'Luna', { now: NOW });
  assert.deepStrictEqual(plain(model.rounds), { balloon: 2, sentence: 3, action: 2, market: 1, total: 8 });

  put(storage, 'market-last-result', { finishedAt: WEEK_START - 1 });
  const stale = R.collect(storage, 'Luna', { now: NOW });
  assert.strictEqual(stale.rounds.market, 0);
});

test('建议生成：按最常错/最新/已掌握出 2–3 句中英对照，词不重复', () => {
  const { R } = load();
  const model = {
    hardWords: [{ id: 'apple', en: 'apple', cn: '苹果', label: 'APPLE' }],
    newWords: [{ id: 'banana', en: 'banana', cn: '香蕉', label: 'BANANA' }],
    masteredWords: [{ id: 'cat', en: 'cat', cn: '猫', label: 'CAT' }],
  };
  const sug = R.buildSuggestions(model);
  assert.strictEqual(sug.length, 3);
  assert.ok(sug[0].cn.indexOf('苹果') >= 0 && sug[0].cn.indexOf('apple') >= 0);
  assert.ok(sug[0].en.indexOf('apple') >= 0);
  assert.ok(sug[1].cn.indexOf('香蕉') >= 0 && sug[1].en.indexOf('banana') >= 0);
  assert.ok(sug[2].cn.indexOf('猫') >= 0 && sug[2].en.indexOf('cat') >= 0);
  const ids = sug.map((s) => s.wordId);
  assert.strictEqual(new Set(ids).size, ids.length);
  sug.forEach((s) => assert.ok(s.cn && s.en));

  // 同一词同时是最常错和最新：不重复推荐，至少补齐到 2 句
  const dup = R.buildSuggestions({
    hardWords: [{ id: 'apple', en: 'apple', cn: '苹果', label: 'APPLE' }],
    newWords: [{ id: 'apple', en: 'apple', cn: '苹果', label: 'APPLE' }],
    masteredWords: [],
  });
  assert.ok(dup.length >= 2 && dup.length <= 3);
  assert.strictEqual(dup.filter((s) => s.wordId === 'apple').length, 1);
});

test('moments 追加：首次建基线；之后只追加新掌握词/新点亮档位，重复调用与快照回退都不重复', () => {
  const { R, storage } = load();
  const mk = (ids, lit) => ({ masteredIds: ids, journeyLit: lit || [] });

  const r1 = R.updateMoments(storage, 'Luna', mk(['apple']), NOW);
  assert.strictEqual(r1.created, true);
  assert.strictEqual(r1.added.length, 0);
  assert.deepStrictEqual(plain(r1.snapshot), { mastered: ['apple'], journey: [] });

  const r2 = R.updateMoments(storage, 'Luna', mk(['apple', 'cat']), NOW + 1000);
  assert.strictEqual(r2.created, false);
  assert.strictEqual(r2.added.length, 1);
  assert.strictEqual(r2.added[0].type, 'mastered');
  assert.strictEqual(r2.added[0].wordId, 'cat');

  const r3 = R.updateMoments(storage, 'Luna', mk(['apple', 'cat']), NOW + 2000);
  assert.strictEqual(r3.added.length, 0);
  assert.strictEqual(r3.moments.length, 1);

  const r4 = R.updateMoments(storage, 'Luna', mk(['apple', 'cat', 'dog'], ['S2:balloon']), NOW + 3000);
  assert.strictEqual(r4.added.length, 2);
  assert.strictEqual(r4.moments.length, 3);
  const tierMoment = r4.added.filter((m) => m.type === 'tier')[0];
  assert.strictEqual(tierMoment.tier, 'S2');
  assert.strictEqual(tierMoment.game, 'balloon');

  const r5 = R.updateMoments(storage, 'Luna', mk(['apple', 'cat', 'dog'], ['S2:balloon']), NOW + 4000);
  assert.strictEqual(r5.added.length, 0);
  assert.strictEqual(r5.moments.length, 3);

  // 快照缺少某条但时间线里已有：也不重复追加
  const stored = JSON.parse(storage.getItem('freegame-moments-Luna'));
  stored.snapshot.mastered = ['apple'];
  storage.setItem('freegame-moments-Luna', JSON.stringify(stored));
  const r6 = R.updateMoments(storage, 'Luna', mk(['apple', 'cat', 'dog'], ['S2:balloon']), NOW + 5000);
  assert.strictEqual(r6.added.length, 0);
  assert.strictEqual(r6.moments.length, 3);
  const ids = r6.moments.map((m) => m.id);
  assert.strictEqual(new Set(ids).size, ids.length);
});

test('阅读 profile/tier：默认 Luna / S1，坏数据不崩', () => {
  const { R, storage } = load();
  assert.strictEqual(R.currentProfile(storage), 'Luna');
  assert.strictEqual(R.currentTier(storage), 'S1');
  storage.setItem('balloon-current-profile', 'Mia');
  storage.setItem('freegame-tier-Mia', 'S3');
  assert.strictEqual(R.currentProfile(storage), 'Mia');
  assert.strictEqual(R.currentTier(storage), 'S3');
  storage.setItem('balloon-learning-data-Mia', '{not json');
  storage.setItem('freegame-journey-Mia', 'oops');
  const model = R.collect(storage, 'Mia', { now: NOW });
  assert.deepStrictEqual(plain(model.newWords), []);
  assert.deepStrictEqual(plain(model.journeyLit), []);
});

test('页面接线：report.html 引 shared/report.js?v=1、含打印样式与回大厅；入口链接就位', () => {
  const html = fs.readFileSync(path.join(root, 'report.html'), 'utf8');
  assert.ok(/shared\/report\.js\?v=\d+/.test(html));
  assert.ok(html.indexOf('@media print') >= 0);
  assert.ok(html.indexOf('window.print()') >= 0);
  assert.ok(html.indexOf('href="index.html"') >= 0);
  assert.ok(html.indexOf('games/pop-balloon/js/levels.js') >= 0);
  assert.ok(html.indexOf('games/pop-balloon/js/config.js') >= 0);

  const lobby = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(lobby.indexOf('href="report.html"') >= 0);
  ['pop-balloon', 'market-game', 'action-stage'].forEach((g) => {
    const page = fs.readFileSync(path.join(root, 'games', g, 'parent.html'), 'utf8');
    assert.ok(page.indexOf('../../report.html') >= 0, g + ' 进度页缺报告入口');
  });
});

test('今日时长：按本地日历日裁剪气球会话时长；>0 至少 1 分钟；坏数据归 0', () => {
  const NOW = new Date(2026, 11, 24, 15, 0, 0).getTime();
  const storage = makeStorage({
    'balloon-analytics-Luna': JSON.stringify([
      { startTime: new Date(2026, 11, 24, 10, 0, 0).getTime(), duration: 25 * 60000 },
      // 昨天 23:50 开始、跨零点 10 分钟 → 只算今天的 10 分钟
      { startTime: new Date(2026, 11, 23, 23, 50, 0).getTime(), duration: 20 * 60000 },
      { startTime: new Date(2026, 11, 22, 10, 0, 0).getTime(), duration: 60 * 60000 },
      { startTime: 'bad', duration: 1000 },
    ]),
  });
  const { R } = load({ storage });
  assert.strictEqual(R.todayMinutes(storage, 'Luna', NOW), 35);

  storage.setItem('balloon-analytics-Luna', JSON.stringify([
    { startTime: new Date(2026, 11, 24, 10, 0, 0).getTime(), duration: 20000 },
  ]));
  assert.strictEqual(R.todayMinutes(storage, 'Luna', NOW), 1);

  storage.setItem('balloon-analytics-Luna', '{bad json');
  assert.strictEqual(R.todayMinutes(storage, 'Luna', NOW), 0);
});

test('成长曲线：最近 14 天累计掌握词数 = 基线快照 + 时间线新掌握', () => {
  const NOW = new Date(2026, 11, 24, 15, 0, 0).getTime();
  const storage = makeStorage({
    'freegame-moments-Luna': JSON.stringify({
      snapshot: { mastered: ['a', 'b'], journey: [] },
      moments: [
        { type: 'mastered', wordId: 'c', at: new Date(2026, 11, 22, 10, 0, 0).getTime() },
        { type: 'mastered', wordId: 'd', at: new Date(2026, 11, 24, 9, 0, 0).getTime() },
        { type: 'tier', tier: 'S1', game: 'balloon', at: new Date(2026, 11, 24, 9, 0, 0).getTime() },
      ],
    }),
  });
  const { R } = load({ storage });
  const series = R.growthSeries(storage, 'Luna', { now: NOW });
  assert.strictEqual(series.length, 14);
  assert.strictEqual(series[13].count, 4);
  assert.strictEqual(series[12].count, 3);
  assert.strictEqual(series[11].count, 3); // 22 号
  assert.strictEqual(series[0].count, 2);
  assert.ok(/^\d+-\d{2}$/.test(series[13].label));

  const empty = R.growthSeries(makeStorage(), 'Luna', { now: NOW });
  assert.strictEqual(empty.length, 14);
  assert.ok(empty.every((p) => p.count === 0));
});
