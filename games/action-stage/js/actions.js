// actions.js — 12 个动作定义（姿势图 + 中文名）；与 phrases.js 共同构成内容单一来源
// img：CC 动作姿势图（豆包按三视图生成后同名替换占位 SVG）；CSS 动效类名按 id 推导（.act-<id>）
const ACTIONS = {
  jump: { cn: '跳', img: 'assets/images/jump.svg' },
  clap: { cn: '拍手', img: 'assets/images/clap.svg' },
  stomp: { cn: '跺脚', img: 'assets/images/stomp.svg' },
  wave: { cn: '挥手', img: 'assets/images/wave.svg' },
  sit: { cn: '坐下', img: 'assets/images/sit.svg' },
  stand: { cn: '站起来', img: 'assets/images/stand.svg' },
  'touch-nose': { cn: '摸鼻子', img: 'assets/images/touch-nose.svg' },
  'touch-head': { cn: '摸头', img: 'assets/images/touch-head.svg' },
  turn: { cn: '转身', img: 'assets/images/turn.svg' },
  wash: { cn: '洗手', img: 'assets/images/wash.svg' },
  brush: { cn: '刷牙', img: 'assets/images/brush.svg' },
  dance: { cn: '跳舞', img: 'assets/images/dance.svg' },
};

// 舞台待命姿势（CC 站台上）
const COACH_IMG = 'assets/images/coach.svg';
