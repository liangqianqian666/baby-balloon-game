// words.js — 词库快照（切片自气球词库，来源字段不可手改；补游戏侧 plural / article）
// 每个槽位域只收单一画风的词条（emoji / 色块 / 文本），见 tests/words.test.js

const WORDS = {
  // --- pets（emoji）---
  cat:     { id: 'cat',     en: 'cat',     cn: '猫',   display: '🐱', tags: ['pets'], plural: 'cats',     article: 'a' },
  dog:     { id: 'dog',     en: 'dog',     cn: '狗',   display: '🐶', tags: ['pets'], plural: 'dogs',     article: 'a' },
  rabbit:  { id: 'rabbit',  en: 'rabbit',  cn: '兔子', display: '🐰', tags: ['pets'], plural: 'rabbits',  article: 'a' },
  hamster: { id: 'hamster', en: 'hamster', cn: '仓鼠', display: '🐹', tags: ['pets'], plural: 'hamsters', article: 'a' },
  fish:    { id: 'fish',    en: 'fish',    cn: '鱼',   display: '🐟', tags: ['pets'], plural: 'fish',     article: 'a' },
  bird:    { id: 'bird',    en: 'bird',    cn: '鸟',   display: '🐦', tags: ['pets'], plural: 'birds',    article: 'a' },
  frog:    { id: 'frog',    en: 'frog',    cn: '青蛙', display: '🐸', tags: ['pets'], plural: 'frogs',    article: 'a' },
  turtle:  { id: 'turtle',  en: 'turtle',  cn: '乌龟', display: '🐢', tags: ['pets'], plural: 'turtles',  article: 'a' },

  // --- fruits（emoji）---
  apple:       { id: 'apple',       en: 'apple',       cn: '苹果',   display: '🍎', tags: ['fruits'], plural: 'apples',       article: 'an' },
  banana:      { id: 'banana',      en: 'banana',      cn: '香蕉',   display: '🍌', tags: ['fruits'], plural: 'bananas',      article: 'a' },
  watermelon:  { id: 'watermelon',  en: 'watermelon',  cn: '西瓜',   display: '🍉', tags: ['fruits'], plural: 'watermelons',  article: 'a' },
  strawberry:  { id: 'strawberry',  en: 'strawberry',  cn: '草莓',   display: '🍓', tags: ['fruits'], plural: 'strawberries', article: 'a' },
  grape:       { id: 'grape',       en: 'grape',       cn: '葡萄',   display: '🍇', tags: ['fruits'], plural: 'grapes',       article: 'a' },
  orange:      { id: 'orange',      en: 'orange',      cn: '橙子',   display: '🍊', tags: ['fruits'], plural: 'oranges',      article: 'an' },
  peach:       { id: 'peach',       en: 'peach',       cn: '桃子',   display: '🍑', tags: ['fruits'], plural: 'peaches',      article: 'a' },
  cherry:      { id: 'cherry',      en: 'cherry',      cn: '樱桃',   display: '🍒', tags: ['fruits'], plural: 'cherries',     article: 'a' },
  pear:        { id: 'pear',        en: 'pear',        cn: '梨',     display: '🍐', tags: ['fruits'], plural: 'pears',        article: 'a' },
  pineapple:   { id: 'pineapple',   en: 'pineapple',   cn: '菠萝',   display: '🍍', tags: ['fruits'], plural: 'pineapples',   article: 'a' },
  mango:       { id: 'mango',       en: 'mango',       cn: '芒果',   display: '🥭', tags: ['fruits'], plural: 'mangoes',      article: 'a' },
  lemon:       { id: 'lemon',       en: 'lemon',       cn: '柠檬',   display: '🍋', tags: ['fruits'], plural: 'lemons',       article: 'a' },
  blueberry:   { id: 'blueberry',   en: 'blueberry',   cn: '蓝莓',   display: '🫐', tags: ['fruits'], plural: 'blueberries',  article: 'a' },
  kiwi:        { id: 'kiwi',        en: 'kiwi',        cn: '猕猴桃', display: '🥝', tags: ['fruits'], plural: 'kiwis',        article: 'a' },
  coconut:     { id: 'coconut',     en: 'coconut',     cn: '椰子',   display: '🥥', tags: ['fruits'], plural: 'coconuts',     article: 'a' },
  avocado:     { id: 'avocado',     en: 'avocado',     cn: '牛油果', display: '🥑', tags: ['fruits'], plural: 'avocados',     article: 'an' },
  melon:       { id: 'melon',       en: 'melon',       cn: '甜瓜',   display: '🍈', tags: ['fruits'], plural: 'melons',       article: 'a' },

  // --- colors（色块：无 display，用 color；article 供颜色+名词句用）---
  red:          { id: 'red',          en: 'red',    cn: '红色', display: '', color: '#FF4444', lightColor: '#FF8888', tags: ['colors'], article: 'a' },
  blue:         { id: 'blue',         en: 'blue',   cn: '蓝色', display: '', color: '#4488FF', lightColor: '#88BBFF', tags: ['colors'], article: 'a' },
  yellow:       { id: 'yellow',       en: 'yellow', cn: '黄色', display: '', color: '#FFD700', lightColor: '#FFED88', tags: ['colors'], article: 'a' },
  green:        { id: 'green',        en: 'green',  cn: '绿色', display: '', color: '#44CC44', lightColor: '#88EE88', tags: ['colors'], article: 'a' },
  purple:       { id: 'purple',       en: 'purple', cn: '紫色', display: '', color: '#AA55FF', lightColor: '#CC99FF', tags: ['colors'], article: 'a' },
  orange_color: { id: 'orange_color', en: 'orange', cn: '橙子', display: '', color: '#FF8833', lightColor: '#FFBB77', tags: ['colors'], article: 'an' },
  pink:         { id: 'pink',         en: 'pink',   cn: '粉色', display: '', color: '#FF69B4', lightColor: '#FFB0D0', tags: ['colors'], article: 'a' },
  white:        { id: 'white',        en: 'white',  cn: '白色', display: '', color: '#F5F5F5', lightColor: '#FFFFFF', tags: ['colors'], article: 'a' },
  black:        { id: 'black',        en: 'black',  cn: '黑色', display: '', color: '#333333', lightColor: '#555555', tags: ['colors'], article: 'a' },
  brown:        { id: 'brown',        en: 'brown',  cn: '棕色', display: '', color: '#8B4513', lightColor: '#CD853F', tags: ['colors'], article: 'a' },
};

// 槽位域：本游戏可放进槽位的受控词条池（决定出题与预录句子空间）
const SLOT_DOMAINS = {
  pets: ['cat', 'dog', 'rabbit', 'hamster', 'fish', 'bird', 'frog', 'turtle'],
  fruits: ['apple', 'banana', 'watermelon', 'strawberry', 'grape', 'orange', 'peach', 'cherry', 'pear', 'pineapple', 'mango', 'lemon', 'blueberry', 'kiwi', 'coconut', 'avocado', 'melon'],
  colors: ['red', 'blue', 'yellow', 'green', 'purple', 'orange_color', 'pink', 'white', 'black', 'brown'],
};
