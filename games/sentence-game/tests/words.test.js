// 词库快照契约单测：快照 ⊆ 气球词库、屈折字段完整、槽位域画风单一、资源存在
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const bankPath = path.join(root, '..', 'pop-balloon', 'js', 'levels.js');

function runJson(file, expr) {
  const ctx = { location: { pathname: '' } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
  return JSON.parse(vm.runInContext(`JSON.stringify(${expr})`, ctx));
}

const { WORDS, SLOT_DOMAINS } = runJson(path.join(root, 'js', 'words.js'), '({ WORDS, SLOT_DOMAINS })');
const BANK = runJson(bankPath, 'WORDS');

// 自建数字词条（气球词库只到 twenty）：英文/中文/显示三项须与约定一致
const CUSTOM_NUMBERS = {
  'twenty-one': { en: 'twenty-one', cn: '21', display: '21' },
  'twenty-two': { en: 'twenty-two', cn: '22', display: '22' },
  'twenty-three': { en: 'twenty-three', cn: '23', display: '23' },
  'twenty-four': { en: 'twenty-four', cn: '24', display: '24' },
  'twenty-five': { en: 'twenty-five', cn: '25', display: '25' },
  'twenty-six': { en: 'twenty-six', cn: '26', display: '26' },
  'twenty-seven': { en: 'twenty-seven', cn: '27', display: '27' },
  'twenty-eight': { en: 'twenty-eight', cn: '28', display: '28' },
  'twenty-nine': { en: 'twenty-nine', cn: '29', display: '29' },
  thirty: { en: 'thirty', cn: '30', display: '30' },
  'one hundred': { en: 'one hundred', cn: '100', display: '100' },
};

// 与域不同名的词库标签例外（数字 11–20 在 numbers2）；其余域默认同名
const DOMAIN_TAGS = {
  numbers: ['numbers', 'numbers2'],
};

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

test('快照每个词条都在气球词库里，且 en / cn / display / tags 一致（自建数字除外）', () => {
  const bad = [];
  Object.keys(WORDS).forEach((id) => {
    const w = WORDS[id];
    const custom = CUSTOM_NUMBERS[id];
    if (custom) {
      if (w.en !== custom.en) bad.push(`${id}: en=${w.en}`);
      if (w.cn !== custom.cn) bad.push(`${id}: cn=${w.cn}`);
      if (w.display !== custom.display) bad.push(`${id}: display=${w.display}`);
      if (!w.tags.includes('numbers2')) bad.push(`${id}: 自建数字应带标签 numbers2`);
      return;
    }
    const b = BANK[id];
    if (!b) { bad.push(`${id}: 气球词库里没有`); return; }
    if (w.en !== b.en) bad.push(`${id}: en=${w.en} ≠ ${b.en}`);
    if (w.cn !== b.cn) bad.push(`${id}: cn=${w.cn} ≠ ${b.cn}`);
    if ((w.display || '') !== (b.display || '')) bad.push(`${id}: display=${w.display} ≠ ${b.display}`);
    if (JSON.stringify(w.tags) !== JSON.stringify(b.tags)) bad.push(`${id}: tags 不一致`);
    if (w.color !== undefined && (w.color !== b.color || w.lightColor !== b.lightColor)) bad.push(`${id}: 颜色字段不一致`);
  });
  Object.keys(CUSTOM_NUMBERS).forEach((id) => { if (!WORDS[id]) bad.push(`${id}: 快照缺少自建数字`); });
  assert.deepStrictEqual(bad, []);
});

test('词库快照档位与气球词库一致（自建数字 21–30 与 one hundred 为 S2）', () => {
  const bankTier = runJson(bankPath, 'Object.fromEntries(Object.keys(WORDS).map((id) => [id, wordTier(id)]))');
  const bad = [];
  Object.keys(WORDS).forEach((id) => {
    const w = WORDS[id];
    if (['S1', 'S2', 'S3'].indexOf(w.tier) < 0) { bad.push(`${id}: 缺 tier`); return; }
    if (CUSTOM_NUMBERS[id]) {
      if (w.tier !== 'S2') bad.push(`${id}: 自建数字应为 S2，实为 ${w.tier}`);
      return;
    }
    if (bankTier[id] !== w.tier) bad.push(`${id}: 快照 ${w.tier} ≠ 气球 ${bankTier[id]}`);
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
  const check = (id, needPlural) => {
    const w = WORDS[id];
    if (!w) { bad.push(`${id}: 不存在`); return; }
    if (needPlural && !w.plural) bad.push(`${id}: 缺 plural`);
    if (w.article !== 'a' && w.article !== 'an') bad.push(`${id}: article=${w.article}`);
  };
  SLOT_DOMAINS.pets.forEach((id) => check(id, true));
  SLOT_DOMAINS.fruits.forEach((id) => check(id, true));
  SLOT_DOMAINS.colors.forEach((id) => check(id, false));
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

test('SLOT_DOMAINS 只引用快照内词条、无重复、词条带对应词库标签', () => {
  const bad = [];
  Object.keys(SLOT_DOMAINS).forEach((domain) => {
    const ids = SLOT_DOMAINS[domain];
    if (!Array.isArray(ids) || !ids.length) { bad.push(`${domain}: 空域`); return; }
    if (new Set(ids).size !== ids.length) bad.push(`${domain}: id 重复`);
    const allowed = DOMAIN_TAGS[domain] || [domain];
    ids.forEach((id) => {
      const w = WORDS[id];
      if (!w) { bad.push(`${domain}: 引用不存在的词条 ${id}`); return; }
      if (!w.tags.some((t) => allowed.includes(t))) bad.push(`${domain}: ${id} 缺少标签 ${allowed.join('/')}`);
    });
  });
  assert.deepStrictEqual(bad, []);
});

test('numbers 域覆盖 1–30 与 100（31 个）', () => {
  const ids = SLOT_DOMAINS.numbers;
  assert.strictEqual(ids.length, 31);
  ['one', 'ten', 'eleven', 'twenty', 'twenty-one', 'thirty', 'one hundred'].forEach((id) => {
    assert.ok(ids.includes(id), id);
  });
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
