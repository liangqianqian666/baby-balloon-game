# ARCHITECT.md — 架构字典（phonics-game）

> 架构唯一事实源；结构或职责变化后同步本文件（见根 CLAUDE.md §3）。音素/整词 mp3 待原始录音到位后落库（落库后补音频覆盖单测）。

## 目录树
```
games/phonics-game/
├── index.html / parent.html / style.css   # 幼儿主画面 / 进度页 / 品牌样式（共用 :root 色板）
├── js/            # 全局变量模块，靠页面 <script> 顺序串联（无打包）
│   ├── config.js  → data.js → progress.js → audio.js → slide.js → ui.js → main.js
│   ├── config.js  # CONFIG（roundSize / blendGapMs / celebrateMs / storage）+ staging localStorage 前缀隔离
│   ├── data.js    # 拼读内容唯一事实源：PHONEMES / FAMILIES / WORDS
│   ├── progress.js# 词条级进度适配层（本机档案 × 词条 id → count + lastPracticedAt）
│   ├── audio.js   # Web Audio 预录播放（phonemes/<id>.mp3、words/<id>.mp3）+ 庆祝音效；无 TTS
│   ├── slide.js   # 拼读会话纯逻辑：pickRoundWords / createSlideSession（注入 audio / timers / rand）
│   ├── ui.js      # DOM 渲染 + 点击绑定（只读会话快照，不写状态）
│   └── main.js    # 入口胶水：会话 ↔ 音频 ↔ 进度 ↔ UI；防捏合缩放；pagehide 清理
├── tools/         # prepare-audio.py · preview-audio.js · check-syntax-compat.js · check-versions.js
├── docs/recording-brief.md
├── assets/        # images/（emoji + SVG）· voices/（phonemes、words）· brand/
└── tests/         # data · preview-audio · audio-contract · slide · progress · staging-storage · promo · syntax-compat
```

## 术语
- **音素**（phoneme）：最小拼读音（如 /k/ /æ/ /t/），音频以它为单位；id 用 ASCII（`ae` / `ih` / `k`…），短元音与 `c` 不与字素共用键。
- **字素**（grapheme）：一块字母块显示的字母；v1 只做单字母。
- **韵尾 / 词族**（rime / word family）：CVC 词的后两位（`-at` / `-an` / `-ig` / `-ap`）。
- **拼读**（blend）：三个音素按词序连读成词。
- **字母名**（letter name）：本游戏永不发声；不得进入音频数据或 TTS。
- **词条**：拼读词表的条目（id 为小写英文形，与公共词库同名条目对齐）；本游戏的 CVC 词表不叫「词库」。

## 架构模式
- **分层 + 单向**：数据/进度 → `slide.js` 会话（纯逻辑）→ `ui.js` 只读渲染；`main.js` 胶水。
- **显式状态机**：`ready → blending → celebrating → ready / roundEnd`；`gen` 代际让滑下/切词后的过期回调作废；计时器经注入的 `timers` 托管。
- **音频**：预录固定路径、Web Audio 解码缓存、播报代际 token、首次手势解锁、resume 兜底超时；缺失静默（绝不回退 TTS）。
- 无 Canvas / rAF 渲染循环；纯点击（无拖拽/摄像头/麦克风/打分）；小写字母；拼出前不显示图片。

## 核心逻辑流
1. 加载：`DOMContentLoaded` → `AudioManager.init()` → `createSlideSession` + `PhonicsUI.init` → `startRound()`（一轮 6 词、四族混合、不重复；预载当前与下一词）。
2. 点字母：`tapLetter` → `AudioManager.playPhoneme`（打断旧播报）；`blending`/`celebrating` 中点字母回到 `ready` 重听。
3. 滑下：`slide` → `playBlend`（按词序三音紧排，间隔 `CONFIG.blendGapMs` → 整词）→ 回调后揭晓图片/整词 + `playCheer` + `PhonicsProgress.record`；`celebrateMs` 后自动切下一个或进入 `roundEnd`。
4. 换一个：`skip` 从本轮未用词条池替换当前词（不重复、不等于当前词）；「再玩一轮」：`replay` 开新 6 词。
5. 进度页：`parent.html` 读 `PhonicsProgress.list()` 渲染词表 + `data-promo="phonics_parent"`（共享 `promo.js`，`PROMO_URL` 空时自动隐藏）；幼儿主画面无推广位。
6. 拆除：`pagehide` → `session.destroy()`（清计时器、停播报）。

## 数据流
- 进度：`phonics-learning-data-<本机档案>`（档案名只读站点 `balloon-current-profile`，缺省 `default`）→ `{ [词条 id]: { count, lastPracticedAt } }`；不写对错、不算掌握度；非词条数据如需记录另存独立键。
- 音频：`assets/voices/phonemes/<音素 id>.mp3` + `assets/voices/words/<词条 id>.mp3`；无文本 manifest。
- 原始录音：48 段 → `prepare-audio.py`（按 `data.js` 顺序切条、去静音、淡入淡出、峰值归一、转 mp3）→ `preview-audio.js` 本地 `_preview.html` 试听。

## 守卫与待补
- 单测经 pre-commit 自动跑；iOS 语法兼容检查包成 `syntax-compat` 单测；改 js/style 递增页面 `?v=N`。
- 待补（原始录音到位后）：音素/整词 mp3 落库、音频覆盖单测、逐条试听与真机听音验收。
