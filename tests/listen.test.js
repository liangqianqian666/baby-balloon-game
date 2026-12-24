// 听单 / 熏听模式单测：档位选曲、队列边界、定时、播放引擎（依赖可注入）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const LISTEN_SRC = fs.readFileSync(path.join(root, 'shared', 'listen.js'), 'utf8');
const LEVELS_SRC = fs.readFileSync(path.join(root, 'games', 'pop-balloon', 'js', 'levels.js'), 'utf8');
const MANIFEST = JSON.parse(fs.readFileSync(
  path.join(root, 'games', 'pop-balloon', 'assets', 'voices', 'manifest.json'), 'utf8'
));

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function loadListen(withLevels) {
  const ctx = { console };
  vm.createContext(ctx);
  if (withLevels) vm.runInContext(LEVELS_SRC, ctx);
  vm.runInContext(LISTEN_SRC, ctx);
  const out = { ctx, Listen: vm.runInContext('Listen', ctx) };
  if (withLevels) {
    out.WORDS = vm.runInContext('WORDS', ctx);
    out.LEVELS = vm.runInContext('LEVELS', ctx);
    out.wordTier = vm.runInContext('wordTier', ctx);
  }
  return out;
}

function fakeClock() {
  let now = 0;
  let seq = 0;
  const timers = new Map();
  return {
    now: () => now,
    setTimer: (fn, ms) => {
      const id = ++seq;
      timers.set(id, { fn, at: now + ms });
      return id;
    },
    clearTimer: (id) => { timers.delete(id); },
    advance: (ms) => {
      const target = now + ms;
      while (true) {
        let nextId = null;
        let nextAt = Infinity;
        for (const [id, t] of timers) {
          if (t.at <= target && t.at < nextAt) { nextAt = t.at; nextId = id; }
        }
        if (nextId === null) break;
        const t = timers.get(nextId);
        timers.delete(nextId);
        now = t.at;
        t.fn();
      }
      now = target;
    },
    pending: () => timers.size,
  };
}

function makeHarness(extra) {
  const o = extra || {};
  const clock = fakeClock();
  const calls = { play: [], stop: [], states: [], items: [], expires: 0 };
  const dones = [];
  const engine = o.Listen.createEngine({
    queue: o.queue || [],
    timerMin: o.timerMin === undefined ? 0 : o.timerMin,
    gapMs: o.gapMs === undefined ? 1000 : o.gapMs,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    now: clock.now,
    play: (item, done) => { calls.play.push(item.text); dones.push(done); },
    stop: (fade) => { calls.stop.push(!!fade); },
    onItem: (item, i, total) => calls.items.push([item.text, i, total]),
    onState: (s) => calls.states.push(s),
    onExpire: () => { calls.expires++; },
  });
  return { engine, clock, calls, dones };
}

const Q3 = [
  { text: 'Find the cat!', file: 'a.mp3' },
  { text: 'Find the dog!', file: 'b.mp3' },
  { text: 'Find the bird!', file: 'c.mp3' },
];

test('listen.js：按档位选曲（levels.js 词库 + manifest 音源），三档互不串档', () => {
  const { Listen, WORDS, LEVELS, wordTier } = loadListen(true);
  const seenQueues = {};
  ['S1', 'S2', 'S3'].forEach((tier) => {
    const queue = Listen.buildQueue({
      words: WORDS, levels: LEVELS, manifest: MANIFEST, tier: tier, tierOf: wordTier, rng: seeded(7),
    });
    assert.ok(queue.length > 100, `${tier} 队列过短: ${queue.length}`);
    const expected = new Set();
    Object.keys(LEVELS).forEach((k) => {
      const lv = LEVELS[k];
      lv.wordIds.forEach((id) => {
        const w = WORDS[id];
        if (!w || wordTier(w) !== tier) return;
        const text = lv.prompt(w).trim();
        if (Object.prototype.hasOwnProperty.call(MANIFEST, text)) expected.add(text);
      });
    });
    assert.strictEqual(queue.length, expected.size, `${tier} 队列应等于本档有音源句子数`);
    const seen = new Set();
    queue.forEach((item, i) => {
      assert.ok(MANIFEST[item.text], `${tier} 句子无音源: ${item.text}`);
      assert.strictEqual(item.file, MANIFEST[item.text]);
      assert.strictEqual(wordTier(WORDS[item.wordId]), tier, `${tier} 混入其它档词条`);
      assert.ok(!seen.has(item.text), `${tier} 句子重复: ${item.text}`);
      seen.add(item.text);
      if (i > 0) assert.notStrictEqual(item.text, queue[i - 1].text, '相邻两句不能相同');
    });
    seenQueues[tier] = queue;
  });
  // 同种子可复现、换种子顺序不同
  const a = Listen.buildQueue({ words: WORDS, levels: LEVELS, manifest: MANIFEST, tier: 'S2', tierOf: wordTier, rng: seeded(42) });
  const b = Listen.buildQueue({ words: WORDS, levels: LEVELS, manifest: MANIFEST, tier: 'S2', tierOf: wordTier, rng: seeded(42) });
  assert.deepStrictEqual(a.map((x) => x.text), b.map((x) => x.text));
  const c = Listen.buildQueue({ words: WORDS, levels: LEVELS, manifest: MANIFEST, tier: 'S2', tierOf: wordTier, rng: seeded(99) });
  assert.notDeepStrictEqual(a.map((x) => x.text), c.map((x) => x.text));
  // 非法档位回退 S1
  const fallback = Listen.buildQueue({ words: WORDS, levels: LEVELS, manifest: MANIFEST, tier: 'S9', tierOf: wordTier, rng: seeded(7) });
  assert.strictEqual(fallback.length, seenQueues.S1.length);
});

test('listen.js：manifest 缺音频直接跳过、跨专题重复句去重', () => {
  const { Listen } = loadListen(false);
  const words = {
    apple: { id: 'apple', en: 'apple' },
    banana: { id: 'banana', en: 'banana' },
    cat: { id: 'cat', en: 'cat' },
  };
  const levels = {
    l1: { wordIds: ['apple', 'banana'], prompt: (w) => `Find the ${w.en}!` },
    l2: { wordIds: ['cat', 'apple'], prompt: (w) => `Find the ${w.en}!` },
  };
  const manifest = { 'Find the apple!': 'a.mp3', 'Find the banana!': 'b.mp3' }; // cat 无音源
  const queue = Listen.buildQueue({
    words, levels, manifest, tier: 'S1', tierOf: () => 'S1', rng: seeded(3),
  });
  assert.deepStrictEqual(Array.from(queue, (x) => x.text).sort(), ['Find the apple!', 'Find the banana!']);
  queue.forEach((item) => assert.strictEqual(item.file, manifest[item.text]));
  assert.strictEqual(Listen.buildQueue({ words, levels, manifest: {}, tier: 'S1', tierOf: () => 'S1' }).length, 0);
});

test('listen.js：队列步进边界（回绕 / 单句 / 空队列 / 跳过同句）', () => {
  const { Listen } = loadListen(false);
  const q = Q3;
  assert.strictEqual(Listen.nextIndex(q, 0, 1), 1);
  assert.strictEqual(Listen.nextIndex(q, 2, 1), 0);
  assert.strictEqual(Listen.nextIndex(q, 0, -1), 2);
  assert.strictEqual(Listen.nextIndex(q, 2, -1), 1);
  assert.strictEqual(Listen.nextIndex(q, -1, 1), 0);
  assert.strictEqual(Listen.nextIndex(q, -1, -1), 2);
  assert.strictEqual(Listen.nextIndex([Q3[0]], 0, 1), 0);
  assert.strictEqual(Listen.nextIndex([], 0, 1), -1);
  const dup = [{ text: 'A' }, { text: 'A' }, { text: 'B' }];
  assert.strictEqual(Listen.nextIndex(dup, 0, 1), 2, '下一句跳过重复同文本');
  assert.strictEqual(Listen.nextIndex(dup, 0, -1), 2, '上一句跳过重复同文本');
  const allSame = [{ text: 'A' }, { text: 'A' }];
  assert.strictEqual(Listen.nextIndex(allSame, 0, 1), 1);
});

test('listen.js：定时选项归一化与时间格式', () => {
  const { Listen } = loadListen(false);
  assert.strictEqual(Listen.normalizeTimer(10), 10);
  assert.strictEqual(Listen.normalizeTimer('20'), 20);
  assert.strictEqual(Listen.normalizeTimer(0), 0);
  assert.strictEqual(Listen.normalizeTimer(5), Listen.DEFAULT_TIMER_MIN);
  assert.strictEqual(Listen.normalizeTimer('nope'), Listen.DEFAULT_TIMER_MIN);
  assert.strictEqual(Listen.timerMs(10), 10 * 60 * 1000);
  assert.strictEqual(Listen.timerMs(0), 0);
  assert.strictEqual(Listen.timerMs(99), Listen.DEFAULT_TIMER_MIN * 60 * 1000);
  assert.strictEqual(Listen.formatTime(0), '0:00');
  assert.strictEqual(Listen.formatTime(65), '1:05');
  assert.strictEqual(Listen.formatTime(600), '10:00');
});

test('listen.js：播放引擎 — 播完自动下一句、循环回绕、切句忽略过期回调', () => {
  const { Listen } = loadListen(false);
  const h = makeHarness({ Listen, queue: Q3 });
  const e = h.engine;
  assert.strictEqual(e.start(), true);
  assert.deepStrictEqual(h.calls.play, ['Find the cat!']);
  assert.strictEqual(e.playing, true);
  assert.strictEqual(e.state(), 'playing');

  h.dones[0](); // 第一句播完 → 停 1 秒 → 自动下一句
  h.clock.advance(500);
  assert.deepStrictEqual(h.calls.play, ['Find the cat!']);
  h.clock.advance(600);
  assert.deepStrictEqual(h.calls.play, ['Find the cat!', 'Find the dog!']);

  // 未完就点下一句：立即切到 bird，旧 done 回调作废
  const stale = h.dones[1];
  e.next();
  assert.deepStrictEqual(h.calls.play, ['Find the cat!', 'Find the dog!', 'Find the bird!']);
  stale();
  h.clock.advance(1100);
  assert.deepStrictEqual(h.calls.play, ['Find the cat!', 'Find the dog!', 'Find the bird!']);

  // 最后一句播完回绕到第一句
  h.dones[h.dones.length - 1]();
  h.clock.advance(1100);
  assert.deepStrictEqual(h.calls.play, ['Find the cat!', 'Find the dog!', 'Find the bird!', 'Find the cat!']);
  assert.deepStrictEqual(h.calls.items[h.calls.items.length - 1], ['Find the cat!', 0, 3]);

  // 上一句：从头回绕到最后一句
  e.prev();
  assert.strictEqual(e.index, 2);
  assert.strictEqual(e.queue[e.index].text, 'Find the bird!');
});

test('listen.js：播放引擎 — 暂停/继续、切句不连续重复', () => {
  const { Listen } = loadListen(false);
  const h = makeHarness({ Listen, queue: Q3 });
  const e = h.engine;
  e.start();
  e.pause();
  assert.strictEqual(e.playing, false);
  assert.strictEqual(e.state(), 'paused');
  assert.strictEqual(h.calls.stop[h.calls.stop.length - 1], false);
  h.dones[0](); // 暂停后旧回调不能推进
  h.clock.advance(5000);
  assert.strictEqual(h.calls.play.length, 1);

  // 暂停时切句只更新展示，不出声
  e.next();
  assert.strictEqual(e.index, 1);
  assert.strictEqual(h.calls.play.length, 1);
  assert.deepStrictEqual(h.calls.items[h.calls.items.length - 1], ['Find the dog!', 1, 3]);

  // 继续播放当前句
  e.start();
  assert.deepStrictEqual(h.calls.play, ['Find the cat!', 'Find the dog!']);
  assert.strictEqual(e.state(), 'playing');

  // 相邻同文本队列：next 跳过重复
  const dupHarness = makeHarness({
    Listen,
    queue: [{ text: 'A', file: 'a.mp3' }, { text: 'A', file: 'a.mp3' }, { text: 'B', file: 'b.mp3' }],
  });
  dupHarness.engine.start();
  dupHarness.engine.next();
  assert.strictEqual(dupHarness.engine.queue[dupHarness.engine.index].text, 'B');
});

test('listen.js：播放引擎 — 空队列不崩', () => {
  const { Listen } = loadListen(false);
  const h = makeHarness({ Listen, queue: [] });
  assert.strictEqual(h.engine.start(), false);
  assert.strictEqual(h.engine.next(), false);
  assert.strictEqual(h.engine.prev(), false);
  assert.strictEqual(h.engine.playing, false);
  assert.strictEqual(h.engine.state(), 'idle');
  assert.strictEqual(h.calls.play.length, 0);
});

test('listen.js：定时关闭 — 到点淡出停播（stop(true)）、可再次开始重新计时', () => {
  const { Listen } = loadListen(false);
  const h = makeHarness({ Listen, queue: Q3, timerMin: 10 });
  const e = h.engine;
  e.start();
  assert.strictEqual(e.remaining(), 10 * 60 * 1000);
  h.clock.advance(10 * 60 * 1000 - 1);
  assert.strictEqual(h.calls.expires, 0);
  h.clock.advance(1);
  assert.strictEqual(h.calls.expires, 1);
  assert.strictEqual(h.calls.stop[h.calls.stop.length - 1], true, '到点应走淡出停播');
  assert.strictEqual(e.playing, false);
  assert.strictEqual(e.state(), 'paused');
  assert.strictEqual(e.remaining(), 0);

  // 再次开始：完整 10 分钟重新计时
  e.start();
  assert.strictEqual(e.remaining(), 10 * 60 * 1000);
  h.clock.advance(10 * 60 * 1000);
  assert.strictEqual(h.calls.expires, 2);
});

test('listen.js：定时关闭 — 播放中改时长、暂停保留剩余、不限时不到点', () => {
  const { Listen } = loadListen(false);
  const h = makeHarness({ Listen, queue: Q3, timerMin: 10 });
  const e = h.engine;
  e.start();
  h.clock.advance(60 * 1000);
  assert.strictEqual(e.remaining(), 9 * 60 * 1000);

  // 播放中改成 20 分钟：重新按 20 分钟计时
  e.setTimer(20);
  assert.strictEqual(e.remaining(), 20 * 60 * 1000);
  h.clock.advance(19 * 60 * 1000);
  assert.strictEqual(h.calls.expires, 0);

  // 暂停保留剩余 1 分钟；暂停期间时间流逝不扣
  e.setTimer(10);
  h.clock.advance(4 * 60 * 1000);
  assert.strictEqual(e.remaining(), 6 * 60 * 1000);
  e.pause();
  assert.strictEqual(e.remaining(), 6 * 60 * 1000);
  h.clock.advance(30 * 60 * 1000);
  assert.strictEqual(h.calls.expires, 0);
  assert.strictEqual(e.remaining(), 6 * 60 * 1000);

  // 继续后只走剩余 6 分钟
  e.start();
  h.clock.advance(6 * 60 * 1000 - 1);
  assert.strictEqual(h.calls.expires, 0);
  h.clock.advance(1);
  assert.strictEqual(h.calls.expires, 1);

  // 不限：不走定时器
  const unlimited = makeHarness({ Listen, queue: Q3, timerMin: 0 });
  unlimited.engine.start();
  assert.strictEqual(unlimited.engine.remaining(), 0);
  unlimited.clock.advance(60 * 60 * 1000);
  assert.strictEqual(unlimited.calls.expires, 0);
  assert.strictEqual(unlimited.engine.playing, true);
});

test('listen.html 接线：引用 listen.js?v=1、档位、每日任务、页面隐藏暂停', () => {
  const html = fs.readFileSync(path.join(root, 'listen.html'), 'utf8');
  assert.ok(/shared\/listen\.js\?v=1/.test(html), 'listen.html 应引用 shared/listen.js?v=1');
  assert.ok(/shared\/difficulty\.js\?v=\d+/.test(html), 'listen.html 应加载档位层');
  assert.ok(/games\/pop-balloon\/js\/levels\.js\?v=\d+/.test(html));
  assert.ok(/Daily\.mark\('listen'\)/.test(html), '开始播放应调用 Daily.mark(\'listen\')');
  assert.ok(/visibilitychange/.test(html), '页面隐藏应停音频');
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(html), '界面不用 emoji');
  const ROUTE_SRC = fs.readFileSync(path.join(root, 'shared', 'route.js'), 'utf8');
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(ROUTE_SRC, ctx);
  const Route = vm.runInContext('Route', ctx);
  const station = Route.STATIONS.find((s) => s.games.indexOf('listen') >= 0);
  assert.ok(station, '听单应挂进学习路线某站');
  assert.strictEqual(station.id, 'listen-words', '听单应挂在站 1 听和认词');
  const gamesHtml = fs.readFileSync(path.join(root, 'games.html'), 'utf8');
  assert.ok(/Route\.STATIONS/.test(gamesHtml) && /Route\.GAMES/.test(gamesHtml), '自由挑选游戏页按 Route 数据渲染听单入口');
});
