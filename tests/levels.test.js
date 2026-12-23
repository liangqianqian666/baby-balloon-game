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
const { WORDS, WORD_TAGS, LEVELS, LEVEL_CATEGORIES } = JSON.parse(
  vm.runInContext('JSON.stringify({ WORDS, WORD_TAGS, LEVELS, LEVEL_CATEGORIES })', ctx)
);
const RESOLVED = JSON.parse(
  vm.runInContext('JSON.stringify(Object.fromEntries(Object.keys(LEVELS).map(k => [k, resolveLevelItems(k)])))', ctx)
);

// 待换画风/实拍图的专题允许暂时 emoji+svg 混排
const STYLE_PENDING = new Set(['clothing', 'home', 'vehicles', 'school', 'appliances', 'family', 'insects', 'weather']);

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

test('迁移后词条数量等价（491 条引用 = 491 个唯一词条）', () => {
  const refs = Object.values(LEVELS).reduce((n, lv) => n + lv.wordIds.length, 0);
  assert.strictEqual(refs, 491);
  assert.strictEqual(Object.keys(WORDS).length, 491);
  assert.strictEqual(Object.keys(LEVELS).length, 36);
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

test('LEVELS 与 LEVEL_CATEGORIES 一一对应', () => {
  const catKeys = LEVEL_CATEGORIES.map((c) => c.basic);
  assert.deepStrictEqual(catKeys.filter((k) => !LEVELS[k]), []);
  assert.deepStrictEqual(Object.keys(LEVELS).filter((k) => !catKeys.includes(k)), []);
  assert.strictEqual(new Set(catKeys).size, catKeys.length);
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

test('每个专题组内画风单一（emoji / svg / photo 不混排）', () => {
  const mixed = [];
  for (const k of Object.keys(LEVELS)) {
    if (STYLE_PENDING.has(k)) continue;
    const kinds = new Set(RESOLVED[k].map(kindOf));
    if (kinds.size > 1) mixed.push(`${k}: ${[...kinds].join('+')}`);
  }
  assert.deepStrictEqual(mixed, []);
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
