// 吉祥物小挂件单测：星星统计（闯关/掌握词/局数）、装饰阈值边界、坏数据容错、全部解锁、装饰 SVG 契约
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(root, 'shared', 'mascot.js'), 'utf8');

function makeStorage(initial) {
  const store = Object.assign({}, initial || {});
  return {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; },
    _store: store,
  };
}

function load(initial) {
  const storage = makeStorage(initial);
  const ctx = { localStorage: storage, console };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { ctx, M: vm.runInContext('Mascot', ctx), storage };
}

const profile = 'Luna';
const journeyKey = `freegame-journey-${profile}`;
const learningKey = `balloon-learning-data-${profile}`;
const sentenceKey = `sentence-progress-${profile}`;
const actionKey = `action-progress-${profile}`;

const journey = (tiers) => JSON.stringify(tiers);
const mastered = (correct, wrong, streak) => ({ correct, wrong, streak });

test('星星数：点亮游戏档位站 ×1（只数 true）', () => {
  const { M, storage } = load({
    [journeyKey]: journey({
      S1: { balloon: true, sentence: true, market: false },
      S2: { balloon: true, action: 'yes' },
      S3: 'bad',
    }),
  });
  assert.strictEqual(M.countJourney(storage, profile), 3);
});

test('星星数：已掌握词按 correct≥5、正确率≥85%、streak≥3 判定', () => {
  const { M, storage } = load({
    [learningKey]: JSON.stringify({
      animals: {
        ok: mastered(5, 0, 3),        // 5/5=100% 通过
        edge: mastered(5, 0, 3),      // 边界通过
        good85: mastered(6, 1, 3),    // 6/7≈85.7% 通过
        lowAcc: mastered(6, 2, 3),    // 6/8=75% 不通过
        lowCorrect: mastered(4, 0, 9),// correct<5 不通过
        lowStreak: mastered(9, 0, 2), // streak<3 不通过
        noWrong: { correct: 5, streak: 3 }, // 缺 wrong 按 0 → 通过
        zeros: mastered(0, 0, 0),
      },
      colors: {
        one: mastered(10, 1, 5),
      },
      broken: 'not-an-object',
    }),
  });
  // 通过项：ok、edge、good85、noWrong、one = 5
  assert.strictEqual(M.countMastered(storage, profile), 5);
});

test('星星数：句型 / 动作各完成局数每 5 局 ×1（分别向下取整）', () => {
  const { M, storage } = load({
    [sentenceKey]: JSON.stringify({ rounds: 12 }),
    [actionKey]: JSON.stringify({ rounds: 9 }),
  });
  // floor(12/5)=2 + floor(9/5)=1 = 3
  assert.strictEqual(M.countRoundStars(storage, profile), 3);

  const { M: M2, storage: s2 } = load({
    [sentenceKey]: JSON.stringify({ rounds: 4 }),
    [actionKey]: JSON.stringify({ rounds: 4 }),
  });
  // 不跨游戏凑：4 + 4 仍是 0
  assert.strictEqual(M2.countRoundStars(s2, profile), 0);

  const { M: M3, storage: s3 } = load({
    [sentenceKey]: JSON.stringify({ rounds: 5 }),
  });
  assert.strictEqual(M3.countRoundStars(s3, profile), 1);
});

test('星星总数：三类来源累加 + 按当前档案读取', () => {
  const other = 'Mia';
  const { M, storage } = load({
    'balloon-current-profile': other,
    [`freegame-journey-${other}`]: journey({ S1: { balloon: true, sentence: true } }),
    [`balloon-learning-data-${other}`]: JSON.stringify({ a: { x: mastered(5, 0, 3) } }),
    [`sentence-progress-${other}`]: JSON.stringify({ rounds: 5 }),
    [`action-progress-${other}`]: JSON.stringify({ rounds: 10 }),
    [journeyKey]: journey({ S1: { balloon: true } }),
  });
  assert.strictEqual(M.profile(storage), other);
  const b = M.breakdown(storage);
  assert.strictEqual(b.journey, 2);
  assert.strictEqual(b.mastered, 1);
  assert.strictEqual(b.rounds, 3);
  assert.strictEqual(b.total, 6);
  assert.strictEqual(M.stars(storage), 6);
  // 显式传档案时读另一份数据
  assert.strictEqual(M.stars(storage, profile), 1);
  // 无存储时回落到默认档案
  assert.strictEqual(M.profile(null), 'Luna');
  assert.strictEqual(M.stars(null), 0);
});

test('装饰阈值边界：0 默认 / 5 小帽子 / 10 围巾 / 20 皇冠 / 35 魔法星杖', () => {
  const { M } = load();
  const cases = [
    [-3, 'default'], [0, 'default'], [4, 'default'], [NaN, 'default'], ['9', 'default'],
    [5, 'hat'], [9, 'hat'],
    [10, 'scarf'], [19, 'scarf'],
    [20, 'crown'], [34, 'crown'],
    [35, 'wand'], [999, 'wand'], [Infinity, 'default'],
  ];
  cases.forEach(([stars, id]) => {
    assert.strictEqual(M.currentDecoration(stars).id, id, `stars=${stars}`);
  });
  assert.strictEqual(M.nextDecoration(0).name, '小帽子');
  assert.strictEqual(M.nextDecoration(9).name, '围巾');
  assert.strictEqual(M.nextDecoration(34).name, '魔法星杖');
  assert.strictEqual(M.nextDecoration(35), null);
});

test('文案：未解锁提示下一装饰与剩余星数；全部解锁显示庆祝文案', () => {
  const { M, storage } = load({
    [journeyKey]: journey({ S1: { balloon: true, sentence: true, market: true } }),
    [learningKey]: JSON.stringify({ a: { x: mastered(5, 0, 3), y: mastered(5, 0, 3) } }),
  });
  let st = M.status(storage, profile);
  assert.strictEqual(st.total, 5);
  assert.strictEqual(st.decoration.id, 'hat');
  assert.strictEqual(st.remain, 5);
  assert.strictEqual(st.allUnlocked, false);
  assert.strictEqual(st.text, '我的小伙伴 CC · 已得 5 颗星 · 再得 5 颗解锁 围巾');

  const full = load({
    [`freegame-journey-${profile}`]: journey({
      S1: { balloon: true, sentence: true, market: true, action: true },
      S2: { balloon: true, sentence: true, market: true, action: true },
      S3: { balloon: true, sentence: true, market: true, action: true },
    }),
  });
  const stFull = full.M.status(full.storage, profile);
  assert.strictEqual(stFull.total, 12);
  assert.strictEqual(stFull.decoration.id, 'scarf');
  assert.strictEqual(stFull.remain, 8);

  const all = load({
    [journeyKey]: journey({
      S1: { balloon: true, sentence: true, market: true, action: true },
      S2: { balloon: true, sentence: true, market: true, action: true },
      S3: { balloon: true, sentence: true, market: true, action: true },
    }),
    [learningKey]: JSON.stringify({
      core: Object.fromEntries(
        Array.from({ length: 20 }, (_, i) => [`w${i}`, mastered(5, 0, 3)])
      ),
    }),
    [sentenceKey]: JSON.stringify({ rounds: 10 }),
    [actionKey]: JSON.stringify({ rounds: 5 }),
  });
  const stAll = all.M.status(all.storage, profile);
  assert.strictEqual(stAll.total, 12 + 20 + 2 + 1);
  assert.strictEqual(stAll.decoration.id, 'wand');
  assert.strictEqual(stAll.next, null);
  assert.strictEqual(stAll.remain, 0);
  assert.strictEqual(stAll.allUnlocked, true);
  assert.strictEqual(stAll.text, '我的小伙伴 CC · 已得 35 颗星 · 装饰全部解锁啦，真棒！');
});

test('坏数据容错：坏 JSON / 数组 / 错误类型 / 存储抛错都不炸', () => {
  const bad = {
    [journeyKey]: '{not json',
    [learningKey]: '[1,2,3]',
    [sentenceKey]: JSON.stringify({ rounds: -5 }),
    [actionKey]: JSON.stringify({ rounds: 'abc' }),
  };
  const { M, storage } = load(bad);
  assert.strictEqual(M.stars(storage, profile), 0);
  const st = M.status(storage, profile);
  assert.strictEqual(st.text, '我的小伙伴 CC · 已得 0 颗星 · 再得 5 颗解锁 小帽子');

  const weird = load({
    [journeyKey]: JSON.stringify({ S1: null, S2: [true], S3: { balloon: 1 } }),
    [learningKey]: JSON.stringify({ a: null, b: { x: { correct: '5', wrong: {}, streak: [] } } }),
    [sentenceKey]: JSON.stringify({ rounds: Infinity }),
    [actionKey]: 'null',
  });
  assert.strictEqual(weird.M.stars(weird.storage, profile), 0);

  const throwing = {
    getItem() { throw new Error('blocked'); },
  };
  assert.strictEqual(M.stars(throwing, profile), 0);
  assert.strictEqual(M.status(throwing, profile).decoration.id, 'default');
  assert.strictEqual(M.nextDecoration(undefined).name, '小帽子');
});

test('挂件无 DOM 环境安全：mount 对空元素返回 null', () => {
  const { M } = load();
  assert.strictEqual(M.mount(null), null);
  assert.strictEqual(M.mount({}), null);
});

test('装饰图标：每人手一份品牌描边 SVG，契约合规且无 emoji', () => {
  const { M } = load();
  const decos = M.DECORATIONS.filter((d) => d.id !== 'default');
  assert.ok(decos.length >= 4, '装饰数量不足');
  decos.forEach((d) => {
    assert.ok(d.file, `${d.id} 缺 file`);
    const file = path.join(root, 'shared', d.file);
    assert.ok(fs.existsSync(file), `${d.file} 不存在`);
    const src = fs.readFileSync(file, 'utf8').trim();
    assert.ok(src.startsWith('<svg') && src.endsWith('</svg>'), `${d.file} 非完整 SVG`);
    assert.ok(src.includes('viewBox="0 0 64 64"'), `${d.file} viewBox 应为 0 0 64 64`);
    assert.ok(/#133a73/i.test(src), `${d.file} 缺品牌描边 #133a73`);
    assert.ok(!/<image|<script|<foreignObject|\bhref=|https?:\/\/(?!www\.w3\.org\/2000\/svg)/i.test(src), `${d.file} 含外链/嵌入`);
    assert.ok(!/<text/i.test(src), `${d.file} 不应含 <text>`);
  });
  const emblem = path.join(root, 'shared', M.EMBLEM_FILE);
  assert.ok(fs.existsSync(emblem), `${M.EMBLEM_FILE} 不存在`);
  const emoji = /\p{Extended_Pictographic}/u;
  assert.ok(!emoji.test(SRC), 'shared/mascot.js 不应含 emoji');
  const indexSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(indexSrc.includes('id="mascot-buddy"'), '大厅缺 #mascot-buddy 挂件容器');
  assert.ok(indexSrc.includes('shared/mascot.js?v=1'), '大厅引 mascot.js 应带 ?v=1');
});
