// 一局出题抽样单测：注入 rng，可复现、每槽 3 个不重复候选、难度 1 混合三类句型
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function loadGame() {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  for (const f of ['js/config.js', 'js/words.js', 'js/sentences.js', 'js/rounds.js']) {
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

const ctx = loadGame();
const DOMAINS = JSON.parse(vm.runInContext('JSON.stringify(SLOT_DOMAINS)', ctx));
const TEMPLATES = JSON.parse(vm.runInContext('JSON.stringify(TEMPLATES)', ctx));
const PAIRS = JSON.parse(vm.runInContext('JSON.stringify(COLOR_FRUIT_PAIRS)', ctx));

function buildRound(mode, seed) {
  ctx.__rng = seededRng(seed);
  return JSON.parse(vm.runInContext(`JSON.stringify(buildRound(${mode}, __rng))`, ctx));
}

function optionKey(item) {
  return Object.keys(item.options).sort()
    .map((k) => `${k}:${item.options[k].slice().sort().join(',')}`)
    .join('|');
}

test('一局 6 句：模板属于该难度，每槽 3 个不重复候选且在对应域内', () => {
  const round = buildRound(1, 42);
  assert.strictEqual(round.length, 6);
  round.forEach((item) => {
    const tpl = TEMPLATES[item.templateId];
    assert.ok(tpl, item.templateId);
    assert.strictEqual(tpl.mode, 1);
    Object.keys(tpl.slots).forEach((key) => {
      const opts = item.options[key];
      assert.strictEqual(opts.length, 3);
      assert.strictEqual(new Set(opts).size, 3);
      opts.forEach((id) => assert.ok(DOMAINS[tpl.slots[key].domain].includes(id), id));
    });
  });
});

test('相同种子结果相同，不同种子结果不同', () => {
  assert.deepStrictEqual(buildRound(1, 42), buildRound(1, 42));
  assert.notDeepStrictEqual(buildRound(1, 42), buildRound(1, 43));
});

test('难度 1 每局都混合三类句型，且不连续重复模板', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const round = buildRound(1, seed);
    const present = new Set(round.map((item) => item.templateId));
    assert.deepStrictEqual([...present].sort(), ['like_color', 'like_fruit', 'see1'], `seed ${seed}`);
    for (let i = 1; i < round.length; i++) {
      assert.notStrictEqual(round[i].templateId, round[i - 1].templateId, `seed ${seed} item ${i}`);
    }
  }
});

test('相邻两题的候选集合不重复', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const round = buildRound(1, seed);
    for (let i = 1; i < round.length; i++) {
      assert.notStrictEqual(optionKey(round[i - 1]), optionKey(round[i]), `seed ${seed} item ${i}`);
    }
  }
});

test('难度 2：每局混合 want2 与 see_color2，候选符合各自域', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const round = buildRound(2, seed);
    assert.strictEqual(round.length, 6);
    const present = new Set(round.map((it) => it.templateId));
    assert.ok(present.has('want2'), `seed ${seed}`);
    assert.ok(present.has('see_color2'), `seed ${seed}`);
    for (let i = 1; i < round.length; i++) {
      assert.notStrictEqual(round[i].templateId, round[i - 1].templateId, `seed ${seed} item ${i}`);
    }
    round.forEach((item) => {
      if (item.templateId === 'want2') {
        assert.strictEqual(item.options.num.length, 3);
        assert.strictEqual(new Set(item.options.num).size, 3);
        item.options.num.forEach((id) => assert.ok(DOMAINS.numbers.includes(id), id));
        assert.strictEqual(item.options.n.length, 3);
        assert.strictEqual(new Set(item.options.n).size, 3);
        item.options.n.forEach((id) => assert.ok(DOMAINS.fruits.includes(id), id));
      } else {
        assert.strictEqual(item.templateId, 'see_color2');
        assert.strictEqual(item.options.c.length, 3);
        assert.strictEqual(new Set(item.options.c).size, 3);
        item.options.c.forEach((id) => {
          assert.ok(DOMAINS.colors.includes(id), id);
          assert.ok(PAIRS[id] && PAIRS[id].length, `${id} 应有配对`);
        });
        assert.deepStrictEqual(item.options.n, []);
      }
    });
  }
});

test('slotOptionsFor：pairedBy 槽位按已选颜色从配对表抽样（最多 3 个，不越表）', () => {
  const item = { templateId: 'see_color2', options: { c: ['red', 'yellow', 'purple'], n: [] } };
  ctx.__item = item;
  const opt = (picks, slot, seed) => {
    ctx.__rng = seededRng(seed);
    ctx.__picks = picks;
    return JSON.parse(vm.runInContext(`JSON.stringify(slotOptionsFor(__item, __picks, '${slot}', __rng))`, ctx));
  };
  const red1 = opt({ c: 'red' }, 'n', 5);
  const red2 = opt({ c: 'red' }, 'n', 5);
  assert.deepStrictEqual(red1, red2); // 同种子可复现
  assert.strictEqual(red1.length, 3);
  red1.forEach((id) => assert.ok(PAIRS.red.includes(id)));
  const yellow = opt({ c: 'yellow' }, 'n', 5);
  assert.strictEqual(yellow.length, 3);
  yellow.forEach((id) => assert.ok(PAIRS.yellow.includes(id)));
  assert.deepStrictEqual(opt({ c: 'purple' }, 'n', 5), ['grape']);
  assert.deepStrictEqual(opt({ c: 'pink' }, 'n', 5), ['peach']);
  assert.deepStrictEqual(opt({}, 'c', 5), ['red', 'yellow', 'purple']);
});

test('没有对应模式模板时抛错', () => {
  ctx.__rng = seededRng(1);
  assert.throws(() => vm.runInContext('buildRound(99, __rng)', ctx));
});
