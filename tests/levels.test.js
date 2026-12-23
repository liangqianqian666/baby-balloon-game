// 词库数据完整性单测：资源存在 / id 唯一 / 中文释义 / 分类对齐 / 组内画风单一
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
const { LEVELS, LEVEL_CATEGORIES, WORD_CN } = JSON.parse(
  vm.runInContext('JSON.stringify({ LEVELS, LEVEL_CATEGORIES, WORD_CN })', ctx)
);

// 语义不同的重复 id（颜色 orange vs 水果 orange）
const DUP_ID_WHITELIST = new Set(['orange']);
// 待换画风/实拍图的专题允许暂时 emoji+svg 混排
const STYLE_PENDING = new Set(['clothing', 'home', 'vehicles', 'school', 'appliances', 'family', 'insects', 'weather']);

const kindOf = (it) => {
  const d = it.display || '';
  if (!d) return 'color';
  if (d.startsWith('assets/')) return /\.(jpe?g|png|webp)$/i.test(d) ? 'photo' : 'svg';
  return /^[0-9A-Za-z ]+$/.test(d) ? 'text' : 'emoji';
};

test('资源路径全部存在', () => {
  const missing = [];
  for (const k of Object.keys(LEVELS)) {
    for (const it of LEVELS[k].items) {
      if (it.display.startsWith('assets/') && !fs.existsSync(path.join(root, it.display))) {
        missing.push(`${k}/${it.id}: ${it.display}`);
      }
    }
  }
  assert.deepStrictEqual(missing, []);
});

test('词条 id 全局唯一（白名单除外）', () => {
  const seen = {};
  const dups = [];
  for (const k of Object.keys(LEVELS)) {
    for (const it of LEVELS[k].items) {
      if (seen[it.id] && !DUP_ID_WHITELIST.has(it.id)) dups.push(`${it.id}: ${seen[it.id]} & ${k}`);
      seen[it.id] = seen[it.id] || k;
    }
  }
  assert.deepStrictEqual(dups, []);
});

test('每个词条都有中文释义 WORD_CN', () => {
  const missing = [];
  for (const k of Object.keys(LEVELS)) {
    for (const it of LEVELS[k].items) {
      if (!WORD_CN[it.id]) missing.push(`${k}/${it.id}`);
    }
  }
  assert.deepStrictEqual(missing, []);
});

test('LEVELS 与 LEVEL_CATEGORIES 一一对应', () => {
  const catKeys = LEVEL_CATEGORIES.map((c) => c.basic);
  assert.deepStrictEqual(catKeys.filter((k) => !LEVELS[k]), []);
  assert.deepStrictEqual(Object.keys(LEVELS).filter((k) => !catKeys.includes(k)), []);
  assert.strictEqual(new Set(catKeys).size, catKeys.length);
});

test('每个专题组内画风单一（emoji / svg / photo 不混排）', () => {
  const mixed = [];
  for (const k of Object.keys(LEVELS)) {
    if (STYLE_PENDING.has(k)) continue;
    const kinds = new Set(LEVELS[k].items.map(kindOf));
    if (kinds.size > 1) mixed.push(`${k}: ${[...kinds].join('+')}`);
  }
  assert.deepStrictEqual(mixed, []);
});

test('同组内 display 不重复（空 display 除外）', () => {
  const dups = [];
  for (const k of Object.keys(LEVELS)) {
    const seen = new Map();
    for (const it of LEVELS[k].items) {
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
  for (const k of Object.keys(LEVELS)) {
    for (const it of LEVELS[k].items) {
      if (it.display.startsWith('assets/') && kindOf(it) === 'photo') {
        const file = path.join(root, it.display);
        if (!/\.webp$/i.test(it.display)) { bad.push(`${it.display}: 非 webp`); continue; }
        const buf = fs.readFileSync(file);
        const dim = webpSize(buf);
        if (!dim || dim.w > MAX_PHOTO_PX || dim.h > MAX_PHOTO_PX) bad.push(`${it.display}: 尺寸 ${dim ? dim.w + 'x' + dim.h : '无法解析'}`);
        if (buf.length > MAX_PHOTO_BYTES) bad.push(`${it.display}: ${Math.round(buf.length / 1024)}KB 超 ${MAX_PHOTO_BYTES / 1024}KB`);
      }
    }
  }
  assert.deepStrictEqual(bad, []);
});
