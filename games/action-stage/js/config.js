// config.js — 全局配置常量 + staging 存储隔离

// staging 与正式站同域（liangqianqian666.github.io）共享 localStorage，测试会污染孩子的学习记录；
// 命中 staging 路径时给读写统一加前缀隔离（config.js 最先加载，调用点零改动）
// 必须转发全部参数：setItem 丢第二个参数会在 WebKit 抛 "Not enough arguments"
if (location.pathname.includes('freegame-dev')) {
  for (const m of ['getItem', 'setItem', 'removeItem']) {
    const orig = Storage.prototype[m];
    Storage.prototype[m] = function () {
      const args = Array.prototype.slice.call(arguments);
      args[0] = 'stag:' + args[0];
      return orig.apply(this, args);
    };
  }
}

const CONFIG = {
  roundLength: 6,          // 一局 6 道口令
  optionsPerQuestion: 3,   // 缺省选项卡数（按档由 Difficulty.preset 覆盖）
  listenLeadMs: 450,       // 进一题到念口令的停顿
  stepAnimMs: 1400,        // 单段动作动图时长（= gen-anims.py 的 21 帧 ≈1.4s 一圈；两连各播一段）
  revealDelayMs: 2200,     // 口令读完到自动进下一题的停顿（点屏幕可跳过）
  uiTexts: {
    listen: 'Listen!',
    great: 'Great!',
    tryAgain: 'Try again!',
  },
};
