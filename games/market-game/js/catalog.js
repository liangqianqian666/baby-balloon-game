// catalog.js — 商品目录、数词与订单句型（纯数据，可在 Node vm 里直接加载）

const ITEMS = {
  apple: {
    id: 'apple',
    tier: 'S1',
    en: 'apple',
    plural: 'apples',
    article: 'an',
    cn: '苹果',
    display: 'assets/images/items/apple.svg',
  },
  banana: {
    id: 'banana',
    tier: 'S1',
    en: 'banana',
    plural: 'bananas',
    article: 'a',
    cn: '香蕉',
    display: 'assets/images/items/banana.svg',
  },
  tomato: {
    id: 'tomato',
    tier: 'S2',
    en: 'tomato',
    plural: 'tomatoes',
    article: 'a',
    cn: '番茄',
    display: 'assets/images/items/tomato.svg',
  },
  potato: {
    id: 'potato',
    tier: 'S2',
    en: 'potato',
    plural: 'potatoes',
    article: 'a',
    cn: '土豆',
    display: 'assets/images/items/potato.svg',
  },
  cherry: {
    id: 'cherry',
    tier: 'S1',
    en: 'cherry',
    plural: 'cherries',
    article: 'a',
    cn: '樱桃',
    display: 'assets/images/items/cherry.svg',
  },
  strawberry: {
    id: 'strawberry',
    tier: 'S1',
    en: 'strawberry',
    plural: 'strawberries',
    article: 'a',
    cn: '草莓',
    display: 'assets/images/items/strawberry.svg',
  },
  fish: {
    id: 'fish',
    tier: 'S2',
    en: 'fish',
    plural: 'fish',
    article: 'a',
    cn: '鱼',
    display: 'assets/images/items/fish.svg',
  },
  loaf: {
    id: 'loaf',
    tier: 'S2',
    en: 'loaf',
    plural: 'loaves',
    article: 'a',
    cn: '面包',
    display: 'assets/images/items/loaf.svg',
  },
};

const NUMBER_WORDS = {
  1: 'one',
  2: 'two',
  3: 'three',
  4: 'four',
  5: 'five',
};

const ORDER_TEMPLATES = {
  want: (phrase) => `I want ${phrase}, please.`,
  can: (phrase) => `Can I have ${phrase}?`,
};

const PHRASES = {
  hereYouAre: 'Here you are!',
  thankYou: 'Thank you!',
  praise: ['Great job!', 'Well done!', 'You did it!'],
  wrongHint: (item) => `Oh, that's ${item.article} ${item.en}!`,
};

const RESULT_SCHEMA = 'market-game/result@1';

function itemNoun(item, qty) {
  return qty === 1 ? item.en : item.plural;
}

// 档位商品池：S1 = apple/banana/cherry/strawberry；S2 = tomato/potato/fish/loaf
function tierItemIds(tiers) {
  const list = tiers || ['S1', 'S2'];
  return Object.keys(ITEMS).filter((id) => list.indexOf(ITEMS[id].tier) >= 0);
}
