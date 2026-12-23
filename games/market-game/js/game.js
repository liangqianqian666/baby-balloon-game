// game.js — 显式状态机与游戏逻辑（纯逻辑，依赖注入：rng / scheduler / speaker / onChange）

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

const CueKind = {
  WRONG: 'wrong',
  FULL: 'full',
  REPLAY: 'replay',
};

function copyCue(cue) {
  return cue ? { kind: cue.kind, itemId: cue.itemId, text: cue.text, seq: cue.seq } : null;
}

class Game {
  constructor(options) {
    const opts = options || {};
    this._rng = opts.rng || Math.random;
    this._scheduler = opts.scheduler || {
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (id) => clearTimeout(id),
    };
    this._speaker = opts.speaker || { speak: () => {}, stop: () => {} };
    this._onChange = opts.onChange || null;
    this._onComplete = opts.onComplete || null;
    this._now = opts.now || (() => Date.now());
    this._itemIds = opts.itemIds && opts.itemIds.length ? resolveItemIds(opts.itemIds) : null;
    this.state = GameState.IDLE;
    this.orders = [];
    this.orderIndex = 0;
    this.order = null;
    this.orderId = 0;          // 订单代际：切单/回首页/销毁自增，拦截过期回调
    this.filled = 0;
    this.wrongTaps = 0;
    this.checkoutFeedback = [];
    this.cue = null;           // 最近一次界面提示/动画线索
    this._cueSeq = 0;
    this.results = [];         // 已完成订单的统计（供结果透传）
    this.finishedAt = 0;
    this._timers = new Set();  // 托管定时器：切单/回首页/销毁统一清空
  }

  _notify() {
    if (this._onChange) this._onChange();
  }

  _resetSession() {
    this.orders = [];
    this.orderIndex = 0;
    this.order = null;
    this.filled = 0;
    this.wrongTaps = 0;
    this.checkoutFeedback = [];
    this.cue = null;
    this.results = [];
    this.finishedAt = 0;
  }

  // 状态机唯一入口：非法转换拦截并返回 false
  setState(next) {
    const allowed = GameState.TRANSITIONS[this.state] || [];
    if (!allowed.includes(next)) return false;
    this.state = next;
    if (next === GameState.IDLE) {
      this.orderId += 1;
      this._clearTimers();
      this._speaker.stop();
      this._resetSession();
    }
    this._notify();
    return true;
  }

  _schedule(fn, ms) {
    const orderId = this.orderId;
    const id = this._scheduler.setTimeout(() => {
      this._timers.delete(id);
      if (orderId !== this.orderId) return;
      fn();
    }, ms);
    this._timers.add(id);
    return id;
  }

  _clearTimers() {
    this._timers.forEach((id) => this._scheduler.clearTimeout(id));
    this._timers.clear();
  }

  _announceOrder() {
    if (this.order) this._speaker.speak(orderText(this.order));
  }

  _scheduleIntro() {
    this._schedule(() => {
      if (this.state === GameState.ORDER_INTRO) this.beginPicking();
    }, CONFIG.introDelayMs);
  }

  _setCue(kind, itemId, text) {
    this._cueSeq += 1;
    this.cue = { kind, itemId: itemId || null, text: text || '', seq: this._cueSeq };
    return this.cue;
  }

  startSession() {
    if (this.state !== GameState.IDLE) return false;
    this.orderId += 1;
    this.orders = generateSession(this._rng, this._itemIds);
    this.orderIndex = 0;
    this.order = this.orders[0];
    this.filled = 0;
    this.wrongTaps = 0;
    this.checkoutFeedback = [];
    this.cue = null;
    this.results = [];
    this.finishedAt = 0;
    if (this._speaker.preload) this._speaker.preload(this.orders);
    if (!this.setState(GameState.ORDER_INTRO)) return false;
    this._announceOrder();
    this._scheduleIntro();
    return true;
  }

  beginPicking() {
    if (this.state !== GameState.ORDER_INTRO) return false;
    this._clearTimers();
    return this.setState(GameState.PICKING);
  }

  tapItem(itemId) {
    if (!this.order) return false;
    if (this.state === GameState.READY) {
      this._setCue(CueKind.FULL, itemId, '');
      this._notify();
      return false;
    }
    if (this.state !== GameState.PICKING) return false;
    const line = this.order.lines[0];
    if (!line) return false;
    if (itemId !== line.itemId) {
      const tapped = ITEMS[itemId];
      if (!tapped) return false;
      this.wrongTaps += 1;
      const text = PHRASES.wrongHint(tapped);
      this._setCue(CueKind.WRONG, itemId, text);
      this._speaker.speak(text);
      this._notify();
      return false;
    }
    if (this.filled >= line.qty) return false;
    this.filled += 1;
    this.cue = null;
    if (this.filled === line.qty) {
      this.setState(GameState.READY);
    } else {
      this._notify();
    }
    return true;
  }

  replayOrder() {
    if (!this.order) return false;
    const state = this.state;
    if (state !== GameState.ORDER_INTRO && state !== GameState.PICKING && state !== GameState.READY) {
      return false;
    }
    const text = orderText(this.order);
    this._setCue(CueKind.REPLAY, null, '');
    this._speaker.speak(text);
    this._notify();
    return true;
  }

  tapCheckout() {
    if (this.state !== GameState.READY || !this.order) return false;
    const line = this.order.lines[0];
    this.checkoutFeedback = checkoutPhrases(this._rng);
    this.cue = null;
    this.results.push({
      lines: [{ itemId: line.itemId, qty: line.qty }],
      template: this.order.template,
      wrongTaps: this.wrongTaps,
      firstTry: this.wrongTaps === 0,
    });
    if (!this.setState(GameState.CHECKOUT)) return false;
    this._speaker.speak(this.checkoutFeedback.join(' '));
    this._schedule(() => {
      if (this.state === GameState.CHECKOUT) this.nextOrder();
    }, CONFIG.orderAdvanceDelayMs);
    return true;
  }

  nextOrder() {
    if (this.state !== GameState.CHECKOUT) return false;
    this._clearTimers();
    this.checkoutFeedback = [];
    this.cue = null;
    this.orderId += 1;
    if (this.orderIndex + 1 >= this.orders.length) {
      this.order = null;
      this.filled = 0;
      this.wrongTaps = 0;
      this.finishedAt = this._now();
      const ok = this.setState(GameState.COMPLETE);
      if (ok && this._onComplete) this._onComplete(this.getResult());
      return ok;
    }
    this.orderIndex += 1;
    this.order = this.orders[this.orderIndex];
    this.filled = 0;
    this.wrongTaps = 0;
    if (!this.setState(GameState.ORDER_INTRO)) return false;
    this._announceOrder();
    this._scheduleIntro();
    return true;
  }

  getResult() {
    return buildResult({
      itemIds: resolveItemIds(this._itemIds),
      ordersTotal: this.orders.length || CONFIG.ordersPerSession,
      results: this.results,
      finishedAt: this.finishedAt,
    });
  }

  playAgain() {
    if (this.state !== GameState.COMPLETE && this.state !== GameState.IDLE) return false;
    if (this.state !== GameState.IDLE) this.setState(GameState.IDLE);
    return this.startSession();
  }

  backToStart() {
    if (this.state === GameState.IDLE) return false;
    return this.setState(GameState.IDLE);
  }

  destroy() {
    if (this.state !== GameState.IDLE) {
      this.setState(GameState.IDLE);
      return;
    }
    this.orderId += 1;
    this._clearTimers();
    this._speaker.stop();
    this._resetSession();
  }

  snapshot() {
    return {
      state: this.state,
      order: this.order,
      orderText: this.order ? orderText(this.order) : '',
      slots: this.order ? this.order.lines[0].qty : 0,
      filled: this.filled,
      checkoutFeedback: this.checkoutFeedback.slice(),
      wrongTaps: this.wrongTaps,
      cue: copyCue(this.cue),
    };
  }
}
