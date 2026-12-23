// CCmama 推广位：统一配置 + 自动挂载（页面里放 <div data-promo="<campaign>"></div>）
// PROMO_URL 为空 = 所有推广位自动隐藏；sisilab.cn 备案/nginx 放通后改成 https://sisilab.cn/ 即生效
const CCmamaPromo = {
  PROMO_URL: '',

  campaignUrl(campaign) {
    if (!this.PROMO_URL) return '';
    const url = new URL(this.PROMO_URL, location.href);
    url.searchParams.set('utm_source', 'free_games');
    url.searchParams.set('utm_medium', 'promo');
    url.searchParams.set('utm_campaign', campaign || 'hub');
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
      .ccmama-promo:active { transform: translateY(2px); box-shadow: 0 2px 0 rgba(19, 58, 115, .22); }`;
    document.head.appendChild(style);
  },

  mount() {
    const slots = document.querySelectorAll('[data-promo]');
    if (!slots.length) return;
    if (!this.PROMO_URL) {
      slots.forEach((slot) => slot.remove());
      return;
    }
    this._injectStyle();
    slots.forEach((slot) => {
      const campaign = slot.dataset.promo || 'hub';
      const a = document.createElement('a');
      a.className = 'ccmama-promo';
      a.href = this.campaignUrl(campaign);
      a.target = '_blank';
      a.rel = 'noopener';
      a.innerHTML = '<strong>CCmama 英语教练</strong><span>陪孩子开口说英语 · 去看看 →</span>';
      a.addEventListener('click', () => {
        if (window.goatcounter && window.goatcounter.count) {
          window.goatcounter.count({ path: 'promo-click/' + campaign, title: 'CCmama promo click', event: true });
        }
      });
      slot.appendChild(a);
    });
  },
};

document.addEventListener('DOMContentLoaded', () => CCmamaPromo.mount());
