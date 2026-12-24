// 学习路线单测：Node vm 里加载真实 shared/route.js（无 DOM）
// 覆盖站定义 / 过站判定 / 当前站 / 今日一步 / 掌握量来源 / 数据契约 / 页面接线
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const ROUTE_SRC = fs.readFileSync(path.join(root, 'shared', 'route.js'), 'utf8');

function makeStorage(initial) {
  const store = Object.assign({}, initial || {});
  return {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; },
    _store: store,
  };
}

function load(opts) {
  const o = opts || {};
  const storage = o.storage || makeStorage(o.initial);
  const ctx = { localStorage: storage, location: { pathname: '', search: '', hostname: 'example.com' }, console };
  vm.createContext(ctx);
  vm.runInContext(ROUTE_SRC, ctx);
  return { Route: vm.runInContext('Route', ctx), storage };
}

const plain = (v) => JSON.parse(JSON.stringify(v));

// 构造一个「已掌握」的气球词条
const masteredEntry = () => ({ correct: 5, wrong: 0, streak: 3, lastSeen: 1 });
// 构造 30 个已掌握词条（重复调用不覆盖）
function masteredData(n) {
  const out = {};
  for (let i = 0; i < n; i++) out['w' + i] = masteredEntry();
  return { fruits: out };
}

test('站定义契约：4 站顺序、名字、过站目标齐全；每站游戏映射齐全且可用游戏页面/图标存在', () => {
  const { Route } = load();
  assert.deepStrictEqual(
    plain(Route.STATIONS.map((s) => s.name)),
    ['听和认词', '把词用起来', '会拼读', '敢开口']
  );
  assert.deepStrictEqual(plain(Route.STATIONS.map((s) => s.order)), [1, 2, 3, 4]);
  Route.STATIONS.forEach((s) => {
    assert.ok(s.tagline && typeof s.tagline === 'string', s.id + ' 缺一句话');
    assert.ok(s.goal && s.goal.kind, s.id + ' 缺过站目标');
    assert.ok(Array.isArray(s.games) && s.games.length >= 1, s.id + ' 缺游戏映射');
  });

  // 全部游戏（听单、气球、泡泡枪、动作舞台、句型拼图、迷你超市、拼读、对话）都挂进站里
  const stationGames = [];
  Route.STATIONS.forEach((s) => s.games.forEach((g) => stationGames.push(g)));
  assert.strictEqual(stationGames.length, 8);
  assert.strictEqual(new Set(stationGames).size, 8);
  stationGames.forEach((g) => {
    const meta = Route.GAMES[g];
    assert.ok(meta, '缺游戏配置: ' + g);
    assert.strictEqual(meta.station, Route.STATIONS.find((s) => s.games.indexOf(g) >= 0).id, g + ' 站归属不一致');
    assert.ok(meta.name, g + ' 缺 name');
  });
  // 反向：Route.GAMES 里每个游戏都要挂进某站（不能有孤儿）
  Object.keys(Route.GAMES).forEach((g) => {
    assert.ok(stationGames.indexOf(g) >= 0, g + ' 没挂进任何站');
    assert.strictEqual(Route.GAMES[g].station, Route.STATIONS.find((s) => s.games.indexOf(g) >= 0).id, g + ' 站归属不一致');
  });

  // 可玩的游戏：站内页面文件与图标真实存在；同域账号端路由（/chat）单独校验
  Object.keys(Route.GAMES).forEach((g) => {
    const meta = Route.GAMES[g];
    if (meta.available === false) return;
    const page = meta.href.split('?')[0];
    if (page.charAt(0) === '/') {
      assert.ok(['/chat'].indexOf(page) >= 0, g + ' 同域路由不在白名单: ' + page);
    } else {
      assert.ok(fs.existsSync(path.join(root, page)), g + ' 页面不存在: ' + page);
    }
    assert.ok(fs.existsSync(path.join(root, meta.icon)), g + ' 图标不存在: ' + meta.icon);
  });
  assert.strictEqual(Route.GAMES.chat.href, '/chat', '站 4 敢开口直通对话页');
});

test('数据契约：句型拼图一局句数与 route.js 的 SENTENCES_PER_ROUND 一致', () => {
  const { Route } = load();
  const cfg = fs.readFileSync(path.join(root, 'games', 'sentence-game', 'js', 'config.js'), 'utf8');
  const m = /roundLength:\s*(\d+)/.exec(cfg);
  assert.ok(m, '句型 config.js 缺 roundLength');
  assert.strictEqual(Number(m[1]), Route.SENTENCES_PER_ROUND);
});

test('过站条件与目标：站 1 掌握 30 词 / 站 2 12 条口令 + 10 句 / 站 3 拼读 18 词 / 站 4 聊满 5 分钟', () => {
  const { Route } = load();
  const goals = {};
  Route.STATIONS.forEach((s) => { goals[s.id] = s.goal; });
  assert.deepStrictEqual(plain(goals['listen-words']), { kind: 'mastered', target: 30 });
  assert.deepStrictEqual(plain(goals['use-words']), { kind: 'use', phraseTarget: 12, sentenceTarget: 10 });
  assert.deepStrictEqual(plain(goals.phonics), { kind: 'phonics', target: 18 });
  assert.deepStrictEqual(plain(goals.speak), { kind: 'chat', target: 5 });
});

test('掌握量来源：读气球学习数据，连续正确 ≥3、正确率 ≥85%、总正确 ≥5 才算掌握；同词条去重；坏数据归 0', () => {
  const { Route } = load();
  const data = {
    fruits: {
      apple: { correct: 5, wrong: 0, streak: 3 },          // 掌握
      pear: { correct: 5, wrong: 1, streak: 3 },           // 6/5 → 83.3% 不掌握
      banana: { correct: 4, wrong: 0, streak: 3 },         // 正确数不够
      grape: { correct: 6, wrong: 0, streak: 2 },          // 连续不够
      kiwi: { correct: 10, wrong: 1, streak: 9 },          // 掌握
    },
    colors: {
      apple: { correct: 99, wrong: 0, streak: 9 },         // 同 id 去重，只算 1 个
      red: { correct: 5, wrong: 0, streak: 3 },            // 掌握
    },
  };
  const storage = makeStorage({ 'balloon-learning-data-Luna': JSON.stringify(data) });
  const { Route: R } = load({ storage });
  assert.strictEqual(R.masteredCount(storage, 'Luna'), 3);
  assert.strictEqual(R.masteredCount(storage, 'Mia'), 0);

  const bad = makeStorage({ 'balloon-learning-data-Luna': '{bad json' });
  assert.strictEqual(R.masteredCount(bad, 'Luna'), 0);

  // 默认档案读 balloon-current-profile
  const withProfile = makeStorage({
    'balloon-current-profile': 'Mia',
    'balloon-learning-data-Mia': JSON.stringify(masteredData(7)),
  });
  const { Route: R2 } = load({ storage: withProfile });
  assert.strictEqual(R2.profile(withProfile), 'Mia');
  assert.strictEqual(R2.masteredCount(withProfile), 7);
});

test('各站进度来源：动作口令 / 句型句数 / 拼读词数 / 对话分钟数都读现有或约定键', () => {
  const storage = makeStorage({
    'action-progress-Luna': JSON.stringify({
      rounds: 3,
      phrases: { jump: { count: 2, lastPracticedAt: 1 }, clap: { count: 1, lastPracticedAt: 1 }, sit: { count: 0, lastPracticedAt: 1 } },
    }),
    'sentence-progress-Luna': JSON.stringify({ rounds: 2, words: {} }),
    'phonics-learning-data-Luna': JSON.stringify({ cat: { count: 1, lastPracticedAt: 1 }, hat: { count: 2, lastPracticedAt: 1 }, bat: { count: 0, lastPracticedAt: 1 } }),
    'freegame-chat-minutes-Luna': JSON.stringify({ minutes: 4 }),
  });
  const { Route: R } = load({ storage });
  const counts = R.readCounts(storage, 'Luna');
  assert.strictEqual(counts.mastered, 0);
  assert.strictEqual(counts.phrases, 2);
  assert.strictEqual(counts.sentences, 12);
  assert.strictEqual(counts.phonics, 2);
  assert.strictEqual(counts.chatMinutes, 4);
});

test('过站与当前站：站 1 到 30 词换站 2；站 2 要口令 12 + 句子 10；全过 → allDone', () => {
  // 29 词：还差 1 个，仍是站 1
  let storage = makeStorage({ 'balloon-learning-data-Luna': JSON.stringify(masteredData(29)) });
  let { Route: R } = load({ storage });
  let st = R.progress(storage, 'Luna');
  assert.strictEqual(st.currentId, 'listen-words');
  assert.strictEqual(st.stations[0].done, false);
  assert.strictEqual(st.stations[0].text, '已掌握 29 / 30 词');

  // 30 词：站 1 过 → 当前站 2，站 2 有提示「下一站已亮起」
  storage = makeStorage({ 'balloon-learning-data-Luna': JSON.stringify(masteredData(30)) });
  ({ Route: R } = load({ storage }));
  st = R.progress(storage, 'Luna');
  assert.strictEqual(st.currentId, 'use-words');
  assert.strictEqual(st.currentIndex, 1);
  assert.strictEqual(st.stations[0].done, true);
  assert.strictEqual(st.stations[0].status, 'done');
  assert.strictEqual(st.stations[0].nextHint, '下一站已亮起：把词用起来');
  assert.strictEqual(st.stations[1].status, 'current');
  assert.strictEqual(st.stations[1].text, '口令 0 / 12 条 · 句子 0 / 10 句');
  assert.strictEqual(st.allDone, false);

  // 口令 12 但句子只够 1 局（6 句）：站 2 没过
  const phrases = {};
  for (let i = 0; i < 12; i++) phrases['p' + i] = { count: 1, lastPracticedAt: 1 };
  storage = makeStorage({
    'balloon-learning-data-Luna': JSON.stringify(masteredData(30)),
    'action-progress-Luna': JSON.stringify({ rounds: 1, phrases }),
    'sentence-progress-Luna': JSON.stringify({ rounds: 1, words: {} }),
  });
  ({ Route: R } = load({ storage }));
  st = R.progress(storage, 'Luna');
  assert.strictEqual(st.currentId, 'use-words');
  assert.strictEqual(st.stations[1].done, false);
  assert.strictEqual(st.stations[1].text, '口令 12 / 12 条 · 句子 6 / 10 句');

  // 句子 2 局（12 句 ≥ 10）：站 2 过 → 当前站 3
  storage = makeStorage({
    'balloon-learning-data-Luna': JSON.stringify(masteredData(30)),
    'action-progress-Luna': JSON.stringify({ rounds: 1, phrases }),
    'sentence-progress-Luna': JSON.stringify({ rounds: 2, words: {} }),
  });
  ({ Route: R } = load({ storage }));
  st = R.progress(storage, 'Luna');
  assert.strictEqual(st.currentId, 'phonics');
  assert.strictEqual(st.stations[1].done, true);

  // 站 3 拼读 17 词没过；18 词过 → 站 4
  const ph = (n) => {
    const o = {};
    for (let i = 0; i < n; i++) o['w' + i] = { count: 1, lastPracticedAt: 1 };
    return JSON.stringify(o);
  };
  storage = makeStorage({
    'balloon-learning-data-Luna': JSON.stringify(masteredData(30)),
    'action-progress-Luna': JSON.stringify({ rounds: 1, phrases }),
    'sentence-progress-Luna': JSON.stringify({ rounds: 2, words: {} }),
    'phonics-learning-data-Luna': ph(17),
  });
  ({ Route: R } = load({ storage }));
  st = R.progress(storage, 'Luna');
  assert.strictEqual(st.currentId, 'phonics');
  assert.strictEqual(st.stations[2].done, false);
  assert.strictEqual(st.stations[2].text, '拼读 17 / 18 词');

  // 站 3 拼读 18 词过 → 站 4 敢开口直通对话页
  storage = makeStorage({
    'balloon-learning-data-Luna': JSON.stringify(masteredData(30)),
    'action-progress-Luna': JSON.stringify({ rounds: 1, phrases }),
    'sentence-progress-Luna': JSON.stringify({ rounds: 2, words: {} }),
    'phonics-learning-data-Luna': ph(18),
  });
  ({ Route: R } = load({ storage }));
  const speakStep = R.todayStep(storage, 'Luna', { now: new Date(2026, 11, 24, 9, 0, 0) });
  assert.strictEqual(speakStep.stationId, 'speak');
  assert.strictEqual(speakStep.game, 'chat');
  assert.strictEqual(speakStep.href, '/chat');
  assert.strictEqual(speakStep.available, true);

  // 站 4 聊满 5 分钟 → 全过
  storage = makeStorage({
    'balloon-learning-data-Luna': JSON.stringify(masteredData(30)),
    'action-progress-Luna': JSON.stringify({ rounds: 1, phrases }),
    'sentence-progress-Luna': JSON.stringify({ rounds: 2, words: {} }),
    'phonics-learning-data-Luna': ph(18),
    'freegame-chat-minutes-Luna': '5',
  });
  ({ Route: R } = load({ storage }));
  st = R.progress(storage, 'Luna');
  assert.strictEqual(st.allDone, true);
  assert.strictEqual(st.currentId, 'speak');
  assert.ok(st.stations.every((s) => s.done && s.status === 'done' && s.current === false));
});

test('今日一步：站 1 直达戳气球；站 2 按缺口选动作舞台 / 句型拼图；未上线站回自由挑选；全过回自由挑选', () => {
  const morning = new Date(2026, 11, 24, 9, 0, 0);
  let storage = makeStorage();
  let { Route: R } = load({ storage });
  let step = R.todayStep(storage, 'Luna', { now: morning });
  assert.strictEqual(step.label, '开始今天这一步');
  assert.strictEqual(step.href, 'games/pop-balloon/index.html');
  assert.strictEqual(step.game, 'balloon');
  assert.strictEqual(step.stationId, 'listen-words');
  assert.ok(step.title.indexOf('站 1') >= 0 && step.title.indexOf('听和认词') >= 0 && step.title.indexOf('戳气球') >= 0);
  assert.ok(step.desc.indexOf('早上好') >= 0 && step.desc.indexOf('已掌握 0 / 30 词') >= 0);
  assert.strictEqual(step.daily, '');

  // 时间推荐并入：晚上站 1 走听单；下午站 1 仍是戳气球
  let stepEvening = R.todayStep(storage, 'Luna', { now: new Date(2026, 11, 24, 20, 0, 0) });
  assert.strictEqual(stepEvening.href, 'listen.html');
  assert.strictEqual(stepEvening.game, 'listen');
  let stepAfternoon = R.todayStep(storage, 'Luna', { now: new Date(2026, 11, 24, 14, 0, 0) });
  assert.strictEqual(stepAfternoon.game, 'balloon');

  // 站 2：口令没练满 → 动作舞台（早上推荐戳气球不在站 2 候选里）
  const phrases12 = {};
  for (let i = 0; i < 12; i++) phrases12['p' + i] = { count: 1, lastPracticedAt: 1 };
  storage = makeStorage({ 'balloon-learning-data-Luna': JSON.stringify(masteredData(30)) });
  ({ Route: R } = load({ storage }));
  step = R.todayStep(storage, 'Luna', { now: morning });
  assert.strictEqual(step.href, 'games/action-stage/index.html');
  assert.strictEqual(step.game, 'action');

  // 站 2 两个缺口都在：下午按时间推荐优先句型拼图
  const afternoon = new Date(2026, 11, 24, 15, 0, 0);
  step = R.todayStep(storage, 'Luna', { now: afternoon });
  assert.strictEqual(step.href, 'games/sentence-game/index.html');
  assert.strictEqual(step.game, 'sentence');

  // 口令练满、句子还不够 → 句型拼图
  storage = makeStorage({
    'balloon-learning-data-Luna': JSON.stringify(masteredData(30)),
    'action-progress-Luna': JSON.stringify({ rounds: 1, phrases: phrases12 }),
    'sentence-progress-Luna': JSON.stringify({ rounds: 1, words: {} }),
  });
  ({ Route: R } = load({ storage }));
  step = R.todayStep(storage, 'Luna', { now: morning });
  assert.strictEqual(step.href, 'games/sentence-game/index.html');
  assert.strictEqual(step.game, 'sentence');

  // 站 3 会拼读：拼读滑滑梯已合入（VIP 门在页面点击时拦）
  storage = makeStorage({
    'balloon-learning-data-Luna': JSON.stringify(masteredData(30)),
    'action-progress-Luna': JSON.stringify({ rounds: 1, phrases: phrases12 }),
    'sentence-progress-Luna': JSON.stringify({ rounds: 2, words: {} }),
  });
  ({ Route: R } = load({ storage }));
  step = R.todayStep(storage, 'Luna', { now: morning });
  assert.strictEqual(step.stationId, 'phonics');
  assert.strictEqual(step.available, true);
  assert.strictEqual(step.href, 'games/phonics-game/index.html');
  assert.strictEqual(step.game, 'phonics');

  // 全过 → 引导自由挑选游戏
  const ph = {};
  for (let i = 0; i < 18; i++) ph['w' + i] = { count: 1, lastPracticedAt: 1 };
  storage = makeStorage({
    'balloon-learning-data-Luna': JSON.stringify(masteredData(30)),
    'action-progress-Luna': JSON.stringify({ rounds: 1, phrases: phrases12 }),
    'sentence-progress-Luna': JSON.stringify({ rounds: 2, words: {} }),
    'phonics-learning-data-Luna': JSON.stringify(ph),
    'freegame-chat-minutes-Luna': '5',
  });
  ({ Route: R } = load({ storage }));
  step = R.todayStep(storage, 'Luna', { now: morning });
  assert.strictEqual(step.allDone, true);
  assert.strictEqual(step.href, 'games.html');
});

test('按时间推荐与今日小任务：早上 / 下午 / 晚上分桶 + 小任务一行文案', () => {
  const { Route: R } = load();
  const at = (h) => new Date(2026, 11, 24, h, 0, 0);
  assert.strictEqual(R.timeSlot(at(5)), 'morning');
  assert.strictEqual(R.timeSlot(at(11)), 'morning');
  assert.strictEqual(R.timeSlot(at(12)), 'afternoon');
  assert.strictEqual(R.timeSlot(at(17)), 'afternoon');
  assert.strictEqual(R.timeSlot(at(18)), 'evening');
  assert.strictEqual(R.timeSlot(at(4)), 'evening');
  assert.ok(R.TIME_NOTES.morning && R.TIME_NOTES.afternoon && R.TIME_NOTES.evening);

  const none = R.dailyLine({ tasks: { play: false, other: false, listen: false }, streak: 0, allDone: false });
  assert.strictEqual(none, '今天的小任务：○ 玩 1 局 · ○ 今天玩过 2 个不同的游戏 · ○ 听单听一听');
  const part = R.dailyLine({ tasks: { play: true, other: false, listen: false }, streak: 3, allDone: false });
  assert.strictEqual(part, '今天的小任务：✓ 玩 1 局 · ○ 今天玩过 2 个不同的游戏 · ○ 听单听一听 · 连续 3 天');
  const all = R.dailyLine({ tasks: { play: true, other: true, listen: true }, streak: 1, allDone: true });
  assert.ok(all.indexOf('（都完成啦）') >= 0);
  assert.strictEqual(R.dailyLine(null), '');

  const storage = makeStorage();
  const step = R.todayStep(storage, 'Luna', {
    now: new Date(2026, 11, 24, 20, 0, 0),
    daily: { tasks: { play: true, other: false, listen: false }, streak: 2, allDone: false },
  });
  assert.ok(step.desc.indexOf('晚上好') >= 0);
  assert.ok(step.daily.indexOf('✓ 玩 1 局') >= 0 && step.daily.indexOf('连续 2 天') >= 0);
});

test('路线判定只读不写：progress / todayStep 不新增或改动任何存储键', () => {
  const initial = {
    'balloon-current-profile': 'Luna',
    'balloon-learning-data-Luna': JSON.stringify(masteredData(12)),
    'action-progress-Luna': JSON.stringify({ rounds: 2, phrases: { jump: { count: 1, lastPracticedAt: 1 } } }),
  };
  const storage = makeStorage(initial);
  const { Route: R } = load({ storage });
  const before = JSON.stringify(storage._store);
  R.progress(storage, 'Luna');
  R.todayStep(storage, 'Luna', { now: new Date(2026, 11, 24, 9, 0, 0) });
  assert.strictEqual(JSON.stringify(storage._store), before);
});

test('路线首页接线：路线图 / 大按钮 / 3 个小入口都在；旧 8 卡、推荐卡、小任务条、档位胶囊、推广位已移除', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('id="route-stations"'), '缺路线图挂载点');
  assert.ok(html.includes('id="today-step-btn"'), '缺大按钮');
  assert.ok(html.includes('id="mascot-buddy"'), '缺吉祥物容器');
  assert.ok(/shared\/route\.js\?v=\d+/.test(html), '缺 shared/route.js');
  assert.ok(/shared\/daily\.js\?v=\d+/.test(html), '缺 shared/daily.js');
  assert.ok(/shared\/mascot\.js\?v=\d+/.test(html), '缺 shared/mascot.js');
  assert.ok(html.includes('href="games.html"'), '缺自由挑选游戏入口');
  assert.ok(html.includes('href="report.html"'), '缺看成果入口');
  assert.ok(html.includes('登录 / 注册'), '缺登录 / 注册入口');
  // 旧结构已撤
  ['tier-widget', 'tier-chip', 'today-quests', 'rec-card-slot', 'mascot-buddy" id', 'data-game=', 'data-promo=', 'shared/promo.js', 'printables.html', 'href="listen.html"'].forEach((needle) => {
    assert.ok(html.indexOf(needle) < 0, '首页不应再有旧结构: ' + needle);
  });
  // 界面不用 emoji
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(html), '首页不用 emoji');
});

test('自由挑选游戏页接线：回路线页 + 按站分组渲染全部游戏 + 定级小测', () => {
  const file = path.join(root, 'games.html');
  assert.ok(fs.existsSync(file), '缺 games.html');
  const html = fs.readFileSync(file, 'utf8');
  assert.ok(html.includes('href="index.html"'), '缺回路线页入口');
  assert.ok(html.includes('href="placement.html"'), '缺定级小测入口');
  assert.ok(/shared\/route\.js\?v=\d+/.test(html), '缺 shared/route.js');
  assert.ok(html.includes('Route.STATIONS') && html.includes('Route.GAMES'), '应读 Route 数据按站分组渲染');
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(html), '页面不用 emoji');
});

test('看成果页：周报页收进可打印入口与推广位', () => {
  const html = fs.readFileSync(path.join(root, 'report.html'), 'utf8');
  assert.ok(html.includes('href="printables.html"'), '看成果页缺可打印小奖励入口');
  assert.ok(html.includes('data-promo='), '看成果页缺推广位');
  assert.ok(/shared\/promo\.js\?v=\d+/.test(html), '看成果页缺 promo.js');
});
