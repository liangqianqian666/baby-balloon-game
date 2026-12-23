// catalog.js — 商品目录、数词与订单句型（纯数据，可在 Node vm 里直接加载）

const ITEMS = {
  apple: {
    id: 'apple',
    en: 'apple',
    plural: 'apples',
    article: 'an',
    cn: '苹果',
    display: 'assets/images/items/apple.svg',
  },
};

const NUMBER_WORDS = {
  1: 'one',
};

const ORDER_TEMPLATES = {
  want: (phrase) => `I want ${phrase}, please.`,
};

const PHRASES = {
  hereYouAre: 'Here you are!',
  thankYou: 'Thank you!',
};
