// mascot.js — 大厅吉祥物小挂件：星星统计 + 装饰解锁（核心逻辑无 DOM，可 Node vm 单测；DOM 挂件与样式在文件后半）
// 纯外观，不消耗星星、不做养成压力；只读本机存储，不改任何游戏数据

const Mascot = {
  DEFAULT_PROFILE: 'Luna',
  PROFILE_KEY: 'balloon-current-profile',
  JOURNEY_PREFIX: 'freegame-journey-',
  LEARNING_PREFIX: 'balloon-learning-data-',
  SENTENCE_PREFIX: 'sentence-progress-',
  ACTION_PREFIX: 'action-progress-',
  ROUNDS_PER_STAR: 5,
  // 与气球游戏 CONFIG.thresholds.mastered 保持一致
  MASTERY: { minCorrect: 5, minAccuracy: 0.85, minStreak: 3 },

  // 解锁阈值表：0 默认、5 小帽子、10 围巾、20 皇冠、35 魔法星杖
  DECORATIONS: [
    { id: 'default', name: '原样', threshold: 0, file: '' },
    { id: 'hat', name: '小帽子', threshold: 5, file: 'icons/mascot/hat.svg' },
    { id: 'scarf', name: '围巾', threshold: 10, file: 'icons/mascot/scarf.svg' },
    { id: 'crown', name: '皇冠', threshold: 20, file: 'icons/mascot/crown.svg' },
    { id: 'wand', name: '魔法星杖', threshold: 35, file: 'icons/mascot/wand.svg' },
  ],
  EMBLEM_FILE: 'brand/ccmama-emblem.png',

  _isObj(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  },

  _get(storage, key) {
    try { return storage ? storage.getItem(key) : null; } catch (e) { return null; }
  },

  _json(storage, key) {
    const raw = this._get(storage, key);
    if (typeof raw !== 'string' || !raw) return null;
    try {
      const data = JSON.parse(raw);
      return this._isObj(data) ? data : null;
    } catch (e) {
      return null;
    }
  },

  _count(v) {
    return typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0;
  },

  _starsArg(v) {
    return typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0;
  },

  profile(storage) {
    const cur = this._get(storage, this.PROFILE_KEY);
    return typeof cur === 'string' && cur.trim() ? cur.trim() : this.DEFAULT_PROFILE;
  },

  // 每点亮一个游戏档位站 ×1（freegame-journey-<档案> 里 true 的项）
  countJourney(storage, profile) {
    const p = profile || this.profile(storage);
    const j = this._json(storage, this.JOURNEY_PREFIX + p);
    if (!j) return 0;
    let n = 0;
    Object.keys(j).forEach((tier) => {
      const row = j[tier];
      if (!this._isObj(row)) return;
      Object.keys(row).forEach((g) => {
        if (row[g] === true) n++;
      });
    });
    return n;
  },

  // 每个已掌握词 ×1（balloon-learning-data-<档案>：correct≥5、正确率≥85%、streak≥3）
  countMastered(storage, profile) {
    const p = profile || this.profile(storage);
    const data = this._json(storage, this.LEARNING_PREFIX + p);
    if (!data) return 0;
    const m = this.MASTERY;
    let n = 0;
    Object.keys(data).forEach((levelKey) => {
      const items = data[levelKey];
      if (!this._isObj(items)) return;
      Object.keys(items).forEach((id) => {
        const e = items[id];
        if (!this._isObj(e)) return;
        const correct = this._count(e.correct);
        const wrong = this._count(e.wrong);
        const streak = this._count(e.streak);
        const total = correct + wrong;
        if (!total) return;
        if (correct >= m.minCorrect && correct / total >= m.minAccuracy && streak >= m.minStreak) n++;
      });
    });
    return n;
  },

  // 句型 / 动作各完成局数每 5 局 ×1（各游戏分别向下取整，不跨游戏凑）
  countRoundStars(storage, profile) {
    const p = profile || this.profile(storage);
    const per = this.ROUNDS_PER_STAR;
    const sentence = this._json(storage, this.SENTENCE_PREFIX + p);
    const action = this._json(storage, this.ACTION_PREFIX + p);
    const s = sentence ? this._count(sentence.rounds) : 0;
    const a = action ? this._count(action.rounds) : 0;
    return Math.floor(s / per) + Math.floor(a / per);
  },

  breakdown(storage, profile) {
    const p = profile || this.profile(storage);
    const journey = this.countJourney(storage, p);
    const mastered = this.countMastered(storage, p);
    const rounds = this.countRoundStars(storage, p);
    return { profile: p, journey: journey, mastered: mastered, rounds: rounds, total: journey + mastered + rounds };
  },

  stars(storage, profile) {
    return this.breakdown(storage, profile).total;
  },

  // 当前最高已解锁装饰（同阈值取表里靠后的；非法星星数按 0 兜底）
  currentDecoration(stars) {
    const n = this._starsArg(stars);
    let cur = this.DECORATIONS[0];
    this.DECORATIONS.forEach((d) => {
      if (n >= d.threshold) cur = d;
    });
    return cur;
  },

  // 下一个待解锁装饰；全部解锁返回 null
  nextDecoration(stars) {
    const cur = this.currentDecoration(stars);
    const idx = this.DECORATIONS.indexOf(cur);
    return idx >= 0 && idx + 1 < this.DECORATIONS.length ? this.DECORATIONS[idx + 1] : null;
  },

  // 挂件文案：已得星星 + 距下一个装饰还差几颗；全解锁显示庆祝文案
  status(storage, profile) {
    const b = this.breakdown(storage, profile);
    const decoration = this.currentDecoration(b.total);
    const next = this.nextDecoration(b.total);
    const remain = next ? Math.max(0, next.threshold - b.total) : 0;
    const text = next
      ? '我的小伙伴 CC · 已得 ' + b.total + ' 颗星 · 再得 ' + remain + ' 颗解锁 ' + next.name
      : '我的小伙伴 CC · 已得 ' + b.total + ' 颗星 · 装饰全部解锁啦，真棒！';
    return {
      profile: b.profile,
      journey: b.journey,
      mastered: b.mastered,
      rounds: b.rounds,
      total: b.total,
      decoration: decoration,
      next: next,
      remain: remain,
      allUnlocked: !next,
      text: text,
    };
  },

  // ---- DOM 挂件（大厅） ----

  _base: null,

  _scriptBase() {
    if (typeof document === 'undefined') return 'shared/';
    try {
      const cs = document.currentScript;
      if (cs && cs.src) return cs.src.replace(/[^/]*$/, '');
    } catch (e) {}
    return 'shared/';
  },

  _injectStyle(doc) {
    if (!doc || !doc.head) return;
    if (doc.getElementById('mascot-style')) return;
    const style = doc.createElement('style');
    style.id = 'mascot-style';
    style.textContent = `
      .mascot-buddy { max-width: 100%; margin-bottom: 14px; padding: 8px 12px;
        background: rgba(255,255,255,.10); border: 1.5px solid rgba(255,255,255,.30);
        border-radius: 16px; color: #fff; box-sizing: border-box; }
      .mascot-btn { display: flex; align-items: center; gap: 12px; width: 100%;
        padding: 0; border: none; background: transparent; color: inherit;
        font-family: inherit; text-align: left; cursor: pointer; }
      .mascot-figure { position: relative; width: 68px; height: 68px; flex: none; }
      .mascot-emblem { width: 100%; height: 100%; display: block; object-fit: contain;
        filter: drop-shadow(0 3px 0 rgba(0,0,0,.18)); }
      .mascot-deco { position: absolute; pointer-events: none; display: block; }
      .mascot-deco-hat { width: 38px; top: -21px; left: 50%; transform: translateX(-50%); }
      .mascot-deco-crown { width: 38px; top: -23px; left: 50%; transform: translateX(-50%); }
      .mascot-deco-scarf { width: 58px; bottom: -9px; left: 50%; transform: translateX(-50%); }
      .mascot-deco-wand { width: 30px; right: -17px; top: 30px; transform: rotate(10deg); }
      .mascot-text { flex: 1; min-width: 0; font-size: 12.5px; line-height: 1.5;
        font-weight: 700; overflow-wrap: anywhere; }
      .mascot-buddy.tap .mascot-figure { animation: mascot-bounce .45s ease; }
      .mascot-buddy.tap .mascot-emblem { animation: mascot-wiggle .45s ease; }
      @keyframes mascot-bounce {
        0% { transform: translateY(0); }
        35% { transform: translateY(-7px); }
        70% { transform: translateY(0); }
        100% { transform: translateY(0); }
      }
      @keyframes mascot-wiggle {
        0% { transform: rotate(0deg); }
        35% { transform: rotate(-5deg); }
        70% { transform: rotate(4deg); }
        100% { transform: rotate(0deg); }
      }
      @media (max-width: 720px) {
        .mascot-figure { width: 58px; height: 58px; }
        .mascot-deco-hat, .mascot-deco-crown { width: 32px; top: -18px; }
        .mascot-deco-scarf { width: 50px; bottom: -8px; }
        .mascot-deco-wand { width: 26px; right: -14px; top: 26px; }
        .mascot-text { font-size: 11.5px; }
      }`;
    doc.head.appendChild(style);
  },

  // 挂到大厅容器 el 上；返回当前状态（无 DOM 时不执行）
  mount(el, opts) {
    if (!el || !el.ownerDocument) return null;
    const o = opts || {};
    const doc = el.ownerDocument;
    const base = o.base || this._base || this._scriptBase();
    this._base = base;
    this._injectStyle(doc);
    const storage = o.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const st = this.status(storage, o.profile);

    el.innerHTML = '';
    const wrap = doc.createElement('div');
    wrap.className = 'mascot-buddy';
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'mascot-btn';
    btn.setAttribute('aria-label', st.text);

    const figure = doc.createElement('span');
    figure.className = 'mascot-figure';
    const emblem = doc.createElement('img');
    emblem.className = 'mascot-emblem';
    emblem.src = base + this.EMBLEM_FILE;
    emblem.alt = 'CCmama 小伙伴 CC';
    figure.appendChild(emblem);
    if (st.decoration && st.decoration.file) {
      const deco = doc.createElement('img');
      deco.className = 'mascot-deco mascot-deco-' + st.decoration.id;
      deco.src = base + st.decoration.file;
      deco.alt = st.decoration.name;
      figure.appendChild(deco);
    }

    const text = doc.createElement('span');
    text.className = 'mascot-text';
    text.textContent = st.text;

    btn.appendChild(figure);
    btn.appendChild(text);
    btn.addEventListener('click', () => {
      wrap.classList.remove('tap');
      void wrap.offsetWidth;
      wrap.classList.add('tap');
    });
    wrap.appendChild(btn);
    el.appendChild(wrap);
    return st;
  },
};
