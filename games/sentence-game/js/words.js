// words.js — 词库快照（切片自气球词库，来源字段不可手改；补游戏侧 plural / article）
// 每个槽位域只收单一画风的词条（emoji / 色块 / 文本），见 tests/words.test.js

const WORDS = {
  // --- pets（emoji）---
  cat:     { id: 'cat', tier: 'S1',     en: 'cat',     cn: '猫',   display: 'assets/images/pets/cat.svg', tags: ['pets'], plural: 'cats',     article: 'a' },
  dog:     { id: 'dog', tier: 'S1',     en: 'dog',     cn: '狗',   display: 'assets/images/pets/dog.svg', tags: ['pets'], plural: 'dogs',     article: 'a' },
  rabbit:  { id: 'rabbit', tier: 'S1',  en: 'rabbit',  cn: '兔子', display: 'assets/images/pets/rabbit.svg', tags: ['pets'], plural: 'rabbits',  article: 'a' },
  hamster: { id: 'hamster', tier: 'S1', en: 'hamster', cn: '仓鼠', display: 'assets/images/pets/hamster.svg', tags: ['pets'], plural: 'hamsters', article: 'a' },
  fish:    { id: 'fish', tier: 'S1',    en: 'fish',    cn: '鱼',   display: 'assets/images/pets/fish.svg', tags: ['pets'], plural: 'fish',     article: 'a' },
  bird:    { id: 'bird', tier: 'S1',    en: 'bird',    cn: '鸟',   display: 'assets/images/pets/bird.svg', tags: ['pets'], plural: 'birds',    article: 'a' },
  frog:    { id: 'frog', tier: 'S1',    en: 'frog',    cn: '青蛙', display: 'assets/images/pets/frog.svg', tags: ['pets'], plural: 'frogs',    article: 'a' },
  turtle:  { id: 'turtle', tier: 'S1',  en: 'turtle',  cn: '乌龟', display: 'assets/images/pets/turtle.svg', tags: ['pets'], plural: 'turtles',  article: 'a' },

  // --- fruits（emoji）---
  apple:       { id: 'apple', tier: 'S1',       en: 'apple',       cn: '苹果',   display: 'assets/images/fruits/apple.svg', tags: ['fruits'], plural: 'apples',       article: 'an' },
  banana:      { id: 'banana', tier: 'S1',      en: 'banana',      cn: '香蕉',   display: 'assets/images/fruits/banana.svg', tags: ['fruits'], plural: 'bananas',      article: 'a' },
  watermelon:  { id: 'watermelon', tier: 'S1',  en: 'watermelon',  cn: '西瓜',   display: 'assets/images/fruits/watermelon.svg', tags: ['fruits'], plural: 'watermelons',  article: 'a' },
  strawberry:  { id: 'strawberry', tier: 'S1',  en: 'strawberry',  cn: '草莓',   display: 'assets/images/fruits/strawberry.svg', tags: ['fruits'], plural: 'strawberries', article: 'a' },
  grape:       { id: 'grape', tier: 'S1',       en: 'grape',       cn: '葡萄',   display: 'assets/images/fruits/grape.svg', tags: ['fruits'], plural: 'grapes',       article: 'a' },
  orange:      { id: 'orange', tier: 'S1',      en: 'orange',      cn: '橙子',   display: 'assets/images/fruits/orange.svg', tags: ['fruits'], plural: 'oranges',      article: 'an' },
  peach:       { id: 'peach', tier: 'S1',       en: 'peach',       cn: '桃子',   display: 'assets/images/fruits/peach.svg', tags: ['fruits'], plural: 'peaches',      article: 'a' },
  cherry:      { id: 'cherry', tier: 'S1',      en: 'cherry',      cn: '樱桃',   display: 'assets/images/fruits/cherry.svg', tags: ['fruits'], plural: 'cherries',     article: 'a' },
  pear:        { id: 'pear', tier: 'S1',        en: 'pear',        cn: '梨',     display: 'assets/images/fruits/pear.svg', tags: ['fruits'], plural: 'pears',        article: 'a' },
  pineapple:   { id: 'pineapple', tier: 'S2',   en: 'pineapple',   cn: '菠萝',   display: 'assets/images/fruits/pineapple.svg', tags: ['fruits'], plural: 'pineapples',   article: 'a' },
  mango:       { id: 'mango', tier: 'S2',       en: 'mango',       cn: '芒果',   display: 'assets/images/fruits/mango.svg', tags: ['fruits'], plural: 'mangoes',      article: 'a' },
  lemon:       { id: 'lemon', tier: 'S1',       en: 'lemon',       cn: '柠檬',   display: 'assets/images/fruits/lemon.svg', tags: ['fruits'], plural: 'lemons',       article: 'a' },
  blueberry:   { id: 'blueberry', tier: 'S2',   en: 'blueberry',   cn: '蓝莓',   display: 'assets/images/fruits/blueberry.svg', tags: ['fruits'], plural: 'blueberries',  article: 'a' },
  kiwi:        { id: 'kiwi', tier: 'S2',        en: 'kiwi',        cn: '猕猴桃', display: 'assets/images/fruits/kiwi.svg', tags: ['fruits'], plural: 'kiwis',        article: 'a' },
  coconut:     { id: 'coconut', tier: 'S2',     en: 'coconut',     cn: '椰子',   display: 'assets/images/fruits/coconut.svg', tags: ['fruits'], plural: 'coconuts',     article: 'a' },
  avocado:     { id: 'avocado', tier: 'S2',     en: 'avocado',     cn: '牛油果', display: 'assets/images/fruits/avocado.svg', tags: ['fruits'], plural: 'avocados',     article: 'an' },
  melon:       { id: 'melon', tier: 'S2',       en: 'melon',       cn: '甜瓜',   display: 'assets/images/fruits/melon.svg', tags: ['fruits'], plural: 'melons',       article: 'a' },

  // --- colors（色块：无 display，用 color；article 供颜色+名词句用）---
  red:          { id: 'red', tier: 'S1',          en: 'red',    cn: '红色', display: '', color: '#FF4444', lightColor: '#FF8888', tags: ['colors'], article: 'a' },
  blue:         { id: 'blue', tier: 'S1',         en: 'blue',   cn: '蓝色', display: '', color: '#4488FF', lightColor: '#88BBFF', tags: ['colors'], article: 'a' },
  yellow:       { id: 'yellow', tier: 'S1',       en: 'yellow', cn: '黄色', display: '', color: '#FFD700', lightColor: '#FFED88', tags: ['colors'], article: 'a' },
  green:        { id: 'green', tier: 'S1',        en: 'green',  cn: '绿色', display: '', color: '#44CC44', lightColor: '#88EE88', tags: ['colors'], article: 'a' },
  purple:       { id: 'purple', tier: 'S1',       en: 'purple', cn: '紫色', display: '', color: '#AA55FF', lightColor: '#CC99FF', tags: ['colors'], article: 'a' },
  orange_color: { id: 'orange_color', tier: 'S1', en: 'orange', cn: '橙子', display: '', color: '#FF8833', lightColor: '#FFBB77', tags: ['colors'], article: 'an' },
  pink:         { id: 'pink', tier: 'S1',         en: 'pink',   cn: '粉色', display: '', color: '#FF69B4', lightColor: '#FFB0D0', tags: ['colors'], article: 'a' },
  white:        { id: 'white', tier: 'S1',        en: 'white',  cn: '白色', display: '', color: '#F5F5F5', lightColor: '#FFFFFF', tags: ['colors'], article: 'a' },
  black:        { id: 'black', tier: 'S1',        en: 'black',  cn: '黑色', display: '', color: '#333333', lightColor: '#555555', tags: ['colors'], article: 'a' },
  brown:        { id: 'brown', tier: 'S1',        en: 'brown',  cn: '棕色', display: '', color: '#8B4513', lightColor: '#CD853F', tags: ['colors'], article: 'a' },
  // --- numbers（文本数字，无图；1–20 来自气球词库，21–30 与 one hundred 自建）---
  one:         { id: 'one', tier: 'S1',         en: 'one',         cn: '1',   display: '1',   tags: ['numbers'] },
  two:         { id: 'two', tier: 'S1',         en: 'two',         cn: '2',   display: '2',   tags: ['numbers'] },
  three:       { id: 'three', tier: 'S1',       en: 'three',       cn: '3',   display: '3',   tags: ['numbers'] },
  four:        { id: 'four', tier: 'S1',        en: 'four',        cn: '4',   display: '4',   tags: ['numbers'] },
  five:        { id: 'five', tier: 'S1',        en: 'five',        cn: '5',   display: '5',   tags: ['numbers'] },
  six:         { id: 'six', tier: 'S1',         en: 'six',         cn: '6',   display: '6',   tags: ['numbers'] },
  seven:       { id: 'seven', tier: 'S1',       en: 'seven',       cn: '7',   display: '7',   tags: ['numbers'] },
  eight:       { id: 'eight', tier: 'S1',       en: 'eight',       cn: '8',   display: '8',   tags: ['numbers'] },
  nine:        { id: 'nine', tier: 'S1',        en: 'nine',        cn: '9',   display: '9',   tags: ['numbers'] },
  ten:         { id: 'ten', tier: 'S1',         en: 'ten',         cn: '10',  display: '10',  tags: ['numbers'] },
  eleven:      { id: 'eleven', tier: 'S2',      en: 'eleven',      cn: '11',  display: '11',  tags: ['numbers2'] },
  twelve:      { id: 'twelve', tier: 'S2',      en: 'twelve',      cn: '12',  display: '12',  tags: ['numbers2'] },
  thirteen:    { id: 'thirteen', tier: 'S2',    en: 'thirteen',    cn: '13',  display: '13',  tags: ['numbers2'] },
  fourteen:    { id: 'fourteen', tier: 'S2',    en: 'fourteen',    cn: '14',  display: '14',  tags: ['numbers2'] },
  fifteen:     { id: 'fifteen', tier: 'S2',     en: 'fifteen',     cn: '15',  display: '15',  tags: ['numbers2'] },
  sixteen:     { id: 'sixteen', tier: 'S2',     en: 'sixteen',     cn: '16',  display: '16',  tags: ['numbers2'] },
  seventeen:   { id: 'seventeen', tier: 'S2',   en: 'seventeen',   cn: '17',  display: '17',  tags: ['numbers2'] },
  eighteen:    { id: 'eighteen', tier: 'S2',    en: 'eighteen',    cn: '18',  display: '18',  tags: ['numbers2'] },
  nineteen:    { id: 'nineteen', tier: 'S2',    en: 'nineteen',    cn: '19',  display: '19',  tags: ['numbers2'] },
  twenty:      { id: 'twenty', tier: 'S2',      en: 'twenty',      cn: '20',  display: '20',  tags: ['numbers2'] },
  'twenty-one':   { id: 'twenty-one', tier: 'S2',   en: 'twenty-one',   cn: '21',  display: '21',  tags: ['numbers2'] },
  'twenty-two':   { id: 'twenty-two', tier: 'S2',   en: 'twenty-two',   cn: '22',  display: '22',  tags: ['numbers2'] },
  'twenty-three': { id: 'twenty-three', tier: 'S2', en: 'twenty-three', cn: '23',  display: '23',  tags: ['numbers2'] },
  'twenty-four':  { id: 'twenty-four', tier: 'S2',  en: 'twenty-four',  cn: '24',  display: '24',  tags: ['numbers2'] },
  'twenty-five':  { id: 'twenty-five', tier: 'S2',  en: 'twenty-five',  cn: '25',  display: '25',  tags: ['numbers2'] },
  'twenty-six':   { id: 'twenty-six', tier: 'S2',   en: 'twenty-six',   cn: '26',  display: '26',  tags: ['numbers2'] },
  'twenty-seven': { id: 'twenty-seven', tier: 'S2', en: 'twenty-seven', cn: '27',  display: '27',  tags: ['numbers2'] },
  'twenty-eight': { id: 'twenty-eight', tier: 'S2', en: 'twenty-eight', cn: '28',  display: '28',  tags: ['numbers2'] },
  'twenty-nine':  { id: 'twenty-nine', tier: 'S2',  en: 'twenty-nine',  cn: '29',  display: '29',  tags: ['numbers2'] },
  thirty:         { id: 'thirty', tier: 'S2',       en: 'thirty',       cn: '30',  display: '30',  tags: ['numbers2'] },
  'one hundred':  { id: 'one hundred', tier: 'S2',  en: 'one hundred',  cn: '100', display: '100', tags: ['numbers2'] },
};

// 槽位域：本游戏可放进槽位的受控词条池（决定出题与预录句子空间）
const SLOT_DOMAINS = {
  pets: ['cat', 'dog', 'rabbit', 'hamster', 'fish', 'bird', 'frog', 'turtle'],
  fruits: ['apple', 'banana', 'watermelon', 'strawberry', 'grape', 'orange', 'peach', 'cherry', 'pear', 'pineapple', 'mango', 'lemon', 'blueberry', 'kiwi', 'coconut', 'avocado', 'melon'],
  colors: ['red', 'blue', 'yellow', 'green', 'purple', 'orange_color', 'pink', 'white', 'black', 'brown'],
  numbers: ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'twenty-one', 'twenty-two', 'twenty-three', 'twenty-four', 'twenty-five', 'twenty-six', 'twenty-seven', 'twenty-eight', 'twenty-nine', 'thirty', 'one hundred'],
};

// 现实配色表：颜色词条 → 可搭配的水果词条（see_color2 的配对约束）
// 没有配对的颜色（white / black）不会进 see_color2 的候选
const COLOR_FRUIT_PAIRS = {
  red: ['apple', 'strawberry', 'cherry'],
  yellow: ['banana', 'lemon', 'pineapple', 'mango', 'pear'],
  green: ['apple', 'watermelon', 'kiwi', 'avocado', 'pear'],
  orange_color: ['orange', 'mango'],
  pink: ['peach'],
  purple: ['grape'],
  blue: ['blueberry'],
  brown: ['coconut', 'kiwi'],
};

// ?words= 词条解析：逗号分隔、URL 解码、去空白、大小写不敏感
// 先按词条 id 精确匹配，再按 en 唯一匹配；未知 / 歧义 / 空 token 忽略
function parseWords(raw) {
  if (!raw) return [];
  const ids = Object.keys(WORDS);
  const out = [];
  String(raw).split(',').forEach((piece) => {
    let token = piece.trim();
    if (!token) return;
    try { token = decodeURIComponent(token); } catch (e) { return; }
    token = token.trim().toLowerCase();
    if (!token) return;
    let id = null;
    if (Object.prototype.hasOwnProperty.call(WORDS, token)) {
      id = token;
    } else {
      const hits = ids.filter((k) => String(WORDS[k].en || '').toLowerCase() === token);
      if (hits.length === 1) id = hits[0];
    }
    if (id && out.indexOf(id) < 0) out.push(id);
  });
  return out;
}
