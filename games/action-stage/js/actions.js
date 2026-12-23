// actions.js — 12 个动作定义（姿势图 + 中文名）；与 phrases.js 共同构成内容单一来源
// img：CC 动作姿势图（tools/gen-poses.py 用 qwen-image-2.0 按 CC 三视图/贴纸参考图生成，透明底 WebP）；CSS 动效类名按 id 推导（.act-<id>）
const ACTIONS = {
  jump: { cn: '跳', img: 'assets/images/jump.webp' },
  clap: { cn: '拍手', img: 'assets/images/clap.webp' },
  stomp: { cn: '跺脚', img: 'assets/images/stomp.webp' },
  wave: { cn: '挥手', img: 'assets/images/wave.webp' },
  sit: { cn: '坐下', img: 'assets/images/sit.webp' },
  stand: { cn: '站起来', img: 'assets/images/stand.webp' },
  'touch-nose': { cn: '摸鼻子', img: 'assets/images/touch-nose.webp' },
  'touch-head': { cn: '摸头', img: 'assets/images/touch-head.webp' },
  turn: { cn: '转身', img: 'assets/images/turn.webp' },
  wash: { cn: '洗手', img: 'assets/images/wash.webp' },
  brush: { cn: '刷牙', img: 'assets/images/brush.webp' },
  dance: { cn: '跳舞', img: 'assets/images/dance.webp' },
};

// 舞台待命姿势（CC 站台上）
const COACH_IMG = 'assets/images/coach.webp';
