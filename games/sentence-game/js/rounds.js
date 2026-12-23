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
    const domain = SLOT_DOMAINS[tpl.slots[key].domain] || [];
    options[key] = sampleDistinct(domain, CONFIG.optionsPerSlot, rng);
  });
  return { templateId, options };
}

function sameOptions(a, b) {
  const ka = Object.keys(a.options).sort();
  const kb = Object.keys(b.options).sort();
  if (ka.join(',') !== kb.join(',')) return false;
  return ka.every((k) => a.options[k].slice().sort().join(',') === b.options[k].slice().sort().join(','));
}

// 出题：一局 roundLength 句；多句型时避免连续重复，候选集合也避免与上一题完全相同
function buildRound(mode, rng) {
  const tids = templatesForMode(mode);
  if (!tids.length) throw new Error('no templates for mode: ' + mode);
  const items = [];
  for (let i = 0; i < CONFIG.roundLength; i++) {
    let tid = pickFrom(tids, rng);
    if (tids.length > 1 && items.length && items[items.length - 1].templateId === tid) {
      tid = tids[(tids.indexOf(tid) + 1) % tids.length];
    }
    let item = buildItem(tid, rng);
    for (let tries = 0; tries < 16 && items.length && sameOptions(items[items.length - 1], item); tries++) {
      item = buildItem(tid, rng);
    }
    items.push(item);
  }
  return items;
}
