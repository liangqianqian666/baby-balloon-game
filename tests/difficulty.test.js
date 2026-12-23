// 公共档位层单测：在 Node vm 里加载真实 shared/difficulty.js（无 DOM），断言存储/优先级/闯关/四态/预设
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
    location: {
      pathname: '',
      search: o.search || '',
      hostname: o.hostname || 'example.com',
      href: o.href || 'https://example.com/',
    },
    URL,
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { ctx, D: vm.runInContext('Difficulty', ctx), storage };
}

const plain = (v) => JSON.parse(JSON.stringify(v));

test('元数据：三档元数据齐全，S3 是高阶档（paid）', () => {
  const { D } = load();
  assert.deepStrictEqual(plain(D.TIERS), ['S1', 'S2', 'S3']);
  ['S1', 'S2', 'S3'].forEach((k) => {
    const L = D.LEVELS[k];
    ['id', 'order', 'name', 'age', 'lexile', 'cefr', 'coachLevels', 'paid'].forEach((f) => {
      assert.ok(L[f] !== undefined && L[f] !== '', `${k}.${f}`);
    });
    assert.strictEqual(L.id, k);
  });
  assert.strictEqual(D.LEVELS.S1.paid, false);
  assert.strictEqual(D.LEVELS.S2.paid, false);
  assert.strictEqual(D.LEVELS.S3.paid, true);
  assert.strictEqual(D.LEVELS.S1.name, '启蒙');
  assert.strictEqual(D.LEVELS.S2.name, '基础');
  assert.strictEqual(D.LEVELS.S3.name, '进阶');
});

test('分龄展示：年龄对齐 3–5 / 5–7 / 7–10；GAME_BANDS 覆盖每个游戏每档', () => {
  const { D } = load();
  assert.strictEqual(D.LEVELS.S1.age, '3–5 岁');
  assert.strictEqual(D.LEVELS.S2.age, '5–7 岁');
  assert.strictEqual(D.LEVELS.S3.age, '7–10 岁');
  D.GAMES.forEach((g) => {
    D.TIERS.forEach((t) => {
      const b = D.GAME_BANDS[g] && D.GAME_BANDS[g][t];
      assert.ok(b && b.caps.length > 0 && b.note, `${g}.${t}`);
      assert.strictEqual(D.tierNote(g, t), b.note);
    });
  });
  assert.strictEqual(D.tierNote('unknown', 'S1'), '');
});

test('无计时守卫：S1/S2 预设不得出现计时字段（7–10 岁轻计时只允许 S3，见 ADR-0004）', () => {
  const { D } = load();
  D.GAMES.forEach((g) => {
    ['S1', 'S2'].forEach((t) => {
      const p = D.preset(g, t);
      assert.ok(!('timer' in p), `${g}.${t} 不应有 timer`);
      assert.ok(!('countdown' in p), `${g}.${t} 不应有 countdown`);
    });
  });
});

test('parseTier：合法 s= 解析为大写档位；缺失/非法返回 null', () => {
  const { D } = load();
  assert.strictEqual(D.parseTier('?s=S2'), 'S2');
  assert.strictEqual(D.parseTier('s=S1'), 'S1');
  assert.strictEqual(D.parseTier('?foo=1&s=S3'), 'S3');
  assert.strictEqual(D.parseTier('?s=s2'), 'S2');
  assert.strictEqual(D.parseTier('?s=S9'), null);
  assert.strictEqual(D.parseTier('?s='), null);
  assert.strictEqual(D.parseTier('?foo=S2'), null);
  assert.strictEqual(D.parseTier(''), null);
  assert.strictEqual(D.parseTier(null), null);
  assert.strictEqual(D.parseTier({ get: (k) => (k === 's' ? 'S3' : null) }), 'S3');
});

test('resolve 优先级：合法 ?s= > 存储 > 默认 S1；合法 ?s= 写回当前档案', () => {
  const { D, storage } = load();
  assert.strictEqual(D.resolve({}), 'S1');

  storage.setItem('freegame-tier-Luna', 'S2');
  D._tier = null;
  assert.strictEqual(D.resolve({}), 'S2');

  assert.strictEqual(D.resolve({ search: '?s=S3' }), 'S3');
  assert.strictEqual(storage.getItem('freegame-tier-Luna'), 'S3');
  assert.strictEqual(D.current(), 'S3');

  // 非法 ?s= 忽略，回退存储值（不覆盖存储）
  assert.strictEqual(D.resolve({ search: '?s=S9' }), 'S3');
  assert.strictEqual(storage.getItem('freegame-tier-Luna'), 'S3');
});

test('resolve：按档案读存储；显式 profile 参数优先于存储里的当前档案', () => {
  const initial = {
    'freegame-tier-Luna': 'S2',
    'freegame-tier-Bob': 'S1',
    'balloon-current-profile': 'Bob',
  };
  const { D } = load({ initial });
  assert.strictEqual(D.resolve({}), 'S1');
  assert.strictEqual(D.resolve({ profile: 'Luna' }), 'S2');
  assert.strictEqual(D.resolve({ search: '?s=S3', profile: 'Bob' }), 'S3');
  assert.strictEqual(D.resolve({}), 'S3');
});

test('storage 坏数据 / 读取抛错：回退 S1、空进度、未开通', () => {
  const initial = {
    'freegame-tier-Luna': 'S9',
    'freegame-journey-Luna': '{bad json',
    'freegame-trial-Luna': '[broken',
    'freegame-entitlement': 'nope',
  };
  const { D, storage } = load({ initial });
  assert.strictEqual(D.resolve({}), 'S1');
  assert.deepStrictEqual(plain(D.journey()), {
    S1: { balloon: false, sentence: false, market: false, action: false },
    S2: { balloon: false, sentence: false, market: false, action: false },
    S3: { balloon: false, sentence: false, market: false, action: false },
  });
  assert.strictEqual(D.access('balloon', 'S3'), 'trial');

  const throwing = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
    removeItem() { throw new Error('denied'); },
  };
  const { D: D2 } = load({ storage: throwing });
  assert.strictEqual(D2.resolve({}), 'S1');
  assert.strictEqual(D2.set('S2'), true);
  assert.strictEqual(D2.access('balloon', 'S3'), 'trial');
  assert.strictEqual(D2.markDone('balloon').changed, true);
});

test('set / onChange：合法档写存储并通知订阅者；非法值忽略不通知', () => {
  const { D, storage } = load();
  const calls = [];
  D.onChange((t) => calls.push(t));
  assert.strictEqual(D.set('S2'), true);
  assert.strictEqual(storage.getItem('freegame-tier-Luna'), 'S2');
  assert.strictEqual(D.current(), 'S2');
  assert.deepStrictEqual(calls, ['S2']);

  assert.strictEqual(D.set('S9'), false);
  assert.strictEqual(D.set(null), false);
  assert.strictEqual(D.set(''), false);
  assert.strictEqual(storage.getItem('freegame-tier-Luna'), 'S2');
  assert.deepStrictEqual(calls, ['S2']);
});

test('preset：三游戏 × 三档预设齐全，返回深拷贝（修改返回值不污染预设）', () => {
  const { D } = load();
  const ball = { S1: 'cross', S2: 'same', S3: 'similar' };
  ['S1', 'S2', 'S3'].forEach((t) => {
    const p = D.preset('balloon', t);
    assert.strictEqual(p.tier, t);
    assert.strictEqual(p.balloonCount, 4);
    assert.strictEqual(p.distractorMode, ball[t]);
    assert.strictEqual(p.showCnHint, t === 'S1');
    assert.strictEqual(p.reflow, t === 'S3');
  });
  assert.strictEqual(D.preset('balloon', 'S1').hintLightFrames, 120);
  assert.strictEqual(D.preset('balloon', 'S2').hintLightFrames, 240);
  assert.strictEqual(D.preset('balloon', 'S3').hintLightFrames, 360);
  assert.strictEqual(D.preset('balloon', 'S1').dwellFrames, 8);
  assert.strictEqual(D.preset('balloon', 'S2').shooterTapHitFactor, 1.6);
  assert.strictEqual(D.preset('balloon', 'S3').shooterTapHitFactor, 1.3);

  assert.deepStrictEqual(plain(D.preset('sentence', 'S1')).modes, [1]);
  assert.deepStrictEqual(plain(D.preset('sentence', 'S2')).modes, [2]);
  assert.strictEqual(D.preset('sentence', 'S1').optionsPerSlot, 2);
  assert.strictEqual(D.preset('sentence', 'S2').optionsPerSlot, 3);
  assert.strictEqual(D.preset('sentence', 'S3').optionsPerSlot, 4);
  assert.strictEqual(D.preset('sentence', 'S3').showWordLabel, false);

  assert.deepStrictEqual(plain(D.preset('market', 'S1').itemTiers), ['S1']);
  assert.deepStrictEqual(plain(D.preset('market', 'S2').itemTiers), ['S1', 'S2']);
  assert.deepStrictEqual(plain(D.preset('market', 'S1').qtyRange), { min: 1, max: 2 });
  assert.deepStrictEqual(plain(D.preset('market', 'S3').qtyRange), { min: 1, max: 5 });
  assert.deepStrictEqual(plain(D.preset('market', 'S1').templates), ['want']);
  assert.deepStrictEqual(plain(D.preset('market', 'S2').templates), ['want', 'can']);
  assert.strictEqual(D.preset('market', 'S1').introDelayMs, 1200);
  assert.strictEqual(D.preset('market', 'S3').wrongReflow, true);

  assert.strictEqual(D.preset('action', 'S1').optionsPerQuestion, 2);
  assert.strictEqual(D.preset('action', 'S2').optionsPerQuestion, 3);
  assert.strictEqual(D.preset('action', 'S3').optionsPerQuestion, 3);
  assert.strictEqual(D.preset('action', 'S1').distractorMode, 'any');
  assert.strictEqual(D.preset('action', 'S3').distractorMode, 'shared');

  const p = D.preset('market', 'S1');
  p.qtyRange.max = 99;
  p.itemTiers.push('S2');
  assert.strictEqual(D.preset('market', 'S1').qtyRange.max, 2);
  assert.deepStrictEqual(plain(D.preset('market', 'S1').itemTiers), ['S1']);
  assert.strictEqual(D.preset('nope', 'S1'), null);
});

test('markDone / journey：幂等、按档案隔离、三档全亮才 tierComplete', () => {
  const { D, storage } = load();
  D.set('S1');
  let r = plain(D.markDone('balloon'));
  assert.deepStrictEqual(r, { changed: true, tierComplete: false });
  assert.strictEqual(D.journey().S1.balloon, true);
  r = plain(D.markDone('balloon'));
  assert.deepStrictEqual(r, { changed: false, tierComplete: false });

  D.set('S2');
  r = plain(D.markDone('balloon'));
  assert.deepStrictEqual(r, { changed: true, tierComplete: false });

  // S3 未开通：试玩不点亮
  D.set('S3');
  r = plain(D.markDone('balloon'));
  assert.deepStrictEqual(r, { changed: false, tierComplete: false });
  assert.strictEqual(D.journey().S3.balloon, false);

  // 开通后 S3 正常点亮并提示三档全亮
  D.unlock('S3');
  r = plain(D.markDone('balloon'));
  assert.deepStrictEqual(r, { changed: true, tierComplete: true });
  assert.strictEqual(D.journey().S3.balloon, true);

  // 按档案隔离：Bob 没玩过
  storage.setItem('balloon-current-profile', 'Bob');
  D.resolve({});
  assert.strictEqual(D.journey().S1.balloon, false);
  assert.strictEqual(D.journey().S3.balloon, false);
  assert.strictEqual(storage.getItem('freegame-journey-Luna') !== null, true);
});

test('access 四态：免费→free；高阶 未用试玩→trial / 已用→locked / 已开通→unlocked', () => {
  const { D } = load();
  assert.strictEqual(D.access('balloon', 'S1'), 'free');
  assert.strictEqual(D.access('market', 'S2'), 'free');
  assert.strictEqual(D.access('balloon', 'S3'), 'trial');
  assert.strictEqual(D.access('sentence', 'S3'), 'trial');

  D.useTrial('balloon');
  assert.strictEqual(D.access('balloon', 'S3'), 'locked');
  assert.strictEqual(D.access('sentence', 'S3'), 'trial');

  const calls = [];
  D.onChange((t) => calls.push(t));
  assert.strictEqual(D.unlock('S9'), false);
  assert.strictEqual(D.unlock('S3'), true);
  assert.strictEqual(D.access('balloon', 'S3'), 'unlocked');
  assert.strictEqual(D.access('market', 'S3'), 'unlocked');
  assert.strictEqual(calls.length, 1);
});

test('试玩按档案隔离，开通不按档案（本机）', () => {
  const { D, storage } = load();
  D.useTrial('balloon');
  assert.strictEqual(D.access('balloon', 'S3'), 'locked');

  storage.setItem('balloon-current-profile', 'Bob');
  D.resolve({});
  assert.strictEqual(D.access('balloon', 'S3'), 'trial'); // Bob 还能试玩

  D.unlock('S3');
  assert.strictEqual(D.access('balloon', 'S3'), 'unlocked');
  storage.setItem('balloon-current-profile', 'Luna');
  D.resolve({});
  assert.strictEqual(D.access('balloon', 'S3'), 'unlocked'); // 开通本机共享
});

test('finishRound：免费/已开通点亮并返回提示文案；试玩 useTrial 不点亮并标记 trial', () => {
  const { D } = load();
  D.set('S1');
  let r = plain(D.finishRound('balloon'));
  assert.deepStrictEqual(r, { trial: false, changed: true, tierComplete: false, flash: '完成一局！S1 启蒙 这一档已经点亮' });
  assert.strictEqual(D.journey().S1.balloon, true);
  D.set('S2');
  r = plain(D.finishRound('balloon'));
  assert.strictEqual(r.flash, '完成一局！S2 基础 这一档已经点亮');
  // S3 未开通：试玩
  D.set('S3');
  r = plain(D.finishRound('balloon'));
  assert.deepStrictEqual(r, { trial: true, changed: false, tierComplete: false, flash: '' });
  assert.strictEqual(D.journey().S3.balloon, false);
  assert.strictEqual(D.access('balloon', 'S3'), 'locked');
  // 开通后 S3 正常点亮并提示三档全亮
  D.unlock('S3');
  r = plain(D.finishRound('balloon'));
  assert.strictEqual(r.trial, false);
  assert.strictEqual(r.tierComplete, true);
  assert.strictEqual(r.flash, '完成一局！戳气球的三档闯关全部点亮啦');
  // 试玩已用再 finishRound：不再 trial，也不点亮
  const { D: D2 } = load();
  D2.set('S3');
  D2.useTrial('market');
  r = plain(D2.finishRound('market'));
  assert.deepStrictEqual(r, { trial: false, changed: false, tierComplete: false, flash: '' });
});

test('startLabel：三态按钮文案', () => {
  const { D } = load();
  assert.strictEqual(D.startLabel('free'), '开始玩 →');
  assert.strictEqual(D.startLabel('unlocked'), '开始玩 →');
  assert.strictEqual(D.startLabel('trial'), '试玩这一档 →');
  assert.strictEqual(D.startLabel('locked'), '试玩已用完 · 去解锁');
});

test('unlockUrl：本地 ?promo_preview= 下带 utm_campaign=s3_unlock&s=S3 与 utm_source/medium', () => {
  const { D } = load({
    hostname: 'localhost',
    search: '?promo_preview=' + encodeURIComponent('https://example.com/coach'),
    href: 'http://localhost:8080/index.html',
  });
  const url = new URL(D.unlockUrl());
  assert.strictEqual(url.searchParams.get('utm_source'), 'free_games');
  assert.strictEqual(url.searchParams.get('utm_medium'), 'promo');
  assert.strictEqual(url.searchParams.get('utm_campaign'), 's3_unlock');
  assert.strictEqual(url.searchParams.get('s'), 'S3');

  // 非本地且未配置 PROMO_URL：无跳转地址（卡仍展示、按钮不可跳）
  const { D: D2 } = load({ hostname: 'example.com' });
  assert.strictEqual(D2.unlockUrl(), '');
});

test('大厅与所有游戏页面都加载 shared/difficulty.js（config.js 之后、promo.js 之前）且带 ?v=', () => {
  const gamesRoot = path.join(root, 'games');
  const pages = ['index.html'].concat(
    fs.readdirSync(gamesRoot)
      .filter((d) => fs.existsSync(path.join(gamesRoot, d, 'index.html')))
      .map((d) => 'games/' + d + '/index.html')
  );
  assert.ok(pages.length >= 4, `找到的页面过少: ${pages.join(', ')}`);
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

test('大厅带与游戏同款 stag: Storage 隔离包装', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes("location.pathname.includes('freegame-dev')"));
  assert.ok(html.includes("'stag:' +"));
});
