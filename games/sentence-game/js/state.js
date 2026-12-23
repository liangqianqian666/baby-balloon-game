// state.js — 一局的会话状态（数据转换 + 注入的 rng；不碰 DOM / 计时器）

const SentenceSession = {
  // options（档位预设）：optionsPerSlot 每槽候选数（缺省 CONFIG）、showWordLabel 词块是否显示英文
  create(mode, rng, preferred, options) {
    const opt = options || {};
    const pref = (preferred || []).slice();
    const perSlot = opt.optionsPerSlot || CONFIG.optionsPerSlot;
    return {
      mode,
      rng,
      preferred: pref,  // ?words= 优先词条 id（空表 = 无偏好）
      optionsPerSlot: perSlot,
      showWordLabel: opt.showWordLabel !== false,
      items: buildRound(mode, rng, pref, { optionsPerSlot: perSlot }),
      index: 0,
      picks: {},        // 当前题已填的槽位：{ [slotKey]: wordId }
      optionsCache: {}, // 依赖上游槽位的候选（如选定颜色后的水果），选定后抽样一次缓存
      built: [],        // 本局拼完的句子文本（按完成先后）
      heard: [],        // 本局点词块听过的词条 id（按点按顺序，可重复）
      used: [],         // 本局拼进过句子的词条 id（按完成顺序，可重复）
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

  pick(session, wordId) {
    const key = this.currentSlot(session);
    if (!key) return null;
    session.picks[key] = wordId;
    session.heard.push(wordId);
    session.optionsCache = {};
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
    session.optionsCache = {};
  },

  // 当前槽位的候选词块（配对槽位按上游已选值抽样，缓存一次保证渲染稳定）
  slotOptions(session, slotKey) {
    const item = this.current(session);
    if (!item) return [];
    if (!session.optionsCache[slotKey]) {
      session.optionsCache[slotKey] = slotOptionsFor(item, session.picks, slotKey, session.rng, session.preferred, { optionsPerSlot: session.optionsPerSlot });
    }
    return session.optionsCache[slotKey];
  },

  // 当前句子（未填满时 parts 仍可渲染，text 不可用于朗读）
  sentence(session) {
    const item = this.current(session);
    return item ? buildSentence(item.templateId, session.picks) : null;
  },

  // 结束当前句并前进：记录拼完的句子 → 下一句；一局结束返回 true
  advance(session) {
    if (!this.complete(session)) return false;
    const item = this.current(session);
    slotKeys(item.templateId).forEach((k) => {
      if (session.picks[k]) session.used.push(session.picks[k]);
    });
    session.built.push(this.sentence(session).text);
    session.index += 1;
    session.picks = {};
    session.optionsCache = {};
    return session.index >= session.items.length;
  },
};
