// orders.js — 订单构造与句子生成（纯函数）

function makeOrder() {
  return { lines: [{ itemId: 'apple', qty: 1 }], template: 'want' };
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
