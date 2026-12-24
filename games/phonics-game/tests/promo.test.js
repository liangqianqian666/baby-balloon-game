// 推广位放置守卫：幼儿主画面零推广；进度页挂 phonics_parent 槽位与共享推广脚本
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('幼儿主画面没有推广槽位、不加载共享推广脚本', () => {
  const html = read('index.html');
  assert.ok(!html.includes('data-promo'), 'index.html 不应有 data-promo 槽位');
  assert.ok(!html.includes('promo.js'), 'index.html 不应加载 promo.js');
  assert.ok(!html.includes('ccmama-promo'), 'index.html 不应出现推广位样式/类名');
});

test('进度页有 phonics_parent 推广位与共享推广脚本', () => {
  const html = read('parent.html');
  assert.ok(html.includes('data-promo="phonics_parent"'), 'parent.html 缺 phonics_parent 推广槽位');
  assert.ok(html.includes('../../shared/promo.js'), 'parent.html 未加载共享推广脚本');
});

test('进度页只展示词条级进度所需脚本（config / data / progress）', () => {
  const html = read('parent.html');
  ['js/config.js', 'js/data.js', 'js/progress.js'].forEach((s) => {
    assert.ok(html.includes(s), `parent.html 缺少脚本 ${s}`);
  });
});
