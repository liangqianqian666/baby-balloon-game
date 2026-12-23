// 本机档案（与气球共用 key）+ 轻进度存储单测：注入 fake localStorage
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function fakeStorage(initial = {}) {
  const store = Object.assign({}, initial);
  return {
    store,
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; },
  };
}

function loadProgress(storage) {
  const ctx = { location: { pathname: '' }, localStorage: storage };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js', 'progress.js'), 'utf8'), ctx);
  return ctx;
}

function run(ctx, expr) {
  return JSON.parse(vm.runInContext(`JSON.stringify(${expr})`, ctx));
}

test('档案：沿用气球存储键，默认 Luna；可读取已有列表与当前档案', () => {
  const empty = fakeStorage();
  let ctx = loadProgress(empty);
  assert.deepStrictEqual(run(ctx, `Progress.getProfiles(localStorage)`), ['Luna']);
  assert.strictEqual(run(ctx, `Progress.currentProfile(localStorage)`), 'Luna');

  const prefilled = fakeStorage({
    'balloon-profiles': JSON.stringify(['Luna', 'Mia']),
    'balloon-current-profile': 'Mia',
  });
  ctx = loadProgress(prefilled);
  assert.deepStrictEqual(run(ctx, `Progress.getProfiles(localStorage)`), ['Luna', 'Mia']);
  assert.strictEqual(run(ctx, `Progress.currentProfile(localStorage)`), 'Mia');
});

test('档案：新增（去空白/拒空/拒重名）与切换写回气球同款键', () => {
  const storage = fakeStorage();
  const ctx = loadProgress(storage);
  assert.strictEqual(run(ctx, `Progress.addProfile(localStorage, '  Mia  ')`), true);
  assert.strictEqual(run(ctx, `Progress.addProfile(localStorage, 'Mia')`), false);
  assert.strictEqual(run(ctx, `Progress.addProfile(localStorage, '   ')`), false);
  assert.deepStrictEqual(JSON.parse(storage.store['balloon-profiles']), ['Luna', 'Mia']);
  assert.strictEqual(run(ctx, `Progress.setCurrentProfile(localStorage, 'Mia')`), true);
  assert.strictEqual(storage.store['balloon-current-profile'], 'Mia');
  assert.strictEqual(run(ctx, `Progress.setCurrentProfile(localStorage, 'Nobody')`), false);
  assert.strictEqual(storage.store['balloon-current-profile'], 'Mia');
});

test('档案：当前档案不在列表里回退第一个；坏 JSON 回退默认', () => {
  let ctx = loadProgress(fakeStorage({
    'balloon-profiles': JSON.stringify(['Luna', 'Mia']),
    'balloon-current-profile': 'Ghost',
  }));
  assert.strictEqual(run(ctx, `Progress.currentProfile(localStorage)`), 'Luna');
  ctx = loadProgress(fakeStorage({ 'balloon-profiles': 'not json' }));
  assert.deepStrictEqual(run(ctx, `Progress.getProfiles(localStorage)`), ['Luna']);
  assert.strictEqual(run(ctx, `Progress.currentProfile(localStorage)`), 'Luna');
});

test('进度：每局结束写 sentence-progress-<档案>，累计局数与听过/用过词条', () => {
  const storage = fakeStorage();
  const ctx = loadProgress(storage);
  assert.deepStrictEqual(run(ctx, `Progress.getProgress(localStorage, 'Luna')`), { rounds: 0, words: {} });

  run(ctx, `Progress.recordRound(localStorage, 'Luna', { heard: ['cat', 'red'], used: ['cat'] })`);
  assert.deepStrictEqual(JSON.parse(storage.store['sentence-progress-Luna']), {
    rounds: 1,
    words: { cat: { heard: 1, used: 1 }, red: { heard: 1, used: 0 } },
  });

  run(ctx, `Progress.recordRound(localStorage, 'Luna', { heard: ['cat'], used: ['cat', 'dog'] })`);
  assert.deepStrictEqual(run(ctx, `Progress.getProgress(localStorage, 'Luna')`), {
    rounds: 2,
    words: {
      cat: { heard: 2, used: 2 },
      red: { heard: 1, used: 0 },
      dog: { heard: 0, used: 1 },
    },
  });
});

test('进度：按本机档案隔离，切换档案互不干扰；不含掌握度字段', () => {
  const storage = fakeStorage();
  const ctx = loadProgress(storage);
  run(ctx, `Progress.recordRound(localStorage, 'Luna', { heard: ['cat'], used: ['cat'] })`);
  run(ctx, `Progress.recordRound(localStorage, 'Mia', { heard: ['dog'], used: ['dog', 'dog'] })`);
  assert.ok(storage.store['sentence-progress-Luna']);
  assert.ok(storage.store['sentence-progress-Mia']);
  assert.deepStrictEqual(run(ctx, `Progress.getProgress(localStorage, 'Luna')`).words, { cat: { heard: 1, used: 1 } });
  const mia = run(ctx, `Progress.getProgress(localStorage, 'Mia')`);
  assert.strictEqual(mia.rounds, 1);
  assert.deepStrictEqual(mia.words, { dog: { heard: 1, used: 2 } });

  const raw = JSON.parse(storage.store['sentence-progress-Luna']);
  assert.deepStrictEqual(Object.keys(raw).sort(), ['rounds', 'words']);
  Object.values(raw.words).forEach((w) => {
    assert.deepStrictEqual(Object.keys(w).sort(), ['heard', 'used']);
  });
  assert.ok(!/correct|wrong|streak|master/i.test(storage.store['sentence-progress-Luna']));
});

test('进度：坏数据回退空进度；缺字段/未知词条安全处理', () => {
  const storage = fakeStorage({ 'sentence-progress-Luna': '{broken' });
  const ctx = loadProgress(storage);
  assert.deepStrictEqual(run(ctx, `Progress.getProgress(localStorage, 'Luna')`), { rounds: 0, words: {} });
  run(ctx, `Progress.recordRound(localStorage, 'Luna', { heard: ['cat', '', null], used: null })`);
  assert.deepStrictEqual(run(ctx, `Progress.getProgress(localStorage, 'Luna')`), {
    rounds: 1,
    words: { cat: { heard: 1, used: 0 } },
  });
});

test('推广位：结算层有 sentence_parent 槽位并加载共享脚本，首页/游戏画面没有推广位', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const settle = html.slice(html.indexOf('id="settle-screen"'));
  assert.ok(settle.includes('data-promo="sentence_parent"'), '结算层应有 data-promo="sentence_parent"');
  assert.ok(html.includes('../../shared/promo.js'), '应加载共享推广脚本');
  assert.ok(fs.existsSync(path.join(root, '..', '..', 'shared', 'promo.js')), '共享推广脚本路径存在');
  const home = html.slice(html.indexOf('id="home-screen"'), html.indexOf('id="play-screen"'));
  const play = html.slice(html.indexOf('id="play-screen"'), html.indexOf('id="settle-screen"'));
  assert.ok(!home.includes('data-promo'), '首页不放推广位');
  assert.ok(!play.includes('data-promo'), '游戏画面不放推广位');
  assert.strictEqual((html.match(/data-promo=/g) || []).length, 1);
});
