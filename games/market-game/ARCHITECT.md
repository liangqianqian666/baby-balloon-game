# ARCHITECT.md — 架构字典

> 架构唯一事实源；任何代码结构修改后必须同步本文件（见仓库 CLAUDE.md §3）。

## 目录树
```
games/market-game/
├── index.html / parent.html / style.css  # 幼儿主画面（无推广位）/ 监护人结算页（market_parent + 共享推广）/ CCmama 品牌色板
├── js/                           # 全局变量模块，靠 index.html <script> 顺序串联（无打包）
│   ├── config.js                # 可调参数 + staging Storage 前缀隔离
│   ├── catalog.js               # 商品目录 ITEMS · 数词 · 订单句型 · 固定短语 · RESULT_SCHEMA/itemNoun
│   ├── orders.js                # 订单生成/候选池解析/结果构造 · 订单句生成 · 语音池（纯函数）
│   ├── audio.js                 # AudioManager：预录 mp3（manifest + Web Audio 解码缓存）· TTS 兜底 · 手势解锁 · 预载/打断
│   ├── transport.js             # 结算结果透传：localStorage market-last-result + CustomEvent + iframe postMessage
│   ├── game.js                  # GameState 转换表 + Game 状态机逻辑（5 单/局，注入 rng/scheduler/speaker/onChange/onComplete/itemIds/now，无 DOM）
│   ├── summary.js               # 进度页结算摘要格式化（纯函数）
│   ├── ui.js                    # UI DOM 渲染垫片（只读快照）：气泡/坑位/提示/反馈/动画线索
│   └── main.js                  # 入口胶水：?items= 解析、AudioManager 接入 speaker、结果透传、事件绑定、pagehide 清理
├── tools/                        # voice-texts.js（收集句子）· gen-voices.py（CosyVoice 生成）· check-versions · check-syntax-compat
├── assets/
│   ├── brand/                    # CCmama 徽章 + 字标（自包含副本）
│   ├── images/                   # items/ 商品 SVG · customers/ 动物顾客 SVG（200×200 品牌扁平）
│   ├── icons/                    # shelf / basket / slot / checkout 界面 SVG（64×64 品牌描边）
│   └── voices/                   # manifest.json + phrases/*.mp3（全预录，CosyVoice longshanshan_v3）
├── tests/                        # catalog · orders · game · voice · transport · summary · page · staging-storage · syntax-compat · check-versions · assets 单测（load.js 共用 vm 加载器）
└── README.md（规格在根 `specs/0003-market-game.md`）
```

## 架构模式
- **分层 + 单向数据流**：数据层（config/catalog/orders）→ 逻辑层（Game 状态机）→ 渲染层（UI 只读快照写 DOM）→ main 胶水；渲染层永不写回状态
- **显式状态机**：`IDLE → ORDER_INTRO → PICKING → READY → CHECKOUT →（下一单 ORDER_INTRO | COMPLETE）`（任意状态可回 IDLE）；`setState` 按转换表校验，非法转换拦截并返回 false；`orderId` 代际守卫拦截过期回调，托管定时器在切单/回首页/销毁时清空
- **依赖注入**：`Game` 接收 `rng` / `scheduler` / `speaker` / `onChange` / `onComplete` / `itemIds` / `now`；`scheduler` 默认全局定时器，`speaker` 由 main 接到 `AudioManager`（`speak` / `stopSpeech` / `preload`），`onChange` 驱动 main 重渲染，`onComplete` 透传 Result；测试注入假定时器与假语音断言「该说什么/被停止」，无真实等待
- **可测纯逻辑**：catalog/orders/game 顶层不碰 DOM；测试在 Node `vm` 里加载真实源码，经公共动作/快照断言
- **真机兜底**：首页自带启动错误层；正式站 GoatCounter 统计（预览站不统计）；iOS 禁用语法由 `tools/check-syntax-compat.js`（+ pre-commit 守卫测试）守护；资源引用带 `?v=N`
- **统一 SVG 画风**：商品/顾客 200×200 透明底 + `#133a73` 6px 描边，界面图标 64×64 + 3px 描边，只用品牌色板，无 emoji/外链/字体（`tests/assets.test.js` 守护引用、规格与色板）

## 文件职责表
| 文件 | 职责 | 全局导出 |
|---|---|---|
| config.js | 全部可调参数；staging 路径 Storage 前缀隔离（转发全部参数） | `CONFIG` |
| catalog.js | 商品词条（id/en/plural/article/cn/display/tier：S1 四品 / S2 四品）、数词、订单句型、固定短语、`RESULT_SCHEMA`、`itemNoun`、`tierItemIds` 档位商品池 | `ITEMS` `NUMBER_WORDS` `ORDER_TEMPLATES` `PHRASES` `RESULT_SCHEMA` `itemNoun` `tierItemIds` |
| orders.js | 订单生成（`lines` 形状，随机源可注入、候选池、相邻不同商品；opts 注入数量区间/句型子集）、`?items=` 解析、`resolveMarketPool`（?items= ∩ 档位池，<2 回退）、`buildResult`、订单句/结账短语/语音池 | `generateOrder` `generateSession` `parseItemsParam` `resolveMarketPool` `buildResult` `orderText` `checkoutPhrases` `wrongHintTexts` `phrasePoolTexts` |
| audio.js | 预录语音（manifest 查表 + 解码缓存、手势解锁、预载、打断）+ TTS 兜底 | `AudioManager` `splitSentences` |
| transport.js | 结算结果写入 localStorage、派发 `CustomEvent('market-game:complete')`、iframe 内向 parent `postMessage` | `MarketTransport` |
| game.js | 状态机转换表、动作处理、5 单/局、完成态、代际守卫/托管定时器、错点/满篮/重播线索、`getResult()`、`playAgain()`、`backToStart()`；`preset`（qtyRange/templates/introDelayMs/wrongReflow）按局生效；S3 错题回流 `_applyReflow`（下一单换成点错商品） | `GameState` `CueKind` `Game` |
| summary.js | 进度页结算摘要格式化（统计 + 每单单复数文案/对错说明） | `summarizeResult` |
| ui.js | DOM 渲染垫片（只读快照）：气泡/坑位（空坑位用 slot.svg）/结账按钮/反馈/温和提示/完成画面/动画线索；货架按候选池构建 | `UI` |
| main.js | 初始化（`Difficulty.resolve(?s=)`）、首页档位条 `tier-track` + 当前档说明 + 按档商品池（`?items=` ∩ 档位池）与货架、speaker/preload 接 Game、`onComplete` 透传 + `Difficulty.finishRound('market')` 点亮 / 试玩不点亮；回首页 `refreshTrack` 重绘档位条与开始按钮、事件绑定（重玩/返回；监护人入口是静态链接）、`onChange` 重渲染、防缩放、`pagehide` 销毁 | — |

## 核心逻辑流
1. 加载：`Difficulty.resolve({search})` 取当前档（`?s=` 写回本机档案）→ 预设 `Difficulty.preset('market', tier)` → 商品池 = `resolveMarketPool(parseItemsParam(search), tierItemIds(preset.itemTiers))` → `UI.init` / `AudioManager.init` → `new Game({ speaker, onChange, onComplete, itemIds, preset })` → 档位条 `Difficulty.mountTrack('market')` + 按商品池构建货架 → 渲染开始画面
2. 开局：点开始 → `startSession()` 生成 5 单、播报订单句、进入 `ORDER_INTRO`；`AudioManager.preloadSession(orders)` 预载订单句/放错提示/结账短语；`preset.introDelayMs`（缺省 `CONFIG.introDelayMs`）后 `beginPicking()` 进入 `PICKING`
3. 点选：点对 → `tapItem()` 填坑位（数量由本档 `preset.qtyRange` 决定：1–2 / 1–3 / 1–5），填满自动转 `READY`；点错 → 不占坑、`wrongTaps+1`、播 `Oh, that's a/an X!`、温和提示；满篮再点 → 忽略 + 抖动线索
4. 重播：点顾客气泡 → `replayOrder()` 重播当前订单句并给气泡脉冲线索
5. 结账：点结账 → `tapCheckout()` 进入 `CHECKOUT`，依次播 `Here you are!` → `Thank you!` → 表扬（`splitSentences` 按句拼接），记录本单 `wrongTaps`/`firstTry`；`CONFIG.orderAdvanceDelayMs` 后 `nextOrder()`
6. 下一单：`CHECKOUT → ORDER_INTRO`（S3 `_applyReflow` 先把本单点错商品换进下一单；第 5 单后 `→ COMPLETE`，调 `onComplete(getResult())`：写 `market-last-result` + 派发 `CustomEvent` + iframe `postMessage`（免费/已开通档 `Difficulty.markDone('market')` 点亮当前档，试玩局 `useTrial` 不点亮并弹解锁卡；试玩已用点开始也进解锁卡）；显示结算 overlay：Play Again → `playAgain()`、Back → `backToStart()`、小「监护人」入口 `parent.html`，不自动跳转）
7. 进度页：加载 config/catalog/transport/summary + 共享 `shared/promo.js` → 读 `MarketTransport.RESULT_KEY`（= `market-last-result`）→ `summarizeResult()` 渲染最近一局摘要/空态；再玩（`index.html`）/返回大厅（`../../index.html`）入口；`data-promo="market_parent"` 在 `PROMO_URL` 为空时自动隐藏；无记录友好兜底
8. 拆除：`pagehide` → `game.destroy()` 清定时器、停语音（`AudioManager.stopSpeech`）、回 `IDLE`

## 数据流
- 订单：`{ lines: [{ itemId, qty }], template }`（当前 MVP 单品，lines 保留扩展位）；每局由 `generateSession` 生成 5 单
- 快照：`{ state, order, orderText, slots, filled, checkoutFeedback, wrongTaps, cue }` → UI 只读渲染（`complete` 时 order 为 null；`cue` 驱动温和提示与动画）
- 结算结果：`getResult()` → 版本化 Result（`schema`/`game`/`itemsPool`/`ordersTotal`/`ordersCompleted`/`perfectOrders`/`orders`（每单 `lines`/`template`/`wrongTaps`/`firstTry`）/`finishedAt`）
- 候选池：`?items=apple,banana` → 小写去重、只留已知 id、1–8 有效、0 有效回退默认 8 个，同时约束货架与订单池；再与当前档商品池取交集，< 2 回退档位池（S1 四品 / S2 起全 8 品）
- 档位：`shared/difficulty.js` 按本机档案存档位/试玩/闯关 + 本机开通状态；`gameId='market'`；旋钮按局传入不写回 CONFIG
- 结果透传：`localStorage['market-last-result']`（staging 路径自动加 `stag:` 前缀）+ `CustomEvent('market-game:complete', { detail })` + iframe `parent.postMessage({ type: 'market-game:complete', result }, '*')`
- 进度页：`summarizeResult(localStorage['market-last-result'])` → 最近一局摘要（空/无效记录显示兜底）；推广位仅进度页有
- 语音：句子 → `assets/voices/manifest.json?v=1` 查文件 → fetch + decodeAudioData 缓存 → BufferSource 依次播；缺条目才回退 `speechSynthesis`；句子清单由 `tools/voice-texts.js` 执行真实源码收集，`tools/gen-voices.py` 用 CosyVoice（`longshanshan_v3`）增量生成

## 领域词
- 顾客 Customer：发起当前订单的动物角色；订单 Order：一次交易请求（一种商品 × 数量 1–5），也指状态机一轮；一局 Session：5 单 + 结算
- 货架 Shelf：可点选商品区；购物篮 Basket / 坑位 Slot：按订单数量预显、放入商品的独立空位；点选装入 Tap-to-add；放错提示 Gentle hint；结账 Checkout；单复数 Singular/Plural
- 结算结果 Result：版本化透传数据（`schema`/`game`/`itemsPool`/`ordersTotal`/`ordersCompleted`/`perfectOrders`/`orders`/`finishedAt`），不含个人信息
