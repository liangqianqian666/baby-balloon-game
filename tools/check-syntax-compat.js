// iOS 语法/API 兼容检查：Node 20 能解析不等于旧 iPad WebKit 能解析
// 禁用高于 iOS 15 的新写法，命中即失败并指出文件:行号
const fs = require('node:fs');
const path = require('node:path');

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

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('iOS 语法兼容检查通过');
