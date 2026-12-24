// printables.html 冒烟：关键挂载点、打印规则、资源引用、大厅入口
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'printables.html'), 'utf8');
const hall = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const report = fs.readFileSync(path.join(root, 'report.html'), 'utf8');

test('printables.html 有关键挂载点与两个功能区块', () => {
  ['id="reward-grid"', 'id="cards"', 'id="btn-print"', 'id="btn-shuffle"', 'id="tier-label"'].forEach((id) => {
    assert.ok(html.includes(id), '缺少 ' + id);
  });
  assert.ok(html.includes('CCmama 小奖励表'));
  assert.ok(html.includes('单词描红卡'));
  assert.ok(html.includes('window.print()'));
  assert.ok(html.includes('href="index.html"'));
});

test('printables.html 引用游戏词库与档位脚本，图片路径加游戏前缀', () => {
  assert.ok(html.includes('games/pop-balloon/js/config.js?v='));
  assert.ok(html.includes('games/pop-balloon/js/levels.js?v='));
  assert.ok(html.includes('shared/difficulty.js?v='));
  assert.ok(html.includes("IMG_PREFIX = 'games/pop-balloon/'"));
  assert.ok(html.includes('allTierItems('));
});

test('printables.html 打印时隐藏操作区、分页不截断卡片', () => {
  assert.ok(/@media\s+print/.test(html));
  assert.ok(/\.no-print\s*\{[^}]*display\s*:\s*none/.test(html));
  assert.ok(/break-inside\s*:\s*avoid/.test(html));
  assert.ok(/break-before\s*:\s*page/.test(html));
});

test('可打印入口收进看成果页，首页不再放；页面无审核敏感词', () => {
  assert.ok(/href="printables\.html"[^>]*>可打印小奖励</.test(report));
  assert.ok(!hall.includes('printables.html'), '首页不再放可打印入口（收进看成果页）');
  // 禁用词用码点构造，避免测试源码本身命中审核检查
  const banned = [[0x5916, 0x6559], [0x8001, 0x5e08], [0x5bb6, 0x957f], [0x6559, 0x5e08]]
    .map((cp) => String.fromCharCode.apply(null, cp));
  [html, hall, report].forEach((src) => {
    banned.forEach((w) => assert.ok(!src.includes(w), '命中审核禁用词'));
  });
});
