// ui.js — DOM 渲染与点按事件（只读状态，不持有业务状态）

const UI = {
  els: {},

  init() {
    this.els.home = document.getElementById('home-screen');
    this.els.play = document.getElementById('play-screen');
    this.els.settle = document.getElementById('settle-screen');
    this.els.modeButtons = document.getElementById('mode-buttons');
    this.els.profileList = document.getElementById('profile-list');
    this.els.progress = document.getElementById('progress');
    this.els.frame = document.getElementById('sentence-frame');
    this.els.options = document.getElementById('options');
    this.els.settleList = document.getElementById('settle-list');
    this.els.btnHome = document.getElementById('btn-home');
    this.els.btnAgain = document.getElementById('btn-again');
    this.els.btnSettleHome = document.getElementById('btn-settle-home');
  },

  // 录一句：绑定按钮事件 + 按 VoiceRecord.describe 的展示模型套用 DOM
  initRecord(handlers) {
    this.els.recordBar = document.getElementById('record-bar');
    this.els.btnRecord = document.getElementById('btn-record');
    this.els.recordLabel = document.getElementById('record-label');
    this.els.recordActions = document.getElementById('record-actions');
    this.els.btnPlayMine = document.getElementById('btn-play-mine');
    this.els.btnRecordAgain = document.getElementById('btn-record-again');
    this.els.recordHint = document.getElementById('record-hint');
    if (!this.els.recordBar) return;
    this.els.btnRecord.addEventListener('click', () => handlers.onTap());
    this.els.btnPlayMine.addEventListener('click', () => handlers.onPlay());
    this.els.btnRecordAgain.addEventListener('click', () => handlers.onAgain());
  },

  renderRecord(view) {
    const bar = this.els.recordBar;
    if (!bar) return;
    if (!view || !view.show) { bar.hidden = true; return; }
    bar.hidden = false;
    this.els.btnRecord.hidden = !view.main;
    this.els.btnRecord.disabled = !!view.mainDisabled;
    this.els.btnRecord.classList.toggle('recording', !!view.recording);
    if (view.main) this.els.recordLabel.textContent = view.label || '录一句';
    this.els.btnRecord.setAttribute('aria-label', view.recording ? '停止录音' : '录一句');
    this.els.recordActions.hidden = !view.actions;
    this.els.recordHint.hidden = !view.hint;
    this.els.recordHint.textContent = view.hint || '';
  },

  show(name) {
    this.els.home.hidden = name !== 'home';
    this.els.play.hidden = name !== 'play';
    this.els.settle.hidden = name !== 'settle';
  },

  // 首页本机档案：切换 + 新增按钮
  renderProfiles(profiles, current, handlers) {
    const container = this.els.profileList;
    container.textContent = '';
    profiles.forEach((name) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'profile-btn' + (name === current ? ' active' : '');
      btn.textContent = name;
      btn.addEventListener('click', () => handlers.onSwitch(name));
      container.appendChild(btn);
    });
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'profile-add-btn';
    add.textContent = '+';
    add.title = '添加新玩家';
    add.setAttribute('aria-label', '添加新玩家');
    add.addEventListener('click', () => handlers.onAdd());
    container.appendChild(add);
  },

  renderModes(onPick) {
    this.els.modeButtons.textContent = '';
    CONFIG.modes.forEach((mode) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mode-btn';
      const title = document.createElement('span');
      title.className = 'mode-title';
      title.textContent = mode.title;
      const sub = document.createElement('span');
      sub.className = 'mode-sub';
      sub.textContent = mode.sub;
      btn.appendChild(title);
      btn.appendChild(sub);
      btn.addEventListener('click', () => onPick(mode.id));
      this.els.modeButtons.appendChild(btn);
    });
  },

  // 渲染当前句：骨架 + 已填槽位；未填满时渲染当前槽位的候选词块
  renderPlay(session, handlers) {
    const built = SentenceSession.sentence(session);
    const complete = SentenceSession.complete(session);
    this.els.progress.textContent = `${session.index + 1} / ${session.items.length}`;

    this.els.frame.textContent = '';
    built.parts.forEach((part) => {
      if (!part.slot) {
        const span = document.createElement('span');
        span.className = 'frame-text';
        span.textContent = part.text;
        this.els.frame.appendChild(span);
        return;
      }
      const slotEl = document.createElement('button');
      slotEl.type = 'button';
      if (part.wordId) {
        slotEl.className = 'slot filled';
        slotEl.textContent = part.text;
        slotEl.addEventListener('click', () => handlers.onSlotTap(part.slot));
      } else {
        slotEl.className = 'slot empty';
        slotEl.textContent = '?';
        slotEl.disabled = true;
      }
      this.els.frame.appendChild(slotEl);
    });
    this.els.frame.className = complete ? 'frame-card complete' : 'frame-card';
    this.els.frame.onclick = complete
      ? (e) => { if (!(e.target && e.target.closest && e.target.closest('.slot'))) handlers.onReplay(); }
      : null;

    this.els.options.textContent = '';
    const slotKey = SentenceSession.currentSlot(session);
    if (!slotKey) return;
    const ids = SentenceSession.slotOptions(session, slotKey);
    const showLabel = session.showWordLabel !== false;
    ids.forEach((id) => {
      const tile = this.buildTile(id, showLabel);
      tile.addEventListener('click', () => handlers.onPick(id));
      this.els.options.appendChild(tile);
    });
  },

  // showLabel=false（S3 听音选图）：只显示图/色块/数字，不显示英文标签
  buildTile(id, showLabel) {
    const w = WORDS[id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tile';
    btn.setAttribute('data-word', id);
    const face = document.createElement('span');
    face.className = 'tile-face';
    if (w.color && !w.display) {
      face.classList.add('tile-swatch');
      face.style.background = w.color;
    } else if (w.display && w.display.startsWith('assets/')) {
      const img = document.createElement('img');
      img.src = w.display;
      img.alt = w.en;
      face.appendChild(img);
    } else if (/^[0-9A-Za-z ]+$/.test(w.display || '')) {
      face.classList.add('tile-text');
      face.textContent = w.display;
    } else {
      face.classList.add('tile-emoji');
      face.textContent = w.display;
    }
    btn.appendChild(face);
    if (showLabel !== false) {
      const label = document.createElement('span');
      label.className = 'tile-label';
      label.textContent = w.en;
      btn.appendChild(label);
    }
    return btn;
  },

  renderSettle(built, handlers) {
    this.els.settleList.textContent = '';
    built.forEach((text) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'settle-sentence';
      btn.textContent = text;
      li.appendChild(btn);
      this.els.settleList.appendChild(li);
    });
    this.els.settleList.onclick = (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('.settle-sentence') : null;
      if (btn) handlers.onReplay(btn.textContent);
    };
    this.els.btnAgain.onclick = handlers.onAgain;
    this.els.btnSettleHome.onclick = handlers.onHome;
  },
};
