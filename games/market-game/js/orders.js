// orders.js — 订单生成与句子生成（纯函数，随机源可注入）

function randomInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function pickOne(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

function generateOrder(rng, prevItemId) {
  const allIds = Object.keys(ITEMS);
  const pool = allIds.filter((id) => id !== prevItemId);
  const itemId = pickOne(rng, pool.length ? pool : allIds);
  const qty = randomInt(rng, CONFIG.qtyRange.min, CONFIG.qtyRange.max);
  const template = pickOne(rng, Object.keys(ORDER_TEMPLATES));
  return { lines: [{ itemId, qty }], template };
}

function generateSession(rng) {
  const orders = [];
  let prev = null;
  for (let i = 0; i < CONFIG.ordersPerSession; i++) {
    const order = generateOrder(rng, prev);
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
