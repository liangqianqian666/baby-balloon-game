// vip.js — 免费 / VIP 门（纯逻辑无 DOM 可 Node vm 单测；弹层在文件后半）
// 读同域 /api/entitlement 的权益四态：未注册 → 注册引导；已注册无 VIP → 解锁卡；体验中 / 会员 → 正常玩
// 免费站不再用本机演示解锁 / 试玩状态（specs/0008、ADR-0006）

const Vip = {
  VIP_GAMES: ['action', 'sentence', 'phonics', 'chat'],
  FREE_GAMES: ['listen', 'balloon', 'shooter', 'market'],
  // 内容型 VIP 门（不是单独游戏）：进阶词库 / 句子听单 / 详细成长报告
  VIP_FEATURES: ['advanced-words', 'sentence-listen', 'detailed-report'],
  FEATURE_NOTES: {
    'advanced-words': '进阶词库（进阶单词）是 VIP 内容。',
    'sentence-listen': '句子听单是 VIP 内容。',
    'detailed-report': '详细成长报告是 VIP 内容。',
  },
  ENDPOINT: '/api/entitlement',
  REGISTER_HREF: '/register',
  MEMBERSHIP_HREF: '/membership',
  LEARN_POINTS: ['动作舞台 · 句型拼图', '自然拼读 · AI 对话', '进阶词库 · 句子听单'],
  CROSS_DEVICE: 'VIP：学习成果记在账号里，换手机换平板都在。未开通：只在这台设备上',
  _payloadPromise: null,

  isVip(gameId) {
    return this.VIP_GAMES.indexOf(gameId) >= 0;
  },

  // payload 来自 /api/entitlement；null = 静态预览 / 接口不可用（按未注册处理）
  access(payload) {
    if (!payload || payload.authenticated !== true) return 'guest';
    if (payload.state === 'trial' || payload.state === 'member') return 'vip';
    return 'expired';
  },

  isVipFeature(feature) {
    return this.VIP_FEATURES.indexOf(feature) >= 0;
  },

  gate(gameId, payload) {
    if (!this.isVip(gameId) && !this.isVipFeature(gameId)) return { allowed: true, kind: 'free' };
    const access = this.access(payload);
    if (access === 'vip') return { allowed: true, kind: 'vip' };
    return { allowed: false, kind: access === 'guest' ? 'register' : 'unlock' };
  },

  _learnModel(title, extra) {
    if (typeof LearnCard !== 'undefined' && LearnCard) {
      return LearnCard.model('', { title: title, points: this.LEARN_POINTS, extra: extra });
    }
    return { title: title, points: this.LEARN_POINTS.slice(), extra: extra };
  },

  // 引导模型：未注册 → 注册送 7 天体验；已注册到期 → 解锁卡；可玩时返回 null
  guide(gameId, payload) {
    const access = this.access(payload);
    const featureNote = this.FEATURE_NOTES[gameId] || '这个游戏是 VIP 内容。';
    if (!this.isVip(gameId) && !this.isVipFeature(gameId)) return null;
    if (access === 'vip') return null;
    const why = '免费能认词；想让孩子会把词用起来、会拼读、敢开口，';
    if (access === 'guest') {
      return {
        kind: 'register',
        title: '注册就送 7 天 VIP 体验',
        note: featureNote + '用手机号注册一个账号，就能免费体验 7 天全部 VIP 内容。',
        learn: this._learnModel('VIP 能多学什么', '注册（CCmama 账号）送 7 天全 VIP 体验卡；到期自动回免费层，学习成果不丢。'),
        why: why + '注册就能先体验 7 天。',
        primary: { text: '去注册 · 领 7 天体验 →', href: this.REGISTER_HREF },
        secondary: { text: '先玩免费的', href: '' },
      };
    }
    return {
      kind: 'unlock',
      title: '开通会员继续玩',
      note: featureNote + '你的学习成果都还在。开通会员后，动作舞台、句型拼图、自然拼读和 AI 对话都能继续玩。',
      learn: this._learnModel('VIP 能多学什么', this.CROSS_DEVICE),
      why: why + '开通会员就能继续玩。',
      primary: { text: '去开通会员 →', href: this.MEMBERSHIP_HREF },
      secondary: { text: '先玩免费的', href: '' },
    };
  },

  // 读取同域权益（缓存一次）；接口不可用 / 失败返回 null
  load(opts) {
    const o = opts || {};
    if (!o.fresh && this._payloadPromise) return this._payloadPromise;
    const endpoint = o.endpoint || this.ENDPOINT;
    let promise;
    if (typeof fetch !== 'function') {
      promise = Promise.resolve(null);
    } else {
      promise = fetch(endpoint, { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    }
    this._payloadPromise = promise;
    return promise;
  },

  reset() {
    this._payloadPromise = null;
  },

  _injectStyle(doc) {
    if (!doc || !doc.head || doc.getElementById('vip-gate-style')) return;
    const style = doc.createElement('style');
    style.id = 'vip-gate-style';
    style.textContent = `
      .vip-overlay { position: fixed; inset: 0; z-index: 9000; background: rgba(15,42,82,.72);
        display: flex; align-items: center; justify-content: center; padding: 18px; }
      .vip-card { position: relative; width: 100%; max-width: 420px; max-height: 90vh; overflow-y: auto;
        background: #fffdf8; border: 3px solid #133a73; border-radius: 22px; padding: 20px 18px 16px;
        box-shadow: 0 8px 0 rgba(0,0,0,.25); color: #133a73;
        font-family: ui-rounded, "SF Pro Rounded", "PingFang SC", system-ui, sans-serif; }
      .vip-tag { display: inline-block; font-size: 11px; font-weight: 800; background: #fff3c9;
        border: 1.5px solid #133a73; border-radius: 999px; padding: 3px 10px; }
      .vip-card h2 { font-size: 20px; margin: 8px 0 4px; }
      .vip-note { font-size: 13px; color: #4a5b7a; line-height: 1.6; margin-bottom: 10px; }
      .vip-why { font-size: 13.5px; font-weight: 700; line-height: 1.6; margin: 10px 0 12px; }
      .vip-actions { display: flex; flex-direction: column; gap: 8px; }
      .vip-primary { display: block; text-align: center; text-decoration: none;
        border: 2px solid #133a73; background: #f5a65b; color: #133a73; border-radius: 999px; padding: 11px;
        font-size: 14.5px; font-weight: 800; box-shadow: 0 3px 0 #e2873a; }
      .vip-secondary { border: 2px solid #133a73; background: #fff; color: #133a73; border-radius: 999px;
        padding: 10px; font-family: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer; }
      .vip-close { position: absolute; top: 10px; right: 12px; border: none; background: transparent;
        font-size: 20px; line-height: 1; color: #4a5b7a; cursor: pointer; padding: 4px 6px; }`;
    doc.head.appendChild(style);
  },

  // 弹层：未注册 → 注册引导；已注册到期 → 解锁卡（复用 LearnCard）；关闭/先玩免费的 → onClose
  showGate(gameId, payload, opts) {
    if (typeof document === 'undefined' || !document) return null;
    const o = opts || {};
    const guide = this.guide(gameId, payload);
    if (!guide) return null;
    this._injectStyle(document);
    const existing = document.getElementById('vip-gate');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    const overlay = document.createElement('div');
    overlay.id = 'vip-gate';
    overlay.className = 'vip-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    const cardHtml = (typeof LearnCard !== 'undefined' && LearnCard)
      ? LearnCard.cardHtml(guide.learn)
      : '';
    overlay.innerHTML = '<div class="vip-card">'
      + '<button type="button" class="vip-close" aria-label="关闭">×</button>'
      + '<span class="vip-tag">VIP</span>'
      + '<h2>' + this._esc(guide.title) + '</h2>'
      + '<p class="vip-note">' + this._esc(guide.note) + '</p>'
      + cardHtml
      + '<p class="vip-why">' + this._esc(guide.why) + '</p>'
      + '<div class="vip-actions">'
      + '<a class="vip-primary" id="vip-primary" href="' + this._esc(guide.primary.href) + '">' + this._esc(guide.primary.text) + '</a>'
      + '<button type="button" class="vip-secondary" id="vip-secondary">' + this._esc(guide.secondary.text) + '</button>'
      + '</div></div>';
    const close = () => {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      if (typeof o.onClose === 'function') o.onClose();
    };
    overlay.querySelector('.vip-close').addEventListener('click', close);
    overlay.querySelector('#vip-secondary').addEventListener('click', close);
    document.body.appendChild(overlay);
    return overlay;
  },

  _esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  },

  // 进 VIP 游戏页时兜底：不允许就弹门，关闭后回自由挑选页
  enforce(gameId, opts) {
    const o = opts || {};
    if (typeof document === 'undefined' || !document) return null;
    return this.load().then((payload) => {
      const gate = this.gate(gameId, payload);
      if (gate.allowed) {
        if (typeof o.onAllowed === 'function') o.onAllowed(payload);
        return gate;
      }
      this.showGate(gameId, payload, {
        onClose: () => {
          if (o.redirectOnClose !== false) {
            const fallback = o.fallbackHref || '../../games.html';
            if (typeof location !== 'undefined' && location) location.href = fallback;
          }
        },
      });
      return gate;
    });
  },
};
