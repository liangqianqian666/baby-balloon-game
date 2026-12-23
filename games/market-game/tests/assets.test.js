// 资源契约单测：引用路径存在、无未引用素材、SVG 规格/色板/描边统一、无外链与 emoji
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { root, loadSources } = require('./load');

// CCmama 品牌色板 + 品牌扁平 SVG 共用的点缀色（与 ccmamaenglish/docs/BRAND.md 同一套）
const PALETTE = new Set([
  '#133a73', '#0f2f5e', '#f5a65b', '#e2873a', '#fbe08a', '#fff3c9',
  '#a7c8f2', '#e3f0ff', '#fffdf8', '#fffaf0', '#4a5b7a', '#e9d6b4',
  '#fff1ef', '#a4372a', '#f9b877', '#164485', '#f8d978', '#f2b73d',
  '#e05a4f', '#7bc47f', '#3f9a5a', '#8b5a2b', '#ffd9b8', '#5b9bef',
  '#b9793f', '#ffb0d0', '#e0ac63', '#a97742', '#f2d39a',
]);

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

// 源码里出现的所有 assets/ 字面量路径（去掉 ?v= 查询串）
function referencedAssets() {
  const files = ['index.html', 'style.css']
    .concat(fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`));
  const refs = new Set();
  for (const f of files) {
    const src = read(f);
    const re = /assets\/[A-Za-z0-9_./-]+/g;
    let m;
    while ((m = re.exec(src))) refs.add(m[0]);
  }
  return refs;
}

test('源码引用的 assets/ 路径全部存在', () => {
  const missing = [];
  for (const ref of referencedAssets()) {
    const p = path.join(root, ref);
    const ok = ref.endsWith('/') ? fs.existsSync(p) : fs.existsSync(p);
    if (!ok) missing.push(ref);
  }
  assert.deepStrictEqual(missing, []);
});

test('assets 下除语音外没有未被引用的素材', () => {
  const refs = referencedAssets();
  const orphans = [];
  for (const rel of ['assets/brand', 'assets/images', 'assets/icons']) {
    for (const file of walk(path.join(root, rel))) {
      const relPath = path.relative(root, file).split(path.sep).join('/');
      if (!refs.has(relPath)) orphans.push(relPath);
    }
  }
  assert.deepStrictEqual(orphans, []);
});

test('8 个商品与顾客使用品牌扁平 SVG（200×200、深蓝 6px 描边、品牌色板）', () => {
  const ctx = loadSources(['js/config.js', 'js/catalog.js']);
  const items = JSON.parse(vm.runInContext('JSON.stringify(ITEMS)', ctx));
  for (const id of Object.keys(items)) {
    const display = items[id].display;
    assert.match(display, /^assets\/images\/items\/[a-z]+\.svg$/, `${id}.display`);
  }
  const customerSvgs = walk(path.join(root, 'assets/images/customers'));
  assert.ok(customerSvgs.length > 0, '缺少顾客 SVG');
  for (const file of customerSvgs) {
    const src = fs.readFileSync(file, 'utf8');
    const name = path.basename(file);
    assert.ok(src.includes('viewBox="0 0 200 200"'), `${name}: 应为 200×200`);
    assert.ok(src.includes('stroke="#133a73"'), `${name}: 应有深蓝描边`);
    assert.ok(src.includes('stroke-width="6"'), `${name}: 描边应为 6px`);
  }
});

test('所有 SVG 画风统一：规格、色板、无外链/字体/脚本', () => {
  const svgs = walk(path.join(root, 'assets/images')).concat(walk(path.join(root, 'assets/icons')));
  assert.ok(svgs.length > 0);
  const bad = [];
  for (const file of svgs) {
    const name = path.relative(root, file).split(path.sep).join('/');
    const src = fs.readFileSync(file, 'utf8');
    const isIcon = name.startsWith('assets/icons/');
    const size = isIcon ? 64 : 200;
    if (!/^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(src)) bad.push(`${name}: 缺 svg/xmlns`);
    if (!src.includes(`viewBox="0 0 ${size} ${size}"`)) bad.push(`${name}: 应为 ${size}×${size}`);
    if (!src.includes('stroke="#133a73"')) bad.push(`${name}: 缺深蓝描边`);
    if (/<(script|style|text|foreignObject|image)\b/i.test(src)) bad.push(`${name}: 含禁用标签`);
    if (/\b(href|font-family|xlink)\b|url\(|@import/i.test(src)) bad.push(`${name}: 含外链/字体引用`);
    if (!isIcon && /<rect[^>]*width="200"[^>]*height="200"/.test(src)) {
      bad.push(`${name}: 不应有整幅底板`);
    }
    if (name.startsWith('assets/images/') && !src.includes('stroke-width="6"')) bad.push(`${name}: 描边应为 6px`);
    if (isIcon && !/stroke-width="(2\.4|3|3\.5|4)"/.test(src)) bad.push(`${name}: 图标描边应为 2.4–4px`);
    const colors = src.match(/#[0-9a-fA-F]{3,6}\b/g) || [];
    for (const raw of colors) {
      if (!PALETTE.has(raw.toLowerCase())) bad.push(`${name}: 非品牌色 ${raw}`);
    }
  }
  assert.deepStrictEqual(bad, []);
});

test('界面不依赖 emoji（HTML/CSS/JS）', () => {
  const files = ['index.html', 'style.css']
    .concat(fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`));
  const bad = [];
  for (const f of files) {
    if (EMOJI.test(read(f))) bad.push(f);
  }
  assert.deepStrictEqual(bad, []);
});

test('货架/购物篮/坑位/结账使用 SVG 素材', () => {
  const html = read('index.html');
  for (const icon of ['shelf', 'basket', 'checkout']) {
    assert.ok(html.includes(`assets/icons/${icon}.svg`), `index.html 应引用 ${icon}.svg`);
  }
  assert.ok(html.includes('assets/images/customers/'), 'index.html 应引用顾客 SVG');
  assert.ok(read('js/ui.js').includes('assets/icons/slot.svg'), 'ui.js 应使用坑位 SVG');
});
