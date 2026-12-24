// data.js — 拼读内容源（音素 / 词族 / 词条）：唯一内容事实源；音频按 id 固定命名
// 音素 id 统一 ASCII，短元音不用字母 a / i 作键（ae / ih）；c 不是音素 id（/k/ 用 k）
// 不要把这些 key 当字母名或文本给 TTS 读：音素全部走预录 mp3，没有文本查表兜底
// kind：vowel 元音 · stop 爆破音（不可拉长）· flow 可拉长的连续辅音
const PHONEMES = {
  ae: { ipa: '/æ/', kind: 'vowel' },   // 短 a：cat / hat / ...
  ih: { ipa: '/ɪ/', kind: 'vowel' },   // 短 i：pig / big / ...
  k:  { ipa: '/k/', kind: 'stop' },    // c：cat / can / cap
  h:  { ipa: '/h/', kind: 'flow' },
  b:  { ipa: '/b/', kind: 'stop' },
  r:  { ipa: '/r/', kind: 'flow' },
  t:  { ipa: '/t/', kind: 'stop' },
  n:  { ipa: '/n/', kind: 'flow' },
  f:  { ipa: '/f/', kind: 'flow' },
  m:  { ipa: '/m/', kind: 'flow' },
  p:  { ipa: '/p/', kind: 'stop' },
  v:  { ipa: '/v/', kind: 'flow' },
  g:  { ipa: '/g/', kind: 'stop' },
  d:  { ipa: '/d/', kind: 'stop' },
  w:  { ipa: '/w/', kind: 'flow' },
};

// 词族（韵尾）：graphemes / phonemes 就是所属词条的后两位
const FAMILIES = {
  at: { graphemes: ['a', 't'], phonemes: ['ae', 't'] },
  an: { graphemes: ['a', 'n'], phonemes: ['ae', 'n'] },
  ig: { graphemes: ['i', 'g'], phonemes: ['ih', 'g'] },
  ap: { graphemes: ['a', 'p'], phonemes: ['ae', 'p'] },
};

// 词条：graphemes 与 phonemes 等长；第 i 块显示 graphemes[i]，点它播 phonemes[i]
// 词条 id = 小写英文形，与公共词库同名条目对齐；cn 只给进度页，不给孩子主画面
const WORDS = {
  cat: { graphemes: ['c', 'a', 't'], phonemes: ['k', 'ae', 't'], family: 'at', display: '🐱', cn: '猫' },
  hat: { graphemes: ['h', 'a', 't'], phonemes: ['h', 'ae', 't'], family: 'at', display: '🎩', cn: '帽子' },
  bat: { graphemes: ['b', 'a', 't'], phonemes: ['b', 'ae', 't'], family: 'at', display: '🦇', cn: '蝙蝠' },
  rat: { graphemes: ['r', 'a', 't'], phonemes: ['r', 'ae', 't'], family: 'at', display: '🐀', cn: '老鼠' },

  can: { graphemes: ['c', 'a', 'n'], phonemes: ['k', 'ae', 'n'], family: 'an', display: '🥫', cn: '罐头' },
  fan: { graphemes: ['f', 'a', 'n'], phonemes: ['f', 'ae', 'n'], family: 'an', display: 'assets/images/fan.svg', cn: '风扇' },
  man: { graphemes: ['m', 'a', 'n'], phonemes: ['m', 'ae', 'n'], family: 'an', display: '👨', cn: '男人' },
  pan: { graphemes: ['p', 'a', 'n'], phonemes: ['p', 'ae', 'n'], family: 'an', display: '🍳', cn: '平底锅' },
  van: { graphemes: ['v', 'a', 'n'], phonemes: ['v', 'ae', 'n'], family: 'an', display: '🚐', cn: '面包车' },

  pig: { graphemes: ['p', 'i', 'g'], phonemes: ['p', 'ih', 'g'], family: 'ig', display: '🐷', cn: '猪' },
  big: { graphemes: ['b', 'i', 'g'], phonemes: ['b', 'ih', 'g'], family: 'ig', display: 'assets/images/big.svg', cn: '大的' },
  dig: { graphemes: ['d', 'i', 'g'], phonemes: ['d', 'ih', 'g'], family: 'ig', display: 'assets/images/dig.svg', cn: '挖' },
  wig: { graphemes: ['w', 'i', 'g'], phonemes: ['w', 'ih', 'g'], family: 'ig', display: 'assets/images/wig.svg', cn: '假发' },
  fig: { graphemes: ['f', 'i', 'g'], phonemes: ['f', 'ih', 'g'], family: 'ig', display: 'assets/images/fig.svg', cn: '无花果' },

  map: { graphemes: ['m', 'a', 'p'], phonemes: ['m', 'ae', 'p'], family: 'ap', display: '🗺️', cn: '地图' },
  cap: { graphemes: ['c', 'a', 'p'], phonemes: ['k', 'ae', 'p'], family: 'ap', display: '🧢', cn: '鸭舌帽' },
  nap: { graphemes: ['n', 'a', 'p'], phonemes: ['n', 'ae', 'p'], family: 'ap', display: '😴', cn: '小睡' },
  tap: { graphemes: ['t', 'a', 'p'], phonemes: ['t', 'ae', 'p'], family: 'ap', display: '🚰', cn: '水龙头' },
};
