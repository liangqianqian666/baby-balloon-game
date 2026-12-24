// quick-feedback.js — 反馈轻问（纯逻辑无 DOM 可 Node vm 单测；底部小卡片在文件后半）
// 两个时刻各问一次、不打断玩、可点「不说了」关掉、同一人（本机档案）不重复弹：
// ① 体验卡第 6 天（到期前一天）问 值 / 不值 + 可选一句话；② 免费玩完第 3 局问 哪里不顺手
// 答案落现有反馈表（POST /api/feedback/quick），后台可见可回复

const QuickFeedback = {
  ENDPOINT: '/api/feedback/quick',
  PROMPT_PREFIX: 'freegame-feedback-prompt-',
  ROUNDS_PREFIX: 'freegame-free-rounds-',
  FREE_PROMPT_ROUND: 3,
  KINDS: {
    trial_day6: {
      category: 'trial_day6',
      title: '这几天体验怎么样？',
      options: ['值', '不值'],
      placeholder: '想说一句（可不填）',
      submitText: '提交',
      skipText: '不说了',
    },
    free_round3: {
      category: 'free_round3',
      title: '玩了 3 局了，有没有哪里不顺手？',
      options: [],
      placeholder: '哪里不顺手？告诉我们（可不填）',
      submitText: '提交',
      skipText: '不说了',
    },
  },
  _wrapped: false,

  _storage(storage) {
    if (storage) return storage;
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
  },

  _get(key, storage) {
    const s = this._storage(storage);
    if (!s) return null;
    try { return s.getItem(key); } catch (e) { return null; }
  },

  _set(key, value, storage) {
    const s = this._storage(storage);
    if (!s) return false;
    try { s.setItem(key, value); return true; } catch (e) { return false; }
  },

  profile(storage) {
    const s = this._storage(storage);
    const cur = this._get('balloon-current-profile', s);
    return typeof cur === 'string' && cur.trim() ? cur.trim() : 'Luna';
  },

  flagKey(profile, kind) { return this.PROMPT_PREFIX + profile + '-' + kind; },
  roundsKey(profile) { return this.ROUNDS_PREFIX + profile; },

  isAsked(storage, profile, kind) {
    return this._get(this.flagKey(profile, kind), storage) === '1';
  },

  markAsked(storage, profile, kind) {
    return this._set(this.flagKey(profile, kind), '1', storage);
  },

  // 体验卡第 6 天：体验中且距离到期 ≤ 1 天（/api/entitlement 的 expires_at 是秒级时间戳）
  shouldAskTrialDay6(payload, now) {
    if (!payload || payload.authenticated !== true || payload.state !== 'trial') return false;
    const exp = payload.expires_at;
    if (typeof exp !== 'number' || !isFinite(exp)) return false;
    const t = typeof now === 'number' && isFinite(now) ? now : Date.now();
    const remain = exp - t / 1000;
    return remain > 0 && remain <= 86400;
  },

  readRounds(storage, profile) {
    const raw = parseInt(this._get(this.roundsKey(profile), storage), 10);
    return isFinite(raw) && raw > 0 ? raw : 0;
  },

  bumpRounds(storage, profile) {
    const n = this.readRounds(storage, profile) + 1;
    this._set(this.roundsKey(profile), String(n), storage);
    return n;
  },

  question(kind) {
    return this.KINDS[kind] || null;
  },

  requestBody(kind, answer, text) {
    return { kind: kind, answer: String(answer || ''), text: String(text || '') };
  },

  // ---- DOM：底部轻问小卡片（不遮屏、不打断玩） ----

  _injectStyle(doc) {
    if (!doc || !doc.head || doc.getElementById('qf-style')) return;
    const style = doc.createElement('style');
    style.id = 'qf-style';
    style.textContent = `
      .qf-card { position: fixed; left: 50%; bottom: 12px; transform: translateX(-50%);
        width: min(420px, calc(100% - 20px)); z-index: 8500;
        background: #fffdf8; border: 2.5px solid #133a73; border-radius: 18px;
        padding: 12px 14px; box-shadow: 0 6px 0 rgba(0, 0, 0, .22);
        color: #133a73; font-family: ui-rounded, "SF Pro Rounded", "PingFang SC", system-ui, sans-serif; }
      .qf-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
      .qf-title { font-size: 14px; font-weight: 800; line-height: 1.4; }
      .qf-skip { flex: none; border: none; background: transparent; color: #4a5b7a;
        font-family: inherit; font-size: 12px; font-weight: 700; cursor: pointer; padding: 2px 4px; }
      .qf-options { display: flex; gap: 8px; margin-top: 8px; }
      .qf-opt { flex: 1; border: 2px solid #133a73; background: #fff; color: #133a73;
        border-radius: 999px; padding: 8px 10px; font-family: inherit; font-size: 13.5px; font-weight: 800; cursor: pointer; }
      .qf-opt.active { background: #f5a65b; box-shadow: 0 3px 0 #e2873a; }
      .qf-input { width: 100%; box-sizing: border-box; margin-top: 8px; padding: 9px 11px;
        border: 2px solid #133a73; border-radius: 12px; font-family: inherit; font-size: 13px; color: #133a73; }
      .qf-row { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
      .qf-status { flex: 1; min-width: 0; font-size: 11.5px; font-weight: 700; color: #4a5b7a; }
      .qf-submit { flex: none; border: 2px solid #133a73; background: #f5a65b; color: #133a73;
        border-radius: 999px; padding: 8px 16px; font-family: inherit; font-size: 13px; font-weight: 800; cursor: pointer; box-shadow: 0 3px 0 #e2873a; }`;
    doc.head.appendChild(style);
  },

  _esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  },

  // 显示轻问卡片；返回卡片元素（无 DOM 返回 null）
  show(kind, opts) {
    if (typeof document === 'undefined' || !document) return null;
    const o = opts || {};
    const q = this.question(kind);
    if (!q) return null;
    this._injectStyle(document);
    const existing = document.getElementById('qf-card');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    const card = document.createElement('div');
    card.id = 'qf-card';
    card.className = 'qf-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', q.title);
    let selected = '';
    const optionsHtml = q.options.length
      ? '<div class="qf-options">' + q.options.map((opt) =>
          '<button type="button" class="qf-opt" data-opt="' + this._esc(opt) + '">' + this._esc(opt) + '</button>'
        ).join('') + '</div>'
      : '';
    card.innerHTML = '<div class="qf-head"><div class="qf-title">' + this._esc(q.title) + '</div>'
      + '<button type="button" class="qf-skip">' + this._esc(q.skipText) + '</button></div>'
      + optionsHtml
      + '<input type="text" class="qf-input" maxlength="500" placeholder="' + this._esc(q.placeholder) + '">'
      + '<div class="qf-row"><span class="qf-status"></span>'
      + '<button type="button" class="qf-submit">' + this._esc(q.submitText) + '</button></div>';

    const close = () => {
      if (card.parentNode) card.parentNode.removeChild(card);
      if (typeof o.onClose === 'function') o.onClose();
    };
    card.querySelector('.qf-skip').addEventListener('click', close);
    card.querySelectorAll('.qf-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        selected = btn.dataset.opt;
        card.querySelectorAll('.qf-opt').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });
    const status = card.querySelector('.qf-status');
    const input = card.querySelector('.qf-input');
    card.querySelector('.qf-submit').addEventListener('click', () => {
      const answer = selected;
      const text = input.value.trim();
      status.textContent = '发送中…';
      if (typeof fetch !== 'function') { status.textContent = '没发出去，晚点再说'; return; }
      fetch(this.ENDPOINT, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(this.requestBody(kind, answer, text)),
      }).then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        status.textContent = '谢谢你的反馈！';
        setTimeout(close, 700);
      }).catch(() => {
        status.textContent = '没发出去，晚点再说';
      });
    });
    document.body.appendChild(card);
    return card;
  },

  // 每局结束钩子：免费（非 VIP）玩完第 3 局问一次
  _wrapFinishRound() {
    if (this._wrapped) return false;
    if (typeof Difficulty === 'undefined' || !Difficulty || typeof Difficulty.finishRound !== 'function') return false;
    if (Difficulty.finishRound.__quickFeedbackWrapped) { this._wrapped = true; return false; }
    const orig = Difficulty.finishRound;
    const self = this;
    const wrapped = function () {
      const res = orig.apply(this, arguments);
      try { self._countFreeRound(); } catch (e) {}
      return res;
    };
    wrapped.__quickFeedbackWrapped = true;
    Difficulty.finishRound = wrapped;
    this._wrapped = true;
    return true;
  },

  _countFreeRound() {
    if (typeof Vip === 'undefined') return;
    const storage = this._storage();
    const profile = this.profile(storage);
    Vip.load().then((payload) => {
      if (!payload) return; // 接口不可用（静态预览）不计不弹
      if (Vip.access(payload) === 'vip') return;
      const n = this.bumpRounds(storage, profile);
      if (n >= this.FREE_PROMPT_ROUND && !this.isAsked(storage, profile, 'free_round3')) {
        this.markAsked(storage, profile, 'free_round3');
        this.show('free_round3');
      }
    });
  },

  init() {
    if (typeof document === 'undefined' || !document || typeof Vip === 'undefined') return;
    this._wrapFinishRound();
    const storage = this._storage();
    const profile = this.profile(storage);
    Vip.load().then((payload) => {
      if (!payload) return;
      if (this.shouldAskTrialDay6(payload, Date.now()) && !this.isAsked(storage, profile, 'trial_day6')) {
        this.markAsked(storage, profile, 'trial_day6');
        this.show('trial_day6');
      }
    });
  },
};

if (typeof document !== 'undefined' && document) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => QuickFeedback.init());
  else QuickFeedback.init();
}
