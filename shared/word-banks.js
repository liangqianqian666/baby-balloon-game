// word-banks.js — 词库两层（纯逻辑无 DOM，可 Node vm 单测）
// 基础词库（S1+S2）免费；进阶词库（S3 + 以后新增的进阶词）VIP（specs/0008、ADR-0006）
// 新增词归类约定：词条 wordTier() 返回 S1/S2 → 基础，S3 → 进阶（见 .claude/VOCAB.md）

const WordBanks = {
  BASE_TIERS: ['S1', 'S2'],
  ADVANCED_TIERS: ['S3'],

  isAdvanced(tier) {
    return this.ADVANCED_TIERS.indexOf(tier) >= 0;
  },

  tierBank(tier) {
    return this.isAdvanced(tier) ? 'advanced' : 'base';
  },

  // words: id → 词条（或 id 数组）；tierOf(id) → 'S1'|'S2'|'S3'
  split(words, tierOf) {
    const ids = Array.isArray(words) ? words : Object.keys(words || {});
    const base = [];
    const advanced = [];
    ids.forEach((id) => {
      let tier = '';
      try { tier = typeof tierOf === 'function' ? tierOf(id) : ''; } catch (e) { tier = ''; }
      (this.isAdvanced(tier) ? advanced : base).push(id);
    });
    return { base: base, advanced: advanced };
  },

  counts(words, tierOf) {
    const s = this.split(words, tierOf);
    return { base: s.base.length, advanced: s.advanced.length };
  },
};
