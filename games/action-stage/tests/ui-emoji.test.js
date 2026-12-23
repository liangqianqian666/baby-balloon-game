// 界面文件不回流 emoji（控件/提示统一品牌 SVG；沿气球 tests/levels.test.js 的同款守护）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const emoji = /\p{Extended_Pictographic}/u;

test('界面文件不出现 emoji（index.html / style.css / js/*.js）', () => {
  const files = ['index.html', 'style.css'].concat(
    fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`)
  );
  const hits = [];
  files.forEach((rel) => {
    fs.readFileSync(path.join(root, rel), 'utf8').split('\n').forEach((line, i) => {
      if (emoji.test(line)) hits.push(`${rel}:${i + 1}`);
    });
  });
  assert.deepStrictEqual(hits, []);
});
