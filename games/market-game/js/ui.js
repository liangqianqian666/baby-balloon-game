// ui.js — DOM 渲染垫片：只读状态快照写 DOM，不修改游戏状态
const UI = {
  els: {},
  shelfButtons: {},
  _lastCueSeq: 0,

  init() {
    this.els = {
      startScreen: document.getElementById('start-screen'),
      completeScreen: document.getElementById('complete-screen'),
      gameScreen: document.getElementById('game-screen'),
      customerBubble: document.getElementById('customer-bubble'),
      orderText: document.getElementById('order-text'),
      hintText: document.getElementById('hint-text'),
      shelf: document.getElementById('shelf'),
      slots: document.getElementById('basket-slots'),
      checkout: document.getElementById('btn-checkout'),
      feedback: document.getElementById('checkout-feedback'),
    };
    this.shelfButtons = {};
    this._lastCueSeq = 0;
  },

  buildShelf(itemIds, onPick) {
    const ids = resolveItemIds(itemIds);
    const shelf = this.els.shelf;
    while (shelf.firstChild) shelf.removeChild(shelf.firstChild);
    this.shelfButtons = {};
    ids.forEach((id) => {
      const item = ITEMS[id];
      if (!item) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shelf-item';
      btn.dataset.itemId = id;
      btn.setAttribute('aria-label', item.en);

      const img = document.createElement('img');
      img.src = item.display;
      img.alt = item.en;
      img.draggable = false;

      const label = document.createElement('span');
      label.className = 'shelf-label';
      label.textContent = item.en;

      btn.appendChild(img);
      btn.appendChild(label);
      btn.addEventListener('click', () => onPick(id));
      shelf.appendChild(btn);
      this.shelfButtons[id] = btn;
    });
  },

  _animate(el, className) {
    if (!el) return;
    el.classList.remove(className);
    // 强制重排，让同名动画可以重新触发
    void el.offsetWidth;
    el.classList.add(className);
  },

  _renderCue(cue) {
    const hint = this.els.hintText;
    if (cue && cue.kind === CueKind.WRONG) {
      hint.hidden = false;
      hint.textContent = cue.text;
    } else {
      hint.hidden = true;
      hint.textContent = '';
    }
    if (!cue || cue.seq === this._lastCueSeq) return;
    this._lastCueSeq = cue.seq;
    if (cue.kind === CueKind.WRONG) this._animate(this.shelfButtons[cue.itemId], 'bounce');
    if (cue.kind === CueKind.FULL) this._animate(this.shelfButtons[cue.itemId], 'shake');
    if (cue.kind === CueKind.REPLAY) this._animate(this.els.customerBubble, 'pulse');
  },

  render(snap) {
    this.els.startScreen.hidden = snap.state !== GameState.IDLE;
    this.els.completeScreen.hidden = snap.state !== GameState.COMPLETE;
    this.els.gameScreen.hidden = snap.state === GameState.IDLE || snap.state === GameState.COMPLETE;
    if (!snap.order) {
      this._renderCue(null);
      return;
    }

    this.els.orderText.textContent = snap.orderText;

    const line = snap.order.lines[0];
    const item = ITEMS[line.itemId];
    const slots = this.els.slots;
    while (slots.firstChild) slots.removeChild(slots.firstChild);
    for (let i = 0; i < snap.slots; i++) {
      const slot = document.createElement('div');
      slot.className = i < snap.filled ? 'slot filled' : 'slot';
      if (i < snap.filled && item) {
        const img = document.createElement('img');
        img.src = item.display;
        img.alt = item.en;
        img.draggable = false;
        slot.appendChild(img);
      } else {
        const img = document.createElement('img');
        img.src = 'assets/icons/slot.svg';
        img.alt = '';
        img.draggable = false;
        img.className = 'slot-empty';
        slot.appendChild(img);
      }
      slots.appendChild(slot);
    }

    const feedback = this.els.feedback;
    if (snap.checkoutFeedback.length) {
      feedback.hidden = false;
      feedback.textContent = snap.checkoutFeedback.join(' ');
    } else {
      feedback.hidden = true;
      feedback.textContent = '';
    }

    this.els.checkout.disabled = snap.state !== GameState.READY;
    this._renderCue(snap.cue);
  },
};
