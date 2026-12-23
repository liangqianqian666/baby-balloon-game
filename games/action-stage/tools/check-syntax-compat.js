// iOS 语法/API 兼容检查：Node 20 能解析不等于旧 iPad WebKit 能解析
// 禁用高于 iOS 15 的新写法，命中即失败并指出文件:行号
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

const dir = path.join(__dirname, '..', 'js');
const failures = [];
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort()) {
  const lines = fs.readFileSync(path.join(dir, f), 'utf8').split('\n');
  lines.forEach((line, i) => {
    for (const { re, why } of BANNED) {
      if (re.test(line)) failures.push(`js/${f}:${i + 1} ${why}`);
    }
  });
}

// HTML 内联 <script> 不在 js/ 下，node --check 扫不到：这里编译 + 同一份 BANNED 扫一遍
const root = path.join(__dirname, '..');
const htmlFiles = fs.readdirSync(root).filter((f) => f.endsWith('.html') && f !== '_preview.html');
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
    code.split('\n').forEach((line, i) => {
      for (const { re: banned, why } of BANNED) {
        if (banned.test(line)) failures.push(`${f} 内联脚本 #${n} 第${i + 1}行 ${why}`);
      }
    });
  }
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('iOS 语法兼容检查通过（含 HTML 内联脚本）');
