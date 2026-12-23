// summary.js — 结算摘要格式化（纯函数，供家长页与测试使用）

function summarizeResult(result) {
  if (!result || result.schema !== 'market-game/result@1') return null;
  const orders = Array.isArray(result.orders) ? result.orders : [];
  const rows = orders.map((entry, i) => {
    const line = entry && entry.lines && entry.lines[0] ? entry.lines[0] : { itemId: '', qty: 0 };
    const item = ITEMS[line.itemId];
    const noun = item ? (line.qty === 1 ? item.en : item.plural) : line.itemId;
    const wrongTaps = Number(entry && entry.wrongTaps) || 0;
    const firstTry = Boolean(entry && entry.firstTry);
    return {
      orderNo: i + 1,
      text: `${line.qty} ${noun}`,
      wrongTaps,
      firstTry,
      note: firstTry ? '一次做对' : `错点 ${wrongTaps} 次`,
    };
  });
  return {
    completed: Number(result.ordersCompleted) || 0,
    total: Number(result.ordersTotal) || 0,
    perfect: Number(result.perfectOrders) || 0,
    rows,
    finishedAt: Number(result.finishedAt) || 0,
  };
}
