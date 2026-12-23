# Little Market! — 迷你点餐 / 超市打包台

CCmama 免费游戏站的幼儿英语情景游戏（3–6 岁）：小动物顾客点单（8 个商品 · 数量 1–5 · 两种句型），孩子从货架点选商品装进购物篮的独立坑位，凑齐后结账；一局 5 单。练习礼貌用语、数词 1–5 与单复数变化，无倒计时、无失败态，数据只存在本机。

## 玩法

1. 点「开始玩」：小动物顾客说出/显示订单句（如 `I want three bananas, please.` / `Can I have two loaves?`），购物篮预显对应数量的空坑位。
2. 从货架点选商品：点对即填入一个空坑位；点错商品弹回并温和提示 `Oh, that's a/an X!`（不占坑、不扣分、可无限重试）；点顾客气泡重播订单句；满篮后再点只轻抖动。
3. 凑齐后结账按钮点亮：依次播 `Here you are!` → `Thank you!` → 表扬，约 1.8 秒后自动下一单；5 单后显示结算画面（Play Again / Back / 家长入口）。
4. 语音全部预录 mp3（首次手势解锁音频）；iOS 真机兼容语法由工具检查守护。
5. 家长/结算页（`parent.html`）显示最近一局摘要并挂 `market_parent` 推广位（`PROMO_URL` 为空时自动隐藏）；幼儿主画面与结算 overlay 无推广位。

## 运行

```bash
cd <仓库根>
python3 -m http.server 8080
```

浏览器打开 <http://localhost:8080/games/market-game/>（游戏）或 <http://localhost:8080/games/market-game/parent.html>（家长/结算页）。从仓库根起服务，家长页的 `../../shared/promo.js` 与「返回大厅」链接才能解析。

## 开发

以下检查从仓库根执行（工具按游戏目录解析路径）：

- 架构与状态机 → `ARCHITECT.md`；规格 → `SPEC.md`
- 单测：`node --test games/market-game/tests/*.test.js`（全部游戏：`node --test games/*/tests/*.test.js`）
- iOS 语法兼容：`(cd games/market-game && node tools/check-syntax-compat.js)`
- 缓存版本：`(cd games/market-game && BASE=origin/dev node tools/check-versions.js)`
- 浏览器冒烟（系统 Chrome headless，390×844 全流程含家长页）：`node games/market-game/tools/smoke.js`（可用 `CHROME_BIN` / `SMOKE_PORT` / `SMOKE_DEBUG_PORT` 覆盖）

## 语音重生成

所有英文句子预录为 mp3（manifest 在 `assets/voices/manifest.json`）。改文案或新增商品后必须重跑，否则 `tests/voice.test.js` 会挂：

```bash
~/sisiprojects/ccmamaenglish/.venv/bin/python tools/gen-voices.py
```

依赖：ccmamaenglish 的 venv（`livekit-plugins-aliyun`）、`DASHSCOPE_API_KEY`（ccmamaenglish `.env`）、`ffmpeg`。句子清单由 `node tools/voice-texts.js --json` 从真实源码收集（当前 93 句）；增量生成、原子写入、清理过期 mp3，支持 `--force` / `--limit N`。manifest 有更新时请递增 `js/audio.js` 中 manifest URL 的 `?v=`。

## 预留接口

- `?items=apple,banana`：候选池（逗号分隔、小写去重、只留已知 8 个商品 id；1–8 个有效，0 个回退默认 8 个），同时约束货架与订单池。
- 结算（5 单完成）结果写入 localStorage `market-last-result`，派发 `CustomEvent('market-game:complete', { detail: result })`；iframe 内再 `window.parent.postMessage({ type: 'market-game:complete', result }, '*')`（宿主自行校验 `event.origin`）。
- Result schema `market-game/result@1`：`itemsPool`、`ordersTotal`、`ordersCompleted`、`perfectOrders`、每单 `lines`/`template`/`wrongTaps`/`firstTry`、`finishedAt`；不含个人信息。

## 合入时的外部跟进

- 根 `index.html` 大厅加 Little Market 游戏卡片与入口
- CI `.github/workflows/check.yml` 已遍历 `games/*/`（本分支已包含 dev 修复，无需再改）
- 根 `GLOSSARY.md` 合并领域词（顾客 Customer / 订单 Order / 货架 Shelf / 购物篮 Basket / 坑位 Slot / 点选装入 Tap-to-add / 放错提示 Gentle hint / 结账 Checkout / 一局 Session / 结算结果 Result），并评估是否补「商品 Item」词条
- 本规格从 `games/market-game/SPEC.md` 移入根 `specs/`（注意与并行分支 `0002` 重号，需重排）
- 可选：评估 ADR（商品目录 7/8 复用共享词库 id 但游戏自带副本、`loaf` 待词库补；跨仓 Result 透传契约）；把本游戏 `tools/check-versions.js` 的修复（新资源/多页面）同步回 balloon-game 副本
