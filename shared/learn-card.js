// learn-card.js — 「能学到什么」通用卡片（纯数据无 DOM，可 Node vm 单测；DOM 渲染在文件后半）
// 路线首页每站展开用；以后 VIP 解锁卡复用同一张（传 title/points/extra 即可）

const LearnCard = {
  TITLE: '能学到什么',
  // 每站 3 行短句（每行 ≤12 字）
  POINTS: {
    'listen-words': ['认识 30 个词', '听懂这些词的英语', '敢点、敢听、不害怕'],
    'use-words': ['听懂 12 条动作口令', '拼出 10 个句子', '听得懂，也说得出口'],
    'phonics': ['拼读 18 个词', '会读字母音和词族', '敢自己读新词'],
    'speak': ['和教练聊满 5 分钟', '听懂也能回一句', '开口不再怕'],
  },

  _esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  },

  // 卡片模型：按站取默认要点；传 opts.points/title/extra 可复用（VIP 解锁卡等）
  model(stationId, opts) {
    const o = opts || {};
    const src = Array.isArray(o.points) ? o.points : (this.POINTS[stationId] || []);
    const points = src.slice(0, 3).map((p) => String(p));
    if (!points.length) return null;
    return {
      stationId: stationId || '',
      title: typeof o.title === 'string' && o.title ? o.title : this.TITLE,
      points: points,
      tagline: typeof o.tagline === 'string' ? o.tagline : '',
      extra: typeof o.extra === 'string' ? o.extra : '',
    };
  },

  cardHtml(model) {
    if (!model || !Array.isArray(model.points) || !model.points.length) return '';
    const lis = model.points.map((p) => '<li>' + this._esc(p) + '</li>').join('');
    const tag = model.tagline ? '<div class="learn-card-tag">' + this._esc(model.tagline) + '</div>' : '';
    const extra = model.extra ? '<p class="learn-card-extra">' + model.extra + '</p>' : '';
    return '<div class="learn-card"><div class="learn-card-title">' + this._esc(model.title) + '</div>'
      + tag + '<ul class="learn-card-list">' + lis + '</ul>' + extra + '</div>';
  },

  _injectStyle(doc) {
    if (!doc || !doc.head || doc.getElementById('learn-card-style')) return;
    const style = doc.createElement('style');
    style.id = 'learn-card-style';
    style.textContent = `
      .learn-card { background: #fff; border: 2px solid var(--navy, #133a73); border-radius: 14px;
        padding: 10px 12px; color: var(--navy, #133a73); }
      .learn-card-title { font-size: 12.5px; font-weight: 800; margin-bottom: 6px; }
      .learn-card-tag { font-size: 11.5px; font-weight: 700; color: var(--orange-deep, #e2873a); margin-bottom: 4px; }
      .learn-card-list { list-style: none; display: flex; flex-direction: column; gap: 4px; }
      .learn-card-list li { position: relative; padding-left: 14px; font-size: 13px; font-weight: 700; line-height: 1.45; }
      .learn-card-list li::before { content: ''; position: absolute; left: 2px; top: 7px; width: 6px; height: 6px;
        border-radius: 50%; background: var(--orange, #f5a65b); border: 1.5px solid var(--navy, #133a73); }
      .learn-card-extra { margin-top: 6px; font-size: 11.5px; font-weight: 600; color: var(--muted, #4a5b7a); line-height: 1.5; }`;
    doc.head.appendChild(style);
  },

  // 挂到容器 el 上；无 DOM 环境返回 null
  mount(el, model) {
    if (!el || !el.ownerDocument) return null;
    this._injectStyle(el.ownerDocument);
    el.innerHTML = this.cardHtml(model);
    return el;
  },
};
