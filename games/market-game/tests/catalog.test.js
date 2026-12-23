// 内容数据契约单测：vm 加载真实数据，断言商品词条与订单句生成
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function loadData() {
  const ctx = {};
  vm.createContext(ctx);
  for (const f of ['js/config.js', 'js/catalog.js', 'js/orders.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  }
  return ctx;
}

test('apple 词条带单复数/冠词/中文释义与存在的 SVG 资源', () => {
  const ctx = loadData();
  const item = JSON.parse(vm.runInContext('JSON.stringify(ITEMS.apple)', ctx));
  assert.strictEqual(item.id, 'apple');
  assert.strictEqual(item.en, 'apple');
  assert.strictEqual(item.plural, 'apples');
  assert.strictEqual(item.article, 'an');
  assert.ok(item.cn, '应带中文释义');
  assert.ok(item.display.startsWith('assets/'), '应引用本地资源');
  assert.ok(fs.existsSync(path.join(root, item.display)), `缺少资源 ${item.display}`);
});

test('want 句型为数量 1 的苹果生成正确订单句', () => {
  const ctx = loadData();
  const text = vm.runInContext(
    'orderText({ lines: [{ itemId: "apple", qty: 1 }], template: "want" })',
    ctx,
  );
  assert.strictEqual(text, 'I want one apple, please.');
});
