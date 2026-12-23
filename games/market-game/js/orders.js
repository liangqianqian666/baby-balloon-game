// orders.js — 订单生成、参数解析、结果构造与句子生成（纯函数，随机源可注入）

function randomInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function pickOne(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

function resolveItemIds(itemIds) {
  return itemIds && itemIds.length ? itemIds.slice() : Object.keys(ITEMS);
}

// opts 可注入本局数量区间 / 句型子集（档位预设）；缺省走 CONFIG 与全部句型（行为同历史）
function generateOrder(rng, prevItemId, itemIds, opts) {
  const o = opts || {};
  const range = o.qtyRange || CONFIG.qtyRange;
  const tplKeys = o.templates && o.templates.length ? o.templates : Object.keys(ORDER_TEMPLATES);
  const allIds = resolveItemIds(itemIds);
  const pool = allIds.filter((id) => id !== prevItemId);
  const candidates = pool.length ? pool : allIds;
  const itemId = pickOne(rng, candidates);
  const qty = randomInt(rng, range.min, range.max);
  const template = pickOne(rng, tplKeys);
  return { lines: [{ itemId, qty }], template };
}

function generateSession(rng, itemIds, opts) {
  const orders = [];
  let prev = null;
  for (let i = 0; i < CONFIG.ordersPerSession; i++) {
    const order = generateOrder(rng, prev, itemIds, opts);
    orders.push(order);
    prev = order.lines[0].itemId;
  }
  return orders;
}

// `?items=` 解析结果与当前档商品池取交集；交集 < 2 个回退档位池（不报错）
function resolveMarketPool(parsedItemIds, tierIds) {
  const tierPool = tierIds && tierIds.length ? tierIds.slice() : Object.keys(ITEMS);
  if (!parsedItemIds || !parsedItemIds.length) return tierPool;
  const inter = parsedItemIds.filter((id) => tierPool.indexOf(id) >= 0);
  return inter.length >= 2 ? inter : tierPool;
}

// `?items=apple,banana`：候选池；逗号分隔、小写去重、只留已知商品 id；
// 1–8 个有效生效（超 8 截前 8），0 个有效回退默认全部商品
function parseItemsParam(search) {
  const query = String(search || '').replace(/^\?/, '');
  let raw = null;
  const pairs = query ? query.split('&') : [];
  for (const pair of pairs) {
    const eq = pair.indexOf('=');
    const key = eq === -1 ? pair : pair.slice(0, eq);
    if (key !== 'items') continue;
    const value = eq === -1 ? '' : pair.slice(eq + 1);
    try {
      raw = decodeURIComponent(value);
    } catch (e) {
      raw = value;
    }
    break;
  }
  if (!raw) return Object.keys(ITEMS);

  const seen = new Set();
  const list = [];
  raw.split(',').forEach((part) => {
    const id = part.trim().toLowerCase();
    if (id && ITEMS[id] && !seen.has(id)) {
      seen.add(id);
      list.push(id);
    }
  });
  if (!list.length) return Object.keys(ITEMS);
  return list.slice(0, Object.keys(ITEMS).length);
}

function buildResult(options) {
  const opts = options || {};
  const results = opts.results || [];
  const orders = results.map((r) => ({
    lines: r.lines.map((l) => ({ itemId: l.itemId, qty: l.qty })),
    template: r.template,
    wrongTaps: r.wrongTaps,
    firstTry: r.firstTry,
  }));
  return {
    schema: RESULT_SCHEMA,
    game: 'market-game',
    itemsPool: resolveItemIds(opts.itemIds),
    ordersTotal: opts.ordersTotal || orders.length,
    ordersCompleted: orders.length,
    perfectOrders: orders.filter((o) => o.firstTry).length,
    orders,
    finishedAt: opts.finishedAt || 0,
  };
}

function orderText(order) {
  if (!order || !order.lines || !order.lines.length) return '';
  const line = order.lines[0];
  const item = ITEMS[line.itemId];
  const template = ORDER_TEMPLATES[order.template];
  if (!item || !template) return '';
  const noun = itemNoun(item, line.qty);
  return template(`${NUMBER_WORDS[line.qty]} ${noun}`);
}

function checkoutPhrases(rng) {
  const praise = pickOne(rng, PHRASES.praise);
  return [PHRASES.hereYouAre, PHRASES.thankYou, praise];
}

// 语音池：预载与语音覆盖收集共用同一份短语枚举，避免两处漂移
function wrongHintTexts() {
  return Object.keys(ITEMS).map((id) => PHRASES.wrongHint(ITEMS[id]));
}

function phrasePoolTexts() {
  return [PHRASES.hereYouAre, PHRASES.thankYou].concat(PHRASES.praise);
}
