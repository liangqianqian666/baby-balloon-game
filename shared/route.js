// route.js — 学习路线纯逻辑（无 DOM，可 Node vm 单测）：4 站定义、过站判定、当前站、今日一步
// 只读现有掌握度 / 各游戏进度键；不新增学习数据键，不改各游戏存储格式

const Route = {
  PROFILE_KEY: 'balloon-current-profile',
  DEFAULT_PROFILE: 'Luna',
  // 与气球游戏 CONFIG.thresholds.mastered 一致
  MASTERY: { minCorrect: 5, minAccuracy: 0.85, minStreak: 3 },
  // 句型拼图一局 6 句（games/sentence-game/js/config.js roundLength，契约测试绑定）
  SENTENCES_PER_ROUND: 6,

  // 游戏目录：自由挑选游戏页按站分组渲染（href 为仓库根相对路径）
  GAMES: {
    listen: {
      name: '听单 · 熏听模式', en: 'Listen Mode!',
      desc: '一键连续播放英语，不用看屏幕也能听',
      href: 'listen.html', icon: 'shared/icons/listen.svg', station: 'listen-words',
    },
    balloon: {
      name: '戳气球学单词', en: 'Pop the Balloon!',
      desc: '学单词 · 举手戳对应颜色的气球 · 摄像头 / 鼠标 / 手指都能玩',
      href: 'games/pop-balloon/index.html', icon: 'shared/icons/balloon.svg', station: 'listen-words',
    },
    shooter: {
      name: '泡泡枪打气球', en: 'Bubble Shooter!',
      desc: '点一下气球，泡泡炮发射慢飘大泡泡 · 手机 / 平板触屏玩',
      href: 'games/pop-balloon/index.html?shooter=1', icon: 'shared/icons/shooter.svg',
      station: 'listen-words', touchOnly: true,
    },
    action: {
      name: '动作舞台', en: 'Action Stage!',
      desc: '听口令 · 听动作短语，点出 CC 做的动作',
      href: 'games/action-stage/index.html', icon: 'shared/icons/action.svg', station: 'use-words',
    },
    sentence: {
      name: '句型拼图', en: 'Sentence Puzzle!',
      desc: '点词块填进句子空位 · 听整句',
      href: 'games/sentence-game/index.html', icon: 'shared/icons/sentence.svg', station: 'use-words',
    },
    market: {
      name: '迷你超市', en: 'Little Market!',
      desc: '听小动物点单，点选商品装进购物篮',
      href: 'games/market-game/index.html', icon: 'shared/icons/market.svg', station: 'use-words',
    },
    phonics: {
      name: '拼读滑滑梯', en: 'Phonics Slide!',
      desc: '学自然拼读 · 字母音 + CVC 拼读',
      href: 'games/phonics-game/index.html', icon: 'shared/icons/phonics.svg',
      station: 'phonics', available: false,
    },
    chat: {
      name: 'AI 对话', en: 'Say It!',
      desc: '和 AI 英语教练开口聊一聊 · 站 4 敢开口直通对话页',
      href: '/chat', icon: 'shared/icons/chat.svg',
      station: 'speak',
    },
  },

  // 学习路线 4 站：stepGame 是「开始今天这一步」候选（站 2 按缺口 + 时间推荐选）
  STATIONS: [
    {
      id: 'listen-words', order: 1, name: '听和认词', tagline: '先听懂，认得词',
      games: ['listen', 'balloon', 'shooter'],
      goal: { kind: 'mastered', target: 30 },
      stepGame: ['balloon', 'listen'],
    },
    {
      id: 'use-words', order: 2, name: '把词用起来', tagline: '听懂就用出来',
      games: ['action', 'sentence', 'market'],
      goal: { kind: 'use', phraseTarget: 12, sentenceTarget: 10 },
      stepGame: ['action', 'sentence'],
    },
    {
      id: 'phonics', order: 3, name: '会拼读', tagline: '会拼，就能自己读',
      games: ['phonics'],
      goal: { kind: 'phonics', target: 18 },
      stepGame: ['phonics'],
    },
    {
      id: 'speak', order: 4, name: '敢开口', tagline: '敢说，才会说',
      games: ['chat'],
      goal: { kind: 'chat', target: 5 },
      stepGame: ['chat'],
    },
  ],

  // ---- 存储（全部 try/catch：坏数据/隐私模式不崩） ----

  _storage(storage) {
    if (storage) return storage;
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
  },

  _get(key, storage) {
    const s = this._storage(storage);
    if (!s) return null;
    try { return s.getItem(key); } catch (e) { return null; }
  },

  _json(key, storage) {
    const raw = this._get(key, storage);
    if (typeof raw !== 'string' || !raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  },

  _isObj(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  },

  _nonNegInt(v) {
    return typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0;
  },

  balloonKey(p) { return 'balloon-learning-data-' + p; },
  actionKey(p) { return 'action-progress-' + p; },
  sentenceKey(p) { return 'sentence-progress-' + p; },
  // 拼读游戏（ticket 12）已定：phonics-learning-data-<profile> → { [词条 id]: { count, lastPracticedAt } }
  phonicsKey(p) { return 'phonics-learning-data-' + p; },
  // 对话分钟数约定键（ticket 09 云端口径接入时对齐）：数字字符串或 { minutes }
  chatKey(p) { return 'freegame-chat-minutes-' + p; },

  profile(storage) {
    const cur = this._get(this.PROFILE_KEY, storage);
    const name = typeof cur === 'string' ? cur.trim() : '';
    return name || this.DEFAULT_PROFILE;
  },

  // ---- 各来源计数（只读现有键） ----

  // 已掌握词条数：按气球掌握判定（与 Mascot / Report 同阈值），同词条 id 只算一次
  masteredCount(storage, profile) {
    const p = profile || this.profile(storage);
    const data = this._json(this.balloonKey(p), storage);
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

  // 练过的动作短语数（action-progress.phrases 里 count ≥ 1 的不同 id）
  phraseCount(storage, profile) {
    const p = profile || this.profile(storage);
    const data = this._json(this.actionKey(p), storage);
    if (!this._isObj(data) || !this._isObj(data.phrases)) return 0;
    let n = 0;
    Object.keys(data.phrases).forEach((id) => {
      const e = data.phrases[id];
      if (this._isObj(e) && this._nonNegInt(e.count) > 0) n++;
    });
    return n;
  },

  // 拼过的句子数：句型拼图只记局数，一局 6 句 →
  sentenceCount(storage, profile) {
    const p = profile || this.profile(storage);
    const data = this._json(this.sentenceKey(p), storage);
    if (!this._isObj(data)) return 0;
    return this._nonNegInt(data.rounds) * this.SENTENCES_PER_ROUND;
  },

  // 练过的拼读词数（phonics-learning-data 里 count ≥ 1 的不同词条）
  phonicsCount(storage, profile) {
    const p = profile || this.profile(storage);
    const data = this._json(this.phonicsKey(p), storage);
    if (!this._isObj(data)) return 0;
    let n = 0;
    Object.keys(data).forEach((id) => {
      const e = data[id];
      if (this._isObj(e) && this._nonNegInt(e.count) > 0) n++;
    });
    return n;
  },

  // 对话分钟数：支持纯数字字符串或 { minutes }
  chatMinutes(storage, profile) {
    const p = profile || this.profile(storage);
    const raw = this._get(this.chatKey(p), storage);
    if (raw === null || raw === undefined || raw === '') return 0;
    let data = raw;
    try { data = JSON.parse(raw); } catch (e) {}
    const v = this._isObj(data) ? data.minutes : data;
    const n = Number(v);
    return isFinite(n) && n > 0 ? Math.floor(n) : 0;
  },

  readCounts(storage, profile) {
    const p = profile || this.profile(storage);
    return {
      mastered: this.masteredCount(storage, p),
      phrases: this.phraseCount(storage, p),
      sentences: this.sentenceCount(storage, p),
      phonics: this.phonicsCount(storage, p),
      chatMinutes: this.chatMinutes(storage, p),
    };
  },

  // ---- 过站判定 / 当前站 ----

  stationProgress(station, counts) {
    const g = station.goal;
    const clamp = (v, t) => Math.min(v, t);
    if (g.kind === 'mastered') {
      const n = clamp(counts.mastered, g.target);
      return { done: counts.mastered >= g.target, text: '已掌握 ' + n + ' / ' + g.target + ' 词' };
    }
    if (g.kind === 'use') {
      const ph = clamp(counts.phrases, g.phraseTarget);
      const se = clamp(counts.sentences, g.sentenceTarget);
      return {
        done: counts.phrases >= g.phraseTarget && counts.sentences >= g.sentenceTarget,
        text: '口令 ' + ph + ' / ' + g.phraseTarget + ' 条 · 句子 ' + se + ' / ' + g.sentenceTarget + ' 句',
      };
    }
    if (g.kind === 'phonics') {
      const n = clamp(counts.phonics, g.target);
      return { done: counts.phonics >= g.target, text: '拼读 ' + n + ' / ' + g.target + ' 词' };
    }
    const min = clamp(counts.chatMinutes, g.target);
    return { done: counts.chatMinutes >= g.target, text: '聊满 ' + min + ' / ' + g.target + ' 分钟' };
  },

  progress(storage, profile) {
    const p = profile || this.profile(storage);
    const counts = this.readCounts(storage, p);
    const stations = this.STATIONS.map((s) => {
      const sp = this.stationProgress(s, counts);
      return {
        id: s.id, order: s.order, name: s.name, tagline: s.tagline, games: s.games.slice(),
        goal: s.goal, done: sp.done, text: sp.text,
      };
    });
    let cur = -1;
    for (let i = 0; i < stations.length; i++) {
      if (!stations[i].done) { cur = i; break; }
    }
    const allDone = cur < 0;
    if (allDone) cur = stations.length - 1;
    stations.forEach((st, i) => {
      st.current = !allDone && i === cur;
      st.status = st.done ? 'done' : (i === cur ? 'current' : 'upcoming');
      st.nextHint = st.done && i + 1 < stations.length ? '下一站已亮起：' + stations[i + 1].name : '';
    });
    return { profile: p, counts, stations, currentIndex: cur, currentId: stations[cur].id, allDone };
  },

  // ---- 按时间推荐 + 今日小任务（并入「开始今天这一步」） ----

  TIME_NOTES: {
    morning: '早上好，先玩一局醒醒脑',
    afternoon: '下午好，练一练刚学的',
    evening: '晚上好，睡前轻松玩一会儿',
  },
  // 按时间推荐的游戏（与旧 Daily.RECOMMEND 一致）；在当前站候选里就优先它
  TIME_GAMES: { morning: 'balloon', afternoon: 'sentence', evening: 'listen' },
  // 与 shared/daily.js TASKS / LABELS 保持一致
  DAILY_TASKS: ['play', 'other', 'listen'],
  DAILY_LABELS: { play: '玩 1 局', other: '今天玩过 2 个不同的游戏', listen: '听单听一听' },

  timeSlot(now) {
    let d = now;
    if (d === undefined || d === null) d = new Date();
    else if (typeof d === 'number' || typeof d === 'string') d = new Date(d);
    if (!d || typeof d.getHours !== 'function') d = new Date();
    const h = d.getHours();
    if (h >= 5 && h < 12) return 'morning';
    if (h >= 12 && h < 18) return 'afternoon';
    return 'evening';
  },

  // Daily.summary() 的结果 → 一行小字；没传就不显示
  dailyLine(summary) {
    if (!this._isObj(summary) || !this._isObj(summary.tasks)) return '';
    const parts = this.DAILY_TASKS.map((k) => (summary.tasks[k] ? '✓ ' : '○ ') + this.DAILY_LABELS[k]);
    let line = '今天的小任务：' + parts.join(' · ');
    if (summary.allDone) line += '（都完成啦）';
    if (typeof summary.streak === 'number' && summary.streak > 0) line += ' · 连续 ' + summary.streak + ' 天';
    return line;
  },

  // 今日一步：当前站 → 对应游戏；时间推荐在候选里优先；站 2 候选是没练够的；未上线站回自由挑选游戏
  todayStep(storage, profile, opts) {
    const o = opts || {};
    const p = profile || this.profile(storage);
    const st = this.progress(storage, p);
    const slot = this.timeSlot(o.now);
    const timeNote = this.TIME_NOTES[slot];
    const daily = this.dailyLine(o.daily);
    const base = { timeSlot: slot, timeNote, daily };

    if (st.allDone) {
      return Object.assign(base, {
        allDone: true, available: true, label: '自由挑选游戏 →', href: 'games.html',
        game: '', stationId: '',
        title: '4 站都过啦！',
        desc: timeNote + ' · 想玩哪个就玩哪个',
      });
    }

    const station = st.stations[st.currentIndex];
    const def = this.STATIONS[st.currentIndex];
    let candidates = def.stepGame.slice();
    if (station.goal.kind === 'use') {
      const g = station.goal;
      const open = [];
      if (st.counts.phrases < g.phraseTarget) open.push(def.stepGame[0]);
      if (st.counts.sentences < g.sentenceTarget) open.push(def.stepGame[1]);
      if (open.length) candidates = open;
    }
    const preferred = this.TIME_GAMES[slot];
    const gameId = candidates.indexOf(preferred) >= 0 ? preferred : candidates[0];
    const game = this.GAMES[gameId] || null;
    const available = !!(game && game.available !== false && game.href);
    if (!available) {
      return Object.assign(base, {
        allDone: false, available: false, label: '开始今天这一步', href: 'games.html',
        game: gameId, stationId: station.id,
        title: '站 ' + station.order + ' · ' + station.name,
        desc: station.name + '即将上线，先去自由挑选游戏玩一玩',
      });
    }
    return Object.assign(base, {
      allDone: false, available: true, label: '开始今天这一步', href: game.href,
      game: gameId, stationId: station.id,
      title: '站 ' + station.order + ' · ' + station.name + '：' + game.name,
      desc: timeNote + ' · ' + station.text,
    });
  },
};
