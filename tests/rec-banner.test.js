// 每局结束配套推荐单测：4 游戏关键词映射、官方 URL、finishRound 包装幂等且保留返回值
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const REC_SRC = fs.readFileSync(path.join(root, 'shared', 'rec-banner.js'), 'utf8');
const DIFF_SRC = fs.readFileSync(path.join(root, 'shared', 'difficulty.js'), 'utf8');

function makeStorage() {
  const store = {};
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
}

function load(opts) {
  const o = opts || {};
  const ctx = {
    location: { pathname: '', search: o.search || '', hostname: 'example.com', href: 'https://example.com/' },
    URL,
    URLSearchParams,
    localStorage: makeStorage(),
    console,
  };
  vm.createContext(ctx);
  if (o.withDifficulty !== false) vm.runInContext(DIFF_SRC, ctx);
  vm.runInContext(REC_SRC, ctx);
  return {
    ctx,
    rec: vm.runInContext('CCmamaRecBanner', ctx),
    Difficulty: vm.runInContext('typeof Difficulty !== "undefined" ? Difficulty : null', ctx),
  };
}

test('rec-banner.js：4 个游戏的关键词与文案映射齐全，未知游戏返回 null', () => {
  const { rec } = load();
  const expected = {
    balloon: '配套推荐：去小小优趣搜 Super Simple Songs 儿歌',
    sentence: '配套推荐：去小小优趣搜 Super Simple Songs 儿歌',
    market: '配套推荐：去小小优趣搜 food 儿歌',
    action: '配套推荐：去小小优趣搜 action song 儿歌',
  };
  Object.keys(expected).forEach((g) => {
    const item = rec.recFor(g);
    assert.ok(item, g);
    assert.strictEqual(item.gameId, g);
    assert.strictEqual(item.text, expected[g]);
    assert.ok(item.keyword.length > 0, g + ' keyword');
  });
  assert.strictEqual(rec.recFor('unknown'), null);
});

test('rec-banner.js：URL 只指向官方小小优趣入口（无内容文件、无参数）', () => {
  const { rec } = load();
  assert.strictEqual(rec.url(), 'https://www.ukids.cn/');
  ['balloon', 'sentence', 'market', 'action'].forEach((g) => {
    const href = rec.recFor(g).href;
    assert.strictEqual(href, 'https://www.ukids.cn/');
    const u = new URL(href);
    assert.strictEqual(u.origin + u.pathname, 'https://www.ukids.cn/');
    assert.strictEqual(u.search, '');
  });
});

test('rec-banner.js：加载时包装 Difficulty.finishRound，原样返回结果并带游戏 id 触发推荐', () => {
  const { rec, Difficulty } = load();
  assert.ok(Difficulty.finishRound.__ccmamaRecBanner);
  const shown = [];
  rec.show = (gameId) => { shown.push(gameId); return null; };
  Difficulty.set('S1');
  const r = Difficulty.finishRound('balloon');
  assert.strictEqual(r.trial, false);
  assert.strictEqual(r.changed, true);
  assert.ok(r.flash.includes('S1'));
  assert.deepStrictEqual(shown, ['balloon']);
});

test('rec-banner.js：重复包装幂等（只包一次），返回值对象不变', () => {
  const { rec, Difficulty } = load();
  const wrapped = Difficulty.finishRound;
  assert.strictEqual(rec.wrapDifficulty(), false);
  assert.strictEqual(Difficulty.finishRound, wrapped);
  const shown = [];
  rec.show = (gameId) => { shown.push(gameId); return null; };
  Difficulty.set('S2');
  const r = Difficulty.finishRound('market');
  assert.deepStrictEqual(shown, ['market']);
  assert.strictEqual(r.trial, false);
  assert.ok(r.flash.includes('S2'));
  // 试玩局同样弹推荐，且原 trial 标记不被改写
  Difficulty.set('S3');
  const trial = Difficulty.finishRound('action');
  assert.strictEqual(trial.trial, true);
  assert.deepStrictEqual(shown, ['market', 'action']);
});

test('rec-banner.js：无 Difficulty 时加载不报错，不展示浮层', () => {
  const { rec } = load({ withDifficulty: false });
  assert.strictEqual(rec.wrapDifficulty(), false);
  assert.strictEqual(rec.show('balloon'), null);
});

test('4 个游戏页面都在 shared/difficulty.js 之后引入 shared/rec-banner.js?v=1', () => {
  ['pop-balloon', 'sentence-game', 'market-game', 'action-stage'].forEach((g) => {
    const rel = 'games/' + g + '/index.html';
    const html = fs.readFileSync(path.join(root, rel), 'utf8');
    const m = html.match(/shared\/rec-banner\.js\?v=(\d+)/);
    assert.ok(m, rel + ' 应引入 shared/rec-banner.js?v=');
    assert.strictEqual(m[1], '1');
    const diff = html.indexOf('shared/difficulty.js');
    const rec = html.indexOf('shared/rec-banner.js');
    assert.ok(diff >= 0 && rec > diff, rel + ': rec-banner.js 应在 difficulty.js 之后');
  });
});
