// 词库快照契约单测：快照 ⊆ 气球词库、屈折字段完整、槽位域画风单一、资源存在
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const bankPath = path.join(root, '..', 'balloon-game', 'js', 'levels.js');

function runJson(file, expr) {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
  return JSON.parse(vm.runInContext(`JSON.stringify(${expr})`, ctx));
}

const { WORDS, SLOT_DOMAINS } = runJson(path.join(root, 'js', 'words.js'), '({ WORDS, SLOT_DOMAINS })');
const BANK = runJson(bankPath, 'WORDS');

const kindOf = (it) => {
  const d = it.display || '';
  if (!d) return 'color';
  if (d.startsWith('assets/')) return /\.(jpe?g|png|webp)$/i.test(d) ? 'photo' : 'svg';
  return /^[0-9A-Za-z ]+$/.test(d) ? 'text' : 'emoji';
};

test('词条 id 唯一且与键一致', () => {
  const bad = [];
  Object.keys(WORDS).forEach((key) => {
    if (WORDS[key].id !== key) bad.push(`${key} → ${WORDS[key].id}`);
  });
  assert.deepStrictEqual(bad, []);
});

test('快照每个词条都在气球词库里，且 en / cn / display / tags 一致', () => {
  const bad = [];
  Object.keys(WORDS).forEach((id) => {
    const w = WORDS[id];
    const b = BANK[id];
    if (!b) { bad.push(`${id}: 气球词库里没有`); return; }
    if (w.en !== b.en) bad.push(`${id}: en=${w.en} ≠ ${b.en}`);
    if (w.cn !== b.cn) bad.push(`${id}: cn=${w.cn} ≠ ${b.cn}`);
    if ((w.display || '') !== (b.display || '')) bad.push(`${id}: display=${w.display} ≠ ${b.display}`);
    if (JSON.stringify(w.tags) !== JSON.stringify(b.tags)) bad.push(`${id}: tags 不一致`);
    if (w.color !== undefined && (w.color !== b.color || w.lightColor !== b.lightColor)) bad.push(`${id}: 颜色字段不一致`);
  });
  assert.deepStrictEqual(bad, []);
});

test('每个词条都有 en / cn / display / tags；色块词条有 color', () => {
  const bad = [];
  Object.values(WORDS).forEach((w) => {
    if (!w.en) bad.push(`${w.id}: en`);
    if (!w.cn) bad.push(`${w.id}: cn`);
    if (w.display === undefined) bad.push(`${w.id}: display`);
    if (!Array.isArray(w.tags) || !w.tags.length) bad.push(`${w.id}: tags`);
    if (kindOf(w) === 'color' && !w.color) bad.push(`${w.id}: 缺 color`);
  });
  assert.deepStrictEqual(bad, []);
});

test('名词域补 plural / article，颜色域补 article', () => {
  const bad = [];
  const nouns = (SLOT_DOMAINS.pets || []).concat(SLOT_DOMAINS.fruits || []);
  nouns.forEach((id) => {
    const w = WORDS[id];
    if (!w) { bad.push(`${id}: 不存在`); return; }
    if (!w.plural) bad.push(`${id}: 缺 plural`);
    if (w.article !== 'a' && w.article !== 'an') bad.push(`${id}: article=${w.article}`);
  });
  (SLOT_DOMAINS.colors || []).forEach((id) => {
    const w = WORDS[id];
    if (!w) { bad.push(`${id}: 不存在`); return; }
    if (w.article !== 'a' && w.article !== 'an') bad.push(`${id}: article=${w.article}`);
  });
  assert.deepStrictEqual(bad, []);
});

test('article 与 en 首字母一致（元音开头为 an）', () => {
  const bad = [];
  Object.values(WORDS).forEach((w) => {
    if (w.article !== 'a' && w.article !== 'an') return;
    const expected = /^[aeiou]/i.test(w.en) ? 'an' : 'a';
    if (w.article !== expected) bad.push(`${w.id}: ${w.en} → ${w.article}（应为 ${expected}）`);
  });
  assert.deepStrictEqual(bad, []);
});

test('SLOT_DOMAINS 只引用快照内词条、无重复、词条带同名标签', () => {
  const bad = [];
  Object.keys(SLOT_DOMAINS).forEach((domain) => {
    const ids = SLOT_DOMAINS[domain];
    if (!Array.isArray(ids) || !ids.length) { bad.push(`${domain}: 空域`); return; }
    if (new Set(ids).size !== ids.length) bad.push(`${domain}: id 重复`);
    ids.forEach((id) => {
      const w = WORDS[id];
      if (!w) { bad.push(`${domain}: 引用不存在的词条 ${id}`); return; }
      if (!w.tags.includes(domain)) bad.push(`${domain}: ${id} 缺少标签 ${domain}`);
    });
  });
  assert.deepStrictEqual(bad, []);
});

test('同一槽位域内画风单一（emoji / svg / photo / color / text 不混排）', () => {
  const mixed = [];
  Object.keys(SLOT_DOMAINS).forEach((domain) => {
    const kinds = new Set(SLOT_DOMAINS[domain].map((id) => kindOf(WORDS[id])));
    if (kinds.size > 1) mixed.push(`${domain}: ${[...kinds].join('+')}`);
  });
  assert.deepStrictEqual(mixed, []);
});

test('display 指向本目录资源时文件存在', () => {
  const missing = [];
  Object.values(WORDS).forEach((w) => {
    if (w.display.startsWith('assets/') && !fs.existsSync(path.join(root, w.display))) {
      missing.push(`${w.id}: ${w.display}`);
    }
  });
  assert.deepStrictEqual(missing, []);
});
