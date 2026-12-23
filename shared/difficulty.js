// difficulty.js — 全站统一档位 S1/S2/S3（核心逻辑无 DOM，可 Node vm 单测；DOM 挂件与样式在文件后半）
// 全站共用一套存储键与选择器：大厅 + 三个游戏首页；只手动切换，不自动升降（docs/adr/0001）

const Difficulty = {
  TIERS: ['S1', 'S2', 'S3'],
  GAMES: ['balloon', 'sentence', 'market', 'action'],
  GAME_NAMES: { balloon: '戳气球', sentence: '句型拼图', market: '迷你超市', action: '动作舞台' },
  DEFAULT_TIER: 'S1',
  DEFAULT_PROFILE: 'Luna',
  PROFILE_KEY: 'balloon-current-profile',
  ENTITLEMENT_KEY: 'freegame-entitlement',

  LEVELS: {
    S1: { id: 'S1', order: 1, name: '启蒙', age: '3–5 岁', lexile: 'BR', cefr: 'Pre-A1', coachLevels: 'L1–L2', paid: false },
    S2: { id: 'S2', order: 2, name: '基础', age: '5–7 岁', lexile: '0L–190L', cefr: 'Pre-Starters', coachLevels: 'L3', paid: false },
    S3: { id: 'S3', order: 3, name: '进阶', age: '7–10 岁', lexile: '200L–390L', cefr: 'Starters–Movers', coachLevels: 'L4–L5', paid: true },
  },

  // 各游戏开局旋钮（按局读取，不永久改写全局 CONFIG；docs/adr/0002）
  _PRESETS: {
    balloon: {
      S1: { balloonCount: 4, distractorMode: 'cross', hintLightFrames: 120, hintStrongFrames: 300, showCnHint: true, dwellFrames: 8, shooterTapHitFactor: 1.9, reflow: false },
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
  },

  // 每游戏每档「本档能玩什么」（大厅卡片一行说明；未列出的档 = 该档不展示此游戏）
  GAME_BANDS: {
    balloon: {
      S1: { caps: ['image', 'cross'], note: '4 气球 · 跨类干扰 · 中文提示' },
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

  _readJson(key, storage) {
    const raw = this._getRaw(key, storage);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  },

  tierKey(profile) { return 'freegame-tier-' + profile; },
  journeyKey(profile) { return 'freegame-journey-' + profile; },
  trialKey(profile) { return 'freegame-trial-' + profile; },

  profile(storage) {
    const cur = this._getRaw(this.PROFILE_KEY, storage);
    const name = typeof cur === 'string' ? cur.trim() : '';
    return name || this.DEFAULT_PROFILE;
  },

  // ---- 档位解析 ----

  // ?s=S2 → 'S2'；缺失/非法（如 S9）→ null
  parseTier(search) {
    if (!search) return null;
    let raw = null;
    if (typeof search === 'string') {
      const q = search.charAt(0) === '?' ? search.slice(1) : search;
      const parts = q.split('&');
      for (let i = 0; i < parts.length; i++) {
        const eq = parts[i].indexOf('=');
        if (eq < 0) continue;
        if (parts[i].slice(0, eq) !== 's') continue;
        raw = parts[i].slice(eq + 1);
        break;
      }
    } else if (typeof search.get === 'function') {
      raw = search.get('s');
    }
    if (raw === null || raw === undefined) return null;
    let val = String(raw);
    try { val = decodeURIComponent(val); } catch (e) {}
    const t = val.trim().toUpperCase();
    return this.TIERS.indexOf(t) >= 0 ? t : null;
  },

  // 优先级：合法 ?s=（写回当前档案）> 存储 > 默认 S1；结果记为当前档位
  resolve(opts) {
    const o = opts || {};
    const storage = this._storage(o.storage);
    const profile = o.profile || this.profile(storage);
    const search = o.search !== undefined ? o.search : (typeof location !== 'undefined' && location ? location.search : '');
    const fromSearch = this.parseTier(search);
    let tier = null;
    if (fromSearch) {
      tier = fromSearch;
      this._setRaw(this.tierKey(profile), tier, storage);
    } else {
      const stored = this._getRaw(this.tierKey(profile), storage);
      tier = this.TIERS.indexOf(stored) >= 0 ? stored : this.DEFAULT_TIER;
    }
    this._tier = tier;
    return tier;
  },

  current() {
    if (this._tier) return this._tier;
    return this.resolve({});
  },

  set(tier) {
    const t = typeof tier === 'string' ? tier.trim().toUpperCase() : '';
    if (this.TIERS.indexOf(t) < 0) return false;
    const storage = this._storage();
    const profile = this.profile(storage);
    this._setRaw(this.tierKey(profile), t, storage);
    this._tier = t;
    this._notify(t);
    return true;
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

  // 大厅卡片用：某游戏当前档的「本档能玩什么」说明（无则空串）
  tierNote(gameId, tier) {
    const all = this.GAME_BANDS[gameId];
    const t = all && all[this.TIERS.indexOf(tier) >= 0 ? tier : this.current()];
    return (t && t.note) || '';
  },

  // ---- 高阶档 / 试玩 / 闯关 ----

  _unlocked(tier, storage) {
    const L = this.LEVELS[tier];
    if (!L || !L.paid) return true;
    const ent = this._readJson(this.ENTITLEMENT_KEY, this._storage(storage));
    return !!(ent && ent[tier] && ent[tier].unlocked === true);
  },

  _readTrial(storage, profile) {
    const raw = this._readJson(this.trialKey(profile), storage);
    const out = {};
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      Object.keys(raw).forEach((k) => { if (raw[k] === true) out[k] = true; });
    }
    return out;
  },

  // 'free' | 'trial' | 'unlocked' | 'locked'
  access(gameId, tier) {
    const t = this.TIERS.indexOf(tier) >= 0 ? tier : this.current();
    const L = this.LEVELS[t];
    if (!L.paid) return 'free';
    const storage = this._storage();
    if (this._unlocked(t, storage)) return 'unlocked';
    const used = this._readTrial(storage, this.profile(storage));
    return used[gameId] ? 'locked' : 'trial';
  },

  useTrial(gameId) {
    const storage = this._storage();
    const profile = this.profile(storage);
    const used = this._readTrial(storage, profile);
    used[gameId] = true;
    this._setRaw(this.trialKey(profile), JSON.stringify(used), storage);
    return true;
  },

  // v1 由解锁卡/演示调用写本机状态；以后改由 ccmama-cloud 授权下发（只换判断来源）
  unlock(tier) {
    const t = typeof tier === 'string' ? tier.trim().toUpperCase() : '';
    if (this.TIERS.indexOf(t) < 0) return false;
    const storage = this._storage();
    let ent = this._readJson(this.ENTITLEMENT_KEY, storage);
    if (!ent || typeof ent !== 'object' || Array.isArray(ent)) ent = {};
    ent[t] = { unlocked: true };
    this._setRaw(this.ENTITLEMENT_KEY, JSON.stringify(ent), storage);
    this._notify(this.current());
    return true;
  },

  // 解锁卡 CTA：utm_campaign=s3_unlock&s=S3（本地预览走 ?promo_preview=）
  unlockUrl() {
    let base = '';
    if (typeof CCmamaPromo !== 'undefined' && CCmamaPromo) {
      if (CCmamaPromo.PROMO_URL) base = CCmamaPromo.PROMO_URL;
      else if (typeof CCmamaPromo._baseUrl === 'function') base = CCmamaPromo._baseUrl();
    }
    if (!base && typeof location !== 'undefined' && location) {
      if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname || '')) {
        const search = location.search || '';
        const m = search.match(/[?&]promo_preview=([^&]*)/);
        if (m) { try { base = decodeURIComponent(m[1]); } catch (e) { base = m[1]; } }
      }
    }
    if (!base) return '';
    const href = (typeof location !== 'undefined' && location && location.href) ? location.href : 'https://example.com/';
    const url = new URL(base, href);
    url.searchParams.set('utm_source', 'free_games');
    url.searchParams.set('utm_medium', 'promo');
    url.searchParams.set('utm_campaign', 's3_unlock');
    url.searchParams.set('s', 'S3');
    return url.toString();
  },

  _readJourney(storage, profile) {
    const raw = this._readJson(this.journeyKey(profile), storage);
    const out = {};
    this.TIERS.forEach((t) => {
      out[t] = {};
      this.GAMES.forEach((g) => { out[t][g] = false; });
    });
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      this.TIERS.forEach((t) => {
        const src = raw[t];
        if (!src || typeof src !== 'object' || Array.isArray(src)) return;
        Object.keys(src).forEach((g) => { out[t][g] = src[g] === true; });
      });
    }
    return out;
  },

  journey() {
    const storage = this._storage();
    return this._readJourney(storage, this.profile(storage));
  },

  // 完成一局点亮当前档；高阶档未开通（试玩）不点亮；幂等
  markDone(gameId) {
    const storage = this._storage();
    const profile = this.profile(storage);
    const tier = this.current();
    const L = this.LEVELS[tier];
    if (L.paid && !this._unlocked(tier, storage)) return { changed: false, tierComplete: false };
    const j = this._readJourney(storage, profile);
    const changed = j[tier][gameId] !== true;
    j[tier][gameId] = true;
    if (changed) this._setRaw(this.journeyKey(profile), JSON.stringify(j), storage);
    const tierComplete = this.TIERS.every((t) => j[t][gameId] === true);
    return { changed: changed, tierComplete: tierComplete };
  },

  // 一局结束结算：试玩 → useTrial（不点亮）并标记 trial；免费/已开通 → markDone 点亮并给出提示文案
  finishRound(gameId) {
    const tier = this.current();
    const acc = this.access(gameId, tier);
    if (acc === 'trial') {
      this.useTrial(gameId);
      return { trial: true, changed: false, tierComplete: false, flash: '' };
    }
    if (acc === 'free' || acc === 'unlocked') {
      const res = this.markDone(gameId);
      const lv = this.LEVELS[tier];
      const name = this.GAME_NAMES[gameId] || gameId;
      const flash = res.tierComplete
        ? `完成一局！${name}的三档闯关全部点亮啦`
        : `完成一局！${tier} ${lv.name} 这一档已经点亮`;
      return { trial: false, changed: res.changed, tierComplete: res.tierComplete, flash: flash };
    }
    return { trial: false, changed: false, tierComplete: false, flash: '' };
  },

  // 游戏首页开始按钮文案（三游戏共用）
  startLabel(access) {
    if (access === 'locked') return '试玩已用完 · 去解锁';
    if (access === 'trial') return '试玩这一档 →';
    return '开始玩 →';
  },

  // ---- DOM 挂件（大厅选择器 / 游戏首页档位条 / 解锁卡） ----

  _injectStyle() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById('difficulty-style')) return;
    const style = document.createElement('style');
    style.id = 'difficulty-style';
    style.textContent = `
      .tier-picker { margin-bottom: 14px; color: #fff; }
      .tier-picker-bar { display: flex; align-items: center; gap: 8px; width: 100%;
        background: rgba(255,255,255,.10); border: 1.5px solid rgba(255,255,255,.30);
        border-radius: 999px; padding: 6px 6px 6px 14px; cursor: pointer; font-family: inherit;
        color: #fff; text-align: left; }
      .tier-picker-label { font-size: 11.5px; font-weight: 800; color: #a7c8f2; white-space: nowrap; }
      .tier-picker-cur { margin-left: auto; font-size: 12.5px; font-weight: 800; white-space: nowrap;
        overflow: hidden; text-overflow: ellipsis; }
      .tier-picker-cur small { font-weight: 700; color: #a7c8f2; font-size: 11px; }
      .tier-picker-arrow { width: 26px; height: 26px; flex: none; border-radius: 50%;
        background: var(--orange, #f5a65b); color: var(--navy, #133a73);
        display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 900; }
      .tier-panel { display: none; margin-top: 6px; background: rgba(255,255,255,.10);
        border: 1.5px solid rgba(255,255,255,.30); border-radius: 14px; padding: 6px; }
      .tier-panel.open { display: block; }
      .tier-picker-head { padding: 2px 8px 5px; font-size: 11px; color: #a7c8f2; }
      .tier-card { width: 100%; display: flex; align-items: baseline; gap: 8px; border: none; background: transparent;
        color: #fff; font-family: inherit; padding: 8px 10px; border-radius: 10px; cursor: pointer; text-align: left; }
      .tier-card b { font-size: 13px; font-weight: 800; min-width: 62px; }
      .tier-card small { font-size: 11px; color: #a7c8f2; font-weight: 600; }
      .tier-card .badge { margin-left: auto; font-size: 9.5px; font-weight: 800; border-radius: 999px;
        padding: 1px 7px; border: 1px solid var(--navy, #133a73); background: #dff3e6; color: #1f6b43; line-height: 1.4; }
      .tier-card .badge.paid { background: #fff3c9; color: var(--navy, #133a73); }
      .tier-card .badge.unlocked { background: var(--orange, #f5a65b); color: var(--navy, #133a73); }
      .tier-card.active { background: var(--orange, #f5a65b); color: var(--navy, #133a73); }
      .tier-card.active small { color: var(--navy, #133a73); }
      .tier-note { margin-top: 6px; font-size: 11px; color: #8da7cf; text-align: center; line-height: 1.45; }

      .tier-track { position: relative; border: 2.5px solid var(--navy, #133a73); border-radius: 18px;
        background:
          radial-gradient(circle, rgba(255,255,255,.85) 1.2px, transparent 1.8px) 16px 12px / 70px 52px,
          radial-gradient(circle, rgba(167,200,242,.8) 1px, transparent 1.6px) 40px 28px / 96px 64px,
          #0f2a52;
        padding: 8px 8px 7px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px;
        box-shadow: 0 4px 0 rgba(0,0,0,.22); overflow: hidden; margin-bottom: 14px; }
      .tier-track::before { content: ''; position: absolute; left: 16%; right: 16%; top: 21px;
        border-top: 3px dashed var(--orange, #f5a65b); opacity: .85; }
      .tier-track .stop { position: relative; z-index: 1; border: none; background: transparent; padding: 0;
        font-family: inherit; display: flex; flex-direction: column; align-items: center; gap: 1px; cursor: pointer; }
      .tier-track .stop-dot { width: 26px; height: 26px; border-radius: 50%; background: #1f3a6e; border: 2px solid #fff;
        color: #fff; font-size: 12px; font-weight: 800; display: flex; align-items: center; justify-content: center; }
      .tier-track .stop.done .stop-dot { background: #2f8f5b; }
      .tier-track .stop.active .stop-dot { background: var(--orange, #f5a65b); color: var(--navy, #133a73);
        outline: 3px solid var(--orange, #f5a65b); outline-offset: 2px; }
      .tier-track .stop.active.done .stop-dot { background: #2f8f5b; color: #fff; }
      .tier-track .stop.locked .stop-dot { background: #2a3f66; border-color: #7b8ba8; color: #aab7cc; }
      .tier-track .stop b { font-size: 11.5px; font-weight: 800; color: #fff; margin-top: 2px; }
      .tier-track .stop small { font-size: 9.5px; font-weight: 700; color: #a7c8f2; }
      .tier-track .stop.locked b, .tier-track .stop.locked small { color: #9aa9c3; }
      .tier-track .stop.active b { color: #fff3c9; }

      .tier-stats { font-size: 12px; color: #a7c8f2; text-align: center; margin: -6px 0 14px; line-height: 1.5; }
      .tier-desc { font-size: 12.5px; color: #4a5b7a; line-height: 1.6; text-align: center; margin: 0 0 10px; }
      .trial-badge-row { display: flex; justify-content: center; margin-bottom: 8px; }
      .trial-badge[hidden], .game-trial-badge[hidden], .diff-flash[hidden] { display: none !important; }
      .game-trial-badge { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 60; box-shadow: 0 2px 0 rgba(19,58,115,.2); }
      .start-card { width: 100%; display: flex; flex-direction: column; align-items: stretch; gap: 10px; margin-bottom: 12px; }
      .start-card .mode-btn { width: 100%; }
      .diff-flash { background: #dff3e6; border: 2px solid #2f8f5b; color: #1f6b43; border-radius: 14px;
        padding: 9px 12px; font-size: 13px; font-weight: 700; text-align: center; margin-bottom: 12px; }
      .trial-badge { display: inline-flex; align-items: center; font-size: 11.5px; font-weight: 800;
        background: #fff3c9; color: #133a73; border: 1.5px solid #133a73; border-radius: 999px; padding: 3px 10px; white-space: nowrap; }

      .difficulty-unlock-overlay { position: fixed; inset: 0; z-index: 9000; background: rgba(15,42,82,.72);
        display: flex; align-items: center; justify-content: center; padding: 18px; }
      .difficulty-unlock-card { position: relative; width: 100%; max-width: 420px; max-height: 90vh; overflow-y: auto;
        background: #fffdf8; border: 3px solid #133a73; border-radius: 22px; padding: 20px 18px 16px;
        box-shadow: 0 8px 0 rgba(0,0,0,.25); color: #133a73;
        font-family: ui-rounded, "SF Pro Rounded", "PingFang SC", system-ui, sans-serif; }
      .difficulty-unlock-card .unlock-tag { display: inline-block; font-size: 11px; font-weight: 800;
        background: #fff3c9; border: 1.5px solid #133a73; border-radius: 999px; padding: 3px 10px; }
      .difficulty-unlock-card h2 { font-size: 20px; margin: 8px 0 4px; }
      .difficulty-unlock-card .unlock-sub { font-size: 13px; color: #4a5b7a; line-height: 1.6; margin-bottom: 12px; }
      .difficulty-unlock-card .unlock-list { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
      .difficulty-unlock-card .unlock-list div { font-size: 13px; background: #f4f7fc; border-radius: 12px; padding: 9px 11px; line-height: 1.5; }
      .difficulty-unlock-card .unlock-actions { display: flex; flex-direction: column; gap: 8px; }
      .difficulty-unlock-card .diff-btn-primary { display: block; text-align: center; text-decoration: none;
        border: 2px solid #133a73; background: #f5a65b; color: #133a73; border-radius: 999px; padding: 11px;
        font-family: inherit; font-size: 14.5px; font-weight: 800; cursor: pointer; box-shadow: 0 3px 0 #e2873a; }
      .difficulty-unlock-card .diff-btn-ghost { border: 2px solid #133a73; background: #fff; color: #133a73;
        border-radius: 999px; padding: 10px; font-family: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer; }
      .difficulty-unlock-card .unlock-note { margin-top: 10px; font-size: 11.5px; color: #4a5b7a; text-align: center; line-height: 1.6; }
      .difficulty-unlock-card .unlock-close { position: absolute; top: 10px; right: 12px; border: none; background: transparent;
        font-size: 20px; line-height: 1; color: #4a5b7a; cursor: pointer; padding: 4px 6px; }`;
    document.head.appendChild(style);
  },

  // 大厅顶部档位选择器（方案 C 折叠胶囊：默认一行显示当前档，点开三选一）
  mountPicker(el) {
    if (!el || !el.ownerDocument) return;
    this._injectStyle();
    const doc = el.ownerDocument;
    const tier = this.current();
    const profile = this.profile();
    const L = this.LEVELS[tier];
    el.innerHTML = '';
    const wrap = doc.createElement('div');
    wrap.className = 'tier-picker';

    const bar = doc.createElement('button');
    bar.type = 'button';
    bar.className = 'tier-picker-bar';
    bar.setAttribute('aria-expanded', 'false');
    const label = doc.createElement('span');
    label.className = 'tier-picker-label';
    label.textContent = '当前档位 · ' + profile;
    const cur = doc.createElement('span');
    cur.className = 'tier-picker-cur';
    cur.appendChild(doc.createTextNode(tier + ' ' + L.name + ' · ' + L.age + ' '));
    const curStatus = doc.createElement('small');
    curStatus.textContent = '· ' + this._shortStatus(tier);
    cur.appendChild(curStatus);
    const arrow = doc.createElement('span');
    arrow.className = 'tier-picker-arrow';
    arrow.textContent = '▾';
    bar.appendChild(label);
    bar.appendChild(cur);
    bar.appendChild(arrow);
    wrap.appendChild(bar);

    const panel = doc.createElement('div');
    panel.className = 'tier-panel';
    const head = doc.createElement('div');
    head.className = 'tier-picker-head';
    head.textContent = '玩家：' + profile + ' · 随时可改';
    panel.appendChild(head);

    this.TIERS.forEach((k) => {
      const lv = this.LEVELS[k];
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'tier-card' + (k === tier ? ' active' : '');
      b.dataset.tier = k;
      const name = doc.createElement('b');
      name.textContent = k + ' ' + lv.name;
      const age = doc.createElement('small');
      age.textContent = lv.age;
      const badge = doc.createElement('span');
      if (lv.paid) {
        const open = this._unlocked(k);
        badge.className = 'badge ' + (open ? 'unlocked' : 'paid');
        badge.textContent = open ? '已开通' : '高阶 · 可试玩';
      } else {
        badge.className = 'badge';
        badge.textContent = '免费';
      }
      b.appendChild(name);
      b.appendChild(age);
      b.appendChild(badge);
      b.addEventListener('click', () => { this.set(k); });
      panel.appendChild(b);
    });
    wrap.appendChild(panel);

    const note = doc.createElement('div');
    note.className = 'tier-note';
    let status = '免费';
    if (L.paid) status = this._unlocked(tier) ? '已开通' : '高阶档 · 每个游戏可试玩 1 局';
    note.textContent = tier + ' ' + L.name + ' · ' + L.age + ' · 蓝思 ' + L.lexile + ' · 教练 ' + L.coachLevels + ' · ' + status;
    wrap.appendChild(note);

    bar.addEventListener('click', () => {
      const open = !panel.classList.contains('open');
      panel.classList.toggle('open', open);
      note.style.display = open ? 'none' : '';
      arrow.textContent = open ? '▴' : '▾';
      bar.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    el.appendChild(wrap);
  },

  _shortStatus(tier) {
    const L = this.LEVELS[tier];
    if (!L.paid) return '免费';
    if (this._unlocked(tier)) return '已开通';
    return this.access('balloon', tier) === 'locked' ? '试玩已用 · 去解锁' : '可试玩';
  },

  // 游戏首页顶部紧凑档位条（S1/S2/S3 三站 + 点亮/高阶状态；点站切档，试玩已用直接进解锁卡）
  mountTrack(el, gameId) {
    if (!el || !el.ownerDocument) return;
    this._injectStyle();
    const doc = el.ownerDocument;
    const tier = this.current();
    const j = this.journey();
    el.innerHTML = '';
    el.className = 'tier-track';
    this.TIERS.forEach((k) => {
      const lv = this.LEVELS[k];
      const acc = this.access(gameId, k);
      const locked = lv.paid && acc !== 'unlocked';
      const done = !locked && j[k][gameId] === true;
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'stop' + (k === tier ? ' active' : '') + (locked ? ' locked' : done ? ' done' : '');
      b.dataset.tier = k;
      b.title = k + ' ' + lv.name + ' · ' + lv.age;
      const dot = doc.createElement('span');
      dot.className = 'stop-dot';
      dot.textContent = done ? '✓' : k.slice(1);
      const name = doc.createElement('b');
      name.textContent = k + ' ' + lv.name;
      const small = doc.createElement('small');
      if (locked) small.textContent = acc === 'locked' ? '试玩已用 · 去解锁' : '高阶 · 可试玩';
      else small.textContent = done ? '已点亮' : '未点亮';
      b.appendChild(dot);
      b.appendChild(name);
      b.appendChild(small);
      b.addEventListener('click', () => {
        if (locked && acc === 'locked') {
          this.showUnlockCard({ gameId: gameId, reason: 'used' });
          return;
        }
        this.set(k);
      });
      el.appendChild(b);
    });
  },

  // 解锁卡（三游戏共用）：试玩结束 / 试玩已用 → 引流去 CCmama 英语教练开通
  showUnlockCard(opts) {
    if (typeof document === 'undefined') return null;
    const o = opts || {};
    this._injectStyle();
    this.closeUnlockCard();
    const reason = o.reason === 'used' ? 'used' : 'trial';
    const overlay = document.createElement('div');
    overlay.id = 'difficulty-unlock';
    overlay.className = 'difficulty-unlock-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    const card = document.createElement('div');
    card.className = 'difficulty-unlock-card';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'unlock-close';
    close.setAttribute('aria-label', '关闭');
    close.textContent = '×';
    close.addEventListener('click', () => {
      this.closeUnlockCard();
      if (typeof o.onClose === 'function') o.onClose();
    });
    card.appendChild(close);

    const tag = document.createElement('span');
    tag.className = 'unlock-tag';
    tag.textContent = 'S3 · 高阶内容';
    card.appendChild(tag);

    const h2 = document.createElement('h2');
    h2.textContent = '解锁 S3 高阶内容';
    card.appendChild(h2);

    const sub = document.createElement('p');
    sub.className = 'unlock-sub';
    sub.textContent = reason === 'trial'
      ? '刚才这局玩得不错！这是 S3 的试玩局，想继续玩 S3，需要先开通高阶内容。'
      : '这个游戏的 S3 试玩已经用完啦。开通后可以继续玩全部 S3 内容。';
    card.appendChild(sub);

    const list = document.createElement('div');
    list.className = 'unlock-list';
    [
      ['三个游戏的 S3 难度', '更长的词、更像的干扰、答错自动回流复习'],
      ['CCmama 英语教练', '让孩子跟 AI 教练开口聊刚学过的词'],
      ['孩子的 S3 闯关进度', '开通后点亮每个游戏的 S3 星球，一路玩到 Starters–Movers 水平'],
    ].forEach((pair) => {
      const item = document.createElement('div');
      const b = document.createElement('b');
      b.textContent = pair[0];
      item.appendChild(b);
      item.appendChild(document.createElement('br'));
      item.appendChild(document.createTextNode(pair[1]));
      list.appendChild(item);
    });
    card.appendChild(list);

    const actions = document.createElement('div');
    actions.className = 'unlock-actions';
    const url = this.unlockUrl();
    const cta = document.createElement(url ? 'a' : 'button');
    cta.id = 'unlock-cta';
    cta.className = 'diff-btn-primary';
    if (url) {
      cta.href = url;
      cta.target = '_blank';
      cta.rel = 'noopener';
    } else {
      cta.type = 'button';
    }
    cta.textContent = '去 CCmama 英语教练开通';
    cta.addEventListener('click', () => {
      this.unlock('S3'); // v1 本机演示：点开通即解锁；以后由 ccmama-cloud 授权下发
      this.closeUnlockCard();
      if (typeof o.onUnlocked === 'function') o.onUnlocked();
    });
    actions.appendChild(cta);

    const free = document.createElement('button');
    free.type = 'button';
    free.id = 'unlock-free';
    free.className = 'diff-btn-ghost';
    free.textContent = '先玩免费的 S1 / S2';
    free.addEventListener('click', () => {
      this.set('S1');
      this.closeUnlockCard();
      if (typeof o.onFree === 'function') o.onFree();
    });
    actions.appendChild(free);
    card.appendChild(actions);

    const note = document.createElement('p');
    note.className = 'unlock-note';
    note.textContent = '免费站不注册、不付款；开通在 CCmama 完成。演示：点「去 CCmama 英语教练开通」会在本机模拟开通。';
    card.appendChild(note);

    overlay.appendChild(card);
    document.body.appendChild(overlay);
    return overlay;
  },

  closeUnlockCard() {
    if (typeof document === 'undefined') return;
    const ex = document.getElementById('difficulty-unlock');
    if (ex && ex.parentNode) ex.parentNode.removeChild(ex);
  },
};
