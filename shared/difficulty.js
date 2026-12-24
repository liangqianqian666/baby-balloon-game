// difficulty.js — 后台难度层 S1/S2/S3（纯逻辑无 DOM，可 Node vm 单测）
// 前台不再出现档位选择器 / 档位条 / 试玩解锁（specs/0008、ADR-0005）：
// 难度按掌握量自动匹配预设；定级结果给起点难度；监护人可在看成果里「简单一点 / 难一点」覆盖

const Difficulty = {
  TIERS: ['S1', 'S2', 'S3'],
  GAMES: ['balloon', 'sentence', 'market', 'action', 'phonics'],
  DEFAULT_TIER: 'S1',
  DEFAULT_PROFILE: 'Luna',
  PROFILE_KEY: 'balloon-current-profile',
  // 掌握量自动匹配预设：掌握 10 词起基础、40 词起进阶（不按答对率自动升降）
  AUTO_THRESHOLDS: { S2: 10, S3: 40 },
  // 掌握判定（与气球 CONFIG.thresholds.mastered / Route.MASTERY 一致）
  MASTERY: { minCorrect: 5, minAccuracy: 0.85, minStreak: 3 },
  // 定级小测推荐起点站（与 shared/route.js 的站 id 对齐）
  STATION_FOR_TIER: { S1: 'listen-words', S2: 'use-words', S3: 'phonics' },

  LEVELS: {
    S1: { id: 'S1', order: 1, name: '启蒙' },
    S2: { id: 'S2', order: 2, name: '基础' },
    S3: { id: 'S3', order: 3, name: '进阶' },
  },

  // 各游戏开局旋钮（按局读取，不永久改写全局 CONFIG；docs/adr/0002）
  _PRESETS: {
    balloon: {
      S1: { balloonCount: 4, distractorMode: 'same', hintLightFrames: 120, hintStrongFrames: 300, showCnHint: true, dwellFrames: 8, shooterTapHitFactor: 1.9, reflow: false },
      S2: { balloonCount: 4, distractorMode: 'same', hintLightFrames: 240, hintStrongFrames: 480, showCnHint: false, dwellFrames: 12, shooterTapHitFactor: 1.6, reflow: false },
      S3: { balloonCount: 4, distractorMode: 'similar', hintLightFrames: 360, hintStrongFrames: 600, showCnHint: false, dwellFrames: 16, shooterTapHitFactor: 1.3, reflow: true },
    },
    sentence: {
      S1: { modes: [1], optionsPerSlot: 2, showWordLabel: true },
      S2: { modes: [2], optionsPerSlot: 3, showWordLabel: true },
      S3: { modes: [2], optionsPerSlot: 4, showWordLabel: false },
    },
    market: {
      S1: { itemTiers: ['S1'], qtyRange: { min: 1, max: 2 }, templates: ['want'], introDelayMs: 1200, wrongReflow: false },
      S2: { itemTiers: ['S1', 'S2'], qtyRange: { min: 1, max: 3 }, templates: ['want', 'can'], introDelayMs: 800, wrongReflow: false },
      S3: { itemTiers: ['S1', 'S2'], qtyRange: { min: 1, max: 5 }, templates: ['want', 'can'], introDelayMs: 500, wrongReflow: true },
    },
    action: {
      S1: { optionsPerQuestion: 2, distractorMode: 'any' },
      S2: { optionsPerQuestion: 3, distractorMode: 'any' },
      S3: { optionsPerQuestion: 3, distractorMode: 'shared' },
    },
    // 拼读滑滑梯：内容固定 18 词，三档同预设（接了同款后台难度层，分级内容以后再区分）
    phonics: {
      S1: { roundSize: 6 },
      S2: { roundSize: 6 },
      S3: { roundSize: 6 },
    },
  },

  // 每游戏每档「本档能玩什么」（后台层；前台档位胶囊退场后仅作说明数据）
  GAME_BANDS: {
    balloon: {
      S1: { caps: ['image', 'same'], note: '4 气球 · 同类干扰 · 中文提示' },
      S2: { caps: ['image', 'same'], note: '4 气球 · 同类干扰' },
      S3: { caps: ['image', 'similar', 'reflow'], note: '4 气球 · 形近近音 · 错题回流' },
    },
    sentence: {
      S1: { caps: ['1-slot'], note: '1 槽 · 2 候选' },
      S2: { caps: ['2-slot'], note: '2 槽 · 3 候选' },
      S3: { caps: ['2-slot', 'hide-word-label'], note: '2 槽 · 4 候选 · 隐藏英文' },
    },
    market: {
      S1: { caps: ['want'], note: '4 商品 · 数量 1–2' },
      S2: { caps: ['want', 'can'], note: '8 商品 · 数量 1–3' },
      S3: { caps: ['want', 'can', 'reflow'], note: '数量 1–5 · 错题回流' },
    },
    action: {
      S1: { caps: ['single', '2-options'], note: '单步动作 · 2 选 1' },
      S2: { caps: ['single', '3-options'], note: '12 条单步 · 3 选 1' },
      S3: { caps: ['two-step', '3-options', 'shared'], note: '两连指令 · 3 选 1' },
    },
    phonics: {
      S1: { caps: ['slide', '18-words'], note: '18 词拼读 · 点字母听音素 · 滑下拼词' },
      S2: { caps: ['slide', '18-words'], note: '18 词拼读 · 点字母听音素 · 滑下拼词' },
      S3: { caps: ['slide', '18-words'], note: '18 词拼读 · 点字母听音素 · 滑下拼词' },
    },
  },

  _tier: null,
  _listeners: [],

  // ---- 存储（全部 try/catch：坏数据/隐私模式不崩） ----

  _storage(storage) {
    if (storage) return storage;
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
  },

  _getRaw(key, storage) {
    const s = this._storage(storage);
    if (!s) return null;
    try { return s.getItem(key); } catch (e) { return null; }
  },

  _setRaw(key, value, storage) {
    const s = this._storage(storage);
    if (!s) return false;
    try { s.setItem(key, value); return true; } catch (e) { return false; }
  },

  _removeRaw(key, storage) {
    const s = this._storage(storage);
    if (!s) return false;
    try { s.removeItem(key); return true; } catch (e) { return false; }
  },

  _readJson(key, storage) {
    const raw = this._getRaw(key, storage);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  },

  _isObj(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  },

  _validTier(t) {
    return typeof t === 'string' && this.TIERS.indexOf(t) >= 0 ? t : null;
  },

  _nonNegInt(v) {
    return typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0;
  },

  // 监护人微调覆盖（本机；沿用旧 freegame-tier-<档案> 键）
  tierKey(profile) { return 'freegame-tier-' + profile; },
  // 定级小测结果：{ tier, stationId, correct, at }
  placementKey(profile) { return 'freegame-placement-' + profile; },
  placementSkipKey(profile) { return 'freegame-placement-skipped-' + profile; },
  balloonKey(profile) { return 'balloon-learning-data-' + profile; },

  profile(storage) {
    const cur = this._getRaw(this.PROFILE_KEY, storage);
    const name = typeof cur === 'string' ? cur.trim() : '';
    return name || this.DEFAULT_PROFILE;
  },

  // ---- 掌握量 → 自动档 ----

  // 已掌握词条数：按气球掌握判定，同词条 id 只算一次（与 shared/route.js 同口径）
  masteredCount(storage, profile) {
    const p = profile || this.profile(storage);
    const data = this._readJson(this.balloonKey(p), storage);
    if (!this._isObj(data)) return 0;
    const m = this.MASTERY;
    const seen = {};
    let n = 0;
    Object.keys(data).forEach((levelKey) => {
      const items = data[levelKey];
      if (!this._isObj(items)) return;
      Object.keys(items).forEach((id) => {
        if (seen[id]) return;
        const e = items[id];
        if (!this._isObj(e)) return;
        const correct = this._nonNegInt(e.correct);
        const wrong = this._nonNegInt(e.wrong);
        const total = correct + wrong;
        if (!total) return;
        if (correct >= m.minCorrect && correct / total >= m.minAccuracy && this._nonNegInt(e.streak) >= m.minStreak) {
          seen[id] = true;
          n++;
        }
      });
    });
    return n;
  },

  autoTier(storage, profile) {
    const n = this.masteredCount(storage, profile);
    if (n >= this.AUTO_THRESHOLDS.S3) return 'S3';
    if (n >= this.AUTO_THRESHOLDS.S2) return 'S2';
    return 'S1';
  },

  // ---- 定级小测结果 / 首次引导 ----

  placementRecord(storage, profile) {
    const p = profile || this.profile(storage);
    const raw = this._readJson(this.placementKey(p), storage);
    if (!this._isObj(raw)) return null;
    const tier = this._validTier(raw.tier);
    if (!tier || typeof raw.stationId !== 'string' || !raw.stationId) return null;
    const correct = typeof raw.correct === 'number' && isFinite(raw.correct) ? Math.max(0, Math.floor(raw.correct)) : null;
    const at = typeof raw.at === 'number' && isFinite(raw.at) && raw.at > 0 ? raw.at : 0;
    return { tier: tier, stationId: raw.stationId, correct: correct, at: at };
  },

  // 记录定级结果（结果页展示即记录）；返回写入的记录
  savePlacement(opts) {
    const o = opts || {};
    const storage = this._storage(o.storage);
    const profile = o.profile || this.profile(storage);
    const tier = this._validTier(o.tier) || this.DEFAULT_TIER;
    const stationId = typeof o.stationId === 'string' && o.stationId ? o.stationId : this.STATION_FOR_TIER[tier];
    const correct = typeof o.correct === 'number' && isFinite(o.correct) ? Math.max(0, Math.floor(o.correct)) : null;
    const at = typeof o.now === 'number' && isFinite(o.now) && o.now > 0 ? o.now : Date.now();
    const record = { tier: tier, stationId: stationId, correct: correct, at: at };
    this._setRaw(this.placementKey(profile), JSON.stringify(record), storage);
    this._removeRaw(this.placementSkipKey(profile), storage);
    this._notify(this.resolve({ storage: storage, profile: profile }));
    return record;
  },

  placementSkipped(storage, profile) {
    const p = profile || this.profile(storage);
    return this._getRaw(this.placementSkipKey(p), storage) === '1';
  },

  skipPlacement(storage, profile) {
    const p = profile || this.profile(storage);
    return this._setRaw(this.placementSkipKey(p), '1', storage);
  },

  // 首次进入引导：没定级、没跳过、也还没掌握词
  needsPlacement(storage, profile) {
    const p = profile || this.profile(storage);
    if (this.placementRecord(storage, p)) return false;
    if (this.placementSkipped(storage, p)) return false;
    return this.masteredCount(storage, p) === 0;
  },

  // ---- 有效档：监护人覆盖 > max(自动档, 定级起点档) ----

  overrideTier(storage, profile) {
    const p = profile || this.profile(storage);
    return this._validTier(this._getRaw(this.tierKey(p), storage));
  },

  // 解析当前有效档；忽略旧 ?s= 深链（不再写回）
  resolve(opts) {
    const o = opts || {};
    const storage = this._storage(o.storage);
    const profile = o.profile || this.profile(storage);
    const override = this.overrideTier(storage, profile);
    let tier = override;
    if (!tier) {
      const auto = this.autoTier(storage, profile);
      const pl = this.placementRecord(storage, profile);
      const start = pl ? pl.tier : this.DEFAULT_TIER;
      tier = this.TIERS.indexOf(auto) >= this.TIERS.indexOf(start) ? auto : start;
    }
    this._tier = tier;
    return tier;
  },

  current() {
    if (this._tier) return this._tier;
    return this.resolve({});
  },

  // 监护人覆盖（本机）：写 freegame-tier-<档案> 并通知
  set(tier) {
    const t = this._validTier(typeof tier === 'string' ? tier.trim() : '');
    if (!t) return false;
    const storage = this._storage();
    const profile = this.profile(storage);
    this._setRaw(this.tierKey(profile), t, storage);
    this._tier = t;
    this._notify(t);
    return true;
  },

  // 简单一点 / 难一点：把当前有效档降 / 升一档（夹在 S1–S3），写入覆盖
  adjust(dir) {
    const d = dir === 'easier' ? -1 : (dir === 'harder' ? 1 : 0);
    if (!d) return { tier: this.current(), changed: false };
    const cur = this.current();
    const idx = this.TIERS.indexOf(cur);
    const next = idx + d;
    if (next < 0 || next >= this.TIERS.length) return { tier: cur, changed: false };
    this.set(this.TIERS[next]);
    return { tier: this.TIERS[next], changed: true };
  },

  onChange(fn) {
    if (typeof fn !== 'function') return;
    this._listeners.push(fn);
  },

  _notify(tier) {
    this._listeners.slice().forEach((fn) => {
      try { fn(tier); } catch (e) {}
    });
  },

  // 某游戏某档的本局旋钮（深拷贝：调用方改返回值不污染预设）
  preset(gameId, tier) {
    const all = this._PRESETS[gameId];
    if (!all) return null;
    const t = this.TIERS.indexOf(tier) >= 0 ? tier : this.current();
    const base = all[t] || all.S1;
    return Object.assign({ tier: t, gameId: gameId }, JSON.parse(JSON.stringify(base)));
  },

  // 一局结束钩子：不再点亮档位/不弹解锁卡；保留给 Daily / rec-banner 的包装
  finishRound() {
    return { flash: '' };
  },
};
