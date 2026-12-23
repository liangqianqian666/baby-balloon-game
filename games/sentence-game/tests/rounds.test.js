// 一局出题抽样单测：注入 rng，可复现、每槽 3 个不重复候选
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

function buildRound(mode, seed) {
  ctx.__rng = seededRng(seed);
  return JSON.parse(vm.runInContext(`JSON.stringify(buildRound(${mode}, __rng))`, ctx));
}

test('一局 6 句，每句 see1 且每槽 3 个不重复候选，均在 pets 域内', () => {
  const round = buildRound(1, 42);
  assert.strictEqual(round.length, 6);
  round.forEach((item) => {
    assert.strictEqual(item.templateId, 'see1');
    const opts = item.options.n;
    assert.strictEqual(opts.length, 3);
    assert.strictEqual(new Set(opts).size, 3);
    opts.forEach((id) => assert.ok(DOMAINS.pets.includes(id), id));
  });
});

test('相同种子结果相同，不同种子结果不同', () => {
  assert.deepStrictEqual(buildRound(1, 42), buildRound(1, 42));
  assert.notDeepStrictEqual(buildRound(1, 42), buildRound(1, 43));
});

test('相邻两题的候选集合不重复', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const round = buildRound(1, seed);
    for (let i = 1; i < round.length; i++) {
      const a = round[i - 1].options.n.slice().sort().join(',');
      const b = round[i].options.n.slice().sort().join(',');
      assert.notStrictEqual(a, b, `seed ${seed} item ${i}`);
    }
  }
});

test('没有对应模式模板时抛错', () => {
  ctx.__rng = seededRng(1);
  assert.throws(() => vm.runInContext('buildRound(2, __rng)', ctx));
});
