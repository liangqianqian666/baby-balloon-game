// 页面结构守卫：结算 overlay、进度页推广位与入口、幼儿主画面无推广
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const parentHtml = fs.readFileSync(path.join(root, 'parent.html'), 'utf8');
const mainJs = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8');

test('幼儿主画面无推广位与共享推广脚本', () => {
  assert.ok(!indexHtml.includes('data-promo'), '主画面不应有推广位');
  assert.ok(!indexHtml.includes('shared/promo.js'), '主画面不应加载推广脚本');
});

test('结算 overlay：再玩一次、返回、监护人入口且不自动跳转', () => {
  assert.match(indexHtml, /id="complete-screen"/);
  assert.match(indexHtml, /id="btn-play-again"/);
  assert.match(indexHtml, /id="btn-back"/);
  assert.match(indexHtml, /href="parent\.html"/);
  assert.ok(!/location\.(href|replace|assign)\s*=/.test(indexHtml), '不应自动跳转进度页');
  assert.ok(!/http-equiv=["']refresh/i.test(indexHtml), '不应 meta refresh');
  assert.ok(mainJs.includes('btn-play-again'), 'main.js 应绑定重玩');
  assert.ok(mainJs.includes('btn-back'), 'main.js 应绑定返回');
});

test('进度页：promo 槽、共享脚本、最近结果读取、重玩/返回入口', () => {
  assert.ok(parentHtml.includes('data-promo="market_parent"'));
  assert.ok(parentHtml.includes('../../shared/promo.js'));
  assert.ok(fs.existsSync(path.join(root, '..', '..', 'shared', 'promo.js')));
  assert.ok(parentHtml.includes('js/transport.js'));
  assert.ok(parentHtml.includes('MarketTransport.RESULT_KEY'));
  assert.ok(fs.readFileSync(path.join(root, 'js/transport.js'), 'utf8').includes('market-last-result'));
  assert.ok(parentHtml.includes('href="index.html"'));
  assert.ok(parentHtml.includes('href="../../index.html"'));
  assert.ok(parentHtml.includes('js/config.js'));
  assert.ok(parentHtml.includes('js/summary.js'));
  assert.ok(parentHtml.includes('style.css?v='), '应复用 style.css 品牌色板');
});
