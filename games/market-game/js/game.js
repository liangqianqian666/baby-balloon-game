// game.js — 显式状态机与游戏逻辑（纯逻辑，不触碰 DOM / 真实定时器）

const GameState = {
  IDLE: 'idle',
  ORDER_INTRO: 'order_intro',
  PICKING: 'picking',
  READY: 'ready',
  CHECKOUT: 'checkout',
  COMPLETE: 'complete',
  TRANSITIONS: {
    idle: ['order_intro'],
    order_intro: ['picking', 'idle'],
    picking: ['ready', 'idle'],
    ready: ['checkout', 'idle'],
    checkout: ['order_intro', 'complete', 'idle'],
    complete: ['idle'],
  },
};

class Game {
  constructor(options) {
    const opts = options || {};
    this._rng = opts.rng || Math.random;
    this.state = GameState.IDLE;
    this.orders = [];
    this.orderIndex = 0;
    this.order = null;
    this.filled = 0;
    this.checkoutFeedback = [];
  }

  // 状态机唯一入口：非法转换拦截并返回 false
  setState(next) {
    const allowed = GameState.TRANSITIONS[this.state] || [];
    if (!allowed.includes(next)) return false;
    this.state = next;
    return true;
  }

  startSession() {
    if (this.state !== GameState.IDLE) return false;
    this.orders = generateSession(this._rng);
    this.orderIndex = 0;
    this.order = this.orders[0];
    this.filled = 0;
    this.checkoutFeedback = [];
    return this.setState(GameState.ORDER_INTRO);
  }

  beginPicking() {
    return this.setState(GameState.PICKING);
  }

  tapItem(itemId) {
    if (this.state !== GameState.PICKING || !this.order) return false;
    const line = this.order.lines[0];
    if (!line || itemId !== line.itemId) return false;
    if (this.filled >= line.qty) return false;
    this.filled += 1;
    if (this.filled === line.qty) this.setState(GameState.READY);
    return true;
  }

  tapCheckout() {
    if (this.state !== GameState.READY) return false;
    this.checkoutFeedback = checkoutPhrases();
    return this.setState(GameState.CHECKOUT);
  }

  nextOrder() {
    if (this.state !== GameState.CHECKOUT) return false;
    this.checkoutFeedback = [];
    if (this.orderIndex + 1 >= this.orders.length) {
      return this.setState(GameState.COMPLETE);
    }
    this.orderIndex += 1;
    this.order = this.orders[this.orderIndex];
    this.filled = 0;
    return this.setState(GameState.ORDER_INTRO);
  }

  snapshot() {
    const complete = this.state === GameState.COMPLETE;
    return {
      state: this.state,
      order: complete ? null : this.order,
      orderText: !complete && this.order ? orderText(this.order) : '',
      slots: !complete && this.order ? this.order.lines[0].qty : 0,
      filled: complete ? 0 : this.filled,
      checkoutFeedback: this.checkoutFeedback.slice(),
    };
  }
}
