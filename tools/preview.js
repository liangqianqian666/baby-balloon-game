// 生成词库/图片预览页到项目根 _preview.html（已 gitignore），供浏览器核对
// 用法：node tools/preview.js [levelKey ...]（不传则输出全部专题）
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/levels.js'), 'utf8'), ctx);
const { LEVELS, LEVEL_CATEGORIES, WORD_CN } = vm.runInContext('({ LEVELS, LEVEL_CATEGORIES, WORD_CN })', ctx);

const want = process.argv.slice(2);
const cats = want.length ? LEVEL_CATEGORIES.filter((c) => want.includes(c.basic)) : LEVEL_CATEGORIES;
const unknown = want.filter((k) => !LEVELS[k]);
if (unknown.length) {
  console.error('未知专题:', unknown.join(', '));
  process.exit(1);
}

const card = (it, levelKey) => {
  let pic;
  if (it.display.startsWith('assets/')) pic = `<img src="${it.display}" loading="lazy">`;
  else if (!it.display) pic = `<span class="balloon" style="background:${it.color}"></span>`;
  else pic = `<span class="emo">${it.display}</span>`;
  const cn = levelKey === 'colors' && it.id === 'orange' ? '橙色' : (WORD_CN[it.id] || '');
  return `<div class="card"><div class="pic">${pic}</div><b>${it.label}</b><small>${it.id}</small><div class="cn">${cn}</div></div>`;
};

const css = `
body{font-family:system-ui;background:#fff4de;margin:24px;color:#133a73;text-align:center}
h2{margin:28px 0 8px;text-align:left}h2 small{color:#4a5b7a;font-weight:400}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:12px}
.card{background:#fffdf8;border:2px solid #e9d6b4;border-radius:16px;padding:10px}
.card small{display:block;color:#4a5b7a;font-size:11px;margin-top:2px}
.card .cn{font-size:12px;color:#4a5b7a;margin-top:1px}
.pic{height:110px;display:flex;align-items:center;justify-content:center}
.pic img{max-width:100px;max-height:100px}
.emo{font-size:72px;line-height:1}
.balloon{width:70px;height:82px;border-radius:50% 50% 50% 50%/55% 55% 45% 45%;display:inline-block;box-shadow:inset -8px -10px 0 rgba(0,0,0,.08)}`;

const sections = cats.map((cat) => {
  const lv = LEVELS[cat.basic];
  return `<h2>${cat.icon} ${cat.topic} <small>(${lv.items.length})</small></h2><div class="grid">${lv.items.map((it) => card(it, cat.basic)).join('')}</div>`;
});

const out = path.join(root, '_preview.html');
fs.writeFileSync(out, `<!doctype html><meta charset=utf-8><title>Preview</title><style>${css}</style>${sections.join('')}`);
console.log(`已生成 ${path.relative(root, out)}（${cats.length} 个专题）\n本地预览: python3 -m http.server 8000 → http://localhost:8000/_preview.html`);
