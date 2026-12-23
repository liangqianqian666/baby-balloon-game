// 推广位单测：有 Difficulty 时推广链接附当前档位 s=（保留 utm）；解锁卡 CTA 用 utm_campaign=s3_unlock&s=S3
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const PROMO_SRC = fs.readFileSync(path.join(root, 'shared', 'promo.js'), 'utf8');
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
    location: {
      pathname: '',
      search: o.search || '',
      hostname: o.hostname || 'example.com',
      href: o.href || 'https://example.com/index.html',
    },
    URL,
    URLSearchParams,
    localStorage: makeStorage(),
    document: { addEventListener() {}, querySelectorAll() { return []; }, getElementById() { return null; }, head: null },
    console,
  };
  vm.createContext(ctx);
  if (o.withDifficulty !== false) vm.runInContext(DIFF_SRC, ctx);
  vm.runInContext(PROMO_SRC, ctx);
  return { ctx, promo: vm.runInContext('CCmamaPromo', ctx), Difficulty: vm.runInContext('typeof Difficulty !== "undefined" ? Difficulty : null', ctx) };
}

test('promo.js：有 Difficulty 时推广链接附当前档位 s=，保留 utm 参数', () => {
  const { promo, Difficulty } = load();
  promo.PROMO_URL = 'https://example.com/coach';
  Difficulty.set('S2');
  const u = new URL(promo.campaignUrl('hub'));
  assert.strictEqual(u.origin + u.pathname, 'https://example.com/coach');
  assert.strictEqual(u.searchParams.get('utm_source'), 'free_games');
  assert.strictEqual(u.searchParams.get('utm_medium'), 'promo');
  assert.strictEqual(u.searchParams.get('utm_campaign'), 'hub');
  assert.strictEqual(u.searchParams.get('s'), 'S2');
  Difficulty.set('S3');
  assert.strictEqual(new URL(promo.campaignUrl('s3_unlock')).searchParams.get('s'), 'S3');
});

test('promo.js：切档后 refresh 同步更新已挂载链接的 s=（不刷页）', () => {
  const { promo, Difficulty } = load();
  promo.PROMO_URL = 'https://example.com/coach';
  Difficulty.set('S1');
  // 模拟 mount 写入的条目，验证 refresh 重新计算 campaignUrl
  const el = { href: '' };
  promo._mounted = [{ el, campaign: 'hub', link: true }];
  Difficulty.set('S2');
  promo.refresh();
  assert.strictEqual(new URL(el.href).searchParams.get('s'), 'S2');
  assert.strictEqual(new URL(el.href).searchParams.get('utm_campaign'), 'hub');
});

test('promo.js：无 Difficulty 时行为不变（不带 s=）', () => {
  const { promo } = load({ withDifficulty: false });
  promo.PROMO_URL = 'https://example.com/coach';
  const u = new URL(promo.campaignUrl('hub'));
  assert.strictEqual(u.searchParams.get('s'), null);
  assert.strictEqual(u.searchParams.get('utm_campaign'), 'hub');
});

test('promo.js：PROMO_URL 为空且本地 ?promo_preview= 时仍生效并附 s=', () => {
  const { promo, Difficulty } = load({
    hostname: 'localhost',
    search: '?promo_preview=' + encodeURIComponent('https://example.com/coach'),
    href: 'http://localhost:8080/index.html',
  });
  Difficulty.set('S1');
  const u = new URL(promo.campaignUrl('hub'));
  assert.strictEqual(u.searchParams.get('s'), 'S1');
  assert.strictEqual(u.searchParams.get('utm_campaign'), 'hub');
});

test('解锁卡 CTA：unlockUrl 带 utm_campaign=s3_unlock 与 s=S3（优先级固定 S3）', () => {
  const { Difficulty } = load({
    hostname: 'localhost',
    search: '?promo_preview=' + encodeURIComponent('https://example.com/coach'),
    href: 'http://localhost:8080/index.html',
  });
  Difficulty.set('S1'); // 即使当前不是 S3，解锁卡 CTA 仍指向 S3
  const u = new URL(Difficulty.unlockUrl());
  assert.strictEqual(u.searchParams.get('utm_campaign'), 's3_unlock');
  assert.strictEqual(u.searchParams.get('s'), 'S3');
  assert.strictEqual(u.searchParams.get('utm_source'), 'free_games');
});
