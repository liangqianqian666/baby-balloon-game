// orders.js — 订单生成与句子生成（纯函数，随机源可注入）

function randomInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function generateOrder(rng, prevItemId) {
  const allIds = Object.keys(ITEMS);
  const pool = allIds.filter((id) => id !== prevItemId);
  const candidates = pool.length ? pool : allIds;
  const itemId = candidates[Math.floor(rng() * candidates.length)];
  const qty = randomInt(rng, CONFIG.qtyRange.min, CONFIG.qtyRange.max);
  const templates = Object.keys(ORDER_TEMPLATES);
  const template = templates[Math.floor(rng() * templates.length)];
  return { lines: [{ itemId, qty }], template };
}

function generateSession(rng, count) {
  const total = count || CONFIG.ordersPerSession;
  const pick = rng || Math.random;
  const orders = [];
  let prev = null;
  for (let i = 0; i < total; i++) {
    const order = generateOrder(pick, prev);
    orders.push(order);
    prev = order.lines[0].itemId;
  }
  return orders;
}

function orderText(order) {
  if (!order || !order.lines || !order.lines.length) return '';
  const line = order.lines[0];
  const item = ITEMS[line.itemId];
  const template = ORDER_TEMPLATES[order.template];
  if (!item || !template) return '';
  const noun = line.qty === 1 ? item.en : item.plural;
  return template(`${NUMBER_WORDS[line.qty]} ${noun}`);
}

function checkoutPhrases() {
  return [PHRASES.hereYouAre, PHRASES.thankYou];
}
