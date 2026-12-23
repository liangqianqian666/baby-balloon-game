// 玩法旋钮单测：干扰项三策略与降级（注入 rng 可复现）、三档预设契约、S2 与历史默认一致
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const sharedPath = path.join(root, '..', '..', 'shared', 'difficulty.js');

function loadLevels() {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/levels.js'), 'utf8'), ctx);
  return ctx;
}

function loadPresets() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(sharedPath, 'utf8'), ctx);
  return JSON.parse(vm.runInContext('JSON.stringify(Difficulty._PRESETS.balloon)', ctx));
}

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const json = (ctx, expr) => JSON.parse(vm.runInContext(`JSON.stringify(${expr})`, ctx));

function pick(ctx, pool, target, mode, count, seed) {
  ctx.__pool = pool;
  ctx.__target = target;
  ctx.__rng = seededRng(seed);
  return json(ctx, `pickDistractors(__pool, __target, '${mode}', ${count}, __rng)`);
}

const W = (id, en, tags) => ({ id, en, tags });

test('cross：优先不同标签（强视觉区分），不返回 target、不重复', () => {
  const ctx = loadLevels();
  const target = W('apple', 'apple', ['fruits']);
  const pool = [
    W('apple', 'apple', ['fruits']), W('banana', 'banana', ['fruits']), W('cherry', 'cherry', ['fruits']),
    W('cat', 'cat', ['pets']), W('dog', 'dog', ['pets']), W('bus', 'bus', ['vehicles']),
  ];
  const got = pick(ctx, pool, target, 'cross', 3, 1);
  assert.strictEqual(got.length, 3);
  got.forEach((w) => {
    assert.notStrictEqual(w.id, 'apple');
    assert.ok(!w.tags.includes('fruits'), `${w.id} 不该同类`);
  });
  assert.strictEqual(new Set(got.map((w) => w.id)).size, 3);
});

test('cross 降级：全是同类时退回任意词（仍返回 count 个）', () => {
  const ctx = loadLevels();
  const target = W('red', 'red', ['colors']);
  const pool = ['red', 'blue', 'green', 'yellow'].map((id) => W(id, id, ['colors']));
  const got = pick(ctx, pool, target, 'cross', 3, 2);
  assert.strictEqual(got.length, 3);
  got.forEach((w) => assert.notStrictEqual(w.id, 'red'));
});

test('same：优先同标签，不足时用其他词补足', () => {
  const ctx = loadLevels();
  const target = W('apple', 'apple', ['fruits']);
  const pool = [
    W('apple', 'apple', ['fruits']), W('banana', 'banana', ['fruits']), W('pear', 'pear', ['fruits']),
    W('cat', 'cat', ['pets']), W('dog', 'dog', ['pets']),
  ];
  const got = pick(ctx, pool, target, 'same', 2, 3);
  assert.strictEqual(got.length, 2);
  got.forEach((w) => assert.ok(w.tags.includes('fruits'), w.id));
  const three = pick(ctx, pool, target, 'same', 3, 3);
  assert.strictEqual(three.length, 3);
  assert.strictEqual(three.filter((w) => w.tags.includes('fruits')).length, 2, '同类只有 2 个，剩下的用异类补');
});

test('similar：同标签 / 同韵尾 / 编辑距离最近优先（梨 → 桃/菠萝/熊，不选猫狗）', () => {
  const ctx = loadLevels();
  const target = W('pear', 'pear', ['fruits']);
  const pool = [
    target, W('bear', 'bear', ['forest']), W('peach', 'peach', ['fruits']), W('pineapple', 'pineapple', ['fruits']),
    W('cat', 'cat', ['pets']), W('dog', 'dog', ['pets']),
  ];
  const two = pick(ctx, pool, target, 'similar', 2, 7);
  assert.strictEqual(two.length, 2);
  two.forEach((w) => assert.ok(['peach', 'pineapple', 'bear'].includes(w.id), w.id));
  const three = pick(ctx, pool, target, 'similar', 3, 7);
  assert.ok(three.some((w) => w.id === 'bear'), '第 3 个应轮到同韵尾的 bear');
  assert.ok(!three.some((w) => w.id === 'cat' || w.id === 'dog'));
  // 同韵尾（近音）优先于无关词
  const t2 = W('bear', 'bear', ['forest']);
  const p2 = [t2, W('pear', 'pear', ['fruits']), W('lion', 'lion', ['grassland']), W('cake', 'cake', ['food'])];
  const got = pick(ctx, p2, t2, 'similar', 1, 5);
  assert.strictEqual(got[0].id, 'pear');
});

test('可复现与边界：同 rng 种子结果一致；池太小自然减少；空输入不抛错', () => {
  const ctx = loadLevels();
  const target = W('pear', 'pear', ['fruits']);
  const pool = ['pear', 'peach', 'pineapple', 'bear', 'cat', 'dog', 'fish', 'bird'].map((id) => W(id, id, ['fruits']));
  assert.deepStrictEqual(pick(ctx, pool, target, 'similar', 3, 42), pick(ctx, pool, target, 'similar', 3, 42));
  assert.deepStrictEqual(pick(ctx, pool, target, 'cross', 3, 42), pick(ctx, pool, target, 'cross', 3, 42));
  const small = pick(ctx, [target, W('peach', 'peach', ['fruits'])], target, 'similar', 3, 1);
  assert.strictEqual(small.length, 1);
  assert.deepStrictEqual(pick(ctx, [], target, 'same', 3, 1), []);
  assert.deepStrictEqual(pick(ctx, pool, target, 'cross', 0, 1), []);
  assert.deepStrictEqual(json(ctx, 'pickDistractors(null, null, "same", 3, () => 0.5)'), []);
  // pool 不被修改
  const before = JSON.stringify(pool);
  pick(ctx, pool, target, 'similar', 3, 9);
  assert.strictEqual(JSON.stringify(pool), before);
});

test('三档预设契约：每个档位所有可见专题都能凑齐 3 个同档干扰项', () => {
  const ctx = loadLevels();
  const presets = loadPresets();
  const keys = json(ctx, 'Object.keys(LEVELS)');
  ['S1', 'S2', 'S3'].forEach((t) => {
    const mode = presets[t].distractorMode;
    keys.forEach((k) => {
      const items = json(ctx, `resolveLevelItems(LEVELS[${JSON.stringify(k)}], '${t}')`);
      if (items.length < 2) return;
      const pool = json(ctx, `resolveLevelItems(LEVELS[${JSON.stringify(k)}], '${t}').concat(allTierItems('${t}'))`);
      items.forEach((target) => {
        const got = pick(ctx, pool, target, mode, 3, 13);
        assert.strictEqual(got.length, 3, `${t}/${k}/${target.id}`);
        assert.strictEqual(new Set(got.map((w) => w.id)).size, 3);
        got.forEach((w) => {
          assert.notStrictEqual(w.id, target.id);
          assert.strictEqual(vm.runInContext(`wordTier(${JSON.stringify(w.id)})`, ctx), t, `${t}: 干扰项必须同档`);
        });
        if (mode === 'cross') {
          const targetTags = target.tags;
          got.forEach((w) => {
            assert.ok(!w.tags.some((tag) => targetTags.includes(tag)), `${t}/${k}: cross 干扰项应跨类 (${target.id} vs ${w.id})`);
          });
        }
      });
    });
  });
});

test('S2 预设与历史默认一致（经典行为零回归）', () => {
  const presets = loadPresets();
  const ctx = loadLevels();
  const cfg = {};
  vm.runInContext(fs.readFileSync(path.join(root, 'js/config.js'), 'utf8'), ctx);
  const C = json(ctx, `({ balloonCount: CONFIG.balloonCount, dwell: CONFIG.dwellThresholdFrames, light: CONFIG.hint.lightFrames, strong: CONFIG.hint.strongFrames, tap: CONFIG.shooter.tapHitFactor })`);
  assert.strictEqual(presets.S2.balloonCount, C.balloonCount);
  assert.strictEqual(presets.S2.dwellFrames, C.dwell);
  assert.strictEqual(presets.S2.hintLightFrames, C.light);
  assert.strictEqual(presets.S2.hintStrongFrames, C.strong);
  assert.strictEqual(presets.S2.shooterTapHitFactor, C.tap);
  assert.strictEqual(presets.S2.showCnHint, false);
  assert.strictEqual(presets.S1.showCnHint, true);
  assert.strictEqual(presets.S1.shooterTapHitFactor, 1.9);
  assert.strictEqual(presets.S3.shooterTapHitFactor, 1.3);
  assert.strictEqual(presets.S3.reflow, true);
});
