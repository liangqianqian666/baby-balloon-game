// config.js — 全局配置常量（所有可调参数的唯一来源）

const CONFIG = {
  introDelayMs: 800,          // 订单出现后到可点选的短暂展示
  orderAdvanceDelayMs: 1800,  // 结账反馈后自动进入下一单
  ordersPerSession: 5,        // 一局订单数
  qtyRange: { min: 1, max: 5 }, // 每单数量范围（对应数词 one–five）
};
