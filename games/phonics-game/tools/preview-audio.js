// preview-audio.js — 生成原始录音试听页（本地预览，不入库，不被游戏页面引用）
// 用法：node tools/preview-audio.js [输出路径]（默认游戏根目录 _preview.html）
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, '_preview.html'));

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/data.js'), 'utf8'), ctx);
const { PHONEMES, FAMILIES, WORDS } = JSON.parse(
  vm.runInContext('JSON.stringify({ PHONEMES, FAMILIES, WORDS })', ctx)
);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function row(src, label, extra) {
  const file = path.join(root, src);
  const ok = fs.existsSync(file) && fs.statSync(file).size > 0;
  const player = ok
    ? `<audio controls preload="none" src="${esc(src)}"></audio>`
    : '<span class="miss">缺失</span>';
  return `<div class="row${ok ? '' : ' missing'}">`
    + `<div class="lab">${label}</div>${extra || ''}`
    + `<code>${esc(src)}</code><div class="pl">${player}</div></div>`;
}

function phonemeRows() {
  return Object.keys(PHONEMES).map((id) => {
    const p = PHONEMES[id];
    return row(`assets/voices/phonemes/${id}.mp3`, `<strong>${esc(id)}</strong> <span>${esc(p.ipa)}</span> <em>${esc(p.kind)}</em>`);
  }).join('\n');
}

function wordRows() {
  return Object.keys(FAMILIES).map((famId) => {
    const fam = FAMILIES[famId];
    const ids = Object.keys(WORDS).filter((id) => WORDS[id].family === famId);
    const rows = ids.map((id) => {
      const w = WORDS[id];
      const mapping = w.graphemes.map((g, i) => `${g}→${PHONEMES[w.phonemes[i]].ipa}`).join(' ');
      const pic = w.display.startsWith('assets/')
        ? `<img class="pic" src="${esc(w.display)}" alt="">`
        : `<span class="pic emoji">${esc(w.display)}</span>`;
      return row(`assets/voices/words/${id}.mp3`,
        `<strong>${esc(id)}</strong> <span>${esc(w.cn)}</span> ${pic}`,
        `<span class="map">${esc(mapping)}</span>`);
    }).join('\n');
    return `<h3>-${esc(famId)}</h3>\n${rows}`;
  }).join('\n');
}

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>拼读音频试听（本地预览）</title>
<style>
  body { font-family: ui-rounded, "SF Pro Rounded", "PingFang SC", system-ui, sans-serif; margin: 20px auto; max-width: 760px; padding: 0 16px; color: #133a73; }
  h1 { font-size: 20px; } h3 { margin: 22px 0 8px; }
  .warn { background: #fff3c9; border-radius: 10px; padding: 8px 12px; font-size: 13px; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 0; border-bottom: 1px solid #e3ecf8; }
  .row.missing { background: #fff5f5; }
  .lab { min-width: 180px; } .lab span { color: #4a5b7a; } .lab em { color: #4a5b7a; font-style: normal; font-size: 12px; }
  .map { color: #4a5b7a; font-size: 13px; } code { font-size: 11px; color: #6b7f9e; word-break: break-all; }
  .miss { color: #c62828; font-weight: 700; } .pl { flex-basis: 100%; }
  .pic { width: 36px; height: 36px; vertical-align: middle; object-fit: contain; } .emoji { font-size: 30px; line-height: 1; display: inline-block; }
  audio { width: 100%; height: 34px; }
</style>
</head>
<body>
<h1>拼读音频试听（本地预览）</h1>
<p class="warn">本地生成文件，已被 .gitignore 忽略，不要提交，也不要被游戏页面引用。红色行表示音频缺失。</p>
<h2>音素（${Object.keys(PHONEMES).length}）</h2>
${phonemeRows()}
<h2>整词（${Object.keys(WORDS).length}）</h2>
${wordRows()}
</body>
</html>
`;

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html, 'utf8');
const missing = (html.match(/class="row missing"/g) || []).length;
console.log(`已生成试听页：${out}${missing ? `（缺 ${missing} 个音频，放好后重新生成）` : ''}`);
