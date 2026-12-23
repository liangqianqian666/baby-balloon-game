// orders.js — 订单构造与句子生成（纯函数）

function makeOrder(options) {
  const opts = options || {};
  const itemId = opts.itemId || 'apple';
  const qty = opts.qty || 1;
  const template = opts.template || 'want';
  return { lines: [{ itemId, qty }], template };
}

function orderItemPhrase(line) {
  const item = ITEMS[line.itemId];
  if (!item) return '';
  return line.qty === 1 ? item.en : item.plural;
}

function orderText(order) {
  if (!order || !order.lines || !order.lines.length) return '';
  const line = order.lines[0];
  const item = ITEMS[line.itemId];
  const template = ORDER_TEMPLATES[order.template];
  if (!item || !template) return '';
  return template(`${NUMBER_WORDS[line.qty]} ${orderItemPhrase(line)}`);
}

function checkoutPhrases() {
  return [PHRASES.hereYouAre, PHRASES.thankYou];
}
