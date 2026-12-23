// progress.js — 本机档案（与气球游戏共用 key）+ 轻进度（sentence-progress-<档案>）
// 只记局数与词条听过/用过次数；不存掌握度/对错；staging 前缀隔离由 config.js 统一处理

const Progress = {
  PROFILES_KEY: 'balloon-profiles',
  CURRENT_KEY: 'balloon-current-profile',
  PREFIX: 'sentence-progress-',
  DEFAULT_PROFILE: 'Luna',

  _get(storage, key) {
    try { return storage.getItem(key); } catch (e) { return null; }
  },

  _set(storage, key, value) {
    try { storage.setItem(key, value); return true; } catch (e) { return false; }
  },

  getProfiles(storage) {
    const raw = this._get(storage, this.PROFILES_KEY);
    let list = null;
    try { list = raw ? JSON.parse(raw) : null; } catch (e) { list = null; }
    if (!Array.isArray(list)) return [this.DEFAULT_PROFILE];
    const names = [];
    list.forEach((name) => {
      if (typeof name === 'string' && name.trim() && names.indexOf(name) < 0) names.push(name);
    });
    return names.length ? names : [this.DEFAULT_PROFILE];
  },

  saveProfiles(storage, profiles) {
    return this._set(storage, this.PROFILES_KEY, JSON.stringify(profiles));
  },

  currentProfile(storage) {
    const profiles = this.getProfiles(storage);
    const cur = this._get(storage, this.CURRENT_KEY);
    return cur && profiles.indexOf(cur) >= 0 ? cur : profiles[0];
  },

  setCurrentProfile(storage, name) {
    const profiles = this.getProfiles(storage);
    if (profiles.indexOf(name) < 0) return false;
    return this._set(storage, this.CURRENT_KEY, name);
  },

  // 新增本机档案：去空白；空名或重名返回 false
  addProfile(storage, name) {
    const trimmed = String(name || '').trim();
    if (!trimmed) return false;
    const profiles = this.getProfiles(storage);
    if (profiles.indexOf(trimmed) >= 0) return false;
    profiles.push(trimmed);
    return this.saveProfiles(storage, profiles);
  },

  progressKey(name) {
    return this.PREFIX + name;
  },

  getProgress(storage, name) {
    const raw = this._get(storage, this.progressKey(name));
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (e) { data = null; }
    const fresh = { rounds: 0, words: {} };
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fresh;
    const rounds = typeof data.rounds === 'number' && data.rounds > 0 ? data.rounds : 0;
    const words = {};
    if (data.words && typeof data.words === 'object' && !Array.isArray(data.words)) {
      Object.keys(data.words).forEach((id) => {
        const w = data.words[id];
        if (!w || typeof w !== 'object') return;
        const heard = typeof w.heard === 'number' && w.heard > 0 ? w.heard : 0;
        const used = typeof w.used === 'number' && w.used > 0 ? w.used : 0;
        if (heard || used) words[id] = { heard, used };
      });
    }
    return { rounds, words };
  },

  // 一局结束记一笔：局数 +1，按词条累计听过/用过次数
  recordRound(storage, name, round) {
    const data = this.getProgress(storage, name);
    data.rounds += 1;
    const add = (list, field) => {
      (Array.isArray(list) ? list : []).forEach((id) => {
        if (typeof id !== 'string' || !id) return;
        if (!data.words[id]) data.words[id] = { heard: 0, used: 0 };
        data.words[id][field] += 1;
      });
    };
    const r = round || {};
    add(r.heard, 'heard');
    add(r.used, 'used');
    this._set(storage, this.progressKey(name), JSON.stringify(data));
    return data;
  },
};
