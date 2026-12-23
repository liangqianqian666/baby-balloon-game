// rec-banner.js — 每局结束的配套推荐条（只链官方小小优趣，不存任何版权内容）
// 加载时包装 Difficulty.finishRound：先调用原函数并原样返回，再在页面底部弹一条可关的轻量推荐条（约 20 秒自动收起）
const CCmamaRecBanner = {
  OFFICIAL_URL: 'https://www.ukids.cn/',
  PREFIX: '配套推荐',
  AUTO_HIDE_MS: 20000,

  // 每游戏只给一个搜索关键词（用户自己去官方平台搜儿歌），不给内容文件
  RECS: {
    balloon: { keyword: 'Super Simple Songs', label: '去小小优趣搜 Super Simple Songs 儿歌' },
    sentence: { keyword: 'Super Simple Songs', label: '去小小优趣搜 Super Simple Songs 儿歌' },
    market: { keyword: 'food', label: '去小小优趣搜 food 儿歌' },
    action: { keyword: 'action song', label: '去小小优趣搜 action song 儿歌' },
  },

  recFor(gameId) {
    const rec = this.RECS[gameId];
    if (!rec) return null;
    return {
      gameId: gameId,
      keyword: rec.keyword,
      text: this.PREFIX + '：' + rec.label,
      href: this.url(),
    };
  },

  // 只链官方入口，不在外链里带任何内容文件或参数
  url() {
    return this.OFFICIAL_URL;
  },

  _timer: null,

  _injectStyle() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById('ccmama-rec-style')) return;
    const style = document.createElement('style');
    style.id = 'ccmama-rec-style';
    style.textContent = `
      .ccmama-rec {
        position: fixed; left: 10px; right: 10px; bottom: 10px; z-index: 8000;
        max-width: 480px; margin: 0 auto;
        display: flex; align-items: center; gap: 8px;
        background: #fffdf8; color: #133a73;
        border: 2px solid #133a73; border-radius: 14px;
        padding: 8px 10px 8px 12px;
        font-family: ui-rounded, "SF Pro Rounded", "PingFang SC", system-ui, sans-serif;
        box-shadow: 0 3px 0 rgba(19, 58, 115, .22);
      }
      .ccmama-rec-text { flex: 1; font-size: 12.5px; font-weight: 700; line-height: 1.4; }
      .ccmama-rec-cta {
        flex: none; display: inline-flex; align-items: center; text-decoration: none;
        background: #f5a65b; color: #133a73; border: 2px solid #133a73; border-radius: 999px;
        padding: 5px 11px; font-size: 12.5px; font-weight: 800; white-space: nowrap;
        box-shadow: 0 2px 0 #e2873a;
      }
      .ccmama-rec-close {
        flex: none; border: none; background: transparent; color: #4a5b7a;
        font-size: 18px; line-height: 1; padding: 2px 4px; cursor: pointer;
      }`;
    document.head.appendChild(style);
  },

  show(gameId) {
    const rec = this.recFor(gameId);
    if (!rec) return null;
    if (typeof document === 'undefined' || !document.body) return null;
    this._injectStyle();
    const old = document.getElementById('ccmama-rec');
    if (old && old.parentNode) old.parentNode.removeChild(old);

    const el = document.createElement('div');
    el.id = 'ccmama-rec';
    el.className = 'ccmama-rec';
    el.setAttribute('role', 'complementary');
    el.setAttribute('aria-label', '配套推荐');

    const text = document.createElement('span');
    text.className = 'ccmama-rec-text';
    text.textContent = rec.text;

    const cta = document.createElement('a');
    cta.className = 'ccmama-rec-cta';
    cta.href = rec.href;
    cta.target = '_blank';
    cta.rel = 'noopener';
    cta.textContent = '去小小优趣';
    cta.addEventListener('click', () => {
      if (typeof window !== 'undefined' && window.goatcounter && window.goatcounter.count) {
        window.goatcounter.count({ path: 'rec-click/' + gameId, title: 'CCmama rec click', event: true });
      }
    });

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'ccmama-rec-close';
    close.setAttribute('aria-label', '关闭推荐');
    close.textContent = '×';
    close.addEventListener('click', () => this.hide());

    el.appendChild(text);
    el.appendChild(cta);
    el.appendChild(close);
    document.body.appendChild(el);

    this._clearTimer();
    if (typeof setTimeout === 'function') {
      this._timer = setTimeout(() => this.hide(), this.AUTO_HIDE_MS);
    }
    return el;
  },

  hide() {
    this._clearTimer();
    if (typeof document === 'undefined') return;
    const el = document.getElementById('ccmama-rec');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  },

  _clearTimer() {
    if (this._timer !== null && typeof clearTimeout === 'function') clearTimeout(this._timer);
    this._timer = null;
  },

  // 只包一次；先调用原函数并原样返回，展示失败不影响游戏结算
  wrapDifficulty() {
    if (typeof Difficulty === 'undefined' || !Difficulty || typeof Difficulty.finishRound !== 'function') return false;
    if (Difficulty.finishRound.__ccmamaRecBanner) return false;
    const self = this;
    const orig = Difficulty.finishRound;
    const wrapped = function (gameId) {
      const result = orig.apply(this, arguments);
      try { self.show(gameId); } catch (e) {}
      return result;
    };
    wrapped.__ccmamaRecBanner = true;
    Difficulty.finishRound = wrapped;
    return true;
  },
};

CCmamaRecBanner.wrapDifficulty();
if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
  document.addEventListener('DOMContentLoaded', () => CCmamaRecBanner.wrapDifficulty());
}
