// 音频契约单测：音素/整词按 id 固定路径取名；音素绝无 TTS / speechSynthesis 兜底
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const audioSrc = fs.readFileSync(path.join(root, 'js/audio.js'), 'utf8');

test('音素与整词按 id 固定路径查找（无文本 manifest）', () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(audioSrc, ctx);
  const AudioManager = vm.runInContext('AudioManager', ctx);
  assert.strictEqual(AudioManager._phonemePath('ae'), 'assets/voices/phonemes/ae.mp3');
  assert.strictEqual(AudioManager._wordPath('cat'), 'assets/voices/words/cat.mp3');
});

test('audio.js 不使用 speechSynthesis / SpeechSynthesisUtterance 兜底', () => {
  assert.ok(!/speechSynthesis\.|SpeechSynthesisUtterance/.test(audioSrc), '音素不得回退到 TTS（会读成字母名）');
});
