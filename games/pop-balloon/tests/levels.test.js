// 词库数据契约单测：扁平词条 / 受控标签 / 选题单引用 / 资源存在 / 组内画风 / 照片规格
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/levels.js'), 'utf8'), ctx);
// JSON 克隆剥掉 vm 跨 realm 原型与函数（测试只读数据字段）
const { WORDS, WORD_TAGS, LEVELS, LEVEL_CATEGORIES, LEVEL_GROUPS } = JSON.parse(
  vm.runInContext('JSON.stringify({ WORDS, WORD_TAGS, LEVELS, LEVEL_CATEGORIES, LEVEL_GROUPS })', ctx)
);
const RESOLVED = JSON.parse(
  vm.runInContext('JSON.stringify(Object.fromEntries(Object.keys(LEVELS).map(k => [k, resolveLevelItems(k)])))', ctx)
);

const kindOf = (it) => {
  const d = it.display || '';
  if (!d) return 'color';
  if (d.startsWith('assets/')) return /\.(jpe?g|png|webp)$/i.test(d) ? 'photo' : 'svg';
  return /^[0-9A-Za-z ]+$/.test(d) ? 'text' : 'emoji';
};

test('词条 id 全局唯一且与键一致', () => {
  const bad = [];
  Object.keys(WORDS).forEach((key) => {
    if (WORDS[key].id !== key) bad.push(`${key} → ${WORDS[key].id}`);
  });
  assert.deepStrictEqual(bad, []);
});

test('每个词条恰好被所属标签的选题单引用一次（拆分无遗漏、无重复）', () => {
  const refs = [];
  Object.values(LEVELS).forEach((lv) => refs.push(...lv.wordIds));
  assert.strictEqual(refs.length, Object.keys(WORDS).length);
  assert.strictEqual(new Set(refs).size, refs.length);
});

test('历史重名 orange 已拆为颜色与水果两个词条', () => {
  assert.deepStrictEqual(WORDS.orange.tags, ['fruits']);
  assert.deepStrictEqual(WORDS.orange_color.tags, ['colors']);
  assert.strictEqual(WORDS.orange.en, 'orange');
  assert.strictEqual(WORDS.orange_color.en, 'orange');
});

test('每个词条 ≥1 个受控标签，标签表无重复且覆盖全部专题', () => {
  assert.strictEqual(new Set(WORD_TAGS).size, WORD_TAGS.length);
  const tagSet = new Set(WORD_TAGS);
  const bad = [];
  Object.values(WORDS).forEach((w) => {
    if (!w.tags || w.tags.length === 0) bad.push(`${w.id}: 无标签`);
    (w.tags || []).forEach((t) => { if (!tagSet.has(t)) bad.push(`${w.id}: 未受控标签 ${t}`); });
  });
  Object.keys(LEVELS).forEach((k) => { if (!tagSet.has(k)) bad.push(`专题 ${k} 不在标签表`); });
  assert.deepStrictEqual(bad, []);
});

test('每个词条都有 en / label / 中文释义 cn', () => {
  const missing = [];
  Object.values(WORDS).forEach((w) => {
    if (!w.en) missing.push(`${w.id}: en`);
    if (!w.label) missing.push(`${w.id}: label`);
    if (!w.cn) missing.push(`${w.id}: cn`);
  });
  assert.deepStrictEqual(missing, []);
});

test('资源路径全部存在', () => {
  const missing = [];
  Object.values(WORDS).forEach((w) => {
    if (w.display.startsWith('assets/') && !fs.existsSync(path.join(root, w.display))) {
      missing.push(`${w.id}: ${w.display}`);
    }
  });
  assert.deepStrictEqual(missing, []);
});

test('LEVELS 与 LEVEL_CATEGORIES 一一对应且顺序一致', () => {
  const catKeys = LEVEL_CATEGORIES.map((c) => c.basic);
  assert.deepStrictEqual(catKeys.filter((k) => !LEVELS[k]), []);
  assert.deepStrictEqual(Object.keys(LEVELS).filter((k) => !catKeys.includes(k)), []);
  assert.strictEqual(new Set(catKeys).size, catKeys.length);
  assert.deepStrictEqual(Object.keys(LEVELS), catKeys);
});

test('LEVEL_GROUPS 按顺序恰好分区 LEVEL_CATEGORIES（无遗漏、无重复）', () => {
  assert.ok(Array.isArray(LEVEL_GROUPS) && LEVEL_GROUPS.length > 0);
  const ids = LEVEL_GROUPS.map((g) => g.id);
  assert.strictEqual(new Set(ids).size, ids.length, '大类 id 重复');
  const bad = [];
  LEVEL_GROUPS.forEach((g) => {
    if (!g.topic) bad.push(`${g.id}: 无中文名`);
    if (!g.nameEn) bad.push(`${g.id}: 无英文名`);
    if (!g.icon) bad.push(`${g.id}: 无图标`);
    if (!Array.isArray(g.topics) || g.topics.length === 0) bad.push(`${g.id}: 无专题`);
    (g.topics || []).forEach((k) => { if (!LEVELS[k]) bad.push(`${g.id}: 引用不存在的专题 ${k}`); });
  });
  assert.deepStrictEqual(bad, []);
  const flat = LEVEL_GROUPS.flatMap((g) => g.topics);
  assert.deepStrictEqual(flat, LEVEL_CATEGORIES.map((c) => c.basic));
});

test('专题 / 大类 / 选题单图标统一为品牌 SVG 且资源存在', () => {
  const icons = [
    ...LEVEL_CATEGORIES.map((c) => [c.basic, c.icon]),
    ...LEVEL_GROUPS.map((g) => [g.id, g.icon]),
    ...Object.entries(LEVELS).map(([k, lv]) => [k, lv.icon]),
  ];
  const bad = [];
  icons.forEach(([name, icon]) => {
    if (!/^assets\/icons\/levels\/[a-z0-9]+\.svg$/.test(icon || '')) bad.push(`${name}: ${icon}`);
    else if (!fs.existsSync(path.join(root, icon))) bad.push(`${name}: 缺 ${icon}`);
  });
  assert.deepStrictEqual(bad, []);
});

test('选题单显式引用存在的词条 id，且词条带该专题标签', () => {
  const bad = [];
  const referenced = new Set();
  Object.keys(LEVELS).forEach((k) => {
    const lv = LEVELS[k];
    if (!Array.isArray(lv.wordIds) || lv.wordIds.length === 0) { bad.push(`${k}: 空选题单`); return; }
    if (new Set(lv.wordIds).size !== lv.wordIds.length) bad.push(`${k}: wordIds 重复`);
    lv.wordIds.forEach((id) => {
      referenced.add(id);
      const w = WORDS[id];
      if (!w) { bad.push(`${k}: 引用不存在的词条 ${id}`); return; }
      if (!w.tags.includes(k)) bad.push(`${k}: ${id} 缺少标签 ${k}`);
    });
  });
  Object.keys(WORDS).forEach((id) => { if (!referenced.has(id)) bad.push(`词条 ${id} 未被任何选题单引用`); });
  assert.deepStrictEqual(bad, []);
});

test('resolveLevelItems：按 wordIds 顺序解析；临时关卡自带 items 时原样返回', () => {
  const items = vm.runInContext('JSON.stringify(resolveLevelItems("colors"))', ctx);
  const got = JSON.parse(items);
  assert.deepStrictEqual(got.map((i) => i.id), LEVELS.colors.wordIds);
  assert.strictEqual(got[0].en, 'red');
  assert.deepStrictEqual(JSON.parse(vm.runInContext('JSON.stringify(resolveLevelItems("nope"))', ctx)), []);
  const temp = JSON.parse(vm.runInContext('JSON.stringify(resolveLevelItems({ items: [{ id: "x" }] }))', ctx));
  assert.deepStrictEqual(temp, [{ id: 'x' }]);
});

test('每个专题组内画风单一（svg / photo 不混排）', () => {
  const mixed = [];
  for (const k of Object.keys(LEVELS)) {
    const kinds = new Set(RESOLVED[k].map(kindOf));
    if (kinds.size > 1) mixed.push(`${k}: ${[...kinds].join('+')}`);
  }
  assert.deepStrictEqual(mixed, []);
});

test('词条图片统一为实拍或品牌 SVG，不使用 emoji', () => {
  const bad = [];
  Object.values(WORDS).forEach((w) => {
    if (kindOf(w) === 'emoji') bad.push(`${w.id}: ${w.display}`);
  });
  assert.deepStrictEqual(bad, []);
});

const LEGACY_STYLE_SVGS = new Set(
  JSON.parse(fs.readFileSync(path.join(__dirname, 'legacy-svg-style.json'), 'utf8'))
);

test('词条与界面 SVG 契约：viewBox、无外链、新版品牌描边', () => {
  const bad = [];
  const wordSvgs = [...new Set(
    Object.values(WORDS).map((w) => w.display || '').filter((d) => /\.svg$/i.test(d))
  )];
  const iconSvgs = [];
  for (const sub of ['assets/icons/levels', 'assets/icons/ui']) {
    const dir = path.join(root, sub);
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir)) {
        if (f.endsWith('.svg')) iconSvgs.push(`${sub}/${f}`);
      }
    }
  }
  const checks = [
    ...wordSvgs.map((rel) => [rel, 200]),
    ...iconSvgs.map((rel) => [rel, 64]),
  ];
  for (const [rel, box] of checks) {
    const file = path.join(root, rel);
    if (!fs.existsSync(file)) { bad.push(`${rel}: 缺文件`); continue; }
    const src = fs.readFileSync(file, 'utf8').trim();
    if (!src.startsWith('<svg') || !src.endsWith('</svg>')) bad.push(`${rel}: 非完整 SVG`);
    if (!src.includes(`viewBox="0 0 ${box} ${box}"`)) bad.push(`${rel}: viewBox 应为 0 0 ${box} ${box}`);
    if (/<script|<image|<foreignObject|\bhref=|xlink:|url\(\s*['"]?https?:/i.test(src)) bad.push(`${rel}: 含外链/嵌入`);
    if (/https?:\/\/(?!www\.w3\.org\/2000\/svg)/i.test(src)) bad.push(`${rel}: 含外部 URL`);
    if (rel.startsWith('assets/icons/') && !/#133a73/i.test(src)) bad.push(`${rel}: 缺品牌描边 #133a73`);
    if (rel.startsWith('assets/images/') && !LEGACY_STYLE_SVGS.has(rel)) {
      if (!/#133a73/i.test(src)) bad.push(`${rel}: 缺品牌描边 #133a73`);
      if (!/stroke-width="6"/.test(src)) bad.push(`${rel}: 缺 stroke-width="6"`);
      if (/<text/i.test(src)) bad.push(`${rel}: 不应含 <text>`);
    }
  }
  const sharedBalloon = path.join(root, '../../shared/icons/balloon.svg');
  if (!fs.existsSync(sharedBalloon)) bad.push('shared/icons/balloon.svg: 缺文件');
  else {
    const s = fs.readFileSync(sharedBalloon, 'utf8');
    if (!s.includes('viewBox="0 0 64 64"') || !/#133a73/i.test(s)) bad.push('shared/icons/balloon.svg: 规格不符');
  }
  assert.deepStrictEqual(bad, []);
});

test('界面文件不回流 emoji（控件/提示统一品牌 SVG 或 Canvas）', () => {
  // Extended_Pictographic 不含 ✓ / ✕ 等排版符号
  const emoji = /\p{Extended_Pictographic}/u;
  const files = [
    'index.html',
    'style.css',
    ...fs.readdirSync(path.join(root, 'js'))
      .filter((f) => f.endsWith('.js') && f !== 'levels.js')
      .map((f) => `js/${f}`),
    'parent.html',
    'stats.html',
  ];
  const hits = [];
  for (const rel of files) {
    fs.readFileSync(path.join(root, rel), 'utf8').split('\n').forEach((line, i) => {
      if (emoji.test(line)) hits.push(`${rel}:${i + 1}`);
    });
  }
  const rootIndex = path.join(root, '../../index.html');
  if (fs.existsSync(rootIndex)) {
    fs.readFileSync(rootIndex, 'utf8').split('\n').forEach((line, i) => {
      if (emoji.test(line)) hits.push(`../../index.html:${i + 1}`);
    });
  }
  assert.deepStrictEqual(hits, []);
});

test('同组内 display 不重复（空 display 除外）', () => {
  const dups = [];
  for (const k of Object.keys(LEVELS)) {
    const seen = new Map();
    for (const it of RESOLVED[k]) {
      if (!it.display) continue;
      if (seen.has(it.display)) dups.push(`${k}: ${it.display}（${seen.get(it.display)} & ${it.id}）`);
      else seen.set(it.display, it.id);
    }
  }
  assert.deepStrictEqual(dups, []);
});

// 气球图片显示最大 130 CSS px（2x 屏 260），320px WebP 已够；超规格直接拦下
const MAX_PHOTO_BYTES = 40 * 1024;
const MAX_PHOTO_PX = 320;
function webpSize(buf) {
  const tag = buf.toString('ascii', 12, 16);
  if (tag === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  if (tag === 'VP8L') { const b = buf.readUInt32LE(21); return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 }; }
  if (tag === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  return null;
}

test('照片规格：WebP、≤320px、≤40KB', () => {
  const bad = [];
  for (const it of Object.values(WORDS)) {
    if (it.display.startsWith('assets/') && kindOf(it) === 'photo') {
      const file = path.join(root, it.display);
      if (!/\.webp$/i.test(it.display)) { bad.push(`${it.display}: 非 webp`); continue; }
      const buf = fs.readFileSync(file);
      const dim = webpSize(buf);
      if (!dim || dim.w > MAX_PHOTO_PX || dim.h > MAX_PHOTO_PX) bad.push(`${it.display}: 尺寸 ${dim ? dim.w + 'x' + dim.h : '无法解析'}`);
      if (buf.length > MAX_PHOTO_BYTES) bad.push(`${it.display}: ${Math.round(buf.length / 1024)}KB 超 ${MAX_PHOTO_BYTES / 1024}KB`);
    }
  }
  assert.deepStrictEqual(bad, []);
});

test('界面图标都在 docs/ICON-STYLE.md 登记（新增图标同步文档）', () => {
  const doc = fs.readFileSync(path.join(root, 'docs', 'ICON-STYLE.md'), 'utf8');
  const dir = path.join(root, 'assets', 'icons', 'ui');
  const missing = fs.readdirSync(dir)
    .filter((f) => f.endsWith('.svg'))
    .map((f) => f.replace(/\.svg$/, ''))
    .filter((name) => !doc.includes(name));
  assert.deepStrictEqual(missing, [], `docs/ICON-STYLE.md 未登记：${missing.join(', ')}`);
});
