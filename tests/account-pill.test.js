// 登录 / 账号入口挂件单测：Node vm 加载 shared/account-pill.js（纯模型 + 无 DOM 守卫）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(root, 'shared', 'account-pill.js'), 'utf8');

function load() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return vm.runInContext('AccountPill', ctx);
}

const plain = (v) => JSON.parse(JSON.stringify(v));

test('接口不可用（静态预览 / 未同域）：占位不可点', () => {
  const Pill = load();
  const m = plain(Pill.model(null));
  assert.strictEqual(m.available, false);
  assert.strictEqual(m.authenticated, false);
  assert.strictEqual(m.text, '登录注册');
  assert.ok(m.sub.includes('即将上线'));
});

test('未登录：显示「登录 / 注册」并提供注册引导文案', () => {
  const Pill = load();
  const m = plain(Pill.model({ authenticated: false, state: 'unregistered' }));
  assert.strictEqual(m.available, true);
  assert.strictEqual(m.authenticated, false);
  assert.strictEqual(m.text, '登录 / 注册');
  assert.strictEqual(m.href, '/login');
  assert.ok(m.sub.includes('7 天'));

  const quick = plain(Pill.quickLinkModel(m));
  assert.strictEqual(quick.text, '登录 / 注册');
  assert.strictEqual(quick.href, '/login');
});

test('已登录：显示账号入口；首页小入口显示「我的成果 · 会员」跳账号端', () => {
  const Pill = load();
  const trial = plain(Pill.model({ authenticated: true, state: 'trial', state_label: '体验中' }));
  assert.strictEqual(trial.available, true);
  assert.strictEqual(trial.authenticated, true);
  assert.strictEqual(trial.text, '我的账号');
  assert.ok(trial.sub.includes('体验中'));
  assert.strictEqual(trial.href, '/account');

  const member = plain(Pill.model({ authenticated: true, state: 'member', state_label: '会员' }));
  assert.ok(member.sub.includes('会员'));

  const quick = plain(Pill.quickLinkModel(member));
  assert.strictEqual(quick.text, '我的成果 · 会员');
  assert.strictEqual(quick.href, '/account');
  assert.ok(quick.sub.includes('会员'));

  const quickTrial = plain(Pill.quickLinkModel(trial));
  assert.strictEqual(quickTrial.text, '我的成果 · 会员');
  assert.ok(quickTrial.sub.includes('体验中'));
});

test('无 DOM 环境安全：mount 对空元素返回 null 不报错', () => {
  const Pill = load();
  assert.strictEqual(Pill.mount(null), null);
  assert.strictEqual(Pill.mount({}), null);
});

test('路线首页接线：右上角登录 / 账号入口 + 加载 account-pill.js', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(/shared\/account-pill\.js\?v=\d+/.test(html), 'index 应加载 shared/account-pill.js');
  assert.ok(html.includes('data-account-pill') || html.includes('id="account-pill"'), 'index 应有账号入口容器');
  assert.ok(html.includes('登录 / 注册'), 'index 应出现「登录 / 注册」');
  assert.ok(html.includes('我的成果 · 会员'), 'index 应出现「我的成果 · 会员」');
});
