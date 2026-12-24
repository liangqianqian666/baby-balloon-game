// 难度后台层单测：Node vm 加载真实 shared/difficulty.js（无 DOM）
// 覆盖：掌握量自动配档、定级结果、监护人微调、预设深拷贝、无计时守卫、页面接线
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(root, 'shared', 'difficulty.js'), 'utf8');

function makeStorage(initial) {
  const store = Object.assign({}, initial || {});
  return {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; },
    _store: store,
  };
}

function load(opts) {
  const o = opts || {};
  const storage = o.storage || makeStorage(o.initial);
  const ctx = {
    localStorage: storage,
    location: { pathname: '', search: o.search || '', hostname: o.hostname || 'example.com', href: o.href || 'https://example.com/' },
    URL,
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { ctx, D: vm.runInContext('Difficulty', ctx), storage };
}

const plain = (v) => JSON.parse(JSON.stringify(v));

// 构造 n 个已掌握词条（与气球掌握判定一致）
function masteredData(n) {
  const out = {};
  for (let i = 0; i < n; i++) out['w' + i] = { correct: 5, wrong: 0, streak: 3, lastSeen: 1 };
  return { fruits: out };
}

test('元数据：三档只剩名称/顺序（无年龄）；GAME_BANDS 覆盖每个游戏每档', () => {
  const { D } = load();
  assert.deepStrictEqual(plain(D.TIERS), ['S1', 'S2', 'S3']);
  ['S1', 'S2', 'S3'].forEach((k) => {
    const L = D.LEVELS[k];
    assert.strictEqual(L.id, k);
    assert.ok(L.order && L.name, k);
    assert.strictEqual(L.age, undefined, k + ' 不应再带年龄');
  });
  assert.deepStrictEqual(plain(D.TIERS.map((k) => D.LEVELS[k].name)), ['启蒙', '基础', '进阶']);
  D.GAMES.forEach((g) => {
    D.TIERS.forEach((t) => {
      const b = D.GAME_BANDS[g] && D.GAME_BANDS[g][t];
      assert.ok(b && b.caps.length > 0 && b.note, `${g}.${t}`);
    });
  });
});

test('无计时守卫：S1/S2 预设不得出现计时字段', () => {
  const { D } = load();
  D.GAMES.forEach((g) => {
    ['S1', 'S2'].forEach((t) => {
      const p = D.preset(g, t);
      assert.ok(!('timer' in p), `${g}.${t} 不应有 timer`);
      assert.ok(!('countdown' in p), `${g}.${t} 不应有 countdown`);
    });
  });
});

test('自动配档：掌握量 <10 → S1，10–39 → S2，≥40 → S3；不按答对率升降', () => {
  const { D } = load();
  assert.strictEqual(D.AUTO_THRESHOLDS.S2, 10);
  assert.strictEqual(D.AUTO_THRESHOLDS.S3, 40);

  let storage = makeStorage();
  let { D: R } = load({ storage });
  assert.strictEqual(R.autoTier(storage, 'Luna'), 'S1');

  storage = makeStorage({ 'balloon-learning-data-Luna': JSON.stringify(masteredData(9)) });
  ({ D: R } = load({ storage }));
  assert.strictEqual(R.autoTier(storage, 'Luna'), 'S1');

  storage = makeStorage({ 'balloon-learning-data-Luna': JSON.stringify(masteredData(10)) });
  ({ D: R } = load({ storage }));
  assert.strictEqual(R.autoTier(storage, 'Luna'), 'S2');

  storage = makeStorage({ 'balloon-learning-data-Luna': JSON.stringify(masteredData(39)) });
  ({ D: R } = load({ storage }));
  assert.strictEqual(R.autoTier(storage, 'Luna'), 'S2');

  storage = makeStorage({ 'balloon-learning-data-Luna': JSON.stringify(masteredData(40)) });
  ({ D: R } = load({ storage }));
  assert.strictEqual(R.autoTier(storage, 'Luna'), 'S3');
  assert.strictEqual(R.resolve({}), 'S3');
  assert.strictEqual(R.current(), 'S3');
});

test('定级结果：推荐起点站 + 起点难度；起点难度参与有效档，掌握量追上后自动升', () => {
  const { D, storage } = load();
  assert.strictEqual(D.STATION_FOR_TIER.S1, 'listen-words');
  assert.strictEqual(D.STATION_FOR_TIER.S2, 'use-words');
  assert.strictEqual(D.STATION_FOR_TIER.S3, 'phonics');

  const rec = D.savePlacement({ tier: 'S2', correct: 5, system: 'x' });
  const rec2 = D.savePlacement({ tier: 'S2', correct: 5 });
  assert.strictEqual(rec.tier, 'S2');
  assert.strictEqual(rec.stationId, 'use-words');
  assert.deepStrictEqual(plain(rec2), {
    tier: 'S2', stationId: 'use-words', correct: 5, at: rec2.at,
  });
  assert.ok(rec2.at > 0);
  assert.deepStrictEqual(plain(D.placementRecord(storage, 'Luna')), plain(rec2));

  // 0 词时按起点难度 S2；掌握量到 40 时自动升 S3
  D._tier = null;
  assert.strictEqual(D.resolve({}), 'S2');
  let storage2 = makeStorage({
    'freegame-placement-Luna': JSON.stringify(rec2),
    'balloon-learning-data-Luna': JSON.stringify(masteredData(40)),
  });
  const { D: D2 } = load({ storage: storage2 });
  assert.strictEqual(D2.resolve({}), 'S3');

  // 起点 S1 不压低自动档
  storage2 = makeStorage({
    'freegame-placement-Luna': JSON.stringify({ tier: 'S1', stationId: 'listen-words', at: 1 }),
    'balloon-learning-data-Luna': JSON.stringify(masteredData(12)),
  });
  const { D: D3 } = load({ storage: storage2 });
  assert.strictEqual(D3.resolve({}), 'S2');
});

test('监护人微调：set 写覆盖档；adjust 简单一点 / 难一点 逐档走并夹在 S1–S3；onChange 收到通知', () => {
  let storage = makeStorage({ 'balloon-learning-data-Luna': JSON.stringify(masteredData(12)) });
  let { D } = load({ storage });
  const calls = [];
  D.onChange((t) => calls.push(t));
  assert.strictEqual(D.resolve({}), 'S2');

  // 难一点 → S3（写覆盖）
  assert.deepStrictEqual(plain(D.adjust('harder')), { tier: 'S3', changed: true });
  assert.strictEqual(storage.getItem('freegame-tier-Luna'), 'S3');
  assert.strictEqual(D.current(), 'S3');
  assert.deepStrictEqual(calls, ['S3']);
  // 已在最上面：再难一点不变、不通知
  assert.deepStrictEqual(plain(D.adjust('harder')), { tier: 'S3', changed: false });
  assert.deepStrictEqual(calls, ['S3']);
  // 简单一点 → S2
  assert.deepStrictEqual(plain(D.adjust('easier')), { tier: 'S2', changed: true });
  assert.deepStrictEqual(calls, ['S3', 'S2']);
  // 非法参数不改
  assert.deepStrictEqual(plain(D.adjust('x')), { tier: 'S2', changed: false });

  // set 非法值忽略不通知
  assert.strictEqual(D.set('S9'), false);
  assert.strictEqual(D.set(null), false);
  assert.deepStrictEqual(calls, ['S3', 'S2']);

  // 覆盖优先级高于自动档：S1 覆盖挡住自动 S2
  storage = makeStorage({
    'balloon-learning-data-Luna': JSON.stringify(masteredData(12)),
    'freegame-tier-Luna': 'S1',
  });
  ({ D } = load({ storage }));
  D._tier = null;
  assert.strictEqual(D.resolve({}), 'S1');
  // 覆盖 S1 下点「简单一点」在边界不变
  assert.deepStrictEqual(plain(D.adjust('easier')), { tier: 'S1', changed: false });
});

test('首次进入引导：needsPlacement（无定级且 0 掌握）/ skipPlacement 后不再问 / 定级后不再问', () => {
  let storage = makeStorage();
  let { D } = load({ storage });
  assert.strictEqual(D.needsPlacement(storage, 'Luna'), true);

  // 跳过
  assert.strictEqual(D.skipPlacement(storage, 'Luna'), true);
  assert.strictEqual(D.needsPlacement(storage, 'Luna'), false);

  // 已有掌握量（老用户）不再问
  storage = makeStorage({ 'balloon-learning-data-Luna': JSON.stringify(masteredData(3)) });
  ({ D } = load({ storage }));
  assert.strictEqual(D.needsPlacement(storage, 'Luna'), false);

  // 定级后不再问
  storage = makeStorage();
  ({ D } = load({ storage }));
  D.savePlacement({ tier: 'S1', correct: 2 });
  assert.strictEqual(D.needsPlacement(storage, 'Luna'), false);
});

test('旧 ?s= 深链不再是前台概念：resolve 不读 ?s=、不写覆盖档', () => {
  const { D, storage } = load({ search: '?s=S3' });
  assert.strictEqual(D.resolve({ search: '?s=S3' }), 'S1');
  assert.strictEqual(storage.getItem('freegame-tier-Luna'), null);
});

test('storage 坏数据 / 读取抛错：回退 S1，不崩', () => {
  const initial = {
    'freegame-tier-Luna': 'S9',
    'freegame-placement-Luna': '{bad json',
  };
  const { D } = load({ initial });
  assert.strictEqual(D.resolve({}), 'S1');
  assert.strictEqual(D.placementRecord(null, 'Luna'), null);

  const throwing = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
    removeItem() { throw new Error('denied'); },
  };
  const { D: D2 } = load({ storage: throwing });
  assert.strictEqual(D2.resolve({}), 'S1');
  assert.strictEqual(D2.autoTier(), 'S1');
  assert.strictEqual(D2.savePlacement({ tier: 'S2' }).tier, 'S2');
  assert.strictEqual(D2.finishRound('balloon').flash, '');
});

test('preset：四游戏 × 三档预设齐全，返回深拷贝（修改返回值不污染预设）', () => {
  const { D } = load();
  D.GAMES.forEach((g) => {
    D.TIERS.forEach((t) => {
      const p = D.preset(g, t);
      assert.strictEqual(p.tier, t);
      assert.strictEqual(p.gameId, g);
    });
  });
  const p = D.preset('balloon', 'S1');
  p.balloonCount = 99;
  assert.strictEqual(D.preset('balloon', 'S1').balloonCount, 4);
  assert.strictEqual(D.preset('unknown', 'S1'), null);
});

test('所有游戏页面与路线首页都加载 shared/difficulty.js 且带 ?v=', () => {
  const gamesRoot = path.join(root, 'games');
  const pages = ['index.html'].concat(
    fs.readdirSync(gamesRoot)
      .filter((d) => fs.existsSync(path.join(gamesRoot, d, 'index.html')))
      .map((d) => 'games/' + d + '/index.html')
  );
  pages.forEach((rel) => {
    const html = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.match(html, /shared\/difficulty\.js\?v=\d+/, rel);
    const cfg = html.indexOf('config.js');
    const diff = html.indexOf('shared/difficulty.js');
    if (cfg >= 0) assert.ok(diff > cfg, `${rel}: difficulty.js 应在 config.js 之后`);
    const promo = html.indexOf('shared/promo.js');
    if (promo >= 0) assert.ok(diff < promo, `${rel}: difficulty.js 应在 promo.js 之前`);
  });
});

test('前台档位/闯关/试玩界面已退场：游戏页与听单/定级页不再有档位条、选择器、试玩标识', () => {
  const files = [
    'index.html', 'listen.html', 'placement.html',
    'games/pop-balloon/index.html', 'games/sentence-game/index.html',
    'games/market-game/index.html', 'games/action-stage/index.html',
  ];
  files.forEach((rel) => {
    const html = fs.readFileSync(path.join(root, rel), 'utf8');
    ['tier-track', 'tier-picker', 'trial-badge', 'tier-chip', 'data-tier'].forEach((needle) => {
      assert.ok(html.indexOf(needle) < 0, rel + ' 不应再有 ' + needle);
    });
  });
});

test('路线首页带与游戏同款 stag: Storage 隔离包装', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes("location.pathname.includes('freegame-dev')"));
  assert.ok(html.includes("'stag:' +"));
});
