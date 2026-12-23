// config.js — 全局配置常量（所有可调参数的唯一来源）

// staging 与正式站同域共享 localStorage，测试会污染孩子的本机记录；
// 命中 staging 路径时给读写统一加前缀隔离（config.js 最先加载，调用点零改动）
// 必须转发全部参数：setItem 丢第二个参数会在 WebKit 抛 "Not enough arguments"
if (typeof location !== 'undefined' && location.pathname.includes('baby-balloon-game-dev')) {
  for (const method of ['getItem', 'setItem', 'removeItem']) {
    const original = Storage.prototype[method];
    Storage.prototype[method] = function () {
      const args = Array.prototype.slice.call(arguments);
      args[0] = 'stag:' + args[0];
      return original.apply(this, args);
    };
  }
}

const CONFIG = {
  introDelayMs: 800,          // 订单出现后到可点选的短暂展示
  orderAdvanceDelayMs: 1800,  // 结账反馈后自动进入下一单
  ordersPerSession: 5,        // 一局订单数
  qtyRange: { min: 1, max: 5 }, // 每单数量范围（对应数词 one–five）
};
