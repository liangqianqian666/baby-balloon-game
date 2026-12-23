// sentences.js — 槽位渲染形态、句型模板与组句（纯函数；出题、语音收集、UI 共用）

// 槽位形态：把填进槽位的词条渲染成句子里的那一段文字
const SLOT_FORMS = {
  indefinite: (w) => `${w.article} ${w.en}`,   // a cat / an apple
  plural: (w) => w.plural,                     // apples
  bare: (w) => w.en,                           // red
  counted: (w, ctx) => (ctx.countWord && ctx.countWord.id === 'one' ? w.en : w.plural), // one apple / two apples
};

// 句型模板：parts 里的字符串原样拼接，{ slot } 处替换为对应槽位的渲染文本
// 槽位按出现顺序依次填；slots 的 key 决定填槽顺序
const TEMPLATES = {
  see1: {
    mode: 1,
    parts: ['I see ', { slot: 'n' }, '.'],
    slots: { n: { domain: 'pets', form: 'indefinite' } },
  },
  like_fruit: {
    mode: 1,
    parts: ['I like ', { slot: 'n' }, '.'],
    slots: { n: { domain: 'fruits', form: 'plural' } },
  },
  like_color: {
    mode: 1,
    parts: ['I like ', { slot: 'c' }, '.'],
    slots: { c: { domain: 'colors', form: 'bare' } },
  },
  want2: {
    mode: 2,
    parts: ['I want ', { slot: 'num' }, ' ', { slot: 'n' }, '.'],
    slots: {
      num: { domain: 'numbers', form: 'bare' },
      n: { domain: 'fruits', form: 'counted', countBy: 'num' },
    },
  },
  see_color2: {
    mode: 2,
    parts: ['I see ', { slot: 'c' }, ' ', { slot: 'n' }, '.'],
    slots: {
      c: { domain: 'colors', form: 'indefinite', pairWith: 'n' },
      n: { domain: 'fruits', form: 'bare', pairedBy: 'c' },
    },
  },
};

// 配对表取值：未知上游值返回空表（调用方无需各自判空）
function pairValues(baseId) {
  return COLOR_FRUIT_PAIRS[baseId] || [];
}

// 槽位之间的现实约束：pairWith 槽位按 COLOR_FRUIT_PAIRS 限定依赖槽位的可选词条（未填满不判定）
function comboAllowed(tid, picks) {
  const tpl = templateFor(tid);
  const keys = Object.keys(tpl.slots);
  for (let i = 0; i < keys.length; i++) {
    const slot = tpl.slots[keys[i]];
    if (!slot.pairWith) continue;
    const a = picks[keys[i]];
    const b = picks[slot.pairWith];
    if (!a || !b) continue;
    if (pairValues(a).indexOf(b) < 0) return false;
  }
  return true;
}

function templateFor(tid) {
  const tpl = TEMPLATES[tid];
  if (!tpl) throw new Error('unknown template: ' + tid);
  return tpl;
}

function slotKeys(tid) {
  return Object.keys(templateFor(tid).slots);
}

// 组句：picks = { [slotKey]: wordId }；未填的槽位 text/wordId 为 null
function buildSentence(tid, picks) {
  const tpl = templateFor(tid);
  const chosen = picks || {};
  // 先解析所有已填槽位的词条，供跨槽位形态（如 counted 看数字槽）使用
  const resolved = {};
  Object.keys(tpl.slots).forEach((key) => {
    const id = chosen[key];
    resolved[key] = id ? WORDS[id] || null : null;
  });
  const parts = tpl.parts.map((p) => {
    if (typeof p === 'string') return { text: p };
    const slot = tpl.slots[p.slot];
    if (!slot) throw new Error('unknown slot: ' + p.slot);
    const word = resolved[p.slot];
    if (!word) return { slot: p.slot, wordId: null, text: null };
    const ctx = {};
    if (slot.countBy) ctx.countWord = resolved[slot.countBy];
    return { slot: p.slot, wordId: word.id, text: SLOT_FORMS[slot.form](word, ctx) };
  });
  const allFilled = Object.keys(tpl.slots).every((k) => !!resolved[k]);
  if (allFilled && !comboAllowed(tid, chosen)) throw new Error('invalid combination: ' + tid);
  return { parts, text: parts.map((p) => p.text || '').join('') };
}

function cartesian(keys, lists) {
  let combos = [{}];
  keys.forEach((k) => {
    const list = lists[k] || [];
    const next = [];
    combos.forEach((c) => {
      list.forEach((id) => {
        const n = Object.assign({}, c);
        n[k] = id;
        next.push(n);
      });
    });
    combos = next;
  });
  return combos;
}

function sentencesFromLists(tid, lists) {
  return cartesian(slotKeys(tid), lists)
    .filter((p) => comboAllowed(tid, p))
    .map((p) => buildSentence(tid, p).text);
}

// 枚举一个句型模板的全部合法句子（语音预录清单的唯一来源）
function enumerateSentences(tid) {
  const tpl = templateFor(tid);
  const lists = {};
  Object.keys(tpl.slots).forEach((k) => { lists[k] = SLOT_DOMAINS[tpl.slots[k].domain] || []; });
  return sentencesFromLists(tid, lists);
}

// 该题各槽位可能用到的词条池：pairedBy 槽位在题目里没有静态候选，
// 按上游槽位各候选项在配对表里的并集展开（预载音频与句子枚举共用）
function optionPools(item) {
  const tpl = templateFor(item.templateId);
  const pools = {};
  Object.keys(tpl.slots).forEach((key) => {
    const slot = tpl.slots[key];
    if (slot.pairedBy) {
      const union = [];
      ((item.options && item.options[slot.pairedBy]) || []).forEach((base) => {
        pairValues(base).forEach((id) => { if (union.indexOf(id) < 0) union.push(id); });
      });
      pools[key] = union;
    } else {
      pools[key] = (item.options && item.options[key]) || [];
    }
  });
  return pools;
}

// 该题候选词块所有可能拼出的句子：用于预载音频
function possibleSentences(item) {
  return sentencesFromLists(item.templateId, optionPools(item));
}
