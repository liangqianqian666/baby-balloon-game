# 0002 — market-game：迷你点餐 / 超市打包台

**Status:** ready-for-agent

> 并行分支只允许在 `games/market-game/` 内改文件，本 spec 暂存游戏目录；合入时移入根 `specs/`（注意并行分支也有 0002，需重排编号）。

## Problem Statement

3–6 岁英语启蒙需要「听懂指令 → 动手做对」的具象练习，但免费游戏站目前只有气球戳词（认词），缺少练习**日常礼貌用语、数词 1–5、单复数变化**的情景玩法；家长也需要免费、打开即玩、无需账号、无倒计时焦虑的游戏；未来 CCmamaEnglish 主站还需要能复用这类小游戏并取回练习结果。

## Solution

新增自包含小游戏 **market-game（迷你点餐 / 超市打包台）**：小动物顾客用英文语音 + 图文气泡点单（`I want three bananas, please.` / `Can I have two loaves?`），孩子从货架**点选**商品飞入购物篮的独立坑位，凑齐后点击结账，完成 `Here you are!` → `Thank you!`。放错有温和提示、无限重试、无倒计时。每局 5 单后有结算画面；独立家长/结算页承载推广位；预留 `?items=` 候选池与版本化结算结果透传。

## User Stories

1. As a 3–6-year-old player, I want to hear and see each animal customer's order, so that I know what to pack before I can read fluently.
2. As a child, I want to tap a shelf item and watch it fly into the basket, so that packing works well on a touchscreen.
3. As a child, I want to see empty basket slots for every required item, so that I can count how many to pick.
4. As a child, I want to tap the customer's bubble to hear the order again, so that I can check it when I forget.
5. As a child, I want the game to gently say `Oh, that's a banana!` when I pick the wrong item, so that I can try again without feeling punished.
6. As a child, I want unlimited retries with no countdown or failure, so that I stay relaxed and willing to try.
7. As a child, I want extra taps after the basket is full to be harmless, so that I cannot break my order.
8. As a child, I want the checkout button to light up only when the basket is full, so that I know when the order is ready.
9. As a child, I want to hear `Here you are!` then `Thank you!` plus praise at checkout, so that I practice polite phrases in context.
10. As a child, I want the next customer to arrive automatically after payment, so that I need no “next” button.
11. As a child, I want a completion screen after 5 orders with play-again and back actions, so that I know a session ended and can replay.
12. As a child, I want big tap targets, no pinch or double-tap zoom, and sound after my first tap, so that I can play reliably on an iPad.
13. As a child, I want correct singular and plural forms (`one apple`, `two loaves`, `two fish`), so that I learn plural patterns from a good model.
14. As a child, I want the customer bubble to stay visible while audio plays, so that I can look at the order as long as I need.
15. As a child, I want the game to feel like a brand-consistent CCmama world (SVG art), so that the site feels coherent.
16. As a parent, I want a parent/settlement page reachable from the completion screen showing the latest session summary, so that I can see what my child practiced.
17. As a parent, I want the child-facing screen to have no promotions, so that gameplay is not interrupted.
18. As the CCmama operator, I want the `market_parent` promo slot on the parent/settlement page via the shared promo component, so that it auto-hides when `PROMO_URL` is empty and tracks UTM when enabled.
19. As a parent, I want no account, no upload, no learning profile, and staging-isolated local data, so that privacy is protected and live records stay clean.
20. As a future CCmamaEnglish host, I want `?items=apple,banana` to limit the shelf and order pool, with unknown ids ignored and zero valid ids falling back to all 8, so that practice can focus on chosen words.
21. As a host, I want a completion `CustomEvent` plus iframe `postMessage` carrying a versioned result (items, quantities, template, wrong-tap counts, totals, timestamp, no personal data), so that cross-origin integration needs no further game changes.
22. As a developer, I want item ids aligned with the shared vocabulary, the game fully self-contained, and every spoken sentence pre-recorded and manifest-verified, so that parallel work and iPad playback stay safe.
23. As a developer, I want iOS-15 syntax guarded, cache-busting `?v=N` + check tool, predictable `?items=` parsing (dedupe, lowercase, 1–8 valid), and a state machine testable without DOM/timers/audio, so that behavior is deterministic and verifiable.
24. As a reviewer, I want audio strings collected from real source and compared against the manifest, and domain terms (顾客、订单、货架、购物篮、坑位、结账、一局、结算结果) used consistently, so that code, tests and docs share one language.

## Implementation Decisions

- **隔离与自包含**：与 balloon-game 同级的自包含目录；不改根目录页面、共享脚本、CI 配置、词库/术语文档或其他游戏；根大厅卡片、CI 覆盖、根术语表合并等为合入时外部跟进。
- **分层**：沿用纯静态、无构建、全局脚本顺序加载；数据层 → 逻辑层（显式状态机）→ 渲染层（只读快照）→ 入口胶水；纯逻辑模块顶层不碰 DOM/`fetch`/真实定时器，可在 Node `vm` 加载测试。
- **商品目录**：8 个可数商品——`apple`/`banana`（+s）、`tomato`/`potato`（+es）、`cherry`/`strawberry`（y→ies）、`fish`（单复同形）、`loaf`（loaves）；显式存 `id`/`en`/`plural`/`article`(`a`/`an`)/`cn`/SVG 资源；id 与共享词库对齐（游戏自带副本）。
- **数词与句型**：`one`–`five`；模板 `I want <number> <noun>, please.` 与 `Can I have <number> <noun>?`；数量 1 用单数、2–5 用复数；放错提示 `Oh, that's <article> <en>!`；固定短语 `Here you are!`、`Thank you!`、表扬语。
- **订单模型**：MVP 单品（一单一行，数量 1–5），数据结构一开始即 `lines: [{ itemId, qty }]`；一局 5 单、相邻单不同商品、随机源可注入；每单带 `template`（`want`/`can`）。
- **`?items=`**：逗号分隔、小写去重、只留已知 8 个 id 的候选池；1–8 有效（超 8 截前 8），0 有效回退默认 8 个；同时约束货架与订单池。
- **结果契约**：`{ "schema": "market-game/result@1", "game": "market-game", "itemsPool": [...], "ordersTotal": 5, "ordersCompleted": 5, "perfectOrders": 4, "orders": [{ "lines": [{ "itemId": "banana", "qty": 3 }], "template": "want", "wrongTaps": 1, "firstTry": false }], "finishedAt": 1766476800000 }`。
- **结果透传**：结算时写 localStorage `market-last-result`；派发 `CustomEvent('market-game:complete', { detail: result })`；iframe 内再 `window.parent.postMessage({ type: 'market-game:complete', result }, '*')`（宿主校验 origin）；不做运行期双向 AI 协议。
- **输入与购物篮**：仅点选飞入；订单出现即预显 N 个空坑位；点对填下一坑；点错弹回不占坑 + 温和提示、不扣分不限次；满篮再点忽略 + 轻抖动；点气泡重播订单；未满结账置灰。
- **状态机**：`IDLE → ORDER_INTRO → PICKING → READY → CHECKOUT →（下一单 ORDER_INTRO | COMPLETE）`，任意状态可回 `IDLE`；转换表校验、`orderId` 代际守卫、托管定时器清理、过渡期忽略点击、`pagehide`/销毁停语音；状态推进由自有定时器驱动，不依赖音频回调。
- **一局节奏**：结账后播 `Here you are!` → `Thank you!` + 表扬，约 1.8s 自动下一单；第 5 单后进游戏内结算 overlay（再玩 / 返回 + 小「家长」入口）；无倒计时/失败态/分数压力。
- **结算/家长页与数据**：独立家长页挂 `<div data-promo="market_parent"></div>` + 共享推广脚本；幼儿主画面无推广位；不自动跳转；不存学习档案，仅存 `market-last-result`；staging 路径加 `stag:` 前缀并转发全部参数。
- **素材与语音**：全部统一 SVG、CCmama 品牌色（商品/顾客/道具，不用 emoji），品牌图自包含副本；语音用 CosyVoice `cosyvoice-v3-flash`/`longshanshan_v3` 全预录 mp3（manifest 单句 key，`splitSentences` 切句），Web Audio 解码缓存、手势解锁、预载、打断旧播、`speechSynthesis` 仅兜底；文本收集工具以 `vm` 执行真实源码枚举句子，生成器增量产出（约 90–95 句，依赖 ccmamaenglish venv/`DASHSCOPE_API_KEY`/ffmpeg）。
- **iOS 与工程**：遵守禁用语法清单（后行断言、`.at(`、`Object.hasOwn`、`structuredClone`、`.findLast*`、逻辑赋值）覆盖 JS 与内联脚本；禁缩放与手势拦截、大点击区；启动错误层 + 正式站 GoatCounter；自带 `tools/` 副本（语音收集/生成、版本检查、iOS 语法检查）；资源 `?v=N`；`ARCHITECT.md` ≤80 行同 commit；单功能单 commit，只暂存游戏目录。

## Testing Decisions

- **好测试**：只测外部行为与数据契约，不测 DOM/CSS/Canvas/动画/Web Audio 实现；全离线、确定性、无真实等待/网络，从仓库根可跑 `node --test games/*/tests/*.test.js`。
- **缝 1（最高缝）游戏逻辑**：`Game` 只暴露「构造（注入 rng/定时器/语音）+ 动作（开始、点商品、点结账、重播、销毁）+ 快照」；测试断言阶段转换、非法转换被拒、坑位/错误点击/满篮/结账/推进/结算/Result/销毁；渲染不测，语音只断言该说什么/被停止。
- **缝 2 内容与数据契约**：`vm` 加载真实数据，断言 8 商品 `plural`/`article`/模板在 8×5×2 全组合正确、资源存在、`?items=` 规则、Result 结构、SVG 规格。
- **缝 3 语音覆盖**：真实源码收集的句子 ⊆ manifest，mp3 存在非空，运行期 fetch 路径真实，预载句子有条目。
- **缝 4 工具守卫**：测试 spawn iOS 语法检查工具（进 pre-commit）；缓存版本检查沿用 balloon 的校验脚本与回归测试形态（本地/CI 命令）。
- **被测/不测**：测目录、订单与参数解析、状态机、Result、语音覆盖、SVG 契约、Storage 包装、语法工具；不测 DOM 布局/动画、真实音频播放、语音生成网络调用（手动冒烟/`--limit`）。先例：`levels.test.js`、`voice.test.js`、`spaced-rep.test.js`、`staging-storage.test.js`、`vocab-model-guard.test.js`、`check-versions.test.js`。

## Out of Scope

- **不可数名词**（`milk`/`bread`/`juice`）及其句式（`some milk` / `a bottle of milk`）与计量/坑位模型——**二期必做**。
- 多商品订单与 `and` 句型（Schema 已留位）、拖拽输入、学习档案/掌握度/统计页、运行期双向 AI 协议、账号/同步/支付/多语言。
- 根大厅卡片、CI 扩展、根 `GLOSSARY.md`/`README.md` 更新、ADR 落库、本 spec 移入根 `specs/`——合入时外部跟进。

## Further Notes

- **领域词（合入并入根 `GLOSSARY.md`）**：顾客 Customer、订单 Order（避免「关卡/题目」）、货架 Shelf、购物篮 Basket、坑位 Slot、点选装入 Tap-to-add、放错提示 Gentle hint（避免「错误/失败」）、结账 Checkout、一局 Session、结算结果 Result。
- **二期提醒（用户明确要求记得做）**：不可数名词需单独设计句式与计量/坑位模型，不要遗忘。
- **可能的 ADR（合入评估）**：① 商品目录复用共享词库 id 但游戏自带副本；② 跨仓结算透传契约 `market-game/result@1` + `CustomEvent`/`postMessage`。
