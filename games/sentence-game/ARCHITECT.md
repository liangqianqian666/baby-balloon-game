# ARCHITECT.md — 架构字典

> 架构唯一事实源；任何代码结构修改后必须同步本文件（见根 CLAUDE.md §3）。

## 目录树
```
games/sentence-game/
├── index.html / style.css      # 首页(难度) → 游戏(骨架+词块) → 结算层
├── js/                         # 全局变量模块，靠 index.html <script> 顺序串联（无打包）
│   ├── config.js               # CONFIG + staging Storage 前缀隔离
│   ├── words.js                # 词库快照（词条 + 槽位域；补 plural/article）
│   ├── sentences.js            # 槽位形态 + 句型模板 + 组句/枚举纯函数
│   ├── rounds.js               # 一局出题抽样（注入 rng）
│   ├── state.js                # SentenceSession 会话状态（纯数据转换）
│   ├── progress.js             # 本机档案（共用气球 key）+ 轻进度（sentence-progress-<档案>）
│   ├── audio.js                # AudioManager 预录播放（manifest + Web Audio）
│   ├── voice-record.js         # VoiceRecord 录一句：纯状态机 + 本机录音/回放（不上传不落盘）
│   ├── ui.js                   # UI DOM 渲染与事件
│   └── main.js                 # 入口胶水：点按流程编排 + 计时器
├── tools/                      # voice-texts.js · gen-voices.py · check-syntax-compat.js · check-versions.js
└── assets/                     # voices/ 预录 mp3 · images/ 词条 SVG（拷自气球）· icons/ui 品牌按钮图标 · brand/ 徽章+字标
```

## 架构模式
- 数据层（config/words/sentences/rounds）→ 会话层（state）→ 渲染层（ui）→ 胶水（main）；纯函数可单测
- 开放式槽位替换：同域词块都合法、无对错（配对句型的依赖槽位按现实配色表受限）；点词块读单词 → 填下一个空槽（2 槽按模板顺序逐槽出候选）→ 填满读整句 → ~2s 自动下一句
- 语音全部预录（iPad Chrome TTS 静音）；AudioManager 代际 token 打断 + 手势内解锁 AudioContext
- 一局 6 句 → 结算层列出本局句子 + `data-promo="sentence_parent"` 推广位（共享 `shared/promo.js`）+ 再玩一次/回首页；🏠 随时回首页
- 首页档案沿用气球本机档案 key；每局结束写 `sentence-progress-<档案>`（局数 + 词条 heard/used 次数，不存掌握度）；首页/游戏画面无推广位
- 录一句（`voice-record.js`）：句子拼完后出「录一句」按钮，`MediaRecorder` 录最多 6s → 自动回放；纯内存 `createObjectURL`，离局/切题/离开页面 `reset()` 停录音 + `track.stop()` + `revokeObjectURL`；Capability 缺失/拒权静默降级，不打断原句播报

## 文件职责表
| 文件 | 职责 | 全局导出 |
|---|---|---|
| config.js | 可调参数 + staging 存储隔离 | `CONFIG` |
| words.js | 词库快照（词条 + 槽位域 + 现实配色表；补 plural / article / 色块字段 / 有效档 `tier`，与气球词库一致）+ `?words=` 解析 | `WORDS` `SLOT_DOMAINS` `COLOR_FRUIT_PAIRS` `parseWords` |
| sentences.js | 槽位形态、句型模板、组句/枚举 | `SLOT_FORMS` `TEMPLATES` `templateFor` `slotKeys` `pairValues` `comboAllowed` `buildSentence` `cartesian` `sentencesFromLists` `optionPools` `enumerateSentences` `possibleSentences` |
| rounds.js | 一局出题抽样 + 配对槽位候选 + 优先词加权；`buildRound`/`slotOptionsFor` 支持 `opts.optionsPerSlot` 注入每槽候选数（缺省 CONFIG，候选不足自然减少） | `buildRound` `slotOptionsFor`（辅助 `pickFrom` `sampleDistinct` `templatesForMode` `buildItem` `sameOptions` `templateSequence` `slotPool` `preferredForSlot` `takeWithPriority` `templateMatchesPreferred`） |
| state.js | 会话状态转换（含 heard/used 记录）；`create(mode, rng, preferred, options)` 把档位预设 `optionsPerSlot` / `showWordLabel` 存到会话 | `SentenceSession` |
| progress.js | 本机档案 + 轻进度存储（注入 storage） | `Progress` |
| audio.js | 预录语音播放 | `AudioManager` `splitSentences` |
| voice-record.js | 录一句：状态机 `idle→starting→recording→stopping→clip⇄playing` + 展示模型 + 本机录音控制器（`start`/`stop`/`play`/`reset`，onChange/onBeforePlay/onPlayEnd/onAbort 回调） | `VoiceRecord` |
| ui.js | DOM 渲染与事件；`buildTile(id, showLabel)` 在隐藏英文（S3 听音选图）时只渲染图/色块/数字；`initRecord`/`renderRecord` 套用录音展示模型 | `UI` |
| main.js | 入口与流程编排；`Difficulty.resolve(?s=)`、首页档位条 `tier-track` + 按当前档开始卡（`start-desc`/`btn-start`）、`startRound` 读档位预设、一局结束 `markDone` 点亮 / 试玩 `useTrial` 不点亮、试玩局标识 | — |

## 核心逻辑流
1. 加载 → `parseWords(?words=)` + `Difficulty.resolve({search})`（`?s=` 写回本机档案）→ `UI.init` → `AudioManager.init` → `refreshProfiles`（档案）→ 首页：档位条 `Difficulty.mountTrack('sentence')` + 按当前档开始卡（S1 1 槽 2 候选 / S2 2 槽 3 候选 / S3 2 槽 4 候选 + 隐藏英文）；无 Difficulty 时退回原 `renderModes`
2. 开局 `startRound()` → 读 `Difficulty.preset('sentence', tier)`（modes/optionsPerSlot/showWordLabel）→ `SentenceSession.create(mode, rng, preferred, options)` → `preloadRound` → 渲染首句（试玩局显示「试玩局」标识）
3. 点词块 `pickWord` → 读单词 → 填槽（记 heard）；填满 → 读整句，读完回调后 2s → `advanceRound`（记 used）
4. 句子拼完 → 出现「录一句」→ `VoiceRecord.start()`（6s 自动停/再点停）→ 自动回放 → 「听我的」「再录一次」；录音/回放期间 `scheduleAdvance` 让路，结束回调恢复自动下一句；离开/切题 `reset()` 清理
5. 6 句完 → `finishRound` → `Progress.recordRound` + 免费/已开通档 `Difficulty.finishRound('sentence')` 点亮当前档（结算层/首页绿色提示；三档全亮提示通关，不自动切档）；试玩局 `useTrial` 不点亮并弹解锁卡（`Difficulty.showUnlockCard`，试玩已用再点开始也进解锁卡）；点已填槽 `tapSlot` 换词；🏠 `goHome`

## 数据流
- 出题：`buildRound(mode, rng, preferred, { optionsPerSlot })` → `{ templateId, options: { [slotKey]: [wordId×N] } }` × 6（N 按档 2/3/4，缺省 3）；`preferred` 来自 `parseWords(?words=)`，优先句型排前并占对应槽位候选（`pairedBy` 槽位运行时同样优先）；空/无效时与不传一致；`pairedBy` 槽位这里为 `[]`，由 `SentenceSession.slotOptions` / `slotOptionsFor` 按上游已选值从配对表抽样并缓存在 session
- 句子：`buildSentence(templateId, picks)` → `{ text, parts }`；槽位形态可跨槽取值（`countBy` → `counted` 看数字槽定单复数）；语音收集同源 `enumerateSentences`
- 语音：句子/单词 → `manifest.json` 查文件 → fetch + decode 缓存 → BufferSource；缺条目才回退 speechSynthesis
- 录音：`navigator.mediaDevices.getUserMedia` → `MediaRecorder` → `Blob` → 内存 object URL（`Audio` 回放）；不写 localStorage、不发请求；不支持/拒权 → 隐藏按钮或一行小提示
- 进度：`Progress` 注入 storage；档案 `balloon-profiles` / `balloon-current-profile`，进度 `sentence-progress-<档案>` = `{ rounds, words: { [id]: { heard, used } } }`；staging 路径 `stag:` 前缀走 config.js
- 档位：`shared/difficulty.js`（config.js 后加载）按本机档案存档位/试玩/闯关；`gameId='sentence'`；预设按局传入不写回 CONFIG；默认无 S3 专属词池（三档共用 66 词，靠模板/候选数/隐藏英文区分）
