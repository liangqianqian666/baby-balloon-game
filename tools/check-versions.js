// 缓存版本检查：改了 js/*.js 或 style.css 时，index.html 对应 ?v=N 必须递增
const fs = require('node:fs');
const { execSync } = require('node:child_process');

const base = process.env.BASE;
if (!base || /^0+$/.test(base)) {
  console.log('无基准 commit，跳过版本检查');
  process.exit(0);
}

const git = (cmd) => execSync(`git ${cmd}`, { encoding: 'utf8' }).trim();
let changed;
try {
  changed = git(`diff --name-only ${base}...HEAD`).split('\n').filter(Boolean);
} catch (e) {
  try {
    changed = git(`diff --name-only ${base} HEAD`).split('\n').filter(Boolean);
  } catch (e2) {
    console.log(`基准 commit ${base} 不存在，跳过版本检查`);
    process.exit(0);
  }
}

const version = (html, asset) => {
  const m = html.match(new RegExp(asset.replace('.', '\\.') + '\\?v=(\\d+)'));
  return m ? parseInt(m[1], 10) : null;
};

const baseHtml = git(`show ${base}:index.html`);
const headHtml = fs.readFileSync('index.html', 'utf8');
const failures = [];

if (changed.some((f) => f.startsWith('js/') && f.endsWith('.js'))) {
  const before = version(baseHtml, 'js/config.js');
  const after = version(headHtml, 'js/config.js');
  if (!(after > before)) failures.push(`改了 js/*.js，但 index.html 的 ?v 未递增（${before} → ${after}）`);
}
if (changed.includes('style.css')) {
  const before = version(baseHtml, 'style.css');
  const after = version(headHtml, 'style.css');
  if (!(after > before)) failures.push(`改了 style.css，但 index.html 的 style.css?v 未递增（${before} → ${after}）`);
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('版本检查通过');
