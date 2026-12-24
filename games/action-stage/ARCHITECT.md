# ARCHITECT.md — 架构字典

> 架构唯一事实源；任何代码结构修改后必须同步本文件（见根 CLAUDE.md §3）。

## 目录树
```
games/action-stage/
├── index.html / style.css      # 首页(档位) → 舞台(CC+动作卡) → 结算层
├── parent.html                 # 进度页：玩法说明 + 已练短语 + 推广位 action_parent
├── js/                         # 全局变量模块，靠 index.html <script> 顺序串联（无打包）
│   ├── config.js               # CONFIG + staging Storage 前缀隔离
│   ├── actions.js              # 12 个动作：中文名 + 姿势图路径（CC 形象）
│   ├── phrases.js              # 18 条动作短语（含两连）+ 每档短语池 + 共享动作计数
│   ├── rounds.js               # 一局 6 题抽样 + 干扰卡（注入 rng，S3 优先共享动作）
│   ├── state.js                # ActionSession 一局状态（点对揭晓/点错禁用/换一个）
│   ├── progress.js             # 本机档案（共用气球 key）+ 短语级记录 action-progress-<档案>
│   ├── audio.js                # AudioManager 预录播放（manifest + Web Audio）
│   ├── ui.js                   # UI DOM 渲染、动作卡、CC 动作动效
│   └── main.js                 # 入口胶水：口令流程编排 + 计时器 + 档位接线
├── tools/                      # voice-texts.js · gen-voices.py · gen-poses.py · gen-anims.py · smoke.py · check-syntax-compat.js · check-versions.js
└── assets/                     # images/ CC 动作姿势图 + anim/ 动作循环动图 · voices/ 预录 mp3 · icons/ui 品牌图标 · brand/ 徽章+字标
```

## 架构模式
- 数据层（config/actions/phrases/rounds）→ 会话层（state）→ 渲染层（ui）→ 胶水（main）；纯函数可单测
- 听音辨图：语音说动作短语 → 台下 2–3 张 CC 动作卡（两连并排两张图）→ 点对揭晓：CC 按 steps 顺序播动作循环动图（透明 WebP，单步循环 2 圈 / 两连每段 1 圈，共 ≈2.8s）并与语音 `Great!` + 短语同时播 → 两者都放完停 0.3s 自动下一题（点屏跳过）；舞台下方字幕显示英文短语 + 中文释义
- 点错不挫败：错卡变灰禁用、抖一下、语音重说目标短语，字幕用「Try again! 这张是 + 英文/中文」说明点错的卡是什么，继续选；「换一个」跳过当前题不记练习
- 语音全部预录（iPad Chrome TTS 静音）；AudioManager 代际 token 打断 + 手势内解锁 AudioContext
- 一局 6 题 → 结算层列出本局点对的短语 + 再玩一轮/回首页 + 进度页链接；幼儿主画面零文字零推广（进度页放 `action_parent` 推广位）
- 首页档案沿用气球本机档案 key；一局结束写 `action-progress-<档案>`（局数 + 短语 count/lastPracticedAt，不存掌握度）
- 档位：`shared/difficulty.js` gameId `action`；预设 S1 2 选 1 / S2 3 选 1（12 条单步池）/ S3 3 选 1 两连 + 共享动作干扰；S3 试玩 1 局

## 文件职责表
| 文件 | 职责 | 全局导出 |
|---|---|---|
| config.js | 可调参数（题数/停留/动效时长/提示句）+ staging 存储隔离 | `CONFIG` |
| actions.js | 12 个动作定义（cn 中文名 / img 姿势图 / anim 循环动图） | `ACTIONS` `COACH_IMG` |
| phrases.js | 18 条动作短语（text 英文/cn 中文/steps/tier）+ 档位短语池 + 共享动作数 | `PHRASES` `PHRASE_TIERS` `phrasesForTier` `sharedActionCount` |
| rounds.js | 抽样/洗牌/干扰项/一局构建（注入 rng） | `shuffleList` `sampleDistinct` `distractorsFor` `buildItem` `buildRound` |
| state.js | 一局会话状态（pick/next/skip/wrongIds/done） | `ActionSession` |
| progress.js | 本机档案 + 短语级进度存储（注入 storage） | `Progress` |
| audio.js | 预录语音播放 + 预载一局语音 | `splitSentences` `AudioManager` |
| ui.js | DOM 渲染与事件（动作卡、舞台动图、字幕、结算列表） | `UI` |
| main.js | 入口胶水：Difficulty 接入 + 口令流程 + 计时器 | — |

## 核心逻辑流
1. 加载 → `Difficulty.resolve(?s=)` → `UI.init` → `AudioManager.init` → 首页：档位条 `Difficulty.mountTrack('action')` + 按档开始卡（`start-desc` / `btn-start`）+ 本机档案
2. 开局 `startRound()` → 读 `Difficulty.preset('action', tier)`（optionsPerQuestion/distractorMode）→ `ActionSession.create(tier, rng, options)` → `preloadRound` → `askCurrent`（450ms 后念 `Listen!` + 短语）
3. 点卡 `pick`：错 → 重渲染（错卡变灰）+ `shakeCard` + 语音 `Try again!` + 短语；对 → 揭晓（目标高亮/其余变暗）→ `UI.playAction(steps)` 与语音 `Great!` + 短语并行 → 两者都完成停 `revealDelayMs` 后 `advance`
4. 揭晓后点屏任意处 `advance`（卡片点击自身 stopPropagation）；`换一个` `skipCurrent`；`再听一遍` `replay`
5. 6 题完 `finishRound` → `Progress.recordRound` + `Difficulty.finishRound('action')`（免费/已开通点亮；试玩 `useTrial` 不点亮并弹解锁卡）→ 结算层
6. 拆除：`pagehide` 清定时器 + 停语音；回首页 `goHome`

## 数据流
- 内容：`PHRASES` 18 条（S1 6 / S2 池 12 单步 / S3 6 两连），steps 引用 `ACTIONS` 的 12 个动作 id
- 出题：`buildRound(tier, rng, { optionsPerQuestion, distractorMode })` → 6 × `{ targetId, optionIds }`
- 语音：文本 → `voices/manifest.json` 查表 → fetch + decode 缓存 → BufferSource；缺条目才回退 speechSynthesis；预录由 `tools/gen-voices.py`（CosyVoice `longshanshan_v3`）离线合成，文本收集 `tools/voice-texts.js`
- 进度：`Progress` 注入 storage；档案 `balloon-profiles` / `balloon-current-profile`，进度 `action-progress-<档案>` = `{ rounds, phrases: { [短语 id]: { count, lastPracticedAt } } }`；staging 路径 `stag:` 前缀走 config.js
- 档位：`shared/difficulty.js`（config.js 后加载）按本机档案存档位/试玩/闯关；`gameId='action'`；预设按局传入不写回 CONFIG
- 美术：`assets/images/<动作 id>.webp` 12 张 CC 动作姿势图 + `coach.webp` 待命（`tools/gen-poses.py` 用 qwen-image-2.0 按 CC 三视图/贴纸参考图生成 → 去白底 → 512px 透明 WebP；原始 PNG 留在 `assets/images/_raw/` 不入库）
- 动作动图：`assets/images/anim/<动作 id>.webp` 12 个透明底循环动图（`tools/gen-anims.py`：姿势图 → wan2.2-i2v-flash 图生视频 → 抽 15fps 帧 → 取动作最大 21 帧≈1.4s → 逐帧去白底 → 统一裁剪 → 384px 内动画 WebP；原始视频留 `_raw/anim/` 不入库）；动作卡仍用静态 `img`，动图只在揭晓舞台播，`renderPlay` 预载目标动图
- 推广位：`../../shared/promo.js`（`parent.html` 放 `<div data-promo="action_parent">`；`PROMO_URL` 空时自动隐藏）
