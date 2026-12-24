// account-pill.js — 登录 / 账号入口挂件：读同域 /api/entitlement 决定显示「登录 / 注册」或「我的账号」
// 同域（sisilab.cn）可用；静态预览（GitHub Pages）拿不到接口时保持占位不可点

const AccountPill = {
  ENDPOINT: '/api/entitlement',
  LOGIN_HREF: '/login',
  ACCOUNT_HREF: '/account',

  // 纯函数：接口返回 → 右上角挂件模型（payload 为 null 表示接口不可用）
  model(payload) {
    if (!payload || typeof payload !== 'object') {
      return { available: false, authenticated: false, text: '登录注册', sub: '即将上线', href: '' };
    }
    if (payload.authenticated !== true) {
      return { available: true, authenticated: false, text: '登录 / 注册', sub: '注册送 7 天 VIP 体验', href: this.LOGIN_HREF };
    }
    const label = typeof payload.state_label === 'string' ? payload.state_label : '';
    return {
      available: true,
      authenticated: true,
      text: '我的账号',
      sub: label ? label + ' · 看成果与会员' : '看成果与会员',
      href: this.ACCOUNT_HREF,
    };
  },

  // 首页小入口（第 3 格）：未登录「登录 / 注册」，已登录「我的成果 · 会员」跳账号端
  quickLinkModel(model) {
    const m = model || this.model(null);
    if (!m.available) {
      return { available: false, text: '登录注册', sub: '即将上线', href: '' };
    }
    if (!m.authenticated) {
      return { available: true, text: m.text, sub: m.sub, href: m.href };
    }
    const stateLabel = m.sub.split(' · ')[0];
    return {
      available: true,
      text: '我的成果 · 会员',
      sub: stateLabel ? stateLabel + ' · 跳账号端' : '跳账号端',
      href: this.ACCOUNT_HREF,
    };
  },

  _esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  },

  html(model) {
    const m = model || this.model(null);
    if (!m.available) {
      return '<span class="account-pill disabled" aria-disabled="true">' + this._esc(m.text)
        + '<small>' + this._esc(m.sub) + '</small></span>';
    }
    return '<a class="account-pill" href="' + this._esc(m.href) + '">' + this._esc(m.text)
      + (m.sub ? '<small>' + this._esc(m.sub) + '</small>' : '') + '</a>';
  },

  _injectStyle(doc) {
    if (!doc || !doc.head || doc.getElementById('account-pill-style')) return;
    const style = doc.createElement('style');
    style.id = 'account-pill-style';
    style.textContent = `
      .account-pill { display: inline-flex; flex-direction: column; align-items: flex-end; gap: 1px;
        padding: 7px 12px; border-radius: 14px; border: 2px solid var(--navy, #133a73);
        background: #fff; color: var(--navy, #133a73); text-decoration: none;
        font-size: 12.5px; font-weight: 800; line-height: 1.25; box-shadow: 0 3px 0 rgba(19,58,115,.18); }
      .account-pill small { font-size: 10px; font-weight: 700; color: var(--muted, #4a5b7a); }
      .account-pill.disabled { background: #eef2f9; border-color: #c7d1e0; color: #8a99b2; box-shadow: none; }
      .account-pill.disabled small { color: #8a99b2; }`;
    doc.head.appendChild(style);
  },

  // 挂载：成功/失败都按 model 渲染；onModel(model) 供页面同步其它入口
  mount(el, opts) {
    if (!el || !el.ownerDocument) return null;
    const o = opts || {};
    const doc = el.ownerDocument;
    this._injectStyle(doc);
    const render = (payload) => {
      const model = this.model(payload);
      el.innerHTML = this.html(model);
      if (typeof o.onModel === 'function') {
        try { o.onModel(model); } catch (e) {}
      }
      return model;
    };
    render(null);
    if (typeof fetch === 'function') {
      fetch(o.endpoint || this.ENDPOINT, { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : null))
        .then((payload) => render(payload))
        .catch(() => render(null));
    }
    return el;
  },
};
