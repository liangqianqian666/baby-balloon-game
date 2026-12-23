// eye-rest.js — 护眼休息提醒（核心计时/阈值无 DOM 可测；浮层与样式在文件后半）
// 只在页面可见时累计；连续 15 分钟弹提醒，关闭后重置；可选每日上限（默认不设），不硬锁
const CCmamaEyeRest = {
  CONTINUOUS_MS: 15 * 60 * 1000,
  LIMIT_CHOICES: [15, 30, 45, 0],
  REST_DELAY_MS: 5000,
  LIMIT_DELAY_MS: 10000,
  KEY_PREFIX: 'freegame-playtime-',
  DEFAULT_PROFILE: 'Luna',

  // 单测可注入 now / storage
  _now: () => Date.now(),
  _storageOverride: null,

  _continuousMs: 0,
  _anchor: null,
  _hidden: false,
  _limitDismissedDate: '',
  _overlay: null,
  _overlayKind: null,
  _tickHandle: null,
  _countHandle: null,
  _mounted: false,

  // ---- 存储（全部 try/catch：坏数据/隐私模式不崩） ----

  _storage(storage) {
    if (storage) return storage;
    if (this._storageOverride) return this._storageOverride;
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
  },

  _profile(storage) {
    try {
      if (typeof Difficulty !== 'undefined' && Difficulty && typeof Difficulty.profile === 'function') {
        const p = Difficulty.profile(storage);
        if (p) return p;
      }
    } catch (e) {}
    return this.DEFAULT_PROFILE;
  },

  key(profile) { return this.KEY_PREFIX + (profile || this.DEFAULT_PROFILE); },

  dateKey(ts) {
    const d = new Date(ts);
    const m = d.getMonth() + 1;
    const day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  },

  _readRaw(key, storage) {
    const s = this._storage(storage);
    if (!s) return null;
    try { return s.getItem(key); } catch (e) { return null; }
  },

  _writeRaw(key, value, storage) {
    const s = this._storage(storage);
    if (!s) return false;
    try { s.setItem(key, value); return true; } catch (e) { return false; }
  },

  // 读当天记录；跨天重置 ms，保留 limitMin 设置
  readDay(opts) {
    const o = opts || {};
    const now = o.now !== undefined ? o.now : this._now();
    const today = this.dateKey(now);
    const profile = o.profile || this._profile(o.storage);
    let raw = null;
    try { raw = JSON.parse(this._readRaw(this.key(profile), o.storage) || 'null'); } catch (e) { raw = null; }
    let limitMin = 0;
    let ms = 0;
    if (raw && typeof raw === 'object') {
      const lm = Number(raw.limitMin);
      if (this.LIMIT_CHOICES.indexOf(lm) >= 0) limitMin = lm;
      if (raw.date === today) {
        const v = Number(raw.ms);
        if (isFinite(v) && v > 0) ms = v;
      }
    }
    return { date: today, ms: ms, limitMin: limitMin };
  },

  writeDay(day, opts) {
    const o = opts || {};
    const profile = o.profile || this._profile(o.storage);
    try {
      return this._writeRaw(this.key(profile), JSON.stringify({
        date: day.date,
        ms: Math.max(0, Math.round(Number(day.ms) || 0)),
        limitMin: day.limitMin || 0,
      }), o.storage);
    } catch (e) { return false; }
  },

  isLimitReached(day) {
    if (!day) return false;
    const limitMin = Number(day.limitMin) || 0;
    if (limitMin <= 0) return false;
    return (Number(day.ms) || 0) >= limitMin * 60000;
  },

  // ---- 会话计时（核心，无 DOM） ----

  _settle(now, opts) {
    if (this._anchor === null) return null;
    const delta = now - this._anchor;
    this._anchor = now;
    if (!(delta > 0)) return null;
    this._continuousMs += delta;
    const o = opts || {};
    const day = this.readDay({ now: now, storage: o.storage, profile: o.profile });
    day.ms += delta;
    this.writeDay(day, { storage: o.storage, profile: o.profile });
    return day;
  },

  triggerKind(day) {
    if (this._continuousMs >= this.CONTINUOUS_MS) return 'rest';
    if (this.isLimitReached(day) && this._limitDismissedDate !== day.date) return 'limit';
    return null;
  },

  // 可见时推进计时：返回应弹浮层类型 'rest' | 'limit' | null
  track(now, opts) {
    if (this._hidden) return null;
    const t = now !== undefined ? now : this._now();
    if (this._anchor === null) this._anchor = t;
    const day = this._settle(t, opts);
    if (!day) return null;
    return this.triggerKind(day);
  },

  // 页面隐藏：已玩时长落盘后暂停计时（隐藏期间不计、不弹层）
  hide(now, opts) {
    const t = now !== undefined ? now : this._now();
    this._settle(t, opts);
    this._anchor = null;
    this._hidden = true;
  },

  // 页面恢复可见：从当前时刻重新起算
  show(now) {
    this._hidden = false;
    this._anchor = now !== undefined ? now : this._now();
  },

  // 关闭浮层：重置连续计时（两种浮层都重置）；上限提醒当天只弹一次
  dismiss(kind, now, opts) {
    const t = now !== undefined ? now : this._now();
    const o = opts || {};
    const day = this.readDay({ now: t, storage: o.storage, profile: o.profile });
    if (kind === 'limit') this._limitDismissedDate = day.date;
    this._continuousMs = 0;
    this._anchor = t;
    return day;
  },

  setLimit(limitMin, opts) {
    const lm = Number(limitMin);
    if (this.LIMIT_CHOICES.indexOf(lm) < 0) return null;
    const o = opts || {};
    const now = o.now !== undefined ? o.now : this._now();
    const day = this.readDay({ now: now, storage: o.storage, profile: o.profile });
    day.limitMin = lm;
    // 改上限视为新设定，允许重新提醒
    this._limitDismissedDate = '';
    this.writeDay(day, { storage: o.storage, profile: o.profile });
    return day;
  },

  resetSession() {
    this._continuousMs = 0;
    this._anchor = null;
    this._hidden = false;
    this._limitDismissedDate = '';
    if (this._overlay && this._overlay.parentNode) this._overlay.parentNode.removeChild(this._overlay);
    this._overlay = null;
    this._overlayKind = null;
    if (this._countHandle) { clearInterval(this._countHandle); this._countHandle = null; }
  },

  // ---- DOM：样式注入 + 浮层（仅浏览器） ----

  _injectStyle() {
    if (typeof document === 'undefined' || document.getElementById('ccmama-eye-rest-style')) return;
    const style = document.createElement('style');
    style.id = 'ccmama-eye-rest-style';
    style.textContent = `
      .ccmama-eye-rest {
        position: fixed; inset: 0; top: 0; right: 0; bottom: 0; left: 0;
        z-index: 2147483000;
        display: flex; align-items: center; justify-content: center;
        padding: 20px; background: rgba(19, 58, 115, .45);
        box-sizing: border-box;
        font-family: ui-rounded, "SF Pro Rounded", "PingFang SC", system-ui, sans-serif;
      }
      .ccmama-eye-rest * { box-sizing: border-box; }
      .ccmama-eye-card {
        width: 100%; max-width: 340px;
        display: flex; flex-direction: column; align-items: center; gap: 10px;
        padding: 24px 20px 20px; text-align: center;
        background: #fffdf8; color: #133a73;
        border: 3px solid #133a73; border-radius: 24px;
        box-shadow: 0 6px 0 rgba(19, 58, 115, .25);
      }
      .ccmama-eye-icon { width: 56px; height: 56px; flex: none; color: #133a73; }
      .ccmama-eye-title { margin: 0; font-size: 20px; line-height: 1.3; }
      .ccmama-eye-tip { margin: 0; font-size: 14px; line-height: 1.6; color: #3d4f6d; }
      .ccmama-eye-limit { width: 100%; margin-top: 4px; display: flex; flex-direction: column; gap: 6px; }
      .ccmama-eye-limit-label { font-size: 12px; font-weight: 700; color: #5a6b85; }
      .ccmama-eye-limit-opts { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
      .ccmama-eye-limit-opts button {
        padding: 5px 10px; border: 2px solid #133a73; border-radius: 999px;
        background: #fff; color: #133a73; font-family: inherit;
        font-size: 12px; font-weight: 700; cursor: pointer;
      }
      .ccmama-eye-limit-opts button.is-active { background: #f5a65b; }
      .ccmama-eye-btn {
        width: 100%; margin-top: 4px; padding: 12px 16px;
        border: 2px solid #133a73; border-radius: 999px;
        background: #f5a65b; color: #133a73;
        font-family: inherit; font-size: 16px; font-weight: 800; cursor: pointer;
        box-shadow: 0 4px 0 rgba(19, 58, 115, .25);
      }
      .ccmama-eye-btn:disabled {
        background: #e2e6ee; border-color: #9aa6ba; color: #5a6b85;
        box-shadow: none; cursor: default;
      }
      .ccmama-eye-btn:not(:disabled):active { transform: translateY(2px); box-shadow: 0 2px 0 rgba(19, 58, 115, .25); }`;
    if (document.head) document.head.appendChild(style);
  },

  _closeOverlay() {
    if (this._countHandle) { clearInterval(this._countHandle); this._countHandle = null; }
    if (this._overlay && this._overlay.parentNode) this._overlay.parentNode.removeChild(this._overlay);
    this._overlay = null;
    this._overlayKind = null;
  },

  open(kind, opts) {
    if (typeof document === 'undefined' || this._overlay) return;
    this._injectStyle();
    const o = opts || {};
    const now = this._now();
    const day = this.readDay({ now: now, storage: o.storage });
    const isLimit = kind === 'limit';
    const title = isLimit ? '今天玩得够多啦，明天再来' : '眼睛累了，休息一下吧';
    const tip = isLimit
      ? '今天已经玩了这么久，先歇一歇，明天再来继续吧。'
      : '闭上眼睛 20 秒，或者看看远处，让眼睛歇一歇。';
    const btnLabel = isLimit ? '继续玩' : '休息好了，继续玩';
    const delayMs = isLimit ? this.LIMIT_DELAY_MS : this.REST_DELAY_MS;

    const overlay = document.createElement('div');
    overlay.className = 'ccmama-eye-rest';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `
      <div class="ccmama-eye-card">
        <svg class="ccmama-eye-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/>
          <circle cx="12" cy="12" r="2.8"/>
        </svg>
        <h2 class="ccmama-eye-title"></h2>
        <p class="ccmama-eye-tip"></p>
        <div class="ccmama-eye-limit">
          <span class="ccmama-eye-limit-label">每日提醒上限</span>
          <div class="ccmama-eye-limit-opts"></div>
        </div>
        <button type="button" class="ccmama-eye-btn" disabled></button>
      </div>`;
    const titleEl = overlay.querySelector('.ccmama-eye-title');
    const tipEl = overlay.querySelector('.ccmama-eye-tip');
    const optsEl = overlay.querySelector('.ccmama-eye-limit-opts');
    const btn = overlay.querySelector('.ccmama-eye-btn');
    if (titleEl) titleEl.textContent = title;
    if (tipEl) tipEl.textContent = tip;

    const renderChoices = (currentLimit) => {
      if (!optsEl) return;
      optsEl.innerHTML = '';
      const labels = { 15: '15 分钟', 30: '30 分钟', 45: '45 分钟', 0: '不设' };
      this.LIMIT_CHOICES.forEach((min) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('data-limit', String(min));
        b.textContent = labels[min] || (min + ' 分钟');
        if (Number(currentLimit) === min) b.className = 'is-active';
        b.addEventListener('click', () => {
          const next = this.setLimit(min, { now: this._now(), storage: o.storage });
          if (next) renderChoices(next.limitMin);
        });
        optsEl.appendChild(b);
      });
    };
    renderChoices(day.limitMin);

    const startCountdown = () => {
      let remaining = Math.ceil(delayMs / 1000);
      const paint = () => {
        if (remaining > 0) {
          btn.disabled = true;
          btn.textContent = btnLabel + '（' + remaining + '）';
        } else {
          btn.disabled = false;
          btn.textContent = btnLabel;
        }
      };
      paint();
      this._countHandle = setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          remaining = 0;
          paint();
          if (this._countHandle) { clearInterval(this._countHandle); this._countHandle = null; }
          return;
        }
        paint();
      }, 1000);
    };

    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      const kindNow = this._overlayKind;
      this.dismiss(kindNow, this._now(), { storage: o.storage });
      this._closeOverlay();
    });

    this._overlay = overlay;
    this._overlayKind = kind;
    if (document.body) document.body.appendChild(overlay);
    startCountdown();
  },

  poll() {
    if (typeof document === 'undefined') return;
    if (document.hidden) return;
    if (this._overlay) return;
    const kind = this.track();
    if (kind) this.open(kind);
  },

  mount() {
    if (typeof document === 'undefined' || this._mounted) return;
    this._mounted = true;
    this._injectStyle();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.hide();
      } else {
        this.show();
        this.poll();
      }
    });
    if (!document.hidden) this.show();
    this._tickHandle = setInterval(() => this.poll(), 1000);
  },
};

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => CCmamaEyeRest.mount());
  } else {
    CCmamaEyeRest.mount();
  }
}
