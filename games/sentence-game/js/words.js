// words.js — 词库快照（切片自气球词库，来源字段不可手改；补游戏侧 plural / article）
// 每个槽位域只收单一画风的词条（emoji / 色块 / 文本），见 tests/words.test.js

const WORDS = {
  cat:     { id: 'cat',     en: 'cat',     cn: '猫',   display: '🐱', tags: ['pets'], plural: 'cats',     article: 'a' },
  dog:     { id: 'dog',     en: 'dog',     cn: '狗',   display: '🐶', tags: ['pets'], plural: 'dogs',     article: 'a' },
  rabbit:  { id: 'rabbit',  en: 'rabbit',  cn: '兔子', display: '🐰', tags: ['pets'], plural: 'rabbits',  article: 'a' },
  hamster: { id: 'hamster', en: 'hamster', cn: '仓鼠', display: '🐹', tags: ['pets'], plural: 'hamsters', article: 'a' },
  fish:    { id: 'fish',    en: 'fish',    cn: '鱼',   display: '🐟', tags: ['pets'], plural: 'fish',     article: 'a' },
  bird:    { id: 'bird',    en: 'bird',    cn: '鸟',   display: '🐦', tags: ['pets'], plural: 'birds',    article: 'a' },
  frog:    { id: 'frog',    en: 'frog',    cn: '青蛙', display: '🐸', tags: ['pets'], plural: 'frogs',    article: 'a' },
  turtle:  { id: 'turtle',  en: 'turtle',  cn: '乌龟', display: '🐢', tags: ['pets'], plural: 'turtles',  article: 'a' },
};

// 槽位域：本游戏可放进槽位的受控词条池（决定出题与预录句子空间）
const SLOT_DOMAINS = {
  pets: ['cat', 'dog', 'rabbit', 'hamster', 'fish', 'bird', 'frog', 'turtle'],
};
