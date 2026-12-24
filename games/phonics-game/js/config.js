// config.js — 可调参数与站点级存储隔离（最先加载）
// staging 与正式站同域（liangqianqian666.github.io）共享 localStorage；命中 staging 路径时
// 给读写统一加 stag: 前缀（config.js 最先加载，调用点零改动）。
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
  roundSize: 6,         // 一轮词条数（四词族混合、本轮不重复）
  blendGapMs: 200,      // 滑下拼读时相邻音素/整词之间的间隔
  celebrateMs: 1200,    // 拼出后停留多久自动切下一个词

  // 词条级进度（按本机档案分键；不写对错/不算掌握度）
  storage: {
    prefix: 'phonics-learning-data-',
    defaultProfile: 'default',
    siteProfileKey: 'balloon-current-profile', // 站点当前本机档案（只读；读不到用 default）
  },
};
