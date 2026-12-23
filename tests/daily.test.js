// 每日小任务单测：在 Node vm 里加载真实 shared/difficulty.js + shared/daily.js（无 DOM）
// 覆盖 init 解析、3 任务完成、跨天连续/断签、finishRound 包装（不改返回值且只包一次）、按时间推荐
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const DIFF_SRC = fs.readFileSync(path.join(root, 'shared', 'difficulty.js'), 'utf8');
const DAILY_SRC = fs.readFileSync(path.join(root, 'shared', 'daily.js'), 'utf8');

function makeStorage(initial) {
  const store = Object.assign({}, initial || {});
  return {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; },
    _store: store,
  };
}

function load(opts) {
  const o = opts || {};
  const storage = o.storage || makeStorage(o.initial);
  const ctx = {
    localStorage: storage,
    location: { pathname: '', search: '', hostname: 'example.com', href: 'https://example.com/' },
    URL,
    console,
  };
  vm.createContext(ctx);
  if (o.withDifficulty !== false) vm.runInContext(DIFF_SRC, ctx);
  if (o.fakeDifficulty) vm.runInContext('var Difficulty = ' + o.fakeDifficulty + ';', ctx);
  vm.runInContext(DAILY_SRC, ctx);
  return {
    ctx,
    D: vm.runInContext('typeof Difficulty !== "undefined" ? Difficulty : null', ctx),
    Daily: vm.runInContext('Daily', ctx),
    storage,
  };
}

const day = (m, d, h) => new Date(2026, m - 1, d, h === undefined ? 10 : h, 0, 0);
const plain = (v) => JSON.parse(JSON.stringify(v));

test('init 解析：无数据 / 坏 JSON / 旧日期均回到空白任务，streak 归 0', () => {
  const { Daily, storage } = load();
  const now = day(12, 23);
  let sum = Daily.summary({ now });
  assert.strictEqual(sum.date, '2026-12-23');
  assert.deepStrictEqual(plain(sum.tasks), { play: false, other: false, listen: false });
  assert.strictEqual(sum.doneCount, 0);
  assert.strictEqual(sum.allDone, false);
  assert.strictEqual(sum.streak, 0);
  assert.strictEqual(sum.best, 0);

  storage.setItem('freegame-daily-Luna', '{bad json');
  sum = Daily.summary({ now });
  assert.strictEqual(sum.allDone, false);
  assert.strictEqual(sum.streak, 0);

  storage.setItem('freegame-daily-Luna', JSON.stringify({
    date: '2026-12-20', played: true, games: ['balloon', 'sentence'], listen: true,
    streak: 3, best: 5, lastSuccess: '2026-12-20',
  }));
  sum = Daily.summary({ now });
  assert.deepStrictEqual(plain(sum.tasks), { play: false, other: false, listen: false });
  assert.strictEqual(sum.best, 5);
  assert.strictEqual(sum.streak, 0);
  assert.strictEqual(sum.date, '2026-12-23');
});

test('3 个小任务：play / other（2 个不同游戏）/ listen 依次点亮，全完成打卡 +1', () => {
  const { Daily } = load();
  const now = day(12, 23);

  let sum = Daily.mark('play', 'balloon', { now });
  assert.deepStrictEqual(plain(sum.tasks), { play: true, other: false, listen: false });
  assert.strictEqual(sum.doneCount, 1);
  assert.strictEqual(sum.allDone, false);

  // 同一个游戏再玩一局不算 other
  sum = Daily.mark('play', 'balloon', { now });
  assert.strictEqual(sum.tasks.other, false);
  assert.deepStrictEqual(plain(sum.games), ['balloon']);

  sum = Daily.mark('play', 'sentence', { now });
  assert.deepStrictEqual(plain(sum.tasks), { play: true, other: true, listen: false });
  assert.deepStrictEqual(plain(sum.games), ['balloon', 'sentence']);
  assert.strictEqual(sum.allDone, false);

  sum = Daily.mark('listen', null, { now });
  assert.deepStrictEqual(plain(sum.tasks), { play: true, other: true, listen: true });
  assert.strictEqual(sum.allDone, true);
  assert.strictEqual(sum.streak, 1);
  assert.strictEqual(sum.best, 1);
  assert.strictEqual(sum.checkedInToday, true);

  // 重复调用幂等：同一天不会重复加连续天数
  sum = Daily.mark('listen', null, { now });
  assert.strictEqual(sum.streak, 1);
});

test('listen 支持第二参数直接传 opts（listen.html 调 Daily.mark("listen") 同款入口）', () => {
  const { Daily, storage } = load();
  const now = day(12, 23);
  Daily.mark('play', 'balloon', { now });
  Daily.mark('play', 'market', { now });
  const sum = Daily.mark('listen', { now });
  assert.strictEqual(sum.allDone, true);
  assert.strictEqual(sum.streak, 1);
  assert.ok(storage.getItem('freegame-daily-Luna'));
});

test('跨天：昨天成功则连续 +1，断签后从 1 重新开始但最高纪录保留', () => {
  const { Daily } = load();
  const completeAll = (now) => {
    Daily.mark('play', 'balloon', { now });
    Daily.mark('play', 'sentence', { now });
    return Daily.mark('listen', null, { now });
  };

  const d1 = day(12, 23);
  let sum = completeAll(d1);
  assert.strictEqual(sum.streak, 1);

  // 第二天：进度自动清空，但连续保持
  const d2 = day(12, 24);
  sum = Daily.summary({ now: d2 });
  assert.deepStrictEqual(plain(sum.tasks), { play: false, other: false, listen: false });
  assert.strictEqual(sum.streak, 1);
  sum = completeAll(d2);
  assert.strictEqual(sum.streak, 2);
  assert.strictEqual(sum.best, 2);

  // 第三天没打卡：仍显示连续 2（昨天成功），当天未完
  const d3 = day(12, 25);
  sum = Daily.summary({ now: d3 });
  assert.strictEqual(sum.streak, 2);
  assert.strictEqual(sum.allDone, false);

  // 第四天：断签 → 当前连续归 0，最高纪录仍是 2
  const d4 = day(12, 26);
  sum = Daily.summary({ now: d4 });
  assert.strictEqual(sum.streak, 0);
  assert.strictEqual(sum.best, 2);
  sum = completeAll(d4);
  assert.strictEqual(sum.streak, 1);
  assert.strictEqual(sum.best, 2);
});

test('finishRound 包装：先调原函数、原样返回结果；只包一次；每次记账 play+gameId', () => {
  let origCalls = 0;
  const fake = `{
    profile: function () { return 'Luna'; },
    finishRound: function (g) { window_calls(); return { sentinel: g, trial: false }; }
  }`;
  const storage = makeStorage();
  const ctx = {
    localStorage: storage,
    location: { pathname: '', search: '', hostname: 'example.com', href: 'https://example.com/' },
    URL,
    console,
  };
  vm.createContext(ctx);
  vm.runInContext('var window_calls = function () { calls += 1; }; var calls = 0;', ctx);
  vm.runInContext('var Difficulty = ' + fake + ';', ctx);
  vm.runInContext(DAILY_SRC, ctx);
  const D = vm.runInContext('Difficulty', ctx);
  const Daily = vm.runInContext('Daily', ctx);
  const calls = () => vm.runInContext('calls', ctx);

  const r1 = D.finishRound('balloon');
  assert.deepStrictEqual(plain(r1), { sentinel: 'balloon', trial: false });
  assert.strictEqual(calls(), 1);
  assert.strictEqual(D.finishRound.__dailyWrapped, true);

  // 再次包装应跳过
  assert.strictEqual(Daily._wrapFinishRound(), false);
  const r2 = D.finishRound('sentence');
  assert.deepStrictEqual(plain(r2), { sentinel: 'sentence', trial: false });
  assert.strictEqual(calls(), 2);

  const sum = Daily.summary({ now: new Date() });
  assert.strictEqual(sum.tasks.play, true);
  assert.strictEqual(sum.tasks.other, true);
  assert.deepStrictEqual(plain(sum.games), ['balloon', 'sentence']);
});

test('finishRound 包装（真实 difficulty.js）：返回值与未包装时一致，并记入当天', () => {
  const { D, Daily } = load();
  // finishRound 包装内部用真实时钟记账，这里必须用当前时间（写死日期会随日期翻车）
  const now = new Date();
  const before = Daily.summary({ now });
  assert.strictEqual(before.tasks.play, false);

  const res = D.finishRound('balloon');
  assert.strictEqual(res.trial, false);
  assert.strictEqual(res.changed, true);
  assert.strictEqual(res.tierComplete, false);
  assert.ok(res.flash.indexOf('完成一局') === 0);

  const after = Daily.summary({ now });
  assert.strictEqual(after.tasks.play, true);
  assert.strictEqual(after.tasks.other, false);
  assert.deepStrictEqual(plain(after.games), ['balloon']);

  // 试玩局（S3 未开通）返回值照旧，也记 play
  D.set('S3');
  const trial = D.finishRound('market');
  assert.strictEqual(trial.trial, true);
  const last = Daily.summary({ now });
  assert.strictEqual(last.tasks.other, true);
});

test('按时间推荐：5–12 早 / 12–18 午 / 18–5 晚（含边界与跨午夜）', () => {
  const { Daily } = load();
  const cases = [
    [5, 'morning', '早上好，先玩一局醒醒脑 →', 'games/pop-balloon/index.html'],
    [8, 'morning', '早上好，先玩一局醒醒脑 →', 'games/pop-balloon/index.html'],
    [11, 'morning', '早上好，先玩一局醒醒脑 →', 'games/pop-balloon/index.html'],
    [12, 'afternoon', '下午好，来拼一个句子吧 →', 'games/sentence-game/index.html'],
    [15, 'afternoon', '下午好，来拼一个句子吧 →', 'games/sentence-game/index.html'],
    [17, 'afternoon', '下午好，来拼一个句子吧 →', 'games/sentence-game/index.html'],
    [18, 'evening', '晚上好，听一会儿英语再睡 →', 'listen.html'],
    [23, 'evening', '晚上好，听一会儿英语再睡 →', 'listen.html'],
    [0, 'evening', '晚上好，听一会儿英语再睡 →', 'listen.html'],
    [4, 'evening', '晚上好，听一会儿英语再睡 →', 'listen.html'],
  ];
  cases.forEach(([h, key, text, href]) => {
    const rec = Daily.recommend(day(12, 23, h));
    assert.deepStrictEqual(plain(rec), { key, text, href }, 'hour ' + h);
  });
});

test('档案隔离：按 Difficulty.profile 分键存 freegame-daily-<档案>', () => {
  const storage = makeStorage({ 'balloon-current-profile': 'Amy' });
  const { Daily } = load({ storage });
  const now = day(12, 23);
  Daily.mark('play', 'balloon', { now });
  assert.ok(storage.getItem('freegame-daily-Amy'));
  assert.strictEqual(storage.getItem('freegame-daily-Luna'), null);
});
