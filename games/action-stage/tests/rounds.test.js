// 出题守护：一轮 6 题、选项数按档、选项含目标且不重复、S3 干扰优先共享动作
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function load() {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  ['js/config.js', 'js/actions.js', 'js/phrases.js', 'js/rounds.js'].forEach((f) => {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  });
  return ctx;
}

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const json = (ctx, expr) => JSON.parse(vm.runInContext(`JSON.stringify(${expr})`, ctx));

test('buildRound：三档都出 6 题，每题选项数 2/3/3，含目标且互不重复', () => {
  const ctx = load();
  const cases = [
    ['S1', { optionsPerQuestion: 2, distractorMode: 'any' }, 2],
    ['S2', { optionsPerQuestion: 3, distractorMode: 'any' }, 3],
    ['S3', { optionsPerQuestion: 3, distractorMode: 'shared' }, 3],
  ];
  cases.forEach(([tier, opts, per]) => {
    ctx.__rng = seededRng(7);
    ctx.__opts = opts;
    ctx.__tier = tier;
    const items = json(ctx, 'buildRound(__tier, __rng, __opts)');
    assert.strictEqual(items.length, 6, tier);
    const targets = items.map((it) => it.targetId);
    assert.strictEqual(new Set(targets).size, 6, tier + ' 一轮不重复');
    items.forEach((it) => {
      assert.strictEqual(it.optionIds.length, per, tier);
      assert.strictEqual(new Set(it.optionIds).size, per, tier + ' 选项不重复');
      assert.ok(it.optionIds.includes(it.targetId), tier + ' 选项须含目标');
    });
  });
});

test('S3 shared 模式：干扰卡优先共享同一动作（每个干扰都与目标至少共享一个动作）', () => {
  const ctx = load();
  for (let seed = 1; seed <= 10; seed++) {
    ctx.__rng = seededRng(seed);
    ctx.__opts = { optionsPerQuestion: 3, distractorMode: 'shared' };
    const items = json(ctx, "buildRound('S3', __rng, __opts)");
    items.forEach((it) => {
      it.optionIds.forEach((id) => {
        if (id === it.targetId) return;
        ctx.__a = it.targetId;
        ctx.__b = id;
        const shared = vm.runInContext('sharedActionCount(__a, __b)', ctx);
        assert.ok(shared > 0, `seed ${seed}: ${it.targetId} vs ${id} 应共享动作`);
      });
    });
  }
});

test('同 seed 出题稳定（纯函数注入 rng）', () => {
  const ctx = load();
  ctx.__opts = { optionsPerQuestion: 3, distractorMode: 'any' };
  ctx.__rng = seededRng(42);
  const a = json(ctx, "buildRound('S2', __rng, __opts)");
  ctx.__rng = seededRng(42);
  const b = json(ctx, "buildRound('S2', __rng, __opts)");
  assert.deepStrictEqual(a, b);
});
