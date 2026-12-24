// 反馈轻问单测：Node vm 加载真实 shared/quick-feedback.js（纯逻辑 + 无 DOM 守卫）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(root, 'shared', 'quick-feedback.js'), 'utf8');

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
  vm.runInContext(SRC, ctx);
  return { QF: vm.runInContext('QuickFeedback', ctx), storage };
}

const plain = (v) => JSON.parse(JSON.stringify(v));
const NOW = 1_800_000_000_000;

test('两个时刻问题：体验第 6 天问 值 / 不值 + 可选一句；免费第 3 局问 哪里不顺手；都有「不说了」', () => {
  const { QF } = load();
  const trial = QF.question('trial_day6');
  assert.ok(trial.title.includes('体验怎么样'));
  assert.deepStrictEqual(plain(trial.options), ['值', '不值']);
  assert.strictEqual(trial.skipText, '不说了');
  assert.ok(trial.placeholder.length > 0);

  const free = QF.question('free_round3');
  assert.ok(free.title.includes('不顺手'));
  assert.deepStrictEqual(plain(free.options), []);
  assert.strictEqual(free.skipText, '不说了');
  assert.strictEqual(QF.question('nope'), null);
});

test('体验卡第 6 天判定：体验中且距离到期 ≤ 1 天才问；会员 / 已到期 / 未登录不问', () => {
  const { QF } = load();
  // 接口里 expires_at 是秒级时间戳
  const trial = (remainSec) => ({ authenticated: true, state: 'trial', expires_at: NOW / 1000 + remainSec });
  assert.strictEqual(QF.shouldAskTrialDay6(trial(12 * 3600), NOW), true);
  assert.strictEqual(QF.shouldAskTrialDay6(trial(24 * 3600), NOW), true);
  assert.strictEqual(QF.shouldAskTrialDay6(trial(25 * 3600), NOW), false);
  assert.strictEqual(QF.shouldAskTrialDay6(trial(-1), NOW), false);
  assert.strictEqual(QF.shouldAskTrialDay6({ authenticated: true, state: 'member', expires_at: NOW / 1000 + 3600 }, NOW), false);
  assert.strictEqual(QF.shouldAskTrialDay6({ authenticated: true, state: 'free', expires_at: null }, NOW), false);
  assert.strictEqual(QF.shouldAskTrialDay6({ authenticated: false, state: 'unregistered' }, NOW), false);
  assert.strictEqual(QF.shouldAskTrialDay6(null, NOW), false);
  assert.strictEqual(QF.shouldAskTrialDay6({ authenticated: true, state: 'trial', expires_at: 'bad' }, NOW), false);
});

test('同一人不重复弹：本机档案标记 + 免费局数计数到 3', () => {
  const { QF, storage } = load();
  assert.strictEqual(QF.isAsked(storage, 'Luna', 'trial_day6'), false);
  QF.markAsked(storage, 'Luna', 'trial_day6');
  assert.strictEqual(QF.isAsked(storage, 'Luna', 'trial_day6'), true);
  assert.strictEqual(QF.isAsked(storage, 'Mia', 'trial_day6'), false, '按档案隔离');
  assert.strictEqual(QF.isAsked(storage, 'Luna', 'free_round3'), false, '两个时刻互不影响');

  assert.strictEqual(QF.readRounds(storage, 'Luna'), 0);
  assert.strictEqual(QF.bumpRounds(storage, 'Luna'), 1);
  assert.strictEqual(QF.bumpRounds(storage, 'Luna'), 2);
  assert.strictEqual(QF.bumpRounds(storage, 'Luna'), 3);
  assert.strictEqual(QF.FREE_PROMPT_ROUND, 3);
  assert.strictEqual(QF.readRounds(storage, 'Luna'), 3);
  assert.strictEqual(QF.readRounds(storage, 'Mia'), 0);

  storage.setItem(QF.roundsKey('Luna'), 'bad');
  assert.strictEqual(QF.readRounds(storage, 'Luna'), 0);
});

test('提交体与无 DOM 守卫：requestBody 固定 kind/answer/text；无 document 时 show 返回 null', () => {
  const { QF } = load();
  assert.deepStrictEqual(plain(QF.requestBody('trial_day6', '值', ' 孩子喜欢 ')), {
    kind: 'trial_day6', answer: '值', text: ' 孩子喜欢 ',
  });
  assert.strictEqual(QF.show('trial_day6'), null);
  assert.strictEqual(QF.ENDPOINT, '/api/feedback/quick');
});

test('页面接线：路线首页 / 自由挑选页 / 听单 / 看成果 / 4 个游戏页都加载 quick-feedback.js', () => {
  const pages = ['index.html', 'games.html', 'listen.html', 'report.html',
    'games/pop-balloon/index.html', 'games/sentence-game/index.html',
    'games/action-stage/index.html', 'games/market-game/index.html'];
  pages.forEach((rel) => {
    const html = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.ok(/shared\/quick-feedback\.js\?v=\d+/.test(html), rel + ' 应加载 quick-feedback.js');
  });
  const market = fs.readFileSync(path.join(root, 'games/market-game/index.html'), 'utf8');
  assert.ok(/shared\/vip\.js\?v=\d+/.test(market), '迷你超市页也要 load vip.js 供轻问读权益');
});
