// listen.js — 听单 / 熏听模式核心逻辑（无 DOM，可 Node vm 单测；DOM 接线见根 listen.html）
// 队列按当前档位从词库选题单生成（manifest 无音源的句子跳过），播放引擎可注入音频与定时器。

const Listen = {
  TIERS: ['S1', 'S2', 'S3'],
  TIMERS: [
    { min: 10, label: '10 分钟' },
    { min: 15, label: '15 分钟' },
    { min: 20, label: '20 分钟' },
    { min: 0, label: '不限' },
  ],
  DEFAULT_TIMER_MIN: 15,
  DEFAULT_TIER: 'S1',
  GAP_MS: 900, // 句间停顿

  normalizeTier(tier) {
    const t = typeof tier === 'string' ? tier.trim().toUpperCase() : '';
    return this.TIERS.indexOf(t) >= 0 ? t : this.DEFAULT_TIER;
  },

  // 定时选项：非法/缺失回退默认（0 = 不限）
  normalizeTimer(min) {
    const n = Number(min);
    return this.TIMERS.some((t) => t.min === n) ? n : this.DEFAULT_TIMER_MIN;
  },

  // 定时毫秒数；0 = 不限
  timerMs(min) {
    const n = this.normalizeTimer(min);
    return n > 0 ? n * 60 * 1000 : 0;
  },

  // 秒 → "m:ss"
  formatTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  },

  // 词条有效档：优先回调（levels.js 的 wordTier），其次词条自带 tier
  tierOfWord(word, tierOf) {
    if (typeof tierOf === 'function') {
      try { return tierOf(word); } catch (e) {}
    }
    if (word && word.tier) return word.tier;
    return 'S2';
  },

  // Fisher-Yates；rng 可注入保证单测结果稳定
  shuffle(list, rng) {
    const arr = list.slice();
    const rnd = typeof rng === 'function' ? rng : Math.random;
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  },

  // 从词库 + 选题单生成某档候选句池（输入纯数据，便于单测）：
  //   words:    id → 词条（levels.js 的 WORDS）
  //   levels:   专题 key → 选题单（用 wordIds + prompt(item)）
  //   manifest: 句子文本 → mp3 文件名
  //   tier:     'S1' | 'S2' | 'S3'
  //   tierOf:   (word) => tier（levels.js 的 wordTier）
  //   rng:      随机函数
  // 只保留词条有效档 === tier 且 manifest 有音源的句子；按文本去重；洗牌后保证相邻不同句
  buildQueue(opts) {
    const o = opts || {};
    const words = o.words || {};
    const levels = o.levels || {};
    const manifest = o.manifest || {};
    const tier = this.normalizeTier(o.tier);
    const rnd = typeof o.rng === 'function' ? o.rng : Math.random;
    const queue = [];
    const seen = {};
    Object.keys(levels).forEach((levelKey) => {
      const lv = levels[levelKey];
      if (!lv || !Array.isArray(lv.wordIds)) return;
      lv.wordIds.forEach((id) => {
        const w = words[id];
        if (!w) return;
        if (this.tierOfWord(w, o.tierOf) !== tier) return;
        let text = '';
        try {
          text = typeof lv.prompt === 'function' ? lv.prompt(w) : '';
        } catch (e) {
          text = '';
        }
        if (typeof text !== 'string' || !text.trim()) return;
        text = text.trim();
        if (!Object.prototype.hasOwnProperty.call(manifest, text)) return; // 缺音频直接跳过
        if (seen[text]) return;
        seen[text] = true;
        queue.push({ text: text, file: manifest[text], wordId: w.id || id, levelKey: levelKey });
      });
    });
    const shuffled = this.shuffle(queue, rnd);
    // 极端 rng 下也避免相邻重复（文本已去重时天然成立，此处兜底）
    for (let i = 1; i < shuffled.length; i++) {
      if (shuffled[i].text !== shuffled[i - 1].text) continue;
      for (let j = i + 1; j < shuffled.length; j++) {
        if (shuffled[j].text !== shuffled[i - 1].text) {
          const tmp = shuffled[i];
          shuffled[i] = shuffled[j];
          shuffled[j] = tmp;
          break;
        }
      }
    }
    return shuffled;
  },

  // 队列步进：循环回绕；跳过与当前句同文本的下一项（不连续重复同一句）
  nextIndex(queue, current, dir) {
    const n = Array.isArray(queue) ? queue.length : 0;
    if (!n) return -1;
    if (n === 1) return 0;
    const d = dir < 0 ? -1 : 1;
    const valid = current >= 0 && current < n;
    const curText = valid ? queue[current].text : null;
    let i = valid ? current : (d > 0 ? -1 : 0);
    for (let step = 0; step < n; step++) {
      i = ((i + d) % n + n) % n;
      if (queue[i].text !== curText) return i;
    }
    return ((current + d) % n + n) % n;
  },

  // 播放引擎（音频/定时器可注入，核心无 DOM）
  //   opts.queue: [{ text, file, ... }]
  //   opts.play(item, done): 开始播放，播完调 done；opts.stop(fade): 停止（fade=true 供页面淡出）
  //   opts.setTimer(fn, ms) / opts.clearTimer(id) / opts.now()
  //   opts.onItem(item, index, total) / opts.onState(state) / opts.onExpire()
  createEngine(opts) {
    const o = opts || {};
    const queue = Array.isArray(o.queue) ? o.queue.slice() : [];
    const gapMs = typeof o.gapMs === 'number' && o.gapMs >= 0 ? o.gapMs : this.GAP_MS;
    const play = typeof o.play === 'function' ? o.play : function () {};
    const stop = typeof o.stop === 'function' ? o.stop : function () {};
    const setTimer = typeof o.setTimer === 'function'
      ? o.setTimer
      : function (fn, ms) { return setTimeout(fn, ms); };
    const clearTimer = typeof o.clearTimer === 'function'
      ? o.clearTimer
      : function (id) { clearTimeout(id); };
    const now = typeof o.now === 'function' ? o.now : function () { return Date.now(); };
    const onItem = typeof o.onItem === 'function' ? o.onItem : function () {};
    const onState = typeof o.onState === 'function' ? o.onState : function () {};
    const onExpire = typeof o.onExpire === 'function' ? o.onExpire : function () {};

    let token = 0;
    let gapId = null;
    let expiryId = null;
    let expiryAt = 0;

    const engine = {
      queue: queue,
      index: -1,
      playing: false,
      timerMin: this.normalizeTimer(o.timerMin),
      remainingMs: 0, // 暂停/未启动时保留的定时剩余；0 且正在播 = 不限时

      state() {
        if (this.playing) return 'playing';
        return this.index >= 0 ? 'paused' : 'idle';
      },

      _emit() { onState(this.state()); },

      _clearGap() {
        if (gapId !== null) { clearTimer(gapId); gapId = null; }
      },

      _clearExpiry() {
        if (expiryId !== null) { clearTimer(expiryId); expiryId = null; }
      },

      _stopAudio() {
        token++;
        this._clearGap();
        stop(false);
      },

      _armExpiry() {
        const ms = Listen.timerMs(this.timerMin);
        this._clearExpiry();
        if (!ms) { this.remainingMs = 0; expiryAt = 0; return; }
        if (this.remainingMs <= 0) this.remainingMs = ms;
        expiryAt = now() + this.remainingMs;
        expiryId = setTimer(() => {
          expiryId = null;
          this.remainingMs = 0;
          this.expire();
        }, this.remainingMs);
      },

      _pauseExpiry() {
        if (expiryId !== null) {
          expiryAt = Math.max(0, expiryAt - now());
          this.remainingMs = expiryAt;
          this._clearExpiry();
        }
      },

      _playCurrent() {
        if (!this.queue.length) return false;
        if (this.index < 0 || this.index >= this.queue.length) this.index = 0;
        const cur = this.index;
        const item = this.queue[cur];
        const my = ++token;
        this._clearGap();
        onItem(item, cur, this.queue.length);
        play(item, () => {
          if (my !== token || !this.playing) return; // 过期回调（已暂停/切句）忽略
          if (gapMs > 0) {
            gapId = setTimer(() => {
              gapId = null;
              if (my !== token || !this.playing) return;
              this.index = Listen.nextIndex(this.queue, this.index, 1);
              this._playCurrent();
            }, gapMs);
          } else {
            this.index = Listen.nextIndex(this.queue, this.index, 1);
            this._playCurrent();
          }
        });
        return true;
      },

      start() {
        if (!this.queue.length) return false;
        if (this.playing) return true;
        this.playing = true;
        if (this.index < 0 || this.index >= this.queue.length) this.index = 0;
        this._armExpiry();
        this._playCurrent();
        this._emit();
        return true;
      },

      pause() {
        if (!this.playing) return false;
        this.playing = false;
        this._pauseExpiry();
        this._stopAudio();
        this._emit();
        return true;
      },

      toggle() {
        return this.playing ? this.pause() : this.start();
      },

      _jump(dir) {
        if (!this.queue.length) return false;
        this._stopAudio();
        this.index = Listen.nextIndex(this.queue, this.index, dir);
        if (this.playing) {
          this._playCurrent();
        } else {
          onItem(this.queue[this.index], this.index, this.queue.length);
        }
        this._emit();
        return true;
      },

      next() { return this._jump(1); },
      prev() { return this._jump(-1); },

      // 切定时：正在播则立即按新时长重排，暂停/未播则下次开始用新时长
      setTimer(min) {
        const m = Listen.normalizeTimer(min);
        this.timerMin = m;
        this.remainingMs = 0;
        if (this.playing) this._armExpiry();
        else this._clearExpiry();
        this._emit();
        return m;
      },

      // 剩余定时毫秒；不限时返回 0
      remaining() {
        if (!Listen.timerMs(this.timerMin)) return 0;
        if (expiryId !== null) return Math.max(0, expiryAt - now());
        return Math.max(0, this.remainingMs);
      },

      // 到点：淡出停播（stop(true)），回到暂停态可再次点播放
      expire() {
        this._clearExpiry();
        token++;
        this._clearGap();
        stop(true);
        this.playing = false;
        this.remainingMs = 0;
        this._emit();
        onExpire();
        return true;
      },

      destroy() {
        this.playing = false;
        this._clearExpiry();
        this._stopAudio();
        this.index = -1;
      },
    };

    return engine;
  },

  // ---- 听单中英对照 & VIP 句子听单（纯函数，供根 listen.html 与单测用） ----

  // 词 / 短语听单的中文小字：取词条中文释义（只显示不播报）
  zhForWordItem(item, words) {
    if (!item) return '';
    const w = words && item.wordId ? words[item.wordId] : null;
    return w && typeof w.cn === 'string' ? w.cn : '';
  },

  // 句型拼图句子 → 中文小字（由词库中文释义拼出；认不出返回空串）
  zhForSentenceGameSentence(text, words) {
    const t = String(text || '').trim();
    const list = Object.keys(words || {}).map((id) => Object.assign({ id: id }, words[id]));
    const byEn = (en) => list.find((w) => w.en === en || (w.plural && w.plural === en)) || null;
    if (t.indexOf(' ') < 0) {
      const direct = byEn(t);
      if (direct) return direct.cn;
    }
    let m = /^I want (one hundred|\S+) (.+)\.$/.exec(t);
    if (m) {
      const num = m[1] === 'one hundred'
        ? { cn: '一百' }
        : (list.find((w) => w.en === m[1] && w.tags && w.tags[0] === 'numbers') || list.find((w) => w.en === m[1]));
      const noun = byEn(m[2]);
      if (num && noun) return '我想要' + num.cn + '个' + noun.cn + '。';
      return '';
    }
    m = /^I see (.+)\.$/.exec(t);
    if (m) {
      let rest = m[1].replace(/^(a|an) /, '');
      let color = null;
      const colorWord = list.find((w) => w.tags && w.tags[0] === 'colors' && rest.indexOf(w.en + ' ') === 0);
      if (colorWord) { color = colorWord; rest = rest.slice(colorWord.en.length + 1); }
      const noun = byEn(rest);
      if (noun) return '我看见' + (color ? color.cn + '的' : '') + noun.cn + '。';
      return '';
    }
    m = /^I like (.+)\.$/.exec(t);
    if (m) {
      const w = byEn(m[1]);
      if (w) return '我喜欢' + w.cn + '。';
    }
    return '';
  },

  // 迷你超市句子 → 中文小字
  zhForMarketSentence(text, items) {
    const t = String(text || '').trim();
    const qty = { one: '一', two: '二', three: '三', four: '四', five: '五' };
    const list = Object.keys(items || {}).map((id) => items[id]);
    const byEn = (en) => list.find((it) => it.en === en || (it.plural && it.plural === en)) || null;
    let m = /^I want (\w+) (.+), please\.$/.exec(t);
    if (m) {
      const item = byEn(m[2]);
      if (item && qty[m[1]]) return '我想要' + qty[m[1]] + '个' + item.cn + '，谢谢。';
      return '';
    }
    m = /^Can I have (\w+) (.+)\?$/.exec(t);
    if (m) {
      const item = byEn(m[2]);
      if (item && qty[m[1]]) return '我可以要' + qty[m[1]] + '个' + item.cn + '吗？';
      return '';
    }
    m = /^Oh, that's (?:a|an) (.+)!$/.exec(t);
    if (m) {
      const item = byEn(m[1]);
      if (item) return '哦，那是' + item.cn + '！';
    }
    return '';
  },

  // 句子听单：合并句型拼图 / 迷你超市 / 动作舞台现有音源；缺音源（无对应 mp3）自动跳过
  // sources: [{ base, manifest, zh(text), source }] → [{ text, cn, file, base, source }]
  buildSentenceQueue(sources, opts) {
    const o = opts || {};
    const rng = typeof o.rng === 'function' ? o.rng : Math.random;
    const seen = {};
    const queue = [];
    (Array.isArray(sources) ? sources : []).forEach((src, si) => {
      const manifest = (src && src.manifest) || {};
      const base = (src && src.base) || '';
      const zh = src && typeof src.zh === 'function' ? src.zh : function () { return ''; };
      Object.keys(manifest).forEach((text) => {
        const file = manifest[text];
        if (!file || typeof file !== 'string') return;
        if (seen[text]) return;
        seen[text] = true;
        let cn = '';
        try { cn = String(zh(text) || ''); } catch (e) { cn = ''; }
        queue.push({ text: text, cn: cn, file: file, base: base, source: src && src.source ? src.source : ('src' + si) });
      });
    });
    return this.shuffle(queue, rng);
  },
};
