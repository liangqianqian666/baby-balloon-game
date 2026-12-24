// ui.js — DOM 渲染与输入绑定（纯视图：只读会话快照，不写会话状态）
const PhonicsUI = {
  el: {},
  handlers: {},
  hinting: true,
  shownWordId: null,
  dotCount: 0,

  init(handlers) {
    this.handlers = handlers || {};
    const byId = (id) => document.getElementById(id);
    this.el = {
      stage: byId('stage'),
      dots: byId('round-dots'),
      tiles: Array.prototype.slice.call(document.querySelectorAll('.letter-tile')),
      slideBtn: byId('btn-slide'),
      skipBtn: byId('btn-skip'),
      roundEnd: byId('round-end'),
      replayBtn: byId('btn-replay'),
      result: byId('result'),
      resultPic: byId('result-pic'),
      resultWord: byId('result-word'),
    };
    this.el.tiles.forEach((btn, i) => {
      btn.addEventListener('click', () => {
        if (this.handlers.onLetter) this.handlers.onLetter(i);
      });
    });
    this.el.slideBtn.addEventListener('click', () => {
      if (this.handlers.onSlide) this.handlers.onSlide();
    });
    this.el.skipBtn.addEventListener('click', () => {
      if (this.handlers.onSkip) this.handlers.onSkip();
    });
    this.el.replayBtn.addEventListener('click', () => {
      this.hinting = false;
      if (this.handlers.onReplay) this.handlers.onReplay();
    });
  },

  stopHint() {
    this.hinting = false;
    if (this.el.stage) this.el.stage.classList.remove('is-hinting');
  },

  _syncDots(count) {
    if (this.dotCount === count) return;
    this.dotCount = count;
    const box = this.el.dots;
    while (box.firstChild) box.removeChild(box.firstChild);
    for (let i = 0; i < count; i++) {
      const dot = document.createElement('span');
      dot.className = 'dot';
      box.appendChild(dot);
    }
  },

  _renderResult(word, wordId) {
    if (this.shownWordId === wordId) return;
    this.shownWordId = wordId;
    const box = this.el.resultPic;
    while (box.firstChild) box.removeChild(box.firstChild);
    if (word.display && word.display.indexOf('assets/') === 0) {
      const img = document.createElement('img');
      img.src = word.display;
      img.alt = word.cn || '';
      img.className = 'result-img';
      box.appendChild(img);
    } else {
      const span = document.createElement('span');
      span.className = 'result-emoji';
      span.textContent = word.display || '';
      box.appendChild(span);
    }
    this.el.resultWord.textContent = wordId;
  },

  _clearResult() {
    this.shownWordId = null;
    const pic = this.el.resultPic;
    while (pic.firstChild) pic.removeChild(pic.firstChild);
    this.el.resultWord.textContent = '';
  },

  render(snap) {
    const el = this.el;
    if (!el.stage || !snap || !snap.word) return;
    const word = snap.word;
    el.tiles.forEach((tile, i) => {
      tile.textContent = word.graphemes[i] || '';
      tile.setAttribute('aria-label', '字母 ' + (word.graphemes[i] || ''));
    });
    el.stage.classList.toggle('is-sliding', snap.state === 'blending');
    el.stage.classList.toggle('is-revealed', !!snap.revealed);
    el.stage.classList.toggle('is-round-end', snap.state === 'roundEnd');
    el.stage.classList.toggle('is-hinting', this.hinting && snap.state === 'ready' && !snap.revealed);
    el.slideBtn.disabled = snap.state !== 'ready';
    el.skipBtn.disabled = snap.state === 'roundEnd';
    el.roundEnd.hidden = snap.state !== 'roundEnd';
    el.result.setAttribute('aria-hidden', snap.revealed ? 'false' : 'true');
    if (snap.revealed) {
      this._renderResult(word, snap.wordId);
    } else {
      this._clearResult();
    }
    this._syncDots(snap.roundSize);
    const dots = el.dots.children;
    for (let i = 0; i < dots.length; i++) {
      const done = snap.roundComplete || i < snap.roundIndex || (i === snap.roundIndex && snap.revealed);
      const current = !snap.roundComplete && i === snap.roundIndex && !snap.revealed;
      dots[i].className = 'dot' + (done ? ' is-done' : '') + (current ? ' is-current' : '');
    }
  },
};
