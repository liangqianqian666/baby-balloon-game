// 词条级进度适配层单测：本机档案 × 词条 id → 完成次数 + 最近时间；不写对错/不算掌握度
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/progress.js'), 'utf8'), ctx);
const createPhonicsProgress = vm.runInContext('createPhonicsProgress', ctx);

function fakeStorage(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    _map: map,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

function makeProgress(opts) {
  const o = opts || {};
  const storage = o.storage || fakeStorage();
  let clock = o.clock || 1000;
  const progress = createPhonicsProgress({
    storage,
    now: () => clock,
    prefix: 'phonics-learning-data-',
    defaultProfile: 'default',
    siteProfileKey: 'balloon-current-profile',
  });
  return { progress, storage, tick: (ms) => { clock += ms; } };
}

test('record 按词条 id 累计完成次数并更新最近时间，不含对错字段', () => {
  const { progress, storage, tick } = makeProgress({ clock: 1000 });
  const first = progress.record('cat');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(first)), { count: 1, lastPracticedAt: 1000 });
  tick(500);
  const second = progress.record('cat');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(second)), { count: 2, lastPracticedAt: 1500 });
  tick(500);
  progress.record('hat');

  const raw = storage.getItem('phonics-learning-data-default');
  assert.ok(raw, '应写入本机档案键');
  const saved = JSON.parse(raw);
  assert.deepStrictEqual(Object.keys(saved.cat).sort(), ['count', 'lastPracticedAt']);
  assert.strictEqual(saved.cat.count, 2);
  assert.strictEqual(saved.cat.lastPracticedAt, 1500);
  assert.strictEqual(saved.hat.count, 1);
  assert.ok(!('correct' in saved.cat) && !('wrong' in saved.cat) && !('streak' in saved.cat));
});

test('list 按最近时间倒序返回词条进度', () => {
  const { progress, tick } = makeProgress({ clock: 100 });
  progress.record('cat');
  tick(10);
  progress.record('hat');
  tick(10);
  progress.record('cat');
  const list = JSON.parse(JSON.stringify(progress.list()));
  assert.deepStrictEqual(list.map((x) => x.wordId), ['cat', 'hat']);
  assert.strictEqual(list[0].count, 2);
  assert.strictEqual(list[1].count, 1);
});

test('按本机档案隔离：沿用站点当前档案名，缺失时落 default', () => {
  const { progress, storage } = makeProgress();
  progress.record('cat', 'Mia');
  progress.record('cat', 'Leo');
  progress.record('dog', 'Leo');
  assert.ok(storage.getItem('phonics-learning-data-Mia'));
  assert.deepStrictEqual(Object.keys(progress.load('Mia')), ['cat']);
  assert.deepStrictEqual(Object.keys(progress.load('Leo')).sort(), ['cat', 'dog']);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(progress.load('Mia').cat)), { count: 1, lastPracticedAt: 1000 });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(progress.load('Leo').cat)), { count: 1, lastPracticedAt: 1000 });

  storage.setItem('balloon-current-profile', 'Mia');
  assert.strictEqual(progress.readProfile(), 'Mia');
  progress.record('hat');
  assert.ok(progress.load('Mia').hat, '未指定档案时应写到站点当前档案');
  assert.ok(!progress.load('Leo').hat);
  assert.ok(storage.getItem('phonics-learning-data-Mia'));
});

test('脏数据与不可用存储不抛错', () => {
  const storage = fakeStorage({ 'phonics-learning-data-default': '{not json' });
  const { progress } = makeProgress({ storage });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(progress.load())), {});
  const noStorage = createPhonicsProgress({ storage: null, now: () => 1 });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(noStorage.load())), {});
  assert.deepStrictEqual(JSON.parse(JSON.stringify(noStorage.record('cat'))), { count: 1, lastPracticedAt: 1 });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(noStorage.list())), []);
});

test('keyFor 使用 phonics- 前缀，按档案分键', () => {
  const { progress } = makeProgress();
  assert.strictEqual(progress.keyFor('Luna'), 'phonics-learning-data-Luna');
  assert.strictEqual(progress.keyFor(), 'phonics-learning-data-default');
});

test('词条记录与非词条键分离：只写词条进度键，不混入非词条数据', () => {
  const { progress, storage } = makeProgress();
  storage.setItem('phonics-phoneme-stats', JSON.stringify({ ae: { count: 1 } }));
  progress.record('cat');
  assert.deepStrictEqual(Array.from(storage._map.keys()).sort(), [
    'phonics-learning-data-default',
    'phonics-phoneme-stats',
  ]);
  const list = JSON.parse(JSON.stringify(progress.list()));
  assert.deepStrictEqual(list.map((x) => x.wordId), ['cat']);
});
