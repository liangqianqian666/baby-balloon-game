#!/usr/bin/env node
// tools/bump-version.js — 改了游戏 JS / style.css / shared JS 后，一条命令把所有引用页的 ?v=N 统一 +1
// 用法：node tools/bump-version.js <相对仓库根的文件路径> [--dry]
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const repoRoot = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const targetArg = args.find((a) => !a.startsWith('--'));
if (!targetArg) {
  console.error('用法: node tools/bump-version.js <文件路径（相对仓库根）> [--dry]');
  process.exit(1);
}
const target = path.resolve(repoRoot, targetArg);
if (!fs.existsSync(target)) {
  console.error(`文件不存在: ${targetArg}`);
  process.exit(1);
}
const relTarget = path.relative(repoRoot, target).split(path.sep).join('/');

let htmlFiles;
try {
  htmlFiles = execSync('git ls-files "*.html"', { cwd: repoRoot, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
} catch (e) {
  console.error('bump-version: 需要在 git 仓库内运行');
  process.exit(1);
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const changed = [];
for (const html of htmlFiles) {
  const dir = path.posix.dirname(html);
  const rel = path.posix.relative(dir === '.' ? '' : dir, relTarget);
  const re = new RegExp(escape(rel) + '\\?v=(\\d+)', 'g');
  const full = path.join(repoRoot, html);
  const src = fs.readFileSync(full, 'utf8');
  let count = 0;
  const out = src.replace(re, (m, n) => {
    count += 1;
    return `${rel}?v=${parseInt(n, 10) + 1}`;
  });
  if (count) changed.push({ html, full, out, count });
}

if (!changed.length) {
  console.error(`没有页面带 ?v=N 引用 ${relTarget}（检查路径，或页面缺少 ?v= 参数）`);
  process.exit(1);
}
changed.forEach((f) => {
  if (!dry) fs.writeFileSync(f.full, f.out);
  console.log(`${dry ? '(dry) ' : ''}${f.html}: ${f.count} 处 ?v +1`);
});
console.log(`${dry ? '将修改' : '已修改'} ${changed.length} 个页面（${relTarget}）`);
