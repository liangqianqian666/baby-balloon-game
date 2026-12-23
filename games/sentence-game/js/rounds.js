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

// 槽位的静态候选池（配对上游槽位只保留有配对的词条）
function slotPool(slotKey, tpl) {
  const slot = tpl.slots[slotKey];
  let pool = SLOT_DOMAINS[slot.domain] || [];
  if (slot.pairWith) pool = pool.filter((id) => pairValues(id).length > 0);
  return pool;
}

// 本槽位要优先放进候选的词条：域内优先词 + 能配到优先词的配对上游基词
function preferredForSlot(slotKey, tpl, pool, preferred) {
  const pref = preferred || [];
  const pre = [];
  pool.forEach((id) => { if (pref.indexOf(id) >= 0) pre.push(id); });
  Object.keys(tpl.slots).forEach((k) => {
    if (tpl.slots[k].pairedBy !== slotKey) return;
    const depDomain = SLOT_DOMAINS[tpl.slots[k].domain] || [];
    const wants = pref.filter((id) => depDomain.indexOf(id) >= 0);
    pool.forEach((base) => {
      if (pre.indexOf(base) >= 0) return;
      const pairs = pairValues(base);
      if (wants.some((id) => pairs.indexOf(id) >= 0)) pre.push(base);
    });
  });
  return pre;
}

// 优先词排在前面，剩余候选从池里随机补满
function takeWithPriority(pool, priority, count, rng) {
  const pre = [];
  (priority || []).forEach((id) => {
    if (pool.indexOf(id) >= 0 && pre.indexOf(id) < 0 && pre.length < count) pre.push(id);
  });
  if (pre.length >= count) return pre;
  const rest = pool.filter((id) => pre.indexOf(id) < 0);
  return pre.concat(sampleDistinct(rest, count - pre.length, rng));
}

// 句型是否涉及任一优先词（按槽位静态候选池判断：无配对的颜色等进不了候选的词不算）
function templateMatchesPreferred(tid, preferred) {
  if (!preferred || !preferred.length) return false;
  const tpl = TEMPLATES[tid];
  return Object.keys(tpl.slots).some((slotKey) => {
    const slot = tpl.slots[slotKey];
    if (slot.pairedBy) {
      const basePool = slotPool(slot.pairedBy, tpl);
      return preferred.some((id) => basePool.some((base) => pairValues(base).indexOf(id) >= 0));
    }
    const pool = slotPool(slotKey, tpl);
    return preferred.some((id) => pool.indexOf(id) >= 0);
  });
}

function buildItem(templateId, rng, preferred, opts) {
  const perSlot = (opts && opts.optionsPerSlot) || CONFIG.optionsPerSlot;
  const tpl = TEMPLATES[templateId];
  const options = {};
  Object.keys(tpl.slots).forEach((key) => {
    const slot = tpl.slots[key];
    if (slot.pairedBy) { options[key] = []; return; } // 运行时按上游已选值从配对表抽
    const pool = slotPool(key, tpl);
    const priority = preferredForSlot(key, tpl, pool, preferred);
    options[key] = takeWithPriority(pool, priority, perSlot, rng);
  });
  return { templateId, options };
}

// 某槽位的候选词块：普通槽位用题目预抽的；pairedBy 槽位按上游已选值从配对表抽样（优先词在前）
// opts.optionsPerSlot 注入每槽候选数（档位预设，缺省 CONFIG）；候选池不足时自然减少
function slotOptionsFor(item, picks, slotKey, rng, preferred, opts) {
  const perSlot = (opts && opts.optionsPerSlot) || CONFIG.optionsPerSlot;
  const tpl = TEMPLATES[item.templateId];
  const slot = tpl.slots[slotKey];
  if (slot && slot.pairedBy) {
    const pool = pairValues((picks || {})[slot.pairedBy]);
    const priority = (preferred || []).filter((id) => pool.indexOf(id) >= 0);
    return takeWithPriority(pool, priority, perSlot, rng);
  }
  return (item.options && item.options[slotKey]) || [];
}

function sameOptions(a, b) {
  const ka = Object.keys(a.options).sort();
  const kb = Object.keys(b.options).sort();
  if (ka.join(',') !== kb.join(',')) return false;
  return ka.every((k) => a.options[k].slice().sort().join(',') === b.options[k].slice().sort().join(','));
}

// 一局的句型顺序：涉及优先词的句型排最前，其余随机排一遍（保证每局都混合到），余下随机补，且不连续重复
function templateSequence(tids, rng, preferred) {
  const matched = tids.filter((tid) => templateMatchesPreferred(tid, preferred));
  const rest = tids.filter((tid) => matched.indexOf(tid) < 0);
  const cap = Math.min(tids.length, CONFIG.roundLength);
  let seq = sampleDistinct(matched, Math.min(matched.length, cap), rng);
  if (seq.length < cap) {
    seq = seq.concat(sampleDistinct(rest, Math.min(rest.length, cap - seq.length), rng));
  }
  while (seq.length < CONFIG.roundLength) {
    let tid = pickFrom(tids, rng);
    if (tids.length > 1 && tid === seq[seq.length - 1]) {
      tid = tids[(tids.indexOf(tid) + 1) % tids.length];
    }
    seq.push(tid);
  }
  return seq;
}

// 出题：一局 roundLength 句；优先词（?words=）优先句型与候选词块；候选集合避免与上一题完全相同
function buildRound(mode, rng, preferred, opts) {
  const tids = templatesForMode(mode);
  if (!tids.length) throw new Error('no templates for mode: ' + mode);
  const items = [];
  templateSequence(tids, rng, preferred).forEach((tid) => {
    let item = buildItem(tid, rng, preferred, opts);
    for (let tries = 0; tries < 16 && items.length && sameOptions(items[items.length - 1], item); tries++) {
      item = buildItem(tid, rng, preferred, opts);
    }
    items.push(item);
  });
  return items;
}
