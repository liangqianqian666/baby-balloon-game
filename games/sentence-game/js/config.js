// config.js — 全局配置常量 + staging 存储隔离

// staging 与正式站同域（liangqianqian666.github.io）共享 localStorage，测试会污染孩子的学习记录；
// 命中 staging 路径时给读写统一加前缀隔离（config.js 最先加载，调用点零改动）
// 必须转发全部参数：setItem 丢第二个参数会在 WebKit 抛 "Not enough arguments"
if (location.pathname.includes('baby-balloon-game-dev')) {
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
  roundLength: 6,            // 一局拼几句
  optionsPerSlot: 3,         // 每个槽位的候选词块数
  nextSentenceDelayMs: 2000, // 整句读完到下一句的停顿
  modes: [
    { id: 1, title: 'Level 1', sub: '3～4 岁 · 一个空' },
    { id: 2, title: 'Level 2', sub: '4～6 岁 · 两个空' },
  ],
};
