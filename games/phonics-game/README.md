# 自然拼读 · 滑滑梯（phonics-game）

3–6 岁及幼小衔接的自然拼读小游戏（免费游戏站内的自包含游戏，纯静态、无账号）。设计见 `../../specs/0002-phonics-game.md`。

## 当前进度与待办（2026-12-23）

- 已完成：玩法（滑滑梯）、一轮 6 词、进度页 + 词条进度 + 推广位、录音拆条工具与试听页、iOS 语法兼容与缓存版本检查、单测 29 条（全仓 63 条通过）、Playwright 三尺寸走通。
- 待办（等录音者 Grey 原始录音）：`prepare-audio.py` 拆 48 段落库 15 音素 + 18 整词 mp3 → 补 `tests/voice.test.js` 音频覆盖单测 → `preview-audio.js` 试听页逐条验收 → 真机 iPhone/iPad 冒烟。
- 详细进度 / 交接：`~/sisiprojects/baby-balloon-game/.scratch/phonics-game/STATUS.md`；tickets 在同目录 `issues/`。
- 待集成（本分支未改外部文件）：根大厅卡片、CI check.yml 的 phonics job、根 GLOSSARY / `.claude/CLAUDE.md`、共享数据层。

## 玩法

点滑梯顶上的字母听**拼读音**（不是字母名），随时点「滑下来」→ 三个音按词序连读 → 整词 → 才揭晓图片。无门槛、无“答错”、不评分；一轮 6 个词，四族混合不重复，结束可「再玩一轮」。当前内容：4 个词族（`-at` / `-an` / `-ig` / `-ap`）、18 个 CVC 词条、15 个音素。

- 幼儿主画面：`index.html`（无推广位）
- 进度页：`parent.html`（玩法说明 + 本机档案已练习词条 + `phonics_parent` 推广位）
- 词条级进度按「本机档案 × 词条 id」记完成次数与最近时间（不写对错、不算掌握度），只存本机

## 运行

```bash
cd games/phonics-game
python3 -m http.server 8080
# 打开 http://localhost:8080/index.html ；进度页 /parent.html
```

## 音频（真人预录）

音素与整词 mp3 尚未落库（等原始录音）。拿到原始录音后见 `docs/recording-brief.md`：

```bash
# 先 dry-run 核对 48 段（15 音素 × 2 遍 + 18 整词）
python3 tools/prepare-audio.py <原始录音> --dry-run

# 正式落库 mp3（音素默认取第 1 遍；要用第 2 遍加 --picks 1,2,1,...）
python3 tools/prepare-audio.py <原始录音>

# 逐条试听（生成已 gitignore 的 _preview.html）
node tools/preview-audio.js

# 单测 + iOS 语法兼容 + 缓存版本检查
node --test tests/*.test.js
node tools/check-syntax-compat.js
BASE=origin/dev node tools/check-versions.js
```

## 文档

- 架构与术语 → `ARCHITECT.md`
- 规格 → `../../specs/0002-phonics-game.md`
- 原始录音说明 → `docs/recording-brief.md`
- 站点规则 → `../../CLAUDE.md`、`../../.claude/CLAUDE.md`
