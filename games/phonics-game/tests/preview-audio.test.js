// 本地试听页测试：生成页按 id 列出全部音素与整词；工具不写游戏目录；游戏页面不引用试听页
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const tool = path.join(root, 'tools/preview-audio.js');

const PHONEME_IDS = ['ae', 'ih', 'k', 'h', 'b', 'r', 't', 'n', 'f', 'm', 'p', 'v', 'g', 'd', 'w'];
const WORD_IDS = [
  'cat', 'hat', 'bat', 'rat', 'can', 'fan', 'man', 'pan', 'van',
  'pig', 'big', 'dig', 'wig', 'fig', 'map', 'cap', 'nap', 'tap',
];

test('preview-audio.js 生成试听页，列出全部音素与整词的音频地址', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phonics-preview-'));
  const out = path.join(dir, 'preview.html');
  execFileSync(process.execPath, [tool, out], { cwd: root, encoding: 'utf8' });
  const html = fs.readFileSync(out, 'utf8');
  for (const id of PHONEME_IDS) {
    assert.ok(html.includes(`assets/voices/phonemes/${id}.mp3`), `试听页缺少音素 ${id}`);
  }
  for (const id of WORD_IDS) {
    assert.ok(html.includes(`assets/voices/words/${id}.mp3`), `试听页缺少整词 ${id}`);
  }
});

test('试听页只写到指定输出路径，不改动游戏目录', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phonics-preview-'));
  const out = path.join(dir, 'custom.html');
  const before = fs.readdirSync(root).sort();
  execFileSync(process.execPath, [tool, out], { cwd: root, encoding: 'utf8' });
  assert.ok(fs.existsSync(out));
  assert.deepStrictEqual(fs.readdirSync(root).sort(), before, '试听工具不应改写游戏目录');
});

test('游戏页面（所有 .html，不含试听页）不引用试听页或试听工具', () => {
  const pages = fs.readdirSync(root).filter((f) => f.endsWith('.html') && f !== '_preview.html');
  pages.forEach((f) => {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(!src.includes('_preview'), `${f} 不应引用 _preview.html`);
    assert.ok(!src.includes('preview-audio'), `${f} 不应引用 preview-audio.js`);
  });
});
