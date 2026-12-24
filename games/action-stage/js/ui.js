// ui.js — DOM 渲染与点按事件（只读状态，不持有业务状态）

const UI = {
  els: {},

  init() {
    this.els.home = document.getElementById('home-screen');
    this.els.play = document.getElementById('play-screen');
    this.els.settle = document.getElementById('settle-screen');
    this.els.profileList = document.getElementById('profile-list');
    this.els.progress = document.getElementById('progress');
    this.els.stage = document.getElementById('stage-cc');
    this.els.caption = document.getElementById('stage-caption');
    this.els.captionTag = document.getElementById('caption-tag');
    this.els.captionEn = document.getElementById('caption-en');
    this.els.captionCn = document.getElementById('caption-cn');
    this.els.options = document.getElementById('options');
    this.els.replay = document.getElementById('btn-replay');
    this.els.skip = document.getElementById('btn-skip');
    this.els.settleList = document.getElementById('settle-list');
    this.els.btnHome = document.getElementById('btn-home');
    this.els.btnAgain = document.getElementById('btn-again');
    this.els.btnSettleHome = document.getElementById('btn-settle-home');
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

  // 舞台大图：待命姿势（并作废未播完的动作队列，点屏跳过/换题后旧定时器不再改舞台）
  resetStage() {
    this._actionToken = (this._actionToken || 0) + 1;
    const img = this.els.stage;
    if (!img) return;
    img.className = 'stage-cc';
    img.src = COACH_IMG;
  },

  // 动作卡内容：单步一张图；两连并排两张图（按顺序）
  buildCardContent(phraseId) {
    const wrap = document.createElement('span');
    const steps = PHRASES[phraseId].steps;
    wrap.className = 'card-art' + (steps.length > 1 ? ' multi' : '');
    steps.forEach((step, i) => {
      if (i > 0) {
        const plus = document.createElement('span');
        plus.className = 'card-plus';
        plus.setAttribute('aria-hidden', 'true');
        wrap.appendChild(plus);
      }
      const img = document.createElement('img');
      img.src = ACTIONS[step].img;
      img.alt = '';
      img.draggable = false;
      wrap.appendChild(img);
    });
    return wrap;
  },

  renderPlay(session, handlers) {
    const item = ActionSession.current(session);
    if (!item) return;
    this.els.progress.textContent = (session.index + 1) + ' / ' + session.items.length;
    this.resetStage();
    this.hideCaption();
    // 点对揭晓：舞台下方出现英文 + 中文短语字幕（答错由 main 调 showCaption 说明点错的是哪张）
    if (session.revealed) this.showCaption(item.targetId);
    // 趁听口令的空档预载目标动图，点对揭晓时不白屏
    PHRASES[item.targetId].steps.forEach((step) => { new Image().src = ACTIONS[step].anim; });
    const wrong = ActionSession.wrongIds(session);
    const container = this.els.options;
    container.textContent = '';
    container.className = 'options n' + item.optionIds.length;
    if (this.els.skip) this.els.skip.hidden = session.revealed;
    if (this.els.replay) this.els.replay.hidden = session.revealed;
    item.optionIds.forEach((id) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'action-card';
      card.setAttribute('data-phrase', id);
      if (wrong.indexOf(id) >= 0) card.classList.add('is-wrong');
      if (session.revealed) {
        if (id === item.targetId) card.classList.add('is-target');
        else card.classList.add('is-dim');
      }
      card.appendChild(this.buildCardContent(id));
      // 阻止冒泡：否则本次点击会落到 play-screen 的「揭晓后点屏跳题」监听上，刚点对就立刻进下一题
      card.addEventListener('click', (e) => {
        e.stopPropagation();
        handlers.onPick(id);
      });
      container.appendChild(card);
    });
  },

  // 舞台下方字幕：英文短语 + 中文释义；tag 为可选小标签（答错时「Try again! 这张是」）
  showCaption(phraseId, tag) {
    const c = this.els.caption;
    const p = PHRASES[phraseId];
    if (!c || !p) return;
    this.els.captionTag.hidden = !tag;
    this.els.captionTag.textContent = tag || '';
    this.els.captionEn.textContent = p.text;
    this.els.captionCn.textContent = p.cn || '';
    c.hidden = false;
  },

  hideCaption() {
    if (this.els.caption) this.els.caption.hidden = true;
  },

  // 点错：该卡抖一下变灰（重渲染已禁用；这里只补抖一下的动画类）
  shakeCard(phraseId) {
    const card = this.els.options.querySelector('[data-phrase="' + phraseId + '"]');
    if (!card) return;
    card.classList.add('shake');
    setTimeout(() => card.classList.remove('shake'), 500);
  },

  // 点对后 CC 按顺序演动作：切到该动作循环动图（自带 1.4s 一圈，可循环多圈）；每段 stepMs
  playAction(steps, stepMs, onDone) {
    const img = this.els.stage;
    const token = (this._actionToken || 0) + 1;
    this._actionToken = token;
    let i = 0;
    const run = () => {
      if (token !== this._actionToken) return;
      if (i >= steps.length) {
        this.resetStage();
        if (onDone) onDone();
        return;
      }
      const id = steps[i];
      i += 1;
      img.src = ACTIONS[id].anim;
      setTimeout(run, stepMs);
    };
    run();
  },

  renderSettle(practicedIds) {
    const list = this.els.settleList;
    list.textContent = '';
    practicedIds.forEach((id) => {
      const p = PHRASES[id];
      if (!p) return;
      const li = document.createElement('li');
      li.textContent = p.text;
      list.appendChild(li);
    });
  },
};
