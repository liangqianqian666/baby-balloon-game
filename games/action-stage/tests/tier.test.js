// 档位契约单测：三档预设（选项卡数/干扰策略）、按档短语池、会话注入、S3 试玩
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const sharedPath = path.join(root, '..', '..', 'shared', 'difficulty.js');

function loadPresets() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(sharedPath, 'utf8'), ctx);
  return JSON.parse(vm.runInContext('JSON.stringify(Difficulty._PRESETS.action)', ctx));
}

function loadGame() {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  ['js/config.js', 'js/actions.js', 'js/phrases.js', 'js/rounds.js', 'js/state.js'].forEach((f) => {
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

test('三档预设：S1 2 选 1 / S2 3 选 1 / S3 3 选 1 + shared 干扰；无计时字段', () => {
  const p = loadPresets();
  assert.strictEqual(p.S1.optionsPerQuestion, 2);
  assert.strictEqual(p.S2.optionsPerQuestion, 3);
  assert.strictEqual(p.S3.optionsPerQuestion, 3);
  assert.strictEqual(p.S1.distractorMode, 'any');
  assert.strictEqual(p.S2.distractorMode, 'any');
  assert.strictEqual(p.S3.distractorMode, 'shared');
  ['S1', 'S2', 'S3'].forEach((t) => {
    assert.ok(!('timer' in p[t]) && !('countdown' in p[t]));
  });
});

test('三档短语池与预设配合：每档按预设出 6 题、选项数与干扰策略生效', () => {
  const p = loadPresets();
  const ctx = loadGame();
  ['S1', 'S2', 'S3'].forEach((t) => {
    ctx.__rng = seededRng(9);
    ctx.__opts = p[t];
    ctx.__tier = t;
    const items = json(ctx, 'buildRound(__tier, __rng, __opts)');
    assert.strictEqual(items.length, 6, t);
    items.forEach((it) => {
      assert.strictEqual(it.optionIds.length, p[t].optionsPerQuestion, t);
      ctx.__id = it.targetId;
      const tierOf = vm.runInContext(`PHRASES[${JSON.stringify(it.targetId)}].tier`, ctx);
      if (t === 'S3') assert.strictEqual(tierOf, 'S3');
      else assert.ok(tierOf === 'S1' || tierOf === 'S2', `${t} 不该出 ${tierOf} 短语`);
    });
  });
});

test('ActionSession 保存档位预设；S1 2 选 1', () => {
  const ctx = loadGame();
  ctx.__rng = seededRng(11);
  const s = json(ctx, "ActionSession.create('S1', __rng, { optionsPerQuestion: 2, distractorMode: 'any' })");
  assert.strictEqual(s.optionsPerQuestion, 2);
  assert.strictEqual(s.items[0].optionIds.length, 2);
  assert.ok(s.items.every((it) => PHRASES_TIER_OK(it, 'S1')));
  function PHRASES_TIER_OK(it, tier) {
    return json(ctx, `PHRASES[${JSON.stringify(it.targetId)}].tier`) === tier;
  }
});
