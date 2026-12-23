// placement.js — 定级小测试纯逻辑（选题/计分无 DOM，可 Node vm 单测；页面接线在 placement.html）
// 8 题：2 题 S1 词 / 2 题 S1–S2 过渡词 / 2 题 S2 词 / 2 题 S3 词；每题听英文 + 3 张图

const Placement = {
  BANDS: ['S1', 'S1S2', 'S2', 'S3'],
  PER_BAND: 2,
  TOTAL: 8,
  OPTION_COUNT: 3,
  // 计分阈值集中这里：答对 ≥7 → S3；4–6 → S2；0–3 → S1
  THRESHOLDS: { S3: 7, S2: 4 },
  // 干扰项借词顺序：同档优先，不足再借相邻档（S1–S2 过渡档两边都近）
  NEIGHBORS: {
    S1: ['S1S2', 'S2'],
    S1S2: ['S1', 'S2'],
    S2: ['S1S2', 'S3'],
    S3: ['S2'],
  },

  promptText(word) {
    const en = word && word.en ? String(word.en) : '';
    return 'Find the ' + en + '!';
  },

  // 预录音频键：气球词库现行录音是 'Find the X!'；短版 'Find X!' 仅作兜底
  voiceKeys(word) {
    const en = word && word.en ? String(word.en).toLowerCase() : '';
    return ['Find the ' + en + '!', 'Find ' + en + '!'];
  },

  _hasImage(w) {
    return !!(w && typeof w.display === 'string' && w.display.indexOf('assets/') === 0);
  },

  // 词条档带：wordTier 给 S1/S2/S3；S2 里所属专题也有 S1 词的算「S1–S2」过渡档
  bandOf(word, wordTier, s1Tags) {
    const t = wordTier(word);
    if (t !== 'S2') return t;
    const tag = word && word.tags && word.tags[0];
    return tag && s1Tags && s1Tags[tag] ? 'S1S2' : 'S2';
  },

  // 候选池：只收有图词条；manifest 可用时还要求有预录录音
  // manifest 传 null（加载失败/离线）时不筛录音，页面播不出会降级显示大字英文
  buildPool(words, wordTier, manifest) {
    const list = Array.isArray(words)
      ? words
      : Object.keys(words || {}).map((k) => words[k]);
    const s1Tags = {};
    list.forEach((w) => {
      if (w && w.tags && w.tags[0] && wordTier(w) === 'S1') s1Tags[w.tags[0]] = true;
    });
    const pool = [];
    const seen = {};
    list.forEach((w) => {
      if (!w || !w.id || seen[w.id] || !this._hasImage(w)) return;
      const band = this.bandOf(w, wordTier, s1Tags);
      if (this.BANDS.indexOf(band) < 0) return;
      const keys = this.voiceKeys(w);
      let voice = '';
      let voiceFile = '';
      if (manifest) {
        for (let i = 0; i < keys.length; i++) {
          if (manifest[keys[i]]) { voice = keys[i]; voiceFile = manifest[keys[i]]; break; }
        }
        if (!voice) return;
      } else {
        voice = keys[0];
      }
      seen[w.id] = true;
      pool.push({
        id: w.id,
        en: w.en,
        label: w.label,
        cn: w.cn,
        image: w.display,
        band: band,
        voice: voice,
        voiceFile: voiceFile,
      });
    });
    return pool;
  },

  _shuffle(list, rng) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  },

  _pickDistractors(pool, target, need, rng) {
    const out = [];
    const taken = {};
    taken[target.id] = true;
    const order = [target.band].concat(this.NEIGHBORS[target.band] || []);
    this.BANDS.forEach((b) => { if (order.indexOf(b) < 0) order.push(b); });
    order.forEach((band) => {
      if (out.length >= need) return;
      const cands = this._shuffle(pool.filter((w) => w && w.id && w.band === band && !taken[w.id]), rng);
      cands.forEach((w) => {
        if (out.length >= need || taken[w.id]) return;
        taken[w.id] = true;
        out.push(w);
      });
    });
    return out;
  },

  // 出题：每档取 PER_BAND 个不重复目标词；每题 3 个不重复选项（正确项位置随机）
  buildQuestions(pool, opts) {
    const o = opts || {};
    const rng = typeof o.rng === 'function' ? o.rng : Math.random;
    const src = Array.isArray(pool) ? pool.filter((w) => w && w.id && w.image) : [];
    const used = {};
    const questions = [];
    this.BANDS.forEach((band) => {
      const targets = this._shuffle(src.filter((w) => w.band === band), rng).slice(0, this.PER_BAND);
      targets.forEach((target) => {
        if (used[target.id]) return;
        used[target.id] = true;
        const distractors = this._pickDistractors(src, target, this.OPTION_COUNT - 1, rng);
        const choices = this._shuffle([target].concat(distractors), rng).map((w) => ({
          id: w.id,
          en: w.en,
          label: w.label,
          image: w.image,
          band: w.band,
          voice: w.voice,
          voiceFile: w.voiceFile,
          correct: w.id === target.id,
        }));
        let answerIndex = -1;
        choices.forEach((c, i) => { if (c.correct) answerIndex = i; });
        questions.push({
          band: band,
          target: {
            id: target.id,
            en: target.en,
            label: target.label,
            cn: target.cn,
            image: target.image,
            band: target.band,
            voice: target.voice,
            voiceFile: target.voiceFile,
          },
          prompt: this.promptText(target),
          options: choices,
          answerIndex: answerIndex,
        });
      });
    });
    return questions;
  },

  recommend(correct) {
    const n = typeof correct === 'number' && isFinite(correct) ? correct : 0;
    if (n >= this.THRESHOLDS.S3) return 'S3';
    if (n >= this.THRESHOLDS.S2) return 'S2';
    return 'S1';
  },

  // answers：每题选中的选项下标（未答/非法按答错）
  score(questions, answers) {
    const qs = Array.isArray(questions) ? questions : [];
    const as = Array.isArray(answers) ? answers : [];
    let correct = 0;
    qs.forEach((q, i) => {
      const pick = as[i];
      if (typeof pick === 'number' && pick === q.answerIndex) correct++;
    });
    return { correct: correct, total: qs.length, tier: this.recommend(correct) };
  },
};
