// CCmama 推广位：统一配置 + 自动挂载（页面里放 <div data-promo="<campaign>"></div>）
// PROMO_URL 为空 = 仍展示卡片但不可点（即将上线）；填上 https://sisilab.cn/ 后整卡可跳转并带 utm
const CCmamaPromo = {
  PROMO_URL: '',

  // 本地预览：PROMO_URL 为空时用 ?promo_preview=<url> 看推广卡（仅本机域名生效，线上不认）
  _baseUrl() {
    if (this.PROMO_URL) return this.PROMO_URL;
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
      return new URLSearchParams(location.search).get('promo_preview') || '';
    }
    return '';
  },

  campaignUrl(campaign) {
    const base = this._baseUrl();
    if (!base) return '';
    const url = new URL(base, location.href);
    url.searchParams.set('utm_source', 'free_games');
    url.searchParams.set('utm_medium', 'promo');
    url.searchParams.set('utm_campaign', campaign || 'hub');
    // 全站档位存在时附当前档位 s=，教练端可接续同一水平（保留 utm）
    if (typeof Difficulty !== 'undefined' && Difficulty && typeof Difficulty.current === 'function') {
      url.searchParams.set('s', Difficulty.current());
    }
    return url.toString();
  },

  _injectStyle() {
    if (document.getElementById('ccmama-promo-style')) return;
    const style = document.createElement('style');
    style.id = 'ccmama-promo-style';
    style.textContent = `
      .ccmama-promo {
        display: flex; flex-direction: column; gap: 2px;
        padding: 12px 18px; border-radius: 16px; border: 2px solid #133a73;
        background: #fff; color: #133a73; text-decoration: none;
        font-family: ui-rounded, "SF Pro Rounded", "PingFang SC", system-ui, sans-serif;
        box-shadow: 0 4px 0 rgba(19, 58, 115, .22);
      }
      .ccmama-promo strong { font-size: 15px; }
      .ccmama-promo span { font-size: 13px; color: #4a5b7a; }
      /* 上线前置灰：灰底灰字表示暂时不可用，只显示上线日期 */
      .ccmama-promo .ccmama-promo-cta {
        display: inline-flex; align-items: center; justify-content: center; gap: 5px;
        align-self: flex-start; margin-top: 8px;
        background: #e2e6ee; border: 2px solid #9aa6ba; border-radius: 999px;
        padding: 6px 14px; font-size: 13px; font-weight: 700; color: #5a6b85;
      }
      a.ccmama-promo:active { transform: translateY(2px); box-shadow: 0 2px 0 rgba(19, 58, 115, .22); }`;
    document.head.appendChild(style);
  },

  _mounted: [],

  mount() {
    const slots = document.querySelectorAll('[data-promo]');
    if (!slots.length) return;
    this._injectStyle();
    this._mounted = [];
    slots.forEach((slot) => {
      const campaign = slot.dataset.promo || 'hub';
      const href = this.campaignUrl(campaign);
      // 没有跳转地址时渲染成不可点的卡片（上线前也能看到引导）
      const el = document.createElement(href ? 'a' : 'div');
      el.className = 'ccmama-promo';
      if (href) {
        el.href = href;
        el.target = '_blank';
        el.rel = 'noopener';
      }
      el.innerHTML = '<strong>意见反馈</strong><span>陪孩子开口说英语？有反馈或建议，欢迎去 <u>CCmama 英语教练</u> 注册后告诉我们～</span><span class="ccmama-promo-cta"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" style="width:14px;height:14px;flex:none"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>1月20日开放</span>';
      if (href) {
        el.addEventListener('click', () => {
          if (window.goatcounter && window.goatcounter.count) {
            window.goatcounter.count({ path: 'promo-click/' + campaign, title: 'CCmama promo click', event: true });
          }
        });
      }
      slot.appendChild(el);
      this._mounted.push({ el: el, campaign: campaign, link: !!href });
    });
    // 档位切换后同步推广链接里的 s=（保留 utm）
    if (typeof Difficulty !== 'undefined' && Difficulty && typeof Difficulty.onChange === 'function') {
      Difficulty.onChange(() => this.refresh());
    }
  },

  refresh() {
    this._mounted.forEach((entry) => {
      if (!entry.link) return;
      const href = this.campaignUrl(entry.campaign);
      if (href) entry.el.href = href;
    });
  },
};

document.addEventListener('DOMContentLoaded', () => CCmamaPromo.mount());
