// 词库模型守护：退役符号不得回流 + 预览脚本可跑（词库扁平化改模型时能立刻变红）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');

test('已退役的全局符号不再被引用（WORD_CN）', () => {
  const dirs = ['js', 'tools'];
  const files = [];
  for (const d of dirs) {
    for (const f of fs.readdirSync(path.join(root, d))) {
      if (f.endsWith('.js')) files.push(path.join(d, f));
    }
  }
  for (const f of fs.readdirSync(root)) {
    if (f.endsWith('.html') && f !== '_preview.html') files.push(f);
  }
  const hits = [];
  for (const rel of files) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    if (/\bWORD_CN\b/.test(src)) hits.push(rel);
  }
  assert.deepStrictEqual(hits, [], `仍引用已删除的 WORD_CN：${hits.join(', ')}`);
});

test('tools/preview.js 在扁平词库模型上可运行并输出中文释义', () => {
  const out = path.join(root, '_preview.html');
  try {
    execFileSync('node', ['tools/preview.js', 'colors'], { cwd: root, stdio: 'pipe' });
    const html = fs.readFileSync(out, 'utf8');
    assert.ok(html.includes('Colors'), '应含专题标题');
    assert.ok(html.includes('红色'), '应含词条中文释义');
  } finally {
    fs.rmSync(out, { force: true });
  }
});
