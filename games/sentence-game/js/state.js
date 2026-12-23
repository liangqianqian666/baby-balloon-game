// state.js — 一局的会话状态（纯数据转换，不碰 DOM / 计时器）

const SentenceSession = {
  create(mode, rng) {
    return {
      mode,
      items: buildRound(mode, rng),
      index: 0,
      picks: {},   // 当前题已填的槽位：{ [slotKey]: wordId }
      built: [],   // 本局拼完的句子文本（按完成先后）
    };
  },

  current(session) {
    return session.items[session.index] || null;
  },

  complete(session) {
    const item = this.current(session);
    if (!item) return false;
    return slotKeys(item.templateId).every((k) => !!session.picks[k]);
  },

  // 当前待填的槽位 key（按模板顺序第一个未填的槽）；全填满返回 null
  currentSlot(session) {
    const item = this.current(session);
    if (!item) return null;
    const keys = slotKeys(item.templateId);
    for (let i = 0; i < keys.length; i++) {
      if (!session.picks[keys[i]]) return keys[i];
    }
    return null;
  },

  // 把词块填进当前空槽
  pick(session, wordId) {
    const key = this.currentSlot(session);
    if (!key) return null;
    session.picks[key] = wordId;
    return key;
  },

  // 清掉某个已填槽位（及其之后的槽位），供换词
  clearSlot(session, key) {
    const item = this.current(session);
    if (!item) return;
    const keys = slotKeys(item.templateId);
    const at = keys.indexOf(key);
    if (at < 0) return;
    keys.slice(at).forEach((k) => { delete session.picks[k]; });
  },

  // 当前句子（未填满时 parts 仍可渲染，text 不可用于朗读）
  sentence(session) {
    const item = this.current(session);
    return item ? buildSentence(item.templateId, session.picks) : null;
  },

  // 结束当前句并前进：记录拼完的句子 → 下一句；一局结束返回 true
  advance(session) {
    if (!this.complete(session)) return false;
    session.built.push(this.sentence(session).text);
    session.index += 1;
    session.picks = {};
    return session.index >= session.items.length;
  },
};
