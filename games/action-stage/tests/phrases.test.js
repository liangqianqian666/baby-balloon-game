// 内容守护：18 条短语、12 个动作、每档短语池、动作图/语音文本引用一致
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function load() {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  ['js/config.js', 'js/actions.js', 'js/phrases.js'].forEach((f) => {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  });
  return ctx;
}

test('18 条动作短语：S1 6 / S2 新增 6 / S3 两连 6；id 唯一、text 以 ! 结尾', () => {
  const ctx = load();
  const ids = JSON.parse(vm.runInContext('JSON.stringify(Object.keys(PHRASES))', ctx));
  assert.strictEqual(ids.length, 18);
  assert.strictEqual(new Set(ids).size, 18);
  const tiers = JSON.parse(vm.runInContext('JSON.stringify(PHRASE_TIERS)', ctx));
  assert.strictEqual(tiers.S1.length, 6);
  assert.strictEqual(tiers.S2.length, 12);
  assert.strictEqual(tiers.S3.length, 6);
  ids.forEach((id) => {
    const p = vm.runInContext(`PHRASES[${JSON.stringify(id)}]`, ctx);
    assert.ok(/!$/.test(p.text), `${id} text`);
    assert.ok(typeof p.cn === 'string' && p.cn.length > 0, `${id} 缺中文释义 cn`);
    assert.ok(p.steps.length >= 1 && p.steps.length <= 2, `${id} steps`);
    if (p.tier === 'S3') assert.strictEqual(p.steps.length, 2, id);
    else assert.strictEqual(p.steps.length, 1, id);
  });
  // S2 池 = S1 6 条 + S2 6 条；S3 全为两连
  tiers.S1.forEach((id) => assert.ok(tiers.S2.includes(id), `S2 应含 S1 的 ${id}`));
  tiers.S3.forEach((id) => assert.strictEqual(vm.runInContext(`PHRASES[${JSON.stringify(id)}].tier`, ctx), 'S3'));
});

test('短语 steps 都引用 ACTIONS 里的 12 个动作，且 12 个动作都被用到', () => {
  const ctx = load();
  const actions = JSON.parse(vm.runInContext('JSON.stringify(Object.keys(ACTIONS))', ctx));
  assert.strictEqual(actions.length, 12);
  const used = new Set();
  Object.keys(vm.runInContext('PHRASES', ctx)).forEach((id) => {
    vm.runInContext(`PHRASES[${JSON.stringify(id)}].steps`, ctx).forEach((s) => {
      assert.ok(actions.includes(s), `${id} 引用未知动作 ${s}`);
      used.add(s);
    });
  });
  assert.deepStrictEqual([...used].sort(), actions.slice().sort());
});

test('每个动作的姿势图、动图与舞台待命图文件存在', () => {
  const ctx = load();
  const imgs = JSON.parse(vm.runInContext('JSON.stringify(Object.keys(ACTIONS).map((k) => ACTIONS[k].img).concat([COACH_IMG]))', ctx));
  imgs.forEach((rel) => {
    const p = path.join(root, rel);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 0, `缺少图片 ${rel}`);
  });
  const anims = JSON.parse(vm.runInContext('JSON.stringify(Object.keys(ACTIONS).map((k) => ACTIONS[k].anim))', ctx));
  anims.forEach((rel) => {
    const p = path.join(root, rel);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 0, `缺少动图 ${rel}`);
  });
});
