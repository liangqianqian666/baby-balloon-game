// 免费 / VIP 门单测：Node vm 加载 shared/learn-card.js + shared/vip.js（纯逻辑无 DOM）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const LEARN_SRC = fs.readFileSync(path.join(root, 'shared', 'learn-card.js'), 'utf8');
const VIP_SRC = fs.readFileSync(path.join(root, 'shared', 'vip.js'), 'utf8');
const ROUTE_SRC = fs.readFileSync(path.join(root, 'shared', 'route.js'), 'utf8');

function load() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(ROUTE_SRC, ctx);
  vm.runInContext(LEARN_SRC, ctx);
  vm.runInContext(VIP_SRC, ctx);
  return {
    Route: vm.runInContext('Route', ctx),
    LearnCard: vm.runInContext('LearnCard', ctx),
    Vip: vm.runInContext('Vip', ctx),
  };
}

const plain = (v) => JSON.parse(JSON.stringify(v));

test('VIP 门清单：动作舞台 / 句型拼图 / 自然拼读 / AI 对话 → VIP；其余免费；覆盖 Route 全部游戏', () => {
  const { Route, Vip } = load();
  assert.deepStrictEqual(plain(Vip.VIP_GAMES), ['action', 'sentence', 'phonics', 'chat']);
  assert.deepStrictEqual(plain(Vip.FREE_GAMES), ['listen', 'balloon', 'shooter', 'market']);
  const all = [...Vip.VIP_GAMES, ...Vip.FREE_GAMES].sort();
  assert.deepStrictEqual(all, plain(Object.keys(Route.GAMES)).sort());
  Vip.VIP_GAMES.forEach((g) => assert.strictEqual(Vip.isVip(g), true, g));
  Vip.FREE_GAMES.forEach((g) => assert.strictEqual(Vip.isVip(g), false, g));
});

test('权益四态：未登录 / 静态预览 → guest；已注册无 VIP → expired；体验中 / 会员 → vip', () => {
  const { Vip } = load();
  assert.strictEqual(Vip.access(null), 'guest');
  assert.strictEqual(Vip.access({ authenticated: false, state: 'unregistered' }), 'guest');
  assert.strictEqual(Vip.access({ authenticated: true, state: 'free' }), 'expired');
  assert.strictEqual(Vip.access({ authenticated: true, state: 'trial' }), 'vip');
  assert.strictEqual(Vip.access({ authenticated: true, state: 'member' }), 'vip');
});

test('门：免费游戏不拦；VIP 游戏按权益给 register / unlock / allowed', () => {
  const { Vip } = load();
  const guest = { authenticated: false, state: 'unregistered' };
  const expired = { authenticated: true, state: 'free' };
  const trial = { authenticated: true, state: 'trial' };
  const member = { authenticated: true, state: 'member' };

  ['listen', 'balloon', 'shooter', 'market'].forEach((g) => {
    assert.deepStrictEqual(plain(Vip.gate(g, guest)), { allowed: true, kind: 'free' });
    assert.deepStrictEqual(plain(Vip.gate(g, null)), { allowed: true, kind: 'free' });
  });

  assert.deepStrictEqual(plain(Vip.gate('sentence', guest)), { allowed: false, kind: 'register' });
  assert.deepStrictEqual(plain(Vip.gate('action', null)), { allowed: false, kind: 'register' });
  assert.deepStrictEqual(plain(Vip.gate('phonics', expired)), { allowed: false, kind: 'unlock' });
  assert.deepStrictEqual(plain(Vip.gate('chat', expired)), { allowed: false, kind: 'unlock' });
  assert.deepStrictEqual(plain(Vip.gate('sentence', trial)), { allowed: true, kind: 'vip' });
  assert.deepStrictEqual(plain(Vip.gate('chat', member)), { allowed: true, kind: 'vip' });
});

test('引导模型：未注册 → 注册送 7 天体验；已注册到期 → 解锁卡复用「能学到什么」+ 为什么 + 开通按钮', () => {
  const { Vip } = load();
  const guestGuide = plain(Vip.guide('sentence', { authenticated: false, state: 'unregistered' }));
  assert.strictEqual(guestGuide.kind, 'register');
  assert.ok(guestGuide.title.includes('7 天'));
  assert.ok(guestGuide.note.includes('注册'));
  assert.strictEqual(guestGuide.learn.title, 'VIP 能多学什么');
  assert.strictEqual(guestGuide.learn.points.length, 3);
  assert.ok(guestGuide.learn.extra.includes('7 天'));
  assert.ok(guestGuide.primary.href === '/register');
  assert.ok(guestGuide.primary.text.includes('注册'));
  assert.ok(guestGuide.secondary.text.includes('先玩免费'));

  const expiredGuide = plain(Vip.guide('action', { authenticated: true, state: 'free' }));
  assert.strictEqual(expiredGuide.kind, 'unlock');
  assert.ok(expiredGuide.title.includes('开通会员'));
  assert.strictEqual(expiredGuide.learn.title, 'VIP 能多学什么');
  assert.strictEqual(expiredGuide.learn.points.length, 3);
  assert.ok(expiredGuide.learn.extra.includes('VIP：学习成果记在账号里，换手机换平板都在。未开通：只在这台设备上'));
  assert.ok(expiredGuide.why.length > 0);
  assert.strictEqual(expiredGuide.primary.href, '/membership');
  assert.ok(expiredGuide.primary.text.includes('开通'));

  // 已可玩时不生成引导
  assert.strictEqual(Vip.guide('sentence', { authenticated: true, state: 'trial' }), null);
});

test('内容型 VIP 门：进阶词库 / 句子听单 / 详细报告未开通时按注册引导或解锁卡拦截', () => {
  const { Vip } = load();
  assert.deepStrictEqual(plain(Vip.VIP_FEATURES), ['advanced-words', 'sentence-listen', 'detailed-report']);
  const guest = { authenticated: false, state: 'unregistered' };
  const expired = { authenticated: true, state: 'free' };
  const trial = { authenticated: true, state: 'trial' };

  assert.deepStrictEqual(plain(Vip.gate('advanced-words', guest)), { allowed: false, kind: 'register' });
  assert.deepStrictEqual(plain(Vip.gate('sentence-listen', expired)), { allowed: false, kind: 'unlock' });
  assert.deepStrictEqual(plain(Vip.gate('sentence-listen', trial)), { allowed: true, kind: 'vip' });
  assert.deepStrictEqual(plain(Vip.gate('detailed-report', expired)), { allowed: false, kind: 'unlock' });

  const g = plain(Vip.guide('sentence-listen', guest));
  assert.ok(g.note.indexOf('句子听单') >= 0, '引导文案说明是句子听单');
  const u = plain(Vip.guide('advanced-words', expired));
  assert.ok(u.note.indexOf('进阶词库') >= 0, '解锁卡文案说明是进阶词库');
});

test('无 DOM 环境安全：showGate 无 document 返回 null', () => {
  const { Vip } = load();
  assert.strictEqual(Vip.showGate('sentence', null), null);
});

test('页面接线：VIP 游戏页与入口页加载 vip.js / learn-card.js，游戏卡片标 data-vip', () => {
  const games = fs.readFileSync(path.join(root, 'games.html'), 'utf8');
  assert.ok(/shared\/vip\.js\?v=\d+/.test(games), 'games.html 应加载 vip.js');
  assert.ok(games.includes('data-vip'), 'games.html 卡片标 data-vip');
  assert.ok(games.includes('learn-card.js?v='), 'games.html 应加载 learn-card.js');

  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(/shared\/vip\.js\?v=\d+/.test(index), 'index 应加载 vip.js');

  ['sentence-game', 'action-stage'].forEach((g) => {
    const html = fs.readFileSync(path.join(root, 'games', g, 'index.html'), 'utf8');
    assert.ok(/shared\/vip\.js\?v=\d+/.test(html), g + ' 应加载 vip.js');
    assert.ok(/shared\/learn-card\.js\?v=\d+/.test(html), g + ' 应加载 learn-card.js');
  });
});
