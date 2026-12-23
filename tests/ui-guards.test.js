// 隐藏元素兜底守卫：每个游戏 style.css 必须定义 [hidden] 规则
// （否则作者写的 display 会盖掉 hidden 属性，隐藏元素仍显示；pop-balloon 的「试玩局」标识曾踩过）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('每个游戏 style.css 都有 [hidden] 隐藏规则', () => {
  const gamesRoot = path.join(root, 'games');
  const games = fs.readdirSync(gamesRoot)
    .filter((d) => fs.existsSync(path.join(gamesRoot, d, 'style.css')));
  assert.ok(games.length >= 3, `找到的游戏过少: ${games.join(', ')}`);
  const missing = games.filter((g) => {
    const css = fs.readFileSync(path.join(gamesRoot, g, 'style.css'), 'utf8');
    return !/\[hidden\]\s*\{/.test(css);
  });
  assert.deepStrictEqual(missing, []);
});
