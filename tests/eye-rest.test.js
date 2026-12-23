// 护眼休息提醒单测：Node vm 加载真实 shared/eye-rest.js（无 DOM），注入时间/存储
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(root, 'shared', 'eye-rest.js'), 'utf8');
const DIFF_SRC = fs.readFileSync(path.join(root, 'shared', 'difficulty.js'), 'utf8');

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
  const ctx = { localStorage: storage, console };
  vm.createContext(ctx);
  if (o.withDifficulty) vm.runInContext(DIFF_SRC, ctx);
  vm.runInContext(SRC, ctx);
  const rest = vm.runInContext('CCmamaEyeRest', ctx);
  return { ctx, rest, storage };
}

const plain = (v) => JSON.parse(JSON.stringify(v));
const day1 = new Date(2026, 11, 23, 10, 0, 0).getTime();
const day2 = new Date(2026, 11, 24, 9, 0, 0).getTime();
const MIN = 60000;
const readSaved = (storage, profile) => JSON.parse(storage.getItem('freegame-playtime-' + (profile || 'Luna')));

test('连续玩满 15 分钟触发 rest，并按本机档案记录当日累计', () => {
  const { rest, storage } = load();
  assert.strictEqual(rest.track(day1), null);
  assert.strictEqual(rest.track(day1 + 14 * MIN + 59000), null);
  assert.strictEqual(rest.track(day1 + 15 * MIN), 'rest');
  const saved = readSaved(storage);
  assert.strictEqual(saved.date, '2026-12-23');
  assert.strictEqual(saved.ms, 15 * MIN);
  assert.strictEqual(saved.limitMin, 0);
});

test('页面隐藏暂停计时：隐藏期间不计入连续与当日累计', () => {
  const { rest, storage } = load();
  rest.track(day1);
  rest.track(day1 + 5 * MIN);
  rest.hide(day1 + 10 * MIN); // 已玩 10 分钟落盘后暂停
  assert.strictEqual(rest.track(day1 + 12 * MIN), null);
  assert.strictEqual(readSaved(storage).ms, 10 * MIN);
  rest.show(day1 + 40 * MIN); // 隐藏 30 分钟不计
  assert.strictEqual(rest.track(day1 + 40 * MIN), null);
  assert.strictEqual(readSaved(storage).ms, 10 * MIN);
  assert.strictEqual(rest.track(day1 + 44 * MIN + 59000), null);
  assert.strictEqual(rest.track(day1 + 45 * MIN), 'rest');
});

test('关闭提醒后重新计连续时长', () => {
  const { rest } = load();
  rest.track(day1);
  assert.strictEqual(rest.track(day1 + 15 * MIN), 'rest');
  const dismissAt = day1 + 15 * MIN + 20000;
  rest.dismiss('rest', dismissAt);
  assert.strictEqual(rest.track(dismissAt + 14 * MIN + 59000), null);
  assert.strictEqual(rest.track(dismissAt + 15 * MIN), 'rest');
});

test('每日累计跨天重置，上限设置保留', () => {
  const { rest, storage } = load();
  rest.track(day1);
  rest.track(day1 + 10 * MIN);
  rest.setLimit(30, { now: day1 + 10 * MIN });
  rest.hide(day1 + 10 * MIN);
  rest.show(day2);
  rest.track(day2);
  rest.track(day2 + 1 * MIN);
  const saved = readSaved(storage);
  assert.strictEqual(saved.date, '2026-12-24');
  assert.strictEqual(saved.ms, 1 * MIN);
  assert.strictEqual(saved.limitMin, 30);
});

test('每日上限：跨会话累计达标触发 limit，当天关闭后不再重复弹；不设上限不触发', () => {
  const { rest, storage } = load();
  rest.setLimit(15, { now: day1 });
  assert.strictEqual(rest.readDay({ now: day1 }).limitMin, 15);
  // 第一段 8 分钟：连续与当日都未到阈值
  rest.track(day1);
  assert.strictEqual(rest.track(day1 + 8 * MIN), null);
  rest.dismiss('rest', day1 + 8 * MIN); // 重置连续
  // 第二段 7 分钟：连续 7 < 15，但当日 15 达上限
  assert.strictEqual(rest.track(day1 + 15 * MIN), 'limit');
  rest.dismiss('limit', day1 + 15 * MIN);
  assert.strictEqual(rest.track(day1 + 16 * MIN), null);
  assert.strictEqual(readSaved(storage).limitMin, 15);

  const { rest: noLimit } = load();
  noLimit.setLimit(0, { now: day1 });
  assert.strictEqual(noLimit.isLimitReached({ date: '2026-12-23', ms: 999 * MIN, limitMin: 0 }), false);
  assert.strictEqual(noLimit.isLimitReached({ date: '2026-12-23', ms: 15 * MIN, limitMin: 15 }), true);
  assert.strictEqual(noLimit.isLimitReached({ date: '2026-12-23', ms: 14 * MIN, limitMin: 15 }), false);
});

test('上限选项：15 / 30 / 45 / 不设；非法值忽略；连续 15 分钟优先于上限提醒', () => {
  const { rest } = load();
  assert.deepStrictEqual(plain(rest.LIMIT_CHOICES), [15, 30, 45, 0]);
  assert.strictEqual(rest.setLimit(20, { now: day1 }), null);
  rest.setLimit(15, { now: day1 });
  rest._continuousMs = 15 * MIN;
  assert.strictEqual(rest.triggerKind({ date: '2026-12-23', ms: 20 * MIN, limitMin: 15 }), 'rest');
});

test('档案：有 Difficulty 时用 Difficulty.profile()，缺失/缺 Difficulty 回退 Luna', () => {
  const withDiff = load({ withDifficulty: true, initial: { 'balloon-current-profile': 'Mia' } });
  withDiff.rest.track(day1);
  withDiff.rest.track(day1 + 1 * MIN);
  assert.ok(withDiff.storage.getItem('freegame-playtime-Mia'));
  assert.strictEqual(readSaved(withDiff.storage, 'Mia').ms, 1 * MIN);

  const noDiff = load();
  noDiff.rest.track(day1);
  noDiff.rest.track(day1 + 1 * MIN);
  assert.strictEqual(readSaved(noDiff.storage, 'Luna').ms, 1 * MIN);
});

test('4 个游戏首页在 difficulty.js 之后引入 shared/eye-rest.js?v=1', () => {
  const games = ['pop-balloon', 'sentence-game', 'market-game', 'action-stage'];
  games.forEach((g) => {
    const html = fs.readFileSync(path.join(root, 'games', g, 'index.html'), 'utf8');
    const diffAt = html.indexOf('shared/difficulty.js');
    const eyeAt = html.indexOf('shared/eye-rest.js?v=1');
    assert.ok(diffAt >= 0, g + ' 缺少 difficulty.js');
    assert.ok(eyeAt > diffAt, g + ' 缺少 eye-rest.js?v=1 或位置不在 difficulty.js 之后');
  });
});
