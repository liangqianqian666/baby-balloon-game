// rounds.js — 一局 6 题抽样：按档从短语池抽目标 + 选干扰卡（注入 rng 可单测）
// S3 distractorMode='shared'：优先共享同一个动作的干扰卡（听混了最像错的那张）

function shuffleList(list, rng) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function sampleDistinct(list, count, rng) {
  return shuffleList(list, rng).slice(0, Math.max(0, count));
}

// 目标短语的干扰选项：shared 策略下共享动作多的排前，不够再补任意
function distractorsFor(targetId, poolIds, count, mode, rng) {
  const others = poolIds.filter((id) => id !== targetId);
  if (count <= 0 || !others.length) return [];
  if (mode !== 'shared') return sampleDistinct(others, count, rng);
  const shuffled = shuffleList(others, rng);
  const shared = [];
  const rest = [];
  shuffled.forEach((id) => {
    if (sharedActionCount(targetId, id) > 0) shared.push(id);
    else rest.push(id);
  });
  return shared.concat(rest).slice(0, count);
}

function buildItem(targetId, poolIds, optionCount, mode, rng) {
  const distractors = distractorsFor(targetId, poolIds, optionCount - 1, mode, rng);
  return { targetId: targetId, optionIds: shuffleList([targetId].concat(distractors), rng) };
}

function buildRound(tier, rng, options) {
  const o = options || {};
  const roundLength = o.roundLength || CONFIG.roundLength;
  const optionCount = o.optionsPerQuestion || CONFIG.optionsPerQuestion;
  const mode = o.distractorMode || 'any';
  const pool = phrasesForTier(tier);
  const targets = sampleDistinct(pool, Math.min(roundLength, pool.length), rng);
  return targets.map((id) => buildItem(id, pool, optionCount, mode, rng));
}
