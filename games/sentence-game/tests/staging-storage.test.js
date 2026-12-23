// staging 前缀隔离单测：WebKit 对原生 setItem 少参数会抛 "Not enough arguments"（曾致黑屏）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function makeFakeStorage() {
  const store = new Map();
  function FakeStorage() {}
  FakeStorage.prototype.getItem = function (k) { return store.has(k) ? store.get(k) : null; };
  FakeStorage.prototype.setItem = function (k, v) {
    if (arguments.length < 2) throw new TypeError('Not enough arguments');
    store.set(k, String(v));
  };
  FakeStorage.prototype.removeItem = function (k) { store.delete(k); };
  return { FakeStorage, store };
}

test('staging Storage 包装转发全部参数并加 stag: 前缀', () => {
  const { FakeStorage, store } = makeFakeStorage();
  const ctx = { location: { pathname: '/baby-balloon-game-dev/games/sentence-game/' }, Storage: FakeStorage };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js', 'config.js'), 'utf8'), ctx);

  const s = new FakeStorage();
  s.setItem('a', '1');
  assert.strictEqual(store.get('stag:a'), '1');
  assert.strictEqual(s.getItem('a'), '1');
  s.removeItem('a');
  assert.strictEqual(store.has('stag:a'), false);
});

test('staging 路径下档案与进度读写都带 stag: 前缀', () => {
  const { FakeStorage, store } = makeFakeStorage();
  const ctx = { location: { pathname: '/baby-balloon-game-dev/games/sentence-game/' }, Storage: FakeStorage };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js', 'config.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js', 'progress.js'), 'utf8'), ctx);
  const storage = new FakeStorage();

  vm.runInContext(`
    Progress.addProfile(localStorage, 'Mia');
    Progress.setCurrentProfile(localStorage, 'Mia');
    Progress.recordRound(localStorage, 'Mia', { heard: ['cat'], used: ['cat'] });
  `, Object.assign(ctx, { localStorage: storage }));

  assert.ok(store.has('stag:balloon-profiles'));
  assert.strictEqual(store.get('stag:balloon-current-profile'), 'Mia');
  const progress = JSON.parse(store.get('stag:sentence-progress-Mia'));
  assert.strictEqual(progress.rounds, 1);
  assert.deepStrictEqual(progress.words, { cat: { heard: 1, used: 1 } });
  assert.ok(!store.has('sentence-progress-Mia'), '正式键不应被污染');
});
