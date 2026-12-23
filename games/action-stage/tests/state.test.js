// 会话守护：点对揭晓并记练习、点错禁用但可继续、换一个不记练习、下一题与结束
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function load() {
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

test('buildRound 默认（不传 options）用 CONFIG：6 题 3 选项', () => {
  const ctx = load();
  ctx.__rng = seededRng(5);
  const items = json(ctx, "buildRound('S2', __rng)");
  assert.strictEqual(items.length, 6);
  items.forEach((it) => assert.strictEqual(it.optionIds.length, 3));
});

test('pick：点对揭晓并记练习；已揭晓后的点击被忽略', () => {
  const ctx = load();
  ctx.__rng = seededRng(1);
  const out = json(ctx, `(() => {
    const s = ActionSession.create('S1', __rng, { optionsPerQuestion: 2, distractorMode: 'any' });
    const item = ActionSession.current(s);
    const wrong = item.optionIds.find((id) => id !== item.targetId);
    const r1 = ActionSession.pick(s, wrong);
    const r2 = ActionSession.pick(s, item.targetId);
    const r3 = ActionSession.pick(s, wrong);
    return { r1, r2, r3, revealed: s.revealed, practiced: s.practiced, wrong: ActionSession.wrongIds(s) };
  })()`);
  assert.strictEqual(out.r1.correct, false);
  assert.deepStrictEqual(out.wrong, [out.r1.phraseId]);
  assert.strictEqual(out.r2.correct, true);
  assert.strictEqual(out.revealed, true);
  assert.strictEqual(out.practiced.length, 1);
  assert.strictEqual(out.r3.ignored, true);
});

test('点错禁用该卡且不影响继续选；点不在选项里的 id 忽略', () => {
  const ctx = load();
  ctx.__rng = seededRng(2);
  const out = json(ctx, `(() => {
    const s = ActionSession.create('S2', __rng, { optionsPerQuestion: 3, distractorMode: 'any' });
    const item = ActionSession.current(s);
    const wrong = item.optionIds.find((id) => id !== item.targetId);
    const rWrong = ActionSession.pick(s, wrong);
    const rBad = ActionSession.pick(s, 'not-a-phrase');
    const rAgain = ActionSession.pick(s, wrong);
    return { rWrong, rBad, rAgain, revealed: s.revealed, wrong: ActionSession.wrongIds(s) };
  })()`);
  assert.strictEqual(out.rWrong.correct, false);
  assert.strictEqual(out.rBad.ignored, true);
  assert.strictEqual(out.rAgain.ignored, true);
  assert.strictEqual(out.revealed, false);
  assert.strictEqual(out.wrong.length, 1);
});

test('next 只在揭晓后推进；6 题走完返回 done', () => {
  const ctx = load();
  ctx.__rng = seededRng(3);
  const out = json(ctx, `(() => {
    const s = ActionSession.create('S1', __rng, { optionsPerQuestion: 2, distractorMode: 'any' });
    const before = ActionSession.next(s);
    let done = false;
    for (let i = 0; i < 6; i++) {
      const item = ActionSession.current(s);
      ActionSession.pick(s, item.targetId);
      done = ActionSession.next(s);
    }
    return { before, done, index: s.index, practiced: s.practiced.length };
  })()`);
  assert.strictEqual(out.before, false);
  assert.strictEqual(out.done, true);
  assert.strictEqual(out.index, 6);
  assert.strictEqual(out.practiced, 6);
});

test('skip 换一个：不记练习、直接下一题；最后一题跳过也结束', () => {
  const ctx = load();
  ctx.__rng = seededRng(4);
  const out = json(ctx, `(() => {
    const s = ActionSession.create('S1', __rng, { optionsPerQuestion: 2, distractorMode: 'any' });
    const first = ActionSession.skip(s);
    let last = false;
    for (let i = 1; i < 6; i++) last = ActionSession.skip(s);
    return { first, last, practiced: s.practiced.length, done: ActionSession.done(s) };
  })()`);
  assert.strictEqual(out.first, false);
  assert.strictEqual(out.last, true);
  assert.strictEqual(out.practiced, 0);
  assert.strictEqual(out.done, true);
});
