// iOS 语法兼容守卫：pre-commit 会遍历 games/*/tests，让禁用语法在本地提交前就变红
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');

test('iOS 语法兼容检查通过（含 HTML 内联脚本）', () => {
  const out = execFileSync('node', [path.join(root, 'tools', 'check-syntax-compat.js')], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.match(out, /iOS 语法兼容检查通过/);
});
