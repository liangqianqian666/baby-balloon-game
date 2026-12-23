// daily.js — 每日小任务 + 轻打卡 + 按时间推荐（核心逻辑无 DOM 可 Node vm 单测；DOM 挂件与样式在文件后半）
// 不逼打卡：断签只重置当前连续，最高纪录保留；当天进度跨天自动清空；按人存本机
const Daily = {
  KEY_PREFIX: 'freegame-daily-',
  TASKS: ['play', 'other', 'listen'],
  LABELS: {
    play: '玩 1 局',
    other: '今天玩过 2 个不同的游戏',
    listen: '听单听一听',
  },
  // 按时间推荐：5–12 早 / 12–18 午 / 18–5 晚（晚段跨午夜）
  RECOMMEND: {
    morning: { text: '早上好，先玩一局醒醒脑 →', href: 'games/pop-balloon/index.html' },
    afternoon: { text: '下午好，来拼一个句子吧 →', href: 'games/sentence-game/index.html' },
    evening: { text: '晚上好，听一会儿英语再睡 →', href: 'listen.html' },
  },
  _wrapped: false,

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

  questKey(profile) { return this.KEY_PREFIX + profile; },

  _profile(storage) {
    if (typeof Difficulty !== 'undefined' && Difficulty && typeof Difficulty.profile === 'function') {
      return Difficulty.profile(storage);
    }
    return 'default';
  },

  // ---- 日期（本机 YYYY-MM-DD） ----

  _toDate(now) {
    let d = now;
    if (d === undefined || d === null) return new Date();
    if (typeof d === 'number' || typeof d === 'string') d = new Date(d);
    if (!d || typeof d.getFullYear !== 'function') return new Date();
    return d;
  },

  dateKey(now) {
    const d = this._toDate(now);
    const m = ('0' + (d.getMonth() + 1)).slice(-2);
    const day = ('0' + d.getDate()).slice(-2);
    return d.getFullYear() + '-' + m + '-' + day;
  },

  _prevDate(dateStr) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
    if (!m) return '';
    return this.dateKey(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1));
  },

  // ---- 状态读写 ----

  _empty() {
    return { date: '', played: false, games: [], listen: false, streak: 0, best: 0, lastSuccess: '' };
  },

  read(opts) {
    const o = opts || {};
    const storage = this._storage(o.storage);
    const profile = o.profile || this._profile(storage);
    const raw = this._readJson(this.questKey(profile), storage);
    const st = this._empty();
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      if (typeof raw.date === 'string') st.date = raw.date;
      st.played = raw.played === true;
      if (Array.isArray(raw.games)) {
        raw.games.forEach((g) => {
          if (typeof g === 'string' && g && st.games.indexOf(g) < 0) st.games.push(g);
        });
      }
      st.listen = raw.listen === true;
      st.streak = typeof raw.streak === 'number' && raw.streak > 0 ? Math.floor(raw.streak) : 0;
      st.best = typeof raw.best === 'number' && raw.best > 0 ? Math.floor(raw.best) : 0;
      if (typeof raw.lastSuccess === 'string') st.lastSuccess = raw.lastSuccess;
    }
    if (st.best < st.streak) st.best = st.streak;
    const today = this.dateKey(o.now);
    // 跨天：保留连续/最高纪录，当天任务进度清零
    if (st.date !== today) {
      st.date = today;
      st.played = false;
      st.games = [];
      st.listen = false;
    }
    return st;
  },

  _write(st, opts) {
    const o = opts || {};
    const storage = this._storage(o.storage);
    const profile = o.profile || this._profile(storage);
    return this._setRaw(this.questKey(profile), JSON.stringify(st), storage);
  },

  tasks(st) {
    return {
      play: st.played === true || st.games.length >= 1,
      other: st.games.length >= 2,
      listen: st.listen === true,
    };
  },

  // 当前连续天数：最后一次打卡不是今天/昨天即视为断签归 0（最高纪录 best 不动）
  currentStreak(st, today) {
    if (!st.lastSuccess) return 0;
    if (st.lastSuccess === today || st.lastSuccess === this._prevDate(today)) return st.streak;
    return 0;
  },

  _summaryFrom(st, today) {
    const tasks = this.tasks(st);
    const doneCount = (tasks.play ? 1 : 0) + (tasks.other ? 1 : 0) + (tasks.listen ? 1 : 0);
    return {
      date: today,
      tasks: tasks,
      doneCount: doneCount,
      allDone: doneCount === this.TASKS.length,
      streak: this.currentStreak(st, today),
      best: st.best,
      checkedInToday: st.lastSuccess === today,
      games: st.games.slice(),
    };
  },

  summary(opts) {
    const o = opts || {};
    const st = this.read(o);
    return this._summaryFrom(st, this.dateKey(o.now));
  },

  // 记账：mark('play', gameId) / mark('listen')；全部完成 → 当天打卡成功（昨天也成功则连续 +1）
  mark(type, gameId, opts) {
    let o = opts && typeof opts === 'object' ? opts : null;
    const gid = typeof gameId === 'string' ? gameId : '';
    if (!o) o = type === 'listen' && gameId && typeof gameId === 'object' ? gameId : {};
    const storage = this._storage(o.storage);
    const profile = o.profile || this._profile(storage);
    const today = this.dateKey(o.now);
    const st = this.read({ storage: storage, profile: profile, now: o.now });
    if (type === 'play') {
      st.played = true;
      if (gid && st.games.indexOf(gid) < 0) st.games.push(gid);
    } else if (type === 'listen') {
      st.listen = true;
    } else {
      return this._summaryFrom(st, today);
    }
    const t = this.tasks(st);
    if (t.play && t.other && t.listen && st.lastSuccess !== today) {
      st.streak = st.lastSuccess && st.lastSuccess === this._prevDate(today) ? st.streak + 1 : 1;
      st.lastSuccess = today;
      if (st.streak > st.best) st.best = st.streak;
    }
    this._write(st, { storage: storage, profile: profile });
    return this._summaryFrom(st, today);
  },

  // ---- 按时间推荐 ----

  recommend(now) {
    const h = this._toDate(now).getHours();
    let key = 'evening';
    if (h >= 5 && h < 12) key = 'morning';
    else if (h >= 12 && h < 18) key = 'afternoon';
    const rec = this.RECOMMEND[key];
    return { key: key, text: rec.text, href: rec.href };
  },

  // ---- 包装 Difficulty.finishRound（先调原函数、原样返回；只包一次） ----

  _wrapFinishRound() {
    if (this._wrapped) return false;
    if (typeof Difficulty === 'undefined' || !Difficulty || typeof Difficulty.finishRound !== 'function') return false;
    if (Difficulty.finishRound.__dailyWrapped) {
      this._wrapped = true;
      return false;
    }
    const orig = Difficulty.finishRound;
    const self = this;
    const wrapped = function () {
      const res = orig.apply(this, arguments);
      try { self.mark('play', arguments[0]); } catch (e) {}
      return res;
    };
    wrapped.__dailyWrapped = true;
    Difficulty.finishRound = wrapped;
    this._wrapped = true;
    return true;
  },

  // ---- DOM 挂件（大厅小任务卡 + 按时间推荐卡） ----

  _injectStyle() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById('daily-style')) return;
    const style = document.createElement('style');
    style.id = 'daily-style';
    style.textContent = `
      .daily-quests { margin-bottom: 14px; background: rgba(255,255,255,.10);
        border: 1.5px solid rgba(255,255,255,.30); border-radius: 16px; padding: 12px 14px;
        color: #fff; font-family: ui-rounded, "SF Pro Rounded", "PingFang SC", system-ui, sans-serif; }
      .daily-title { font-size: 13.5px; font-weight: 800; margin-bottom: 8px; }
      .daily-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 7px; }
      .daily-item { display: flex; align-items: center; gap: 9px; font-size: 13px; font-weight: 700;
        color: #cfe0f7; line-height: 1.35; }
      .daily-check { width: 20px; height: 20px; flex: none; border-radius: 50%;
        border: 2px solid rgba(255,255,255,.55); display: flex; align-items: center; justify-content: center;
        color: #fff; }
      .daily-check svg { width: 12px; height: 12px; display: none; }
      .daily-item.done { color: #fff; }
      .daily-item.done .daily-check { background: #2f8f5b; border-color: #fff; }
      .daily-item.done .daily-check svg { display: block; }
      .daily-streak { margin-top: 9px; font-size: 12px; font-weight: 700; color: #a7c8f2; }
      .daily-cheer { margin-top: 5px; font-size: 12.5px; font-weight: 800; color: #fff3c9; }
      .daily-rec { display: block; width: 100%; box-sizing: border-box; margin-bottom: 14px;
        padding: 11px 16px; background: var(--orange, #f5a65b); border: 2px solid var(--navy, #133a73);
        border-radius: 14px; color: var(--navy, #133a73); font-size: 14px; font-weight: 800;
        text-align: center; text-decoration: none; box-shadow: 0 4px 0 var(--orange-deep, #e2873a);
        font-family: ui-rounded, "SF Pro Rounded", "PingFang SC", system-ui, sans-serif; }
      .daily-rec:active { transform: translateY(2px); box-shadow: 0 2px 0 var(--orange-deep, #e2873a); }`;
    document.head.appendChild(style);
  },

  _checkSvg() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  },

  mountQuests(el, opts) {
    if (!el || !el.ownerDocument) return;
    this._injectStyle();
    const doc = el.ownerDocument;
    const sum = this.summary(opts);
    el.innerHTML = '';
    el.className = 'daily-quests';
    const title = doc.createElement('div');
    title.className = 'daily-title';
    title.textContent = '今天的小任务';
    el.appendChild(title);
    const list = doc.createElement('ul');
    list.className = 'daily-list';
    this.TASKS.forEach((key) => {
      const done = sum.tasks[key] === true;
      const item = doc.createElement('li');
      item.className = 'daily-item' + (done ? ' done' : '');
      item.dataset.task = key;
      const check = doc.createElement('span');
      check.className = 'daily-check';
      check.innerHTML = this._checkSvg();
      const label = doc.createElement('span');
      label.textContent = this.LABELS[key];
      item.appendChild(check);
      item.appendChild(label);
      list.appendChild(item);
    });
    el.appendChild(list);
    const streak = doc.createElement('div');
    streak.className = 'daily-streak';
    streak.textContent = '连续 ' + sum.streak + ' 天 · 断一天也没关系';
    el.appendChild(streak);
    if (sum.allDone) {
      const cheer = doc.createElement('div');
      cheer.className = 'daily-cheer';
      cheer.textContent = '今天的小任务都完成啦，明天继续保持～';
      el.appendChild(cheer);
    }
  },

  mountRecommend(el, opts) {
    if (!el || !el.ownerDocument) return;
    this._injectStyle();
    const doc = el.ownerDocument;
    const rec = this.recommend(opts && opts.now);
    el.innerHTML = '';
    const a = doc.createElement('a');
    a.className = 'daily-rec';
    a.href = rec.href;
    a.dataset.rec = rec.key;
    a.textContent = rec.text;
    el.appendChild(a);
  },

  autoMount() {
    if (typeof document === 'undefined' || !document) return;
    const q = document.getElementById('daily-quests');
    if (q) this.mountQuests(q);
    const r = document.getElementById('day-rec');
    if (r) this.mountRecommend(r);
  },
};

// 页面按 difficulty.js → daily.js 顺序加载；没有 Difficulty 的页面（单测/独立页）跳过包装
Daily._wrapFinishRound();
if (typeof document !== 'undefined' && document) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Daily.autoMount());
  else Daily.autoMount();
}
