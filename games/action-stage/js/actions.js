// actions.js — 12 个动作定义（静态姿势图 + 循环动图 + 中文名）；与 phrases.js 共同构成内容单一来源
// img：动作卡用的静态姿势图（tools/gen-poses.py 生成，透明底 WebP）
// anim：揭晓舞台播的循环动图（tools/gen-anims.py 用 wan2.2-i2v-flash 图生视频 → 21 帧透明 WebP ≈1.4s）
const ACTIONS = {
  jump: { cn: '跳', img: 'assets/images/jump.webp', anim: 'assets/images/anim/jump.webp' },
  clap: { cn: '拍手', img: 'assets/images/clap.webp', anim: 'assets/images/anim/clap.webp' },
  stomp: { cn: '跺脚', img: 'assets/images/stomp.webp', anim: 'assets/images/anim/stomp.webp' },
  wave: { cn: '挥手', img: 'assets/images/wave.webp', anim: 'assets/images/anim/wave.webp' },
  sit: { cn: '坐下', img: 'assets/images/sit.webp', anim: 'assets/images/anim/sit.webp' },
  stand: { cn: '站起来', img: 'assets/images/stand.webp', anim: 'assets/images/anim/stand.webp' },
  'touch-nose': { cn: '摸鼻子', img: 'assets/images/touch-nose.webp', anim: 'assets/images/anim/touch-nose.webp' },
  'touch-head': { cn: '摸头', img: 'assets/images/touch-head.webp', anim: 'assets/images/anim/touch-head.webp' },
  turn: { cn: '转身', img: 'assets/images/turn.webp', anim: 'assets/images/anim/turn.webp' },
  wash: { cn: '洗手', img: 'assets/images/wash.webp', anim: 'assets/images/anim/wash.webp' },
  brush: { cn: '刷牙', img: 'assets/images/brush.webp', anim: 'assets/images/anim/brush.webp' },
  dance: { cn: '跳舞', img: 'assets/images/dance.webp', anim: 'assets/images/anim/dance.webp' },
};

// 舞台待命姿势（CC 站台上）
const COACH_IMG = 'assets/images/coach.webp';
