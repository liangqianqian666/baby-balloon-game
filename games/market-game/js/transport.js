// transport.js — 结算结果透传：本机存储 + CustomEvent + iframe postMessage
// 宿主自行校验 event.origin；payload 不含个人信息
const MarketTransport = {
  RESULT_KEY: 'market-last-result',
  EVENT_NAME: 'market-game:complete',
  MESSAGE_TYPE: 'market-game:complete',

  complete(result, options) {
    const opts = options || {};
    const storage = opts.storage !== undefined
      ? opts.storage
      : (typeof localStorage !== 'undefined' ? localStorage : null);
    const win = opts.window !== undefined
      ? opts.window
      : (typeof window !== 'undefined' ? window : null);

    if (storage) {
      try {
        storage.setItem(this.RESULT_KEY, JSON.stringify(result));
      } catch (e) {}
    }

    if (win && typeof win.dispatchEvent === 'function') {
      try {
        const event = typeof CustomEvent !== 'undefined'
          ? new CustomEvent(this.EVENT_NAME, { detail: result })
          : { type: this.EVENT_NAME, detail: result };
        win.dispatchEvent(event);
      } catch (e) {}
    }

    if (win && win.parent && win.parent !== win && typeof win.parent.postMessage === 'function') {
      try {
        win.parent.postMessage({ type: this.MESSAGE_TYPE, result }, '*');
      } catch (e) {}
    }

    return result;
  },
};
