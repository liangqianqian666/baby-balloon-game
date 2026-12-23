# Little Market! — 迷你点餐 / 超市打包台

CCmama 免费游戏站的幼儿英语情景游戏（3–6 岁）：小动物顾客点单（8 个商品 · 数量 1–5 · 两种句型），孩子从货架点选商品装进购物篮的独立坑位，凑齐后结账；一局 5 单。练习礼貌用语、数词 1–5 与单复数变化，无倒计时、无失败态，数据只存在本机。

## 运行

```bash
cd games/market-game
python3 -m http.server 8080
```

浏览器打开 <http://localhost:8080>。

## 开发

- 架构与状态机 → `ARCHITECT.md`；规格 → `SPEC.md`
- 单测：`node --test tests/*.test.js`（或从仓库根 `node --test games/market-game/tests/*.test.js`）
- iOS 语法兼容：`node tools/check-syntax-compat.js`
- 缓存版本：`BASE=origin/dev node tools/check-versions.js`

## 语音重生成

所有英文句子预录为 mp3（manifest 在 `assets/voices/manifest.json`）。改文案或新增商品后必须重跑，否则 `tests/voice.test.js` 会挂：

```bash
~/sisiprojects/ccmamaenglish/.venv/bin/python tools/gen-voices.py
```

依赖：ccmamaenglish 的 venv（`livekit-plugins-aliyun`）、`DASHSCOPE_API_KEY`（ccmamaenglish `.env`）、`ffmpeg`。句子清单由 `node tools/voice-texts.js --json` 从真实源码收集（当前 93 句）；增量生成、原子写入、清理过期 mp3，支持 `--force` / `--limit N`。manifest 有更新时请递增 `js/audio.js` 中 manifest URL 的 `?v=`。
