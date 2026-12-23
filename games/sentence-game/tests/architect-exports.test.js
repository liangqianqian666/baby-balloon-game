// ARCHITECT.md 全局导出守护：表里列的都在 vm 里存在；js 顶层声明（main.js 入口除外）都在表里
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const architect = fs.readFileSync(path.join(root, 'ARCHITECT.md'), 'utf8');

// 文件职责表：| file | 职责 | 全局导出 |
const listed = {};
architect.split('\n').forEach((line) => {
  const m = line.match(/^\|\s*([a-z][a-z-]*\.js)\s*\|[^|]*\|([^|]*)\|$/);
  if (!m) return;
  const names = [];
  const re = /`([^`]+)`/g;
  let t;
  while ((t = re.exec(m[2]))) names.push(t[1]);
  listed[m[1]] = names;
});

function loadAll() {
  const ctx = {
    location: { pathname: '' },
    document: { addEventListener() {} },
    window: { addEventListener() {} },
  };
  vm.createContext(ctx);
  // 按 index.html 的 <script> 顺序加载（main.js 顶层依赖 Progress 等）
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const order = [];
  const re = /<script src="js\/([^"?]+)/g;
  let m;
  while ((m = re.exec(html))) order.push(m[1]);
  order.forEach((f) => {
    vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), ctx, { filename: f });
  });
  return ctx;
}

test('ARCHITECT.md 列出的全局导出都真实存在', () => {
  const ctx = loadAll();
  const bad = [];
  Object.keys(listed).forEach((file) => {
    listed[file].forEach((name) => {
      if (vm.runInContext(`typeof ${name}`, ctx) === 'undefined') bad.push(`${file}: ${name}`);
    });
  });
  assert.deepStrictEqual(bad, []);
});

test('js 顶层声明（main.js 入口除外）都在 ARCHITECT.md 全局导出表里', () => {
  const declared = [];
  fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.js') && f !== 'main.js').sort().forEach((f) => {
    const src = fs.readFileSync(path.join(root, 'js', f), 'utf8');
    const re = /^(?:const|let|var|function|async function)\s+([A-Za-z_$][\w$]*)/gm;
    let m;
    while ((m = re.exec(src))) declared.push([f, m[1]]);
  });
  const known = new Set();
  Object.keys(listed).forEach((file) => listed[file].forEach((n) => known.add(n)));
  const missing = declared.filter(([, n]) => !known.has(n)).map(([f, n]) => `${f}: ${n}`);
  assert.deepStrictEqual(missing, []);
});
