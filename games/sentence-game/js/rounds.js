// rounds.js — 一局出题抽样（注入 rng；纯函数，便于单测）

function pickFrom(list, rng) {
  return list[Math.floor(rng() * list.length)];
}

// 从 list 里无放回抽 count 个（Fisher–Yates 前段）
function sampleDistinct(list, count, rng) {
  const pool = list.slice();
  const n = Math.min(count, pool.length);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(rng() * (pool.length - i));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, n);
}

function templatesForMode(mode) {
  return Object.keys(TEMPLATES).filter((tid) => TEMPLATES[tid].mode === mode);
}

function buildItem(templateId, rng) {
  const tpl = TEMPLATES[templateId];
  const options = {};
  Object.keys(tpl.slots).forEach((key) => {
    const slot = tpl.slots[key];
    if (slot.pairedBy) { options[key] = []; return; } // 运行时按上游已选值从配对表抽
    let pool = SLOT_DOMAINS[slot.domain] || [];
    if (slot.pairWith) pool = pool.filter((id) => (COLOR_FRUIT_PAIRS[id] || []).length > 0);
    options[key] = sampleDistinct(pool, CONFIG.optionsPerSlot, rng);
  });
  return { templateId, options };
}

// 某槽位的候选词块：普通槽位用题目预抽的；pairedBy 槽位按上游已选值从配对表抽样
function slotOptionsFor(item, picks, slotKey, rng) {
  const tpl = TEMPLATES[item.templateId];
  const slot = tpl.slots[slotKey];
  if (slot && slot.pairedBy) {
    const allowed = COLOR_FRUIT_PAIRS[(picks || {})[slot.pairedBy]] || [];
    return sampleDistinct(allowed, CONFIG.optionsPerSlot, rng);
  }
  return (item.options && item.options[slotKey]) || [];
}

function sameOptions(a, b) {
  const ka = Object.keys(a.options).sort();
  const kb = Object.keys(b.options).sort();
  if (ka.join(',') !== kb.join(',')) return false;
  return ka.every((k) => a.options[k].slice().sort().join(',') === b.options[k].slice().sort().join(','));
}

// 一局的句型顺序：先随机排一遍所有句型（保证每局都混合到），余下随机补，且不连续重复
function templateSequence(tids, rng) {
  const seq = sampleDistinct(tids, Math.min(tids.length, CONFIG.roundLength), rng);
  while (seq.length < CONFIG.roundLength) {
    let tid = pickFrom(tids, rng);
    if (tids.length > 1 && tid === seq[seq.length - 1]) {
      tid = tids[(tids.indexOf(tid) + 1) % tids.length];
    }
    seq.push(tid);
  }
  return seq;
}

// 出题：一局 roundLength 句；候选集合避免与上一题完全相同
function buildRound(mode, rng) {
  const tids = templatesForMode(mode);
  if (!tids.length) throw new Error('no templates for mode: ' + mode);
  const items = [];
  templateSequence(tids, rng).forEach((tid) => {
    let item = buildItem(tid, rng);
    for (let tries = 0; tries < 16 && items.length && sameOptions(items[items.length - 1], item); tries++) {
      item = buildItem(tid, rng);
    }
    items.push(item);
  });
  return items;
}
