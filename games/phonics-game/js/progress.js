// progress.js — 词条级进度：按「本机档案 × 词条 id」记完成次数与最近时间
// 只记本游戏能产生的事实：不写 correct/wrong/streak，不算掌握度。
// 存储访问收在这里，以后换共享存储层或云端同步时只换这一层（适配层）。
// 非词条数据（音素/词族）如需记录另存本游戏独立键，不混进词条记录。
function createPhonicsProgress(opts) {
  const o = opts || {};
  const cfg = (typeof CONFIG !== 'undefined' && CONFIG.storage) ? CONFIG.storage : {};
  const storage = o.storage !== undefined
    ? o.storage
    : (typeof localStorage !== 'undefined' ? localStorage : null);
  const now = o.now || function () { return Date.now(); };
  const prefix = o.prefix || cfg.prefix || 'phonics-learning-data-';
  const defaultProfile = o.defaultProfile || cfg.defaultProfile || 'default';
  const siteProfileKey = o.siteProfileKey || cfg.siteProfileKey || 'balloon-current-profile';

  function readProfile() {
    try {
      if (storage) {
        const name = storage.getItem(siteProfileKey);
        if (name) return name;
      }
    } catch (e) {}
    return defaultProfile;
  }

  function keyFor(profile) {
    return prefix + (profile || defaultProfile);
  }

  function load(profile) {
    try {
      if (!storage) return {};
      const raw = storage.getItem(keyFor(profile));
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function record(wordId, profile) {
    const p = profile || readProfile();
    const data = load(p);
    const cur = data[wordId] || { count: 0, lastPracticedAt: 0 };
    const next = { count: (cur.count || 0) + 1, lastPracticedAt: now() };
    data[wordId] = next;
    try {
      if (storage) storage.setItem(keyFor(p), JSON.stringify(data));
    } catch (e) {}
    return next;
  }

  function list(profile) {
    const p = profile || readProfile();
    const data = load(p);
    return Object.keys(data).map(function (wordId) {
      const item = data[wordId] || {};
      return { wordId: wordId, count: item.count || 0, lastPracticedAt: item.lastPracticedAt || 0 };
    }).sort(function (a, b) { return b.lastPracticedAt - a.lastPracticedAt; });
  }

  return { readProfile: readProfile, keyFor: keyFor, load: load, record: record, list: list };
}

const PhonicsProgress = createPhonicsProgress();
