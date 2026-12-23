// 档位契约单测：三档预设（模板/每槽候选数/隐藏英文）、按槽候选注入、候选不足自然减少、?words= 兼容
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
  return JSON.parse(vm.runInContext('JSON.stringify(Difficulty._PRESETS.sentence)', ctx));
}

function loadGame() {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  for (const f of ['js/config.js', 'js/words.js', 'js/sentences.js', 'js/rounds.js', 'js/state.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  }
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

test('三档预设：S1 1 槽 2 候选显示英文 / S2 2 槽 3 候选显示英文 / S3 2 槽 4 候选隐藏英文', () => {
  const p = loadPresets();
  const ctx = loadGame();
  const templates = json(ctx, 'TEMPLATES');
  const modes = new Set(Object.values(templates).map((t) => t.mode));
  ['S1', 'S2', 'S3'].forEach((t) => {
    assert.strictEqual(typeof p[t].optionsPerSlot, 'number');
    assert.ok(p[t].optionsPerSlot >= 2 && p[t].optionsPerSlot <= 4, t);
    assert.strictEqual(typeof p[t].showWordLabel, 'boolean');
    p[t].modes.forEach((m) => assert.ok(modes.has(m), `${t} mode ${m}`));
    // 该档模板真的都是对应槽位数
    const slotCounts = Object.keys(templates).filter((k) => p[t].modes.includes(templates[k].mode))
      .map((k) => Object.keys(templates[k].slots).length);
    slotCounts.forEach((n) => assert.strictEqual(n, t === 'S1' ? 1 : 2, `${t} 槽位数 ${n}`));
  });
  assert.deepStrictEqual(p.S1.modes, [1]);
  assert.deepStrictEqual(p.S2.modes, [2]);
  assert.deepStrictEqual(p.S3.modes, [2]);
  assert.strictEqual(p.S1.optionsPerSlot, 2);
  assert.strictEqual(p.S2.optionsPerSlot, 3);
  assert.strictEqual(p.S3.optionsPerSlot, 4);
  assert.strictEqual(p.S1.showWordLabel, true);
  assert.strictEqual(p.S2.showWordLabel, true);
  assert.strictEqual(p.S3.showWordLabel, false);
});

test('buildRound 注入每槽候选数：2 / 4 个不重复候选、模板档正确；缺省仍 3 个', () => {
  const ctx = loadGame();
  const templates = json(ctx, 'TEMPLATES');
  const domains = json(ctx, 'SLOT_DOMAINS');
  const run = (mode, rng, opts) => {
    ctx.__rng = rng;
    ctx.__opts = opts || null;
    return json(ctx, `buildRound(${mode}, __rng, [], __opts)`);
  };
  [[1, 2], [2, 3], [2, 4]].forEach(([mode, perSlot]) => {
    const items = run(mode, seededRng(7), { optionsPerSlot: perSlot });
    assert.strictEqual(items.length, 6);
    items.forEach((item) => {
      const tpl = templates[item.templateId];
      assert.strictEqual(tpl.mode, mode);
      Object.keys(tpl.slots).forEach((k) => {
        const opts = item.options[k];
        if (tpl.slots[k].pairedBy) { assert.deepStrictEqual(opts, []); return; }
        assert.strictEqual(opts.length, perSlot, `${item.templateId}.${k} = ${opts.length}`);
        assert.strictEqual(new Set(opts).size, perSlot);
        opts.forEach((id) => assert.ok(domains[tpl.slots[k].domain].includes(id), id));
      });
    });
  });
  // 缺省不变：每槽 3 个
  const dflt = run(1, seededRng(7), null);
  Object.values(dflt[0].options).forEach((opts) => {
    if (opts.length) assert.strictEqual(opts.length, 3);
  });
});

test('slotOptionsFor 注入 optionsPerSlot；配对槽位候选不足时自然减少不报错', () => {
  const ctx = loadGame();
  ctx.__rng = seededRng(3);
  ctx.__item = { templateId: 'see_color2', options: { c: ['red', 'blue', 'yellow', 'green'], n: [] } };
  const big = json(ctx, `slotOptionsFor(__item, { c: 'red' }, 'n', __rng, [], { optionsPerSlot: 4 })`);
  assert.deepStrictEqual(big.sort(), ['apple', 'cherry', 'strawberry']); // red 只有 3 个配对水果 → 自然减少
  const small = json(ctx, `slotOptionsFor(__item, { c: 'red' }, 'n', __rng, [], { optionsPerSlot: 2 })`);
  assert.strictEqual(small.length, 2);
  small.forEach((id) => assert.ok(['apple', 'cherry', 'strawberry'].includes(id)));
  // 失败兜底：未知颜色 → 空候选
  const empty = json(ctx, `slotOptionsFor(__item, { c: 'nope' }, 'n', __rng, [], { optionsPerSlot: 4 })`);
  assert.deepStrictEqual(empty, []);
});

test('SentenceSession：optionsPerSlot/showWordLabel 存在会话上，候选与隐藏英文按档生效', () => {
  const ctx = loadGame();
  ctx.__rng = seededRng(11);
  const s3 = json(ctx, `(() => { const s = SentenceSession.create(2, __rng, ['apple'], { optionsPerSlot: 4, showWordLabel: false }); return { per: s.optionsPerSlot, label: s.showWordLabel, item: SentenceSession.current(s), opts: SentenceSession.slotOptions(s, SentenceSession.currentSlot(s)) }; })()`);
  assert.strictEqual(s3.per, 4);
  assert.strictEqual(s3.label, false);
  ctx.__sess = ctx.SentenceSession || null;
  // 候选数 = 4（或配对后自然更少），且 ?words= 优先词 apple 进入水果槽候选
  const picked = json(ctx, `(() => {
    const s = SentenceSession.create(2, __rng, ['apple'], { optionsPerSlot: 4, showWordLabel: false });
    for (let i = 0; i < 6; i++) {
      const item = s.items[i];
      const tpl = TEMPLATES[item.templateId];
      const fruitKey = Object.keys(tpl.slots).find((k) => tpl.slots[k].domain === 'fruits' && !tpl.slots[k].pairedBy);
      if (fruitKey && item.options[fruitKey].length === 4) return { hasApple: item.options[fruitKey].indexOf('apple') >= 0, len: item.options[fruitKey].length };
    }
    return null;
  })()`);
  assert.ok(picked, '应找到 4 候选的水果槽题');
  assert.strictEqual(picked.hasApple, true);
  assert.strictEqual(picked.len, 4);

  const s1 = json(ctx, `(() => { const s = SentenceSession.create(1, __rng, [], { optionsPerSlot: 2, showWordLabel: true }); return { per: s.optionsPerSlot, label: s.showWordLabel, opts: SentenceSession.slotOptions(s, SentenceSession.currentSlot(s)) }; })()`);
  assert.strictEqual(s1.per, 2);
  assert.strictEqual(s1.label, true);
  assert.strictEqual(s1.opts.length, 2);
});
