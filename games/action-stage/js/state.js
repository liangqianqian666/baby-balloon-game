// state.js — 一局状态：当前题 / 点对揭晓 / 点错禁用 / 换一个跳过；纯数据转换可单测
const ActionSession = {
  create(tier, rng, options) {
    const o = options || {};
    const items = buildRound(tier, rng, o);
    return {
      tier: tier,
      optionsPerQuestion: o.optionsPerQuestion || CONFIG.optionsPerQuestion,
      distractorMode: o.distractorMode || 'any',
      items: items,
      index: 0,
      revealed: false,
      wrong: {},       // 题序号 → 已点错的短语 id（变灰禁用）
      practiced: [],   // 点对的短语 id（一局结束写进度）
    };
  },

  current(s) {
    return s.items[s.index] || null;
  },

  // 点一张动作卡：对了揭晓并记练习；错了记入禁用；无效点击（已揭晓/已禁用/不在选项）忽略
  pick(s, phraseId) {
    const item = s.items[s.index];
    if (!item || s.revealed) return { correct: false, ignored: true };
    if (item.optionIds.indexOf(phraseId) < 0) return { correct: false, ignored: true };
    if ((s.wrong[s.index] || []).indexOf(phraseId) >= 0) return { correct: false, ignored: true };
    if (phraseId === item.targetId) {
      s.revealed = true;
      s.practiced.push(phraseId);
      return { correct: true, phraseId: phraseId };
    }
    if (!s.wrong[s.index]) s.wrong[s.index] = [];
    s.wrong[s.index].push(phraseId);
    return { correct: false, phraseId: phraseId };
  },

  wrongIds(s) {
    return (s.wrong[s.index] || []).slice();
  },

  // 揭晓后进下一题；返回 true = 一局结束
  next(s) {
    if (!s.revealed) return false;
    s.index += 1;
    s.revealed = false;
    return s.index >= s.items.length;
  },

  // 换一个：不记练习、不判对错；返回 true = 一局结束
  skip(s) {
    s.index += 1;
    s.revealed = false;
    return s.index >= s.items.length;
  },

  done(s) {
    return s.index >= s.items.length;
  },
};
