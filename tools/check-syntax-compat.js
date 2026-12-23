// 根 iOS 语法/API 兼容检查：覆盖 shared/*.js 与大厅 index.html 内联脚本
// （各游戏自己的 tools/check-syntax-compat.js 只扫游戏目录；禁写规则与游戏版同步）
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BANNED = [
  { re: /\(\?<[=!]/, why: '后行断言 (?<= / (?<! 需 iOS 16.4+，旧版整文件解析失败' },
  { re: /\.at\(/, why: 'Array/String.at() 需 iOS 15.4+' },
  { re: /Object\.hasOwn\b/, why: 'Object.hasOwn 需 iOS 15.4+' },
  { re: /structuredClone\b/, why: 'structuredClone 需 iOS 15.4+' },
  { re: /\.findLast(Index)?\(/, why: 'findLast 需 iOS 15.4+' },
  { re: /(\?\?|\|\||&&)=/, why: '逻辑赋值运算符需 iOS 14+' },
];

const root = path.join(__dirname, '..');
const failures = [];

function scanLines(label, code) {
  code.split('\n').forEach((line, i) => {
    for (const { re, why } of BANNED) {
      if (re.test(line)) failures.push(`${label}:${i + 1} ${why}`);
    }
  });
}

const sharedDir = path.join(root, 'shared');
for (const f of fs.readdirSync(sharedDir).filter((f) => f.endsWith('.js')).sort()) {
  scanLines(`shared/${f}`, fs.readFileSync(path.join(sharedDir, f), 'utf8'));
}

const htmlFiles = fs.readdirSync(root).filter((f) => f.endsWith('.html') && !f.startsWith('_prototype'));
for (const f of htmlFiles.sort()) {
  const html = fs.readFileSync(path.join(root, f), 'utf8');
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  let n = 0;
  while ((m = re.exec(html))) {
    const code = m[1];
    if (!code.trim()) continue;
    n++;
    try {
      new vm.Script(code, { filename: `${f}#inline-${n}` });
    } catch (e) {
      failures.push(`${f} 内联脚本 #${n} 语法错误: ${e.message}`);
    }
    scanLines(`${f} 内联脚本 #${n}`, code);
  }
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('根 iOS 语法兼容检查通过（shared/*.js + 大厅内联脚本）');
