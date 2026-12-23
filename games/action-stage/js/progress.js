// progress.js — 本机档案（与气球游戏共用 key）+ 短语级记录（action-progress-<档案>）
// 只记「哪个动作短语练过几次、最近时间」；不存对错/掌握度；staging 前缀隔离由 config.js 统一处理

const Progress = {
  PROFILES_KEY: 'balloon-profiles',
  CURRENT_KEY: 'balloon-current-profile',
  PREFIX: 'action-progress-',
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
    const fresh = { rounds: 0, phrases: {} };
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fresh;
    const rounds = typeof data.rounds === 'number' && data.rounds > 0 ? data.rounds : 0;
    const phrases = {};
    if (data.phrases && typeof data.phrases === 'object' && !Array.isArray(data.phrases)) {
      Object.keys(data.phrases).forEach((id) => {
        const p = data.phrases[id];
        if (!p || typeof p !== 'object') return;
        const count = typeof p.count === 'number' && p.count > 0 ? p.count : 0;
        const last = typeof p.lastPracticedAt === 'number' && p.lastPracticedAt > 0 ? p.lastPracticedAt : 0;
        if (count) phrases[id] = { count: count, lastPracticedAt: last };
      });
    }
    return { rounds: rounds, phrases: phrases };
  },

  // 一局结束记一笔：局数 +1；本局点对的短语按 id 累加次数、刷新最近时间
  recordRound(storage, name, phraseIds, now) {
    const data = this.getProgress(storage, name);
    data.rounds += 1;
    const at = typeof now === 'number' && now > 0 ? now : Date.now();
    (Array.isArray(phraseIds) ? phraseIds : []).forEach((id) => {
      if (typeof id !== 'string' || !id || !PHRASES[id]) return;
      if (!data.phrases[id]) data.phrases[id] = { count: 0, lastPracticedAt: 0 };
      data.phrases[id].count += 1;
      data.phrases[id].lastPracticedAt = at;
    });
    this._set(storage, this.progressKey(name), JSON.stringify(data));
    return data;
  },
};
