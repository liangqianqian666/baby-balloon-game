// ui.js — DOM 渲染垫片：只读状态快照写 DOM，不修改游戏状态
const UI = {
  els: {},

  init() {
    this.els = {
      startScreen: document.getElementById('start-screen'),
      completeScreen: document.getElementById('complete-screen'),
      gameScreen: document.getElementById('game-screen'),
      orderText: document.getElementById('order-text'),
      shelf: document.getElementById('shelf'),
      slots: document.getElementById('basket-slots'),
      checkout: document.getElementById('btn-checkout'),
      feedback: document.getElementById('checkout-feedback'),
    };
  },

  buildShelf(onPick) {
    const shelf = this.els.shelf;
    Object.keys(ITEMS).forEach((id) => {
      const item = ITEMS[id];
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
    });
  },

  render(snap) {
    this.els.startScreen.hidden = snap.state !== GameState.IDLE;
    this.els.completeScreen.hidden = snap.state !== GameState.COMPLETE;
    this.els.gameScreen.hidden = snap.state === GameState.IDLE || snap.state === GameState.COMPLETE;
    if (!snap.order) return;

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
  },
};
