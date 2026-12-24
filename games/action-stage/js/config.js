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
  stepAnimMs: 1400,        // 单段动作动图一圈时长（= gen-anims.py 的 21 帧 ≈1.4s）
  stepLoops: 2,            // 单步动作循环圈数；两连每段只播 1 圈（单步/两连揭晓总时长都 ≈2.8s）
  revealDelayMs: 300,      // 语音和动图都放完到自动下一题的短缓冲（点屏幕可跳过）
  uiTexts: {
    listen: 'Listen!',
    great: 'Great!',
    tryAgain: 'Try again!',
  },
};
