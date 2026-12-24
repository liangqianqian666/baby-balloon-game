// 「能学到什么」通用卡片单测：Node vm 加载真实 shared/learn-card.js（纯数据 + 安全 DOM 守卫）
// 覆盖：要点短句（每站 3 行、每行 ≤12 字）、卡片模型可复用（VIP 解锁卡）、页面接线
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(root, 'shared', 'learn-card.js'), 'utf8');
const ROUTE_SRC = fs.readFileSync(path.join(root, 'shared', 'route.js'), 'utf8');

function load() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(ROUTE_SRC, ctx);
  vm.runInContext(SRC, ctx);
  return {
    Route: vm.runInContext('Route', ctx),
    LearnCard: vm.runInContext('LearnCard', ctx),
  };
}

const plain = (v) => JSON.parse(JSON.stringify(v));

test('要点短句：每站 3 行、每行 ≤12 字，且覆盖全部 4 站', () => {
  const { Route, LearnCard } = load();
  const stationIds = plain(Route.STATIONS.map((s) => s.id));
  assert.deepStrictEqual(plain(Object.keys(LearnCard.POINTS)), stationIds);
  stationIds.forEach((id) => {
    const points = plain(LearnCard.POINTS[id]);
    assert.strictEqual(points.length, 3, id + ' 应有 3 行');
    points.forEach((p) => {
      assert.ok(typeof p === 'string' && p.length > 0, id + ' 空短句');
      assert.ok(Array.from(p).length <= 12, `${id}「${p}」超过 12 字`);
    });
  });
});

test('卡片模型：按站取 3 行；也可传入自定义要点供 VIP 解锁卡复用同一张卡', () => {
  const { LearnCard } = load();
  const model = plain(LearnCard.model('listen-words'));
  assert.strictEqual(model.title, '能学到什么');
  assert.deepStrictEqual(model.points, plain(LearnCard.POINTS['listen-words']));
  assert.strictEqual(LearnCard.model('unknown-station'), null);

  const vip = plain(LearnCard.model('', {
    title: '开通会员能多学什么',
    points: ['动作舞台和句型拼图', '自然拼读', 'AI 开口对话'],
    extra: '注册就送 7 天 VIP 体验',
  }));
  assert.strictEqual(vip.title, '开通会员能多学什么');
  assert.deepStrictEqual(vip.points, ['动作舞台和句型拼图', '自然拼读', 'AI 开口对话']);
  assert.strictEqual(vip.extra, '注册就送 7 天 VIP 体验');

  // points 最多取 3 行
  const many = plain(LearnCard.model('', { title: 't', points: ['1', '2', '3', '4'] }));
  assert.strictEqual(many.points.length, 3);
});

test('卡片 HTML：标题 + 3 个列表项；自定义文本会转义；空模型返回空串', () => {
  const { LearnCard } = load();
  const html = LearnCard.cardHtml(LearnCard.model('use-words'));
  assert.ok(html.indexOf('能学到什么') >= 0);
  assert.strictEqual((html.match(/<li>/g) || []).length, 3);
  const custom = LearnCard.cardHtml(LearnCard.model('', { title: 'A<b>', points: ['x&y'], extra: '<b>注意</b>' }));
  assert.ok(custom.indexOf('A&lt;b&gt;') >= 0);
  assert.ok(custom.indexOf('x&amp;y') >= 0);
  assert.ok(custom.indexOf('<b>注意</b>') >= 0, 'extra 允许受信任的短文案');
  assert.strictEqual(LearnCard.cardHtml(null), '');
});

test('无 DOM 环境安全：mount 对空元素返回 null 不报错', () => {
  const { LearnCard } = load();
  assert.strictEqual(LearnCard.mount(null, LearnCard.model('phonics')), null);
  assert.strictEqual(LearnCard.mount({}, LearnCard.model('phonics')), null);
});

test('路线首页接线：每站常显一句话 + 「能学到什么」可展开 + 「怎么学」小入口', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(/shared\/learn-card\.js\?v=\d+/.test(html), 'index 应加载 shared/learn-card.js');
  assert.ok(html.includes('data-learn-station'), 'index 应有「能学到什么」展开按钮');
  assert.ok(html.includes('能学到什么'), 'index 应出现「能学到什么」');
  assert.ok(html.includes('href="how.html"'), 'index 应有「怎么学」入口');
  assert.ok(html.includes('怎么学'), 'index 应出现「怎么学」');
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(html), '首页不用 emoji');
});

test('「怎么学 · 给监护人看」页：4 站道理 + VIP 内容 + 跨设备说明与入口', () => {
  const file = path.join(root, 'how.html');
  assert.ok(fs.existsSync(file), '缺 how.html');
  const html = fs.readFileSync(file, 'utf8');
  assert.ok(html.includes('怎么学'), '标题含「怎么学」');
  assert.ok(html.includes('给监护人看'), '含「给监护人看」');
  ['听和认词', '把词用起来', '会拼读', '敢开口'].forEach((name) => {
    assert.ok(html.includes(name), '缺站点：' + name);
  });
  assert.ok(html.includes('VIP'), '含 VIP 内容说明');
  assert.ok(html.includes('7 天'), '含注册送 7 天体验说明');
  assert.ok(html.includes('VIP：学习成果记在账号里，换手机换平板都在。未开通：只在这台设备上'),
    '跨设备文案须与规格一字不差');
  assert.ok(html.includes('href="index.html"'), '含回学习路线入口');
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(html), '页面不用 emoji');
});
