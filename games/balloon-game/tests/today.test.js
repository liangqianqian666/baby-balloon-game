// 今日推荐（艾宾浩斯混合复习 + 新词）单测
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadGameData } = require('../tools/voice-texts');

const root = path.join(__dirname, '..');

function makeCtx(store = {}) {
  const ctx = {
    location: { pathname: '' },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
  };
  vm.createContext(ctx);
  for (const f of ['js/levels.js', 'js/config.js', 'js/spaced-rep.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  }
  return { ctx, store };
}

const HOUR = 3600 * 1000;

test('全新用户：今日推荐只出新词，来自同一组、数量受限', () => {
  const { ctx } = makeCtx();
  vm.runInContext('SpacedRep.init();', ctx);
  const today = vm.runInContext('SpacedRep.buildTodayLevel()', ctx);
  assert.strictEqual(today.key, '__today__');
  assert.strictEqual(today.reviewCount, 0);
  assert.strictEqual(today.newCount, 6);
  assert.strictEqual(today.items.length, 6);
  assert.strictEqual(new Set(today.items.map(i => i.id)).size, 6);
  assert.strictEqual(new Set(today.items.map(i => i._levelKey)).size, 1);
  const LEVELS = vm.runInContext('LEVELS', ctx);
  const origin = today.items[0]._levelKey;
  assert.ok(LEVELS[origin]);
  assert.strictEqual(today.prompt(today.items[0]), `Find the ${today.items[0].en}!`);
  assert.strictEqual(today.wrongSay(today.items[0], today.items[1]), `That's a ${today.items[0].en}. Find the ${today.items[1].en}!`);
});

test('复习池：到期优先（最忘在前），再补最近学过；新词不与复习重复', () => {
  const { ctx, store } = makeCtx();
  const srKey = vm.runInContext('SpacedRep._storageKey()', ctx);
  const now = Date.now();
  store[srKey] = JSON.stringify({
    home: { door: { correct: 6, wrong: 0, streak: 3, lastSeen: now - 30 * HOUR } },   // mastered 但已到期
    pets: { cat: { correct: 1, wrong: 0, streak: 1, lastSeen: now - 20 * HOUR } },    // learning 且到期
    farm: { pig: { correct: 1, wrong: 0, streak: 1, lastSeen: now - 1 * HOUR } },     // 最近学过（未到期）
    toys: { ball: { correct: 1, wrong: 0, streak: 1, lastSeen: now - 2 * HOUR } },    // 最近学过（未到期）
  });
  vm.runInContext('SpacedRep.init();', ctx);
  const today = vm.runInContext('SpacedRep.buildTodayLevel()', ctx);
  assert.strictEqual(today.reviewCount, 4);
  const got = JSON.parse(JSON.stringify(today.items.slice(0, 4).map(i => [i._levelKey, i.id])));
  assert.deepStrictEqual(got, [['home', 'door'], ['pets', 'cat'], ['farm', 'pig'], ['toys', 'ball']]);
  assert.strictEqual(today.newCount, 6);
  assert.strictEqual(new Set(today.items.map(i => i._levelKey + ':' + i.id)).size, today.items.length);
  const newLevels = new Set(today.items.slice(4).map(i => i._levelKey));
  assert.strictEqual(newLevels.size, 1);
});

test('今日关卡对象可用于选词/选目标，进度写回原组', () => {
  const { ctx } = makeCtx();
  vm.runInContext('SpacedRep.init();', ctx);
  const today = vm.runInContext('SpacedRep.buildTodayLevel()', ctx);
  const ids = new Set(today.items.map(i => i.id));
  for (let n = 0; n < 20; n++) {
    const it = vm.runInContext('__today => SpacedRep.pickWeightedItem(__today, [])', ctx)(today);
    assert.ok(ids.has(it.id));
    assert.ok(it._levelKey);
  }
  const target = vm.runInContext('(__t, arr) => SpacedRep.pickTarget(__t, arr)', ctx)(today, today.items);
  assert.ok(ids.has(target.id));
  const first = today.items[0];
  vm.runInContext('(__k, __id) => SpacedRep.record(__k, __id, true)', ctx)(first._levelKey, first.id);
  const st = vm.runInContext('(__k, __id) => SpacedRep.getItemStatus(__k, __id)', ctx)(first._levelKey, first.id);
  assert.strictEqual(st, 'learning');
  // 普通关卡对象（带 key）回落取 level.key
  assert.strictEqual(vm.runInContext('SpacedRep._originKey({ key: "pets" }, { id: "cat" })', ctx), 'pets');
});

test('今日推荐可能说出的句子全部命中预录 manifest（跨组拼接不缺音频）', () => {
  const { LEVELS, resolveLevelItems, splitSentences } = loadGameData();
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'assets/voices/manifest.json'), 'utf8'));
  const isVoiceSafe = (lv) => lv.wrongSay({ en: 'x' }, { en: 'y' }) === "That's a x. Find the y!";
  const items = [];
  for (const k of Object.keys(LEVELS)) {
    if (!isVoiceSafe(LEVELS[k])) continue;
    for (const it of resolveLevelItems(LEVELS[k])) items.push(it);
  }
  assert.ok(items.length > 50);
  const missing = [];
  const ref = items[0];
  for (const it of items) {
    const lines = [
      `Find the ${it.en}!`,                                   // today.prompt（全词库通用）
      `No! That's a ${it.en}. Find the ${ref.en}!`,           // today.wrongSay 跨组合
      `意思是${it.cn}`,
    ];
    for (const line of lines) {
      for (const s of splitSentences(line)) {
        if (!manifest[s]) missing.push(s);
      }
    }
  }
  assert.deepStrictEqual(missing, []);
});
