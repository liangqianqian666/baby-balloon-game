// summary.js — 结算摘要格式化（纯函数，供进度页与测试使用）

function summarizeResult(result) {
  if (!result || result.schema !== RESULT_SCHEMA) return null;
  const orders = Array.isArray(result.orders) ? result.orders : null;
  const total = Number(result.ordersTotal);
  if (!orders || !Number.isFinite(total) || total <= 0) return null;
  const rows = orders.map((entry, i) => {
    const line = entry && entry.lines && entry.lines[0] ? entry.lines[0] : { itemId: '', qty: 0 };
    const item = ITEMS[line.itemId];
    const noun = item ? itemNoun(item, line.qty) : line.itemId;
    const wrongTaps = Number(entry && entry.wrongTaps) || 0;
    const firstTry = Boolean(entry && entry.firstTry);
    return {
      orderNo: i + 1,
      label: `${line.qty} ${noun}`,
      note: firstTry ? '一次做对' : `错点 ${wrongTaps} 次`,
    };
  });
  return {
    ordersCompleted: Number(result.ordersCompleted) || 0,
    ordersTotal: total,
    perfectOrders: Number(result.perfectOrders) || 0,
    rows,
    finishedAt: Number(result.finishedAt) || 0,
  };
}
