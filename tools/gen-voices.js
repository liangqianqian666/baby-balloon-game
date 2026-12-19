// 生成全部预录语音 mp3 + manifest.json（依赖 macOS say + ffmpeg）
// 用法：node tools/gen-voices.js [--force]
const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { collectTexts } = require('./voice-texts');

const run = promisify(execFile);
const root = path.join(__dirname, '..');
const outDir = path.join(root, 'assets', 'voices', 'phrases');
const manifestPath = path.join(root, 'assets', 'voices', 'manifest.json');
const force = process.argv.includes('--force');
const CONCURRENCY = 8;

fs.mkdirSync(outDir, { recursive: true });

const isZh = (t) => /[㐀-鿿]/.test(t);
const fileNameFor = (t) => crypto.createHash('sha1').update(t).digest('hex').slice(0, 12) + '.mp3';

async function render(text, out, tmpDir) {
  const zh = isZh(text);
  const aiff = path.join(tmpDir, path.basename(out) + '.aiff');
  await run('say', ['-v', zh ? 'Tingting' : 'Samantha', '-r', '150', '-o', aiff, text]);
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', aiff, '-ac', '1', '-ar', '24000', '-b:a', '64k', out]);
}

async function main() {
  const texts = [...collectTexts()].sort();
  const manifest = {};
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bbg-voice-'));
  const todo = [];
  for (const text of texts) {
    const file = fileNameFor(text);
    manifest[text] = file;
    const out = path.join(outDir, file);
    if (force || !fs.existsSync(out)) todo.push(() => render(text, out, tmpDir));
  }

  let idx = 0;
  const t0 = Date.now();
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (idx < todo.length) await todo[idx++]();
  }));
  fs.rmSync(tmpDir, { recursive: true, force: true });

  // 清理不再被引用的旧 mp3
  const keep = new Set(Object.values(manifest));
  for (const f of fs.readdirSync(outDir)) {
    if (!keep.has(f)) fs.rmSync(path.join(outDir, f));
  }

  const sorted = Object.fromEntries(Object.keys(manifest).sort().map((k) => [k, manifest[k]]));
  fs.writeFileSync(manifestPath, JSON.stringify(sorted, null, 1) + '\n');
  console.log(`共 ${texts.length} 句，新生成 ${todo.length} 条，耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

main().catch((e) => { console.error(e); process.exit(1); });
