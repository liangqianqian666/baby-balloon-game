// spaced-rep 旧分组进度迁移单测：daily/furniture 已并入 home
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'js/spaced-rep.js'), 'utf8');
const levelsSrc = fs.readFileSync(path.join(root, 'js/levels.js'), 'utf8');

function initWith(data) {
  const store = { 'balloon-learning-data-default': JSON.stringify(data) };
  const ctx = {
    CONFIG: { currentProfile: '', thresholds: { mastered: { minCorrect: 5, minAccuracy: 0.85, minStreak: 3 }, reviewing: { minCorrect: 2, minAccuracy: 0.5 } } },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  vm.runInContext('SpacedRep.init();', ctx);
  return JSON.parse(store['balloon-learning-data-default']);
}

test('迁移表与 LEVELS 一致（旧 key 已删、目标组存在、MOVED 的 id 在目标组内）', () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(levelsSrc, ctx);
  vm.runInContext(src, ctx);
  const LEVELS = JSON.parse(vm.runInContext('JSON.stringify(LEVELS)', ctx));
  const RESOLVED = JSON.parse(vm.runInContext('JSON.stringify(Object.fromEntries(Object.keys(LEVELS).map(k => [k, resolveLevelItems(k)])))', ctx));
  const MERGED = vm.runInContext('LEGACY_LEVEL_KEYS', ctx);
  const MOVED = vm.runInContext('LEGACY_MOVED_ITEMS', ctx);
  const RENAMED = vm.runInContext('JSON.stringify(LEGACY_RENAMED_ITEMS)', ctx) && JSON.parse(vm.runInContext('JSON.stringify(LEGACY_RENAMED_ITEMS)', ctx));
  const bad = [];
  for (const [oldKey, newKey] of Object.entries(MERGED)) {
    if (LEVELS[oldKey]) bad.push(`旧 key 仍在 LEVELS: ${oldKey}`);
    if (!LEVELS[newKey]) bad.push(`合并目标不存在: ${newKey}`);
  }
  for (const [newKey, ids] of Object.entries(MOVED)) {
    const items = RESOLVED[newKey];
    if (!items) { bad.push(`拆分目标不存在: ${newKey}`); continue; }
    const have = new Set(items.map(it => it.id));
    for (const id of ids) if (!have.has(id)) bad.push(`${newKey} 不含迁移 id: ${id}`);
  }
  for (const [levelKey, map] of Object.entries(RENAMED)) {
    const items = RESOLVED[levelKey];
    if (!items) { bad.push(`改名目标组不存在: ${levelKey}`); continue; }
    const have = new Set(items.map(it => it.id));
    for (const [oldId, newId] of Object.entries(map)) {
      if (have.has(oldId)) bad.push(`${levelKey} 仍含旧 id: ${oldId}`);
      if (!have.has(newId)) bad.push(`${levelKey} 不含新 id: ${newId}`);
    }
  }
  assert.deepStrictEqual(bad, []);
});

test('colors.orange 进度迁移到 orange_color', () => {
  const saved = initWith({
    colors: { orange: { correct: 3, wrong: 1, lastSeen: 40, streak: 2 }, red: { correct: 1, wrong: 0, lastSeen: 10, streak: 1 } },
  });
  assert.strictEqual(saved.colors.orange, undefined);
  assert.deepStrictEqual(saved.colors.orange_color, { correct: 3, wrong: 1, lastSeen: 40, streak: 2 });
  assert.ok(saved.colors.red);
});
test('daily/furniture 进度并入 home 并删除旧 key', () => {
  const saved = initWith({
    daily: { bed: { correct: 5, wrong: 1, lastSeen: 100, streak: 5 } },
    furniture: {
      sofa: { correct: 3, wrong: 0, lastSeen: 200, streak: 3 },
      bed: { correct: 2, wrong: 1, lastSeen: 150, streak: 2 },
    },
  });
  assert.strictEqual(saved.daily, undefined);
  assert.strictEqual(saved.furniture, undefined);
  assert.deepStrictEqual(saved.home.sofa, { correct: 3, wrong: 0, lastSeen: 200, streak: 3 });
  assert.deepStrictEqual(saved.home.bed, { correct: 7, wrong: 2, lastSeen: 150, streak: 5 });
});

test('无旧 key 时不改动已有 home 数据', () => {
  const saved = initWith({ home: { door: { correct: 1, wrong: 0, lastSeen: 10, streak: 1 } } });
  assert.deepStrictEqual(saved, { home: { door: { correct: 1, wrong: 0, lastSeen: 10, streak: 1 } } });
});

test('weatherdays 进度并入 weather', () => {
  const saved = initWith({
    weather: { sun: { correct: 1, wrong: 0, lastSeen: 10, streak: 1 } },
    weatherdays: { 'sunny day': { correct: 2, wrong: 1, lastSeen: 50, streak: 2 } },
  });
  assert.strictEqual(saved.weatherdays, undefined);
  assert.strictEqual(saved.weather['sunny day'].correct, 2);
  assert.strictEqual(saved.weather.sun.correct, 1);
});

test('拆分组 item 进度挪到新 key', () => {
  const saved = initWith({
    body: { hand: { correct: 1, wrong: 0, lastSeen: 10, streak: 1 }, knee: { correct: 3, wrong: 1, lastSeen: 20, streak: 2 } },
    community: { doctor: { correct: 1, wrong: 0, lastSeen: 10, streak: 1 }, astronaut: { correct: 2, wrong: 0, lastSeen: 30, streak: 2 } },
    nature: { tree: { correct: 1, wrong: 0, lastSeen: 10, streak: 1 }, butterfly: { correct: 4, wrong: 0, lastSeen: 40, streak: 4 } },
  });
  assert.strictEqual(saved.body.knee, undefined);
  assert.strictEqual(saved.body2.knee.correct, 3);
  assert.ok(saved.body.hand);
  assert.strictEqual(saved.community.astronaut, undefined);
  assert.strictEqual(saved.community2.astronaut.correct, 2);
  assert.ok(saved.community.doctor);
  assert.strictEqual(saved.nature.butterfly, undefined);
  assert.strictEqual(saved.insects.butterfly.correct, 4);
  assert.ok(saved.nature.tree);
});
