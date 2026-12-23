// 档位数据契约单测：词条有效档（专题默认 + 词条例外）、按档过滤、话题可见性、今日推荐按档
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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

const json = (ctx, expr) => JSON.parse(vm.runInContext(`JSON.stringify(${expr})`, ctx));

test('全部词条有效档合法，三档词数 168 / 154 / 180', () => {
  const { ctx } = makeCtx();
  const tiers = json(ctx, `Object.keys(WORDS).map((id) => wordTier(id))`);
  assert.strictEqual(tiers.length, 502);
  const bad = tiers.filter((t) => ['S1', 'S2', 'S3'].indexOf(t) < 0);
  assert.deepStrictEqual(bad, []);
  const count = (t) => tiers.filter((x) => x === t).length;
  assert.deepStrictEqual([count('S1'), count('S2'), count('S3')], [168, 154, 180]);
});

test('专题默认档 + 词条例外：36 个受控标签都有默认档，例外词条生效', () => {
  const { ctx } = makeCtx();
  const tags = json(ctx, 'WORD_TAGS');
  const defaults = json(ctx, 'TIER_DEFAULTS');
  tags.forEach((t) => assert.ok(['S1', 'S2', 'S3'].includes(defaults[t]), `${t}: ${defaults[t]}`));
  const ex = json(ctx, 'Object.keys(TIER_EXCEPTIONS)');
  ex.forEach((t) => assert.ok(tags.includes(t), t));
  // 抽查：fruits 默认 S1，pineapple 例外 S2；body2 默认 S3；numbers2 S2
  assert.strictEqual(vm.runInContext(`wordTier('apple')`, ctx), 'S1');
  assert.strictEqual(vm.runInContext(`wordTier('pineapple')`, ctx), 'S2');
  assert.strictEqual(vm.runInContext(`wordTier('knee')`, ctx), 'S2');
  assert.strictEqual(vm.runInContext(`wordTier('thigh')`, ctx), 'S3');
  assert.strictEqual(vm.runInContext(`wordTier('eleven')`, ctx), 'S2');
  assert.strictEqual(vm.runInContext(`wordTier('happy')`, ctx), 'S1');
  assert.strictEqual(vm.runInContext(`wordTier('proud')`, ctx), 'S3');
});

test('按档可见专题数 23 / 28 / 25（当前档 < 2 词的专题隐藏）；空大类无专题', () => {
  const { ctx } = makeCtx();
  const keys = json(ctx, 'Object.keys(LEVELS)');
  const res = {};
  ['S1', 'S2', 'S3'].forEach((t) => {
    const visible = keys.filter((k) => vm.runInContext(`resolveLevelItems(LEVELS[${JSON.stringify(k)}], '${t}').length`, ctx) >= 2);
    res[t] = visible.length;
  });
  assert.deepStrictEqual(res, { S1: 23, S2: 28, S3: 25 });
});

test('resolveLevelItems：传档只留该档词条；不传档行为与历史一致；level.tier 生效', () => {
  const { ctx } = makeCtx();
  const all = json(ctx, `resolveLevelItems('fruits').map(i => i.id)`);
  assert.strictEqual(all.length, 17);
  const s1 = json(ctx, `resolveLevelItems('fruits', 'S1').map(i => i.id)`);
  const s2 = json(ctx, `resolveLevelItems('fruits', 'S2').map(i => i.id)`);
  assert.ok(s1.includes('apple'));
  assert.ok(!s1.includes('pineapple'));
  assert.deepStrictEqual(s2, ['pineapple', 'mango', 'blueberry', 'kiwi', 'coconut', 'avocado', 'melon']);
  const cloned = json(ctx, `resolveLevelItems(Object.assign({}, LEVELS.fruits, { tier: 'S2' })).map(i => i.id)`);
  assert.deepStrictEqual(cloned, s2);
  const temp = json(ctx, `resolveLevelItems({ items: [{ id: 'apple', tags: ['fruits'] }, { id: 'mango', tags: ['fruits'] }] }, 'S1').map(i => i.id)`);
  assert.deepStrictEqual(temp, ['apple']);
});

test('今日推荐按档：只出现当前档词条，专题至少 2 词', () => {
  ['S1', 'S2', 'S3'].forEach((t) => {
    const { ctx } = makeCtx();
    vm.runInContext('SpacedRep.init();', ctx);
    const today = json(ctx, `SpacedRep.buildTodayLevel('${t}')`);
    assert.ok(today.items.length > 0, t);
    today.items.forEach((it) => {
      assert.strictEqual(vm.runInContext(`wordTier(${JSON.stringify(it.id)})`, ctx), t, `${t}: ${it.id}`);
    });
    const srcTopics = new Set(today.items.map((it) => it._levelKey));
    srcTopics.forEach((k) => {
      assert.ok(vm.runInContext(`resolveLevelItems(LEVELS[${JSON.stringify(k)}], '${t}').length`, ctx) >= 2, k);
    });
  });
});

test('三档选词池非空且互不混档', () => {
  const { ctx } = makeCtx();
  ['S1', 'S2', 'S3'].forEach((t) => {
    const items = json(ctx, `allTierItems('${t}')`);
    assert.ok(items.length > 100, t);
    items.forEach((w) => assert.strictEqual(vm.runInContext(`wordTier(${JSON.stringify(w)})`, ctx), t));
  });
});
