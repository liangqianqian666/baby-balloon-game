// spaced-rep.js — 艾宾浩斯间隔重复模块

// 分组调整迁移表：改词库分组（合并/拆分专题）必须同步这里，tests/spaced-rep.test.js 校验与 LEVELS 一致
const LEGACY_LEVEL_KEYS = { daily: 'home', furniture: 'home', weatherdays: 'weather' };
const LEGACY_MOVED_ITEMS = {
  body2: ['knee', 'back', 'eyebrow', 'nail', 'thigh', 'calf', 'palm', 'back of hand', 'wrist', 'elbow', 'ankle', 'cheek', 'chin', 'forehead'],
  community2: ['astronaut', 'artist', 'singer', 'scientist', 'construction worker', 'mechanic', 'dancer', 'hairdresser', 'librarian', 'magician', 'actor', 'engineer', 'athlete'],
  insects: ['butterfly', 'bee', 'ladybug', 'snail'],
};
// 词条 id 改名迁移表：词库拆分重名 orange 后，颜色 orange 改为 orange_color
const LEGACY_RENAMED_ITEMS = { colors: { orange: 'orange_color' } };

const SpacedRep = {
  _data: {},  // { [levelKey]: { [itemId]: { correct, wrong, lastSeen, streak } } }

  _storageKey() {
    return 'balloon-learning-data-' + (CONFIG.currentProfile || 'default');
  },

  init() {
    this._data = {};
    try {
      const saved = localStorage.getItem(this._storageKey());
      if (saved) this._data = JSON.parse(saved);
    } catch (e) {}
    this._migrateMergedLevels();
  },

  // 分组调整后的旧进度迁移：整组合并 + 拆分组 item 移动，避免孤儿数据
  _migrateMergedLevels() {
    let changed = false;
    Object.keys(LEGACY_LEVEL_KEYS).forEach(oldKey => {
      const oldData = this._data[oldKey];
      if (!oldData) return;
      const target = this._data[LEGACY_LEVEL_KEYS[oldKey]] || (this._data[LEGACY_LEVEL_KEYS[oldKey]] = {});
      Object.keys(oldData).forEach(id => {
        const o = oldData[id];
        const t = target[id];
        if (!t) { target[id] = o; return; }
        t.correct += o.correct || 0;
        t.wrong += o.wrong || 0;
        t.streak = Math.max(t.streak || 0, o.streak || 0);
        t.lastSeen = Math.max(t.lastSeen || 0, o.lastSeen || 0);
      });
      delete this._data[oldKey];
      changed = true;
    });
    Object.keys(LEGACY_MOVED_ITEMS).forEach(newKey => {
      LEGACY_MOVED_ITEMS[newKey].forEach(id => {
        Object.keys(this._data).forEach(oldKey => {
          if (oldKey === newKey || !this._data[oldKey]) return;
          const entry = this._data[oldKey][id];
          if (!entry) return;
          const target = this._data[newKey] || (this._data[newKey] = {});
          if (!target[id]) target[id] = entry;
          delete this._data[oldKey][id];
          changed = true;
        });
      });
    });
    Object.keys(LEGACY_RENAMED_ITEMS).forEach(levelKey => {
      const levelData = this._data[levelKey];
      if (!levelData) return;
      Object.keys(LEGACY_RENAMED_ITEMS[levelKey]).forEach(oldId => {
        const entry = levelData[oldId];
        if (!entry) return;
        const newId = LEGACY_RENAMED_ITEMS[levelKey][oldId];
        const t = levelData[newId];
        if (!t) {
          levelData[newId] = entry;
        } else {
          t.correct += entry.correct || 0;
          t.wrong += entry.wrong || 0;
          t.streak = Math.max(t.streak || 0, entry.streak || 0);
          t.lastSeen = Math.max(t.lastSeen || 0, entry.lastSeen || 0);
        }
        delete levelData[oldId];
        changed = true;
      });
    });
    if (changed) this._save();
  },

  // 记录一次学习结果
  record(levelKey, itemId, correct) {
    if (!this._data[levelKey]) this._data[levelKey] = {};
    if (!this._data[levelKey][itemId]) {
      this._data[levelKey][itemId] = { correct: 0, wrong: 0, lastSeen: 0, streak: 0 };
    }
    const entry = this._data[levelKey][itemId];
    if (correct) {
      entry.correct++;
      entry.streak++;
    } else {
      entry.wrong++;
      entry.streak = 0;
    }
    entry.lastSeen = Date.now();
    this._save();
  },

  _save() {
    try {
      localStorage.setItem(this._storageKey(), JSON.stringify(this._data));
    } catch (e) {}
  },

  // ===== 掌握度判断 =====

  getItemStatus(levelKey, itemId) {
    const entry = this._getEntry(levelKey, itemId);
    if (!entry) return 'new';
    const total = entry.correct + entry.wrong;
    if (total === 0) return 'new';
    const accuracy = entry.correct / total;
    const t = CONFIG.thresholds;
    if (entry.correct >= t.mastered.minCorrect &&
        accuracy >= t.mastered.minAccuracy &&
        entry.streak >= t.mastered.minStreak) {
      return 'mastered';
    }
    if (entry.correct >= t.reviewing.minCorrect &&
        accuracy >= t.reviewing.minAccuracy) {
      return 'reviewing';
    }
    return 'learning';
  },

  // 判断是否需要复习（记忆已衰退）
  isDue(levelKey, itemId) {
    const entry = this._getEntry(levelKey, itemId);
    if (!entry) return false; // new items are not "due"
    const retention = this._getRetention(entry);
    return retention < 0.7; // 记忆保持率低于 70% 需要复习
  },

  // 获取关卡进度
  getLevelProgress(levelKey) {
    const level = LEVELS[levelKey];
    if (!level) return null;
    const items = resolveLevelItems(level);
    let mastered = 0, learning = 0, reviewing = 0, newCount = 0, reviewDue = 0;
    items.forEach(item => {
      const status = this.getItemStatus(levelKey, item.id);
      if (status === 'mastered') mastered++;
      else if (status === 'reviewing') reviewing++;
      else if (status === 'learning') learning++;
      else newCount++;
      if (this.isDue(levelKey, item.id)) reviewDue++;
    });
    return { total: items.length, mastered, learning, reviewing, new: newCount, reviewDue };
  },

  // 获取所有关卡进度
  getAllProgress() {
    const result = {};
    Object.keys(LEVELS).forEach(key => {
      result[key] = this.getLevelProgress(key);
    });
    return result;
  },

  // 获取需要复习的词列表（按遗忘概率排序）
  getDueItems(levelKey) {
    const level = LEVELS[levelKey];
    if (!level) return [];
    return resolveLevelItems(level)
      .filter(item => this.isDue(levelKey, item.id))
      .map(item => {
        const entry = this._getEntry(levelKey, item.id);
        return { ...item, retention: this._getRetention(entry), entry };
      })
      .sort((a, b) => a.retention - b.retention); // 最容易忘的排前面
  },

  // ===== 智能选择 =====

  // 选下一个关卡（可限定候选组）
  pickNextLevel(candidateKeys) {
    const keys = candidateKeys && candidateKeys.length ? candidateKeys : Object.keys(LEVELS);
    const now = Date.now();
    const f = CONFIG.forgetting;

    const weights = keys.map(key => {
      const levelData = this._data[key];
      if (!levelData || Object.keys(levelData).length === 0) return 4;

      const mastery = this._getLevelMastery(key);
      const lastSeen = Math.max(...Object.values(levelData).map(i => i.lastSeen || 0));
      const hoursSince = (now - lastSeen) / (1000 * 60 * 60);
      const stability = f.baseStability + mastery * f.masteryStabilityBonus;
      const retention = Math.exp(-hoursSince / stability);
      return Math.max(0.5, (1 - retention) * 3 + (1 - mastery) * 2);
    });

    return this._weightedRandom(keys, weights);
  },

  // 选一个 item（带生词/熟词配比）；levelOrKey 可为关 key 或关卡对象（今日推荐）
  pickWeightedItem(levelOrKey, excludeIds = [], options = {}) {
    const level = typeof levelOrKey === 'string' ? LEVELS[levelOrKey] : levelOrKey;
    const items = resolveLevelItems(level);
    const available = items.filter(item => !excludeIds.includes(item.id));
    if (available.length === 0) return items[Math.floor(Math.random() * items.length)];

    const newRatio = options.newRatio ?? CONFIG.newItemRatio;
    const reviewRatio = options.reviewRatio ?? CONFIG.reviewItemRatio;

    // 按状态分组
    const groups = { new: [], learning: [], reviewing: [], mastered: [] };
    available.forEach(item => {
      const status = this.getItemStatus(this._originKey(levelOrKey, item), item.id);
      groups[status].push(item);
    });

    // 合并 new + learning 为 "生词池"
    const newPool = [...groups.new, ...groups.learning];
    // 合并 reviewing + mastered 为 "复习池"（优先 due 的）
    const reviewPool = [...groups.reviewing, ...groups.mastered];

    // 按配比决定从哪个池子选
    const rand = Math.random();
    let pool;
    if (rand < newRatio && newPool.length > 0) {
      pool = newPool;
    } else if (rand < newRatio + reviewRatio && reviewPool.length > 0) {
      pool = reviewPool;
    } else {
      pool = available; // fallback: 全部
    }

    // 在选定的池子中按遗忘权重选
    const f = CONFIG.forgetting;
    const now = Date.now();
    const weights = pool.map(item => {
      const entry = this._getEntry(this._originKey(levelOrKey, item), item.id);
      if (!entry) return 4; // 全新词高权重
      const accuracy = entry.correct / (entry.correct + entry.wrong);
      const hoursSince = (now - entry.lastSeen) / (1000 * 60 * 60);
      const stability = f.baseStability + accuracy * f.accuracyStabilityBonus;
      const retention = Math.exp(-hoursSince / stability);
      return Math.max(0.3, (1 - retention) * 3 + 0.3);
    });

    return this._weightedRandom(pool, weights);
  },

  // 选 target：优先选生词/学习中的
  pickTarget(levelOrKey, balloonItems) {
    if (balloonItems.length === 0) return null;

    // 按状态分
    const newOrLearning = balloonItems.filter(item => {
      const s = this.getItemStatus(this._originKey(levelOrKey, item), item.id);
      return s === 'new' || s === 'learning';
    });

    // 70% 概率从生词中选 target
    if (newOrLearning.length > 0 && Math.random() < CONFIG.targetPreferNew) {
      return newOrLearning[Math.floor(Math.random() * newOrLearning.length)];
    }
    // 否则随机
    return balloonItems[Math.floor(Math.random() * balloonItems.length)];
  },

  // 今日推荐：跨组挑「到期/最近学过的复习词 + 1 个推荐组的新词」，拼成临时关卡（不写入 LEVELS）
  // 只用 wrongSay 为标准模板的组：预录语音按句切分，跨组拼接仍能命中 manifest，无需新增语音
  buildTodayLevel() {
    const cfg = CONFIG.today || { reviewMax: 8, newMax: 6 };
    const isVoiceSafe = (lv) => lv && typeof lv.wrongSay === 'function' &&
      lv.wrongSay({ en: 'x' }, { en: 'y' }) === "That's a x. Find the y!";
    const keys = Object.keys(LEVELS).filter(k => isVoiceSafe(LEVELS[k]));

    const due = [], recent = [];
    keys.forEach(k => {
      resolveLevelItems(LEVELS[k]).forEach(item => {
        const status = this.getItemStatus(k, item.id);
        if (status === 'new') return;
        const entry = this._getEntry(k, item.id);
        if (this.isDue(k, item.id)) {
          due.push({ k, item, retention: this._getRetention(entry) });
        } else if (status === 'learning' || status === 'reviewing') {
          recent.push({ k, item, lastSeen: entry.lastSeen || 0 });
        }
      });
    });
    due.sort((a, b) => a.retention - b.retention);   // 最忘的排前面
    recent.sort((a, b) => b.lastSeen - a.lastSeen);  // 最近学过的排前面
    const reviewPicked = due.concat(recent).slice(0, cfg.reviewMax);

    // 新词组：有 new 词的可用组里按关卡遗忘权重选 1 个（保持主题一致），组内取前 newMax 个
    const pickedIds = new Set(reviewPicked.map(x => x.k + ':' + x.item.id));
    const freshKeys = keys.filter(k => resolveLevelItems(LEVELS[k]).some(it =>
      this.getItemStatus(k, it.id) === 'new' && !pickedIds.has(k + ':' + it.id)));
    let fresh = [];
    if (freshKeys.length) {
      const k = this.pickNextLevel(freshKeys);
      fresh = resolveLevelItems(LEVELS[k])
        .filter(it => this.getItemStatus(k, it.id) === 'new' && !pickedIds.has(k + ':' + it.id))
        .slice(0, cfg.newMax)
        .map(item => ({ k, item }));
    }

    const picked = reviewPicked.concat(fresh);
    if (picked.length === 0) return null;
    return {
      key: '__today__',
      name: '今日推荐',
      icon: '🌟',
      reviewCount: reviewPicked.length,
      newCount: fresh.length,
      items: picked.map(x => ({ ...x.item, _levelKey: x.k })),
      prompt: (item) => `Find the ${item.en}!`,
      correctSay: (item) => item.en,
      wrongSay: (item, target) => `That's a ${item.en}. Find the ${target.en}!`,
    };
  },

  // ===== 内部辅助 =====

  // 今日推荐里的 item 带 _levelKey 指回原组；普通关卡回落到 levelKey / level.key
  _originKey(levelOrKey, item) {
    if (item._levelKey) return item._levelKey;
    return typeof levelOrKey === 'string' ? levelOrKey : levelOrKey.key;
  },

  _getEntry(levelKey, itemId) {
    return this._data[levelKey]?.[itemId] || null;
  },

  _getRetention(entry) {
    if (!entry || (entry.correct + entry.wrong) === 0) return 1;
    const f = CONFIG.forgetting;
    const accuracy = entry.correct / (entry.correct + entry.wrong);
    const hoursSince = (Date.now() - entry.lastSeen) / (1000 * 60 * 60);
    const stability = f.baseStability + accuracy * f.accuracyStabilityBonus;
    return Math.exp(-hoursSince / stability);
  },

  _getLevelMastery(levelKey) {
    const levelData = this._data[levelKey];
    if (!levelData) return 0;
    const items = Object.values(levelData);
    if (items.length === 0) return 0;
    const totalCorrect = items.reduce((sum, i) => sum + i.correct, 0);
    const totalAttempts = items.reduce((sum, i) => sum + i.correct + i.wrong, 0);
    if (totalAttempts === 0) return 0;
    return totalCorrect / totalAttempts;
  },

  _weightedRandom(items, weights) {
    const total = weights.reduce((sum, w) => sum + w, 0);
    let r = Math.random() * total;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  },
};
