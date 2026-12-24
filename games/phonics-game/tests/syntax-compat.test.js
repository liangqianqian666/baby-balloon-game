// iOS 语法兼容守卫：把 tools/check-syntax-compat.js 包成单测，让 pre-commit 能拦住不兼容写法
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');

test('iOS 语法兼容检查通过（js/ 与页面内联脚本）', () => {
  const out = execFileSync(process.execPath, [path.join(root, 'tools', 'check-syntax-compat.js')], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.match(out, /iOS 语法兼容检查通过/);
});
