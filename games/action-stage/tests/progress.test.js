// 进度存储守护：短语级计数 + 最近时间、按档案隔离、坏数据不崩
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function makeStorage(initial) {
  const store = Object.assign({}, initial || {});
  return {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; },
    _store: store,
  };
}

function load(storage) {
  const ctx = { location: { pathname: '' }, localStorage: storage };
  vm.createContext(ctx);
  ['js/config.js', 'js/actions.js', 'js/phrases.js', 'js/progress.js'].forEach((f) => {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  });
  return ctx;
}

const json = (ctx, expr) => JSON.parse(vm.runInContext(`JSON.stringify(${expr})`, ctx));

test('recordRound：局数 +1，短语 count 累加并刷新最近时间；未知短语忽略', () => {
  const storage = makeStorage();
  const ctx = load(storage);
  vm.runInContext("Progress.recordRound(localStorage, 'Luna', ['jump', 'clap', 'nope'], 1000)", ctx);
  vm.runInContext("Progress.recordRound(localStorage, 'Luna', ['jump'], 2000)", ctx);
  const data = json(ctx, "Progress.getProgress(localStorage, 'Luna')");
  assert.strictEqual(data.rounds, 2);
  assert.deepStrictEqual(data.phrases, {
    jump: { count: 2, lastPracticedAt: 2000 },
    clap: { count: 1, lastPracticedAt: 1000 },
  });
  assert.ok(!('nope' in data.phrases));
});

test('进度按本机档案隔离；坏 JSON 回退空进度', () => {
  const storage = makeStorage({ 'action-progress-Luna': '{bad' });
  const ctx = load(storage);
  const luna = json(ctx, "Progress.getProgress(localStorage, 'Luna')");
  assert.deepStrictEqual(luna, { rounds: 0, phrases: {} });
  const mia = json(ctx, "Progress.getProgress(localStorage, 'Mia')");
  assert.deepStrictEqual(mia, { rounds: 0, phrases: {} });
});

test('档案：沿用气球 key；默认 Luna；新增/切换', () => {
  const storage = makeStorage();
  const ctx = load(storage);
  assert.strictEqual(vm.runInContext('Progress.currentProfile(localStorage)', ctx), 'Luna');
  assert.strictEqual(vm.runInContext("Progress.addProfile(localStorage, 'Mia')", ctx), true);
  assert.strictEqual(vm.runInContext("Progress.addProfile(localStorage, 'Mia')", ctx), false);
  assert.strictEqual(vm.runInContext("Progress.setCurrentProfile(localStorage, 'Mia')", ctx), true);
  assert.strictEqual(vm.runInContext('Progress.currentProfile(localStorage)', ctx), 'Mia');
  assert.strictEqual(storage._store['balloon-current-profile'], 'Mia');
});
