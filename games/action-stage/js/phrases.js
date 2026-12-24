// phrases.js — 18 条动作短语（内容单一来源）：S1 6 条单步 / S2 共 12 条单步 / S3 6 条两连
// 动作短语不是词条：不进词库、不写掌握度；text 是语音原文，cn 是揭晓字幕中文，steps 是动作顺序
const PHRASES = {
  jump: { text: 'Jump!', cn: '跳一跳', steps: ['jump'], tier: 'S1' },
  clap: { text: 'Clap your hands!', cn: '拍拍手', steps: ['clap'], tier: 'S1' },
  stomp: { text: 'Stomp your feet!', cn: '跺跺脚', steps: ['stomp'], tier: 'S1' },
  wave: { text: 'Wave your hands!', cn: '挥挥手', steps: ['wave'], tier: 'S1' },
  sit: { text: 'Sit down!', cn: '坐下', steps: ['sit'], tier: 'S1' },
  stand: { text: 'Stand up!', cn: '站起来', steps: ['stand'], tier: 'S1' },
  'touch-nose': { text: 'Touch your nose!', cn: '摸摸鼻子', steps: ['touch-nose'], tier: 'S2' },
  'touch-head': { text: 'Touch your head!', cn: '摸摸头', steps: ['touch-head'], tier: 'S2' },
  turn: { text: 'Turn around!', cn: '转个圈', steps: ['turn'], tier: 'S2' },
  wash: { text: 'Wash your hands!', cn: '洗洗手', steps: ['wash'], tier: 'S2' },
  brush: { text: 'Brush your teeth!', cn: '刷刷牙', steps: ['brush'], tier: 'S2' },
  dance: { text: 'Dance!', cn: '跳舞', steps: ['dance'], tier: 'S2' },
  // S3 两连：6 条首尾相接成环（每条与两条其它短语各共享一个动作）→ 干扰卡总能找到「形近」项
  'clap-jump': { text: 'Clap your hands and jump!', cn: '拍拍手，再跳一跳', steps: ['clap', 'jump'], tier: 'S3' },
  'jump-wave': { text: 'Jump and wave your hands!', cn: '跳一跳，再挥挥手', steps: ['jump', 'wave'], tier: 'S3' },
  'wave-dance': { text: 'Wave your hands and dance!', cn: '挥挥手，再跳舞', steps: ['wave', 'dance'], tier: 'S3' },
  'dance-stomp': { text: 'Dance and stomp your feet!', cn: '跳跳舞，再跺跺脚', steps: ['dance', 'stomp'], tier: 'S3' },
  'stomp-turn': { text: 'Stomp your feet and turn around!', cn: '跺跺脚，再转个圈', steps: ['stomp', 'turn'], tier: 'S3' },
  'turn-clap': { text: 'Turn around and clap your hands!', cn: '转个圈，再拍拍手', steps: ['turn', 'clap'], tier: 'S3' },
};

// 每档可用短语池：S2 在 S1 之上再加 6 条单步；S3 换成两连指令
const PHRASE_TIERS = {
  S1: ['jump', 'clap', 'stomp', 'wave', 'sit', 'stand'],
  S2: ['jump', 'clap', 'stomp', 'wave', 'sit', 'stand',
       'touch-nose', 'touch-head', 'turn', 'wash', 'brush', 'dance'],
  S3: ['clap-jump', 'jump-wave', 'wave-dance', 'dance-stomp', 'stomp-turn', 'turn-clap'],
};

function phrasesForTier(tier) {
  const list = PHRASE_TIERS[tier] || PHRASE_TIERS.S1;
  return list.slice();
}

// 两个短语共享的动作数（S3 选形近干扰卡用）
function sharedActionCount(aId, bId) {
  const a = PHRASES[aId];
  const b = PHRASES[bId];
  if (!a || !b) return 0;
  let n = 0;
  a.steps.forEach((s) => { if (b.steps.indexOf(s) >= 0) n += 1; });
  return n;
}
