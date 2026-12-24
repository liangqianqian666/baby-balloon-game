// report.js — 本周报告聚合核心（无 DOM，可 Node vm 单测）
// 只读现有本机数据（气球/句型/动作进度 + 通用档案/档位键）；不改各游戏存储格式

const GrowthReport = {
  PROFILE_KEY: 'balloon-current-profile',
  MARKET_KEY: 'market-last-result',
  DEFAULT_PROFILE: 'Luna',
  TIERS: ['S1', 'S2', 'S3'],
  GAMES: ['balloon', 'sentence', 'market', 'action'],
  GAME_NAMES: { balloon: '戳气球', sentence: '句型拼图', market: '迷你超市', action: '动作舞台' },
  TIER_NAMES: { S1: '启蒙', S2: '基础', S3: '进阶' },
  DEFAULT_THRESHOLDS: { mastered: { minCorrect: 5, minAccuracy: 0.85, minStreak: 3 } },

  _get(storage, key) {
    try { return storage && storage.getItem ? storage.getItem(key) : null; } catch (e) { return null; }
  },

  _set(storage, key, value) {
    try { if (storage && storage.setItem) { storage.setItem(key, value); return true; } } catch (e) {}
    return false;
  },

  _json(storage, key) {
    const raw = this._get(storage, key);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  },

  _num(v) {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  },

  balloonKey(profile) { return 'balloon-learning-data-' + profile; },
  sentenceKey(profile) { return 'sentence-progress-' + profile; },
  actionKey(profile) { return 'action-progress-' + profile; },
  analyticsKey(profile) { return 'balloon-analytics-' + profile; },
  journeyKey(profile) { return 'freegame-journey-' + profile; },
  tierKey(profile) { return 'freegame-tier-' + profile; },
  momentsKey(profile) { return 'freegame-moments-' + profile; },

  currentProfile(storage) {
    const cur = this._get(storage, this.PROFILE_KEY);
    const name = typeof cur === 'string' ? cur.trim() : '';
    return name || this.DEFAULT_PROFILE;
  },

  currentTier(storage, profile) {
    const p = profile || this.currentProfile(storage);
    const t = this._get(storage, this.tierKey(p));
    return this.TIERS.indexOf(t) >= 0 ? t : 'S1';
  },

  // 周一 00:00（本地时区）为本周起点
  weekStart(now) {
    const n = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
    const d = new Date(n);
    const day = (d.getDay() + 6) % 7;
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - day);
    return d.getTime();
  },

  isMastered(entry, thresholds) {
    if (!entry) return false;
    const t = thresholds || this.DEFAULT_THRESHOLDS;
    const m = (t && t.mastered) || this.DEFAULT_THRESHOLDS.mastered;
    return entry.correct >= m.minCorrect &&
      entry.accuracy >= m.minAccuracy &&
      entry.streak >= m.minStreak;
  },

  // 气球词条扁平化：带展示名/图；未命中词库回退 itemId 原文
  readBalloon(storage, profile, opts) {
    const words = (opts && opts.words) || {};
    const raw = this._json(storage, this.balloonKey(profile));
    const out = [];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).forEach((levelKey) => {
      const levelData = raw[levelKey];
      if (!levelData || typeof levelData !== 'object' || Array.isArray(levelData)) return;
      Object.keys(levelData).forEach((itemId) => {
        const e = levelData[itemId];
        if (!e || typeof e !== 'object') return;
        const correct = this._num(e.correct);
        const wrong = this._num(e.wrong);
        if (!correct && !wrong) return;
        const total = correct + wrong;
        const meta = words[itemId] || {};
        out.push({
          id: itemId,
          levelKey: levelKey,
          correct: correct,
          wrong: wrong,
          total: total,
          streak: this._num(e.streak),
          lastSeen: this._num(e.lastSeen),
          accuracy: total > 0 ? correct / total : 0,
          label: meta.label || itemId,
          en: meta.en || itemId,
          cn: meta.cn || itemId,
          display: meta.display || '',
          color: meta.color || '',
        });
      });
    });
    return out;
  },

  readJourney(storage, profile) {
    const raw = this._json(storage, this.journeyKey(profile));
    const grid = {};
    const lit = [];
    this.TIERS.forEach((t) => {
      grid[t] = {};
      const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw[t] : null;
      this.GAMES.forEach((g) => {
        const on = !!(src && typeof src === 'object' && src[g] === true);
        grid[t][g] = on;
        if (on) lit.push(t + ':' + g);
      });
    });
    return { grid: grid, lit: lit };
  },

  // 气球每局开始会记一条 level_start（带时间）；只数本周的
  balloonWeekRounds(storage, profile, weekStart) {
    const history = this._json(storage, this.analyticsKey(profile));
    if (!Array.isArray(history)) return 0;
    let count = 0;
    history.forEach((s) => {
      if (!s || !Array.isArray(s.events)) return;
      s.events.forEach((ev) => {
        if (ev && ev.event === 'level_start' && this._num(ev.time) >= weekStart) count++;
      });
    });
    return count;
  },

  collect(storage, profile, opts) {
    const o = opts || {};
    const now = typeof o.now === 'number' && Number.isFinite(o.now) ? o.now : Date.now();
    const ws = this.weekStart(now);
    const thresholds = o.thresholds || null;
    const items = this.readBalloon(storage, profile, o);
    items.forEach((it) => { it.mastered = this.isMastered(it, thresholds); });

    // 存储只有 lastSeen：本周见过的词近似作「本周新学」
    const weekItems = items.filter((it) => it.lastSeen >= ws);
    const newWords = weekItems.slice().sort((a, b) => b.lastSeen - a.lastSeen);
    const hardWords = weekItems.filter((it) => it.wrong > 0)
      .sort((a, b) => (b.wrong - a.wrong) || (a.accuracy - b.accuracy) || (b.lastSeen - a.lastSeen));
    const masteredWords = items.filter((it) => it.mastered)
      .sort((a, b) => (b.correct - a.correct) || (b.lastSeen - a.lastSeen));

    const sentence = this._json(storage, this.sentenceKey(profile)) || {};
    const action = this._json(storage, this.actionKey(profile)) || {};
    const sentenceRounds = this._num(sentence.rounds);
    const actionRounds = this._num(action.rounds);
    const balloonRounds = this.balloonWeekRounds(storage, profile, ws);
    const market = this._json(storage, this.MARKET_KEY);
    const marketRounds = market && this._num(market.finishedAt) >= ws ? 1 : 0;

    const journey = this.readJourney(storage, profile);
    const masteredIds = [];
    masteredWords.forEach((it) => {
      if (masteredIds.indexOf(it.id) < 0) masteredIds.push(it.id);
    });

    return {
      profile: profile,
      now: now,
      weekStart: ws,
      weekEnd: ws + 7 * 24 * 60 * 60 * 1000,
      rounds: {
        balloon: balloonRounds,
        sentence: sentenceRounds,
        action: actionRounds,
        market: marketRounds,
        total: balloonRounds + sentenceRounds + actionRounds + marketRounds,
      },
      newWords: newWords,
      hardWords: hardWords,
      masteredWords: masteredWords,
      counts: {
        newWords: newWords.length,
        hardWords: hardWords.length,
        mastered: masteredIds.length,
      },
      masteredIds: masteredIds,
      journey: journey.grid,
      journeyLit: journey.lit,
    };
  },

  // 首次只建基线快照；之后对比上次快照把新掌握词/新点亮档位追加进时间线（幂等去重）
  updateMoments(storage, profile, model, now) {
    const at = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
    const raw = this._json(storage, this.momentsKey(profile));
    const prev = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
    const moments = [];
    if (prev && Array.isArray(prev.moments)) {
      prev.moments.forEach((m) => {
        if (m && typeof m === 'object' && m.id) moments.push(m);
      });
    }
    const hasSnap = !!(prev && prev.snapshot && typeof prev.snapshot === 'object');
    const snap = { mastered: [], journey: [] };
    if (hasSnap) {
      if (Array.isArray(prev.snapshot.mastered)) snap.mastered = prev.snapshot.mastered.filter((x) => typeof x === 'string');
      if (Array.isArray(prev.snapshot.journey)) snap.journey = prev.snapshot.journey.filter((x) => typeof x === 'string');
    }
    const masteredIds = model && Array.isArray(model.masteredIds) ? model.masteredIds : [];
    const lit = model && Array.isArray(model.journeyLit) ? model.journeyLit : [];
    const added = [];
    const hasId = (id) => moments.some((m) => m.id === id);

    if (hasSnap) {
      masteredIds.forEach((wordId) => {
        if (snap.mastered.indexOf(wordId) >= 0) return;
        const id = 'word:' + wordId;
        if (hasId(id)) return;
        const m = { type: 'mastered', id: id, wordId: wordId, at: at };
        moments.push(m);
        added.push(m);
      });
      lit.forEach((key) => {
        if (snap.journey.indexOf(key) >= 0) return;
        const id = 'tier:' + key;
        if (hasId(id)) return;
        const parts = key.split(':');
        const m = { type: 'tier', id: id, tier: parts[0], game: parts[1], at: at };
        moments.push(m);
        added.push(m);
      });
    }

    const next = {
      snapshot: { mastered: masteredIds.slice(), journey: lit.slice() },
      moments: moments.slice(-100),
    };
    this._set(storage, this.momentsKey(profile), JSON.stringify(next));
    return { created: !hasSnap, added: added, moments: next.moments, snapshot: next.snapshot };
  },

  // 「今晚聊一句」：按本周最常错/最新词/已掌握词生成 2–3 句中英对照互动建议
  buildSuggestions(model, opts) {
    const o = opts || {};
    const scenes = ['吃饭时', '睡前', '散步时', '收拾玩具时', '洗澡时'];
    const hard = (model && model.hardWords) || [];
    const fresh = (model && model.newWords) || [];
    const mastered = (model && model.masteredWords) || [];
    const items = [];
    const used = (w) => items.some((x) => x.wordId === w.id);
    const scene = (i) => scenes[i % scenes.length];

    if (hard.length) {
      const w = hard[0];
      items.push({
        wordId: w.id,
        cn: scene(0) + '指着「' + w.cn + '」问：What\'s this? 看孩子能不能说出 ' + w.en + '。',
        en: 'What\'s this? It\'s ' + w.en + '.',
      });
    }
    const freshPick = fresh.filter((w) => !used(w))[0];
    if (freshPick && items.length < 3) {
      items.push({
        wordId: freshPick.id,
        cn: scene(1) + '拿出「' + freshPick.cn + '」说：Can you find the ' + freshPick.en + '? 请孩子指给你。',
        en: 'Can you find the ' + freshPick.en + '? Here it is!',
      });
    }
    const masteredPick = mastered.filter((w) => !used(w))[0];
    if (masteredPick && items.length < 3) {
      items.push({
        wordId: masteredPick.id,
        cn: scene(2) + '一起说一遍 ' + masteredPick.en + '（' + masteredPick.cn + '），再夸夸：You did it!',
        en: 'You did it! ' + masteredPick.en + ' — great job!',
      });
    }

    const fallback = [
      { wordId: '', cn: '吃饭时问孩子：What\'s this? 指着一碗饭说说 rice。', en: 'What\'s this? It\'s rice. Yummy!' },
      { wordId: '', cn: '散步时指着树说：Look! A tree! 邀请孩子跟读。', en: 'Look! A tree! Can you say tree?' },
      { wordId: '', cn: '睡前用英语说晚安：Good night! 再说一遍给孩子听。', en: 'Good night! Sweet dreams.' },
    ];
    let fi = 0;
    while (items.length < 2 && fi < fallback.length) {
      items.push(fallback[fi]);
      fi++;
    }
    if (!items.length) return fallback.slice(0, 3);
    return items.slice(0, 3);
  },

  // 今日玩了多少分钟：气球本机会话时长，按本地日历日裁剪（四舍五入到分钟，>0 至少 1 分钟）
  todayMinutes(storage, profile, now) {
    const n = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
    const d = new Date(n);
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const dayEnd = dayStart + 24 * 3600 * 1000;
    const history = this._json(storage, this.analyticsKey(profile));
    if (!Array.isArray(history)) return 0;
    let ms = 0;
    history.forEach((s) => {
      if (!s || typeof s !== 'object') return;
      const st = typeof s.startTime === 'number' ? s.startTime : 0;
      const dur = typeof s.duration === 'number' && s.duration > 0 ? s.duration : 0;
      if (!st || !dur) return;
      const from = Math.max(st, dayStart);
      const to = Math.min(st + dur, dayEnd);
      if (to > from) ms += to - from;
    });
    return ms > 0 ? Math.max(1, Math.round(ms / 60000)) : 0;
  },

  // 成长曲线：最近 days 天「累计掌握词数」（基线快照 + 时间线里新掌握的事件）
  growthSeries(storage, profile, opts) {
    const o = opts || {};
    const days = typeof o.days === 'number' && o.days > 0 ? Math.floor(o.days) : 14;
    const now = typeof o.now === 'number' && Number.isFinite(o.now) ? o.now : Date.now();
    const raw = this._json(storage, this.momentsKey(profile));
    const prev = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
    const baseIds = prev && prev.snapshot && Array.isArray(prev.snapshot.mastered) ? prev.snapshot.mastered : [];
    const masteredAt = [];
    if (prev && Array.isArray(prev.moments)) {
      prev.moments.forEach((m) => {
        if (m && m.type === 'mastered' && typeof m.at === 'number' && Number.isFinite(m.at)) masteredAt.push(m.at);
      });
    }
    masteredAt.sort((a, b) => a - b);
    const d = new Date(now);
    const todayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const series = [];
    for (let i = days - 1; i >= 0; i--) {
      const start = todayStart - i * 24 * 3600 * 1000;
      const end = start + 24 * 3600 * 1000;
      let count = baseIds.length;
      for (let j = 0; j < masteredAt.length; j++) {
        if (masteredAt[j] < end) count++;
      }
      const dd = new Date(start);
      const label = (dd.getMonth() + 1) + '-' + (dd.getDate() < 10 ? '0' : '') + dd.getDate();
      series.push({ start: start, label: label, count: count });
    }
    return series;
  },
};
