// 内容数据契约单测：vm 加载真实数据，断言商品词条、单复数句型与放错提示
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { root, loadSources } = require('./load');

const EXPECTED_ITEMS = {
  apple: { en: 'apple', plural: 'apples', article: 'an', cn: '苹果' },
  banana: { en: 'banana', plural: 'bananas', article: 'a', cn: '香蕉' },
  tomato: { en: 'tomato', plural: 'tomatoes', article: 'a', cn: '番茄' },
  potato: { en: 'potato', plural: 'potatoes', article: 'a', cn: '土豆' },
  cherry: { en: 'cherry', plural: 'cherries', article: 'a', cn: '樱桃' },
  strawberry: { en: 'strawberry', plural: 'strawberries', article: 'a', cn: '草莓' },
  fish: { en: 'fish', plural: 'fish', article: 'a', cn: '鱼' },
  loaf: { en: 'loaf', plural: 'loaves', article: 'a', cn: '面包' },
};

const NUM = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five' };

const TEMPLATES = {
  want: (phrase) => `I want ${phrase}, please.`,
  can: (phrase) => `Can I have ${phrase}?`,
};

function loadData() {
  const ctx = loadSources(['js/config.js', 'js/catalog.js', 'js/orders.js']);
  return {
    items: JSON.parse(vm.runInContext('JSON.stringify(ITEMS)', ctx)),
    templates: JSON.parse(vm.runInContext('JSON.stringify(Object.keys(ORDER_TEMPLATES))', ctx)),
    orderText: vm.runInContext('orderText', ctx),
    wrongHint: vm.runInContext('PHRASES.wrongHint', ctx),
  };
}

test('8 个商品覆盖规则与不规则复数，词条字段齐全且 SVG 资源存在', () => {
  const { items } = loadData();
  assert.deepStrictEqual(Object.keys(items), Object.keys(EXPECTED_ITEMS));
  for (const id of Object.keys(EXPECTED_ITEMS)) {
    const spec = EXPECTED_ITEMS[id];
    const item = items[id];
    assert.strictEqual(item.id, id);
    assert.strictEqual(item.en, spec.en, `${id}.en`);
    assert.strictEqual(item.plural, spec.plural, `${id}.plural`);
    assert.strictEqual(item.article, spec.article, `${id}.article`);
    assert.strictEqual(item.cn, spec.cn, `${id}.cn`);
    assert.ok(item.display.startsWith('assets/'), `${id}.display 应引用本地资源`);
    assert.ok(fs.existsSync(path.join(root, item.display)), `缺少资源 ${item.display}`);
  }
});

test('8×5×2 全部订单句的单复数与数词正确', () => {
  const { templates, orderText } = loadData();
  assert.deepStrictEqual(templates.slice().sort(), ['can', 'want']);
  for (const id of Object.keys(EXPECTED_ITEMS)) {
    const spec = EXPECTED_ITEMS[id];
    for (let qty = 1; qty <= 5; qty++) {
      const noun = qty === 1 ? spec.en : spec.plural;
      for (const template of Object.keys(TEMPLATES)) {
        const expected = TEMPLATES[template](`${NUM[qty]} ${noun}`);
        const got = orderText({ lines: [{ itemId: id, qty }], template });
        assert.strictEqual(got, expected, `${id} × ${qty} × ${template}`);
      }
    }
  }
});

test('放错提示按商品使用正确的 a/an', () => {
  const { items, wrongHint } = loadData();
  for (const id of Object.keys(EXPECTED_ITEMS)) {
    const spec = EXPECTED_ITEMS[id];
    assert.strictEqual(wrongHint(items[id]), `Oh, that's ${spec.article} ${spec.en}!`);
  }
});
