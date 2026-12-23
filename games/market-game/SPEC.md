# 0002 — market-game：迷你点餐 / 超市打包台

**Status:** ready-for-agent

> 并行分支只允许在 `games/market-game/` 内新建/修改文件，本 spec 先放在游戏目录；合入时移到仓库根 `specs/0002-market-game.md`。

## Problem Statement

3–6 岁孩子的英语启蒙需要「听懂指令 → 动手做对」的具象练习，但免费游戏站目前只有气球戳词（练认词），缺少练习**日常礼貌用语、数词 1–5、单复数变化**的情景玩法。家长也需要免费、打开即玩、无需账号、无倒计时焦虑的游戏；未来的 CCmamaEnglish 主站还需要能复用这类小游戏，并把孩子的练习结果带回去。

## Solution

在免费游戏站新增自包含小游戏 **market-game（迷你点餐 / 超市打包台）**：小动物顾客用英文语音 + 图文气泡点单（如 `I want three bananas, please.` / `Can I have two loaves?`），孩子从货架**点选**对应商品飞入购物篮的独立坑位，凑齐数量后点结账，完成 `Here you are!` → `Thank you!` 的礼貌互动。放错有温和语音提示、可无限重试、没有倒计时。每局 5 单，结束后出现结算画面；独立的家长/结算页承载推广位。预留 `?items=` 候选池参数和版本化的结算结果透传（同页事件 / iframe postMessage / 本机存储），方便以后接入 CCmamaEnglish 主站。

## User Stories

1. As a 3–6-year-old player, I want to hear and see each animal customer's order, so that I know what to pack even before I can read fluently.
2. As a child, I want to tap a shelf item and watch it fly into the basket, so that packing feels immediate and works well on a touchscreen.
3. As a child, I want to see empty basket slots for every required item, so that I can count how many items to pick.
4. As a child, I want to tap the customer's bubble to hear the order again, so that I can check it whenever I forget.
5. As a child, I want the game to gently say `Oh, that's a banana!` when I pick the wrong item, so that I can try again without feeling punished.
6. As a child, I want to retry as many times as I need with no countdown or failure, so that I stay relaxed and willing to try.
7. As a child, I want tapping extra items after the basket is full to be harmless, so that I cannot break my own order.
8. As a child, I want the checkout button to light up only when the basket is full, so that I know when the order is ready.
9. As a child, I want to hear `Here you are!` followed by `Thank you!` at checkout, so that I practice polite phrases in context.
10. As a child, I want the next customer to arrive automatically after payment, so that I do not need to understand a “next” button.
11. As a child, I want a clear completion screen after 5 orders with “play again” and “back” actions, so that I know when a session ends and can replay easily.
12. As a child, I want big tap targets and no accidental pinch-zoom or double-tap zoom, so that I can play reliably on an iPad.
13. As a child, I want sound to work on iPad without extra settings, so that audio plays after my first tap.
14. As a child, I want to hear correct singular and plural forms (`one apple`, `two loaves`, `two fish`), so that I learn plural patterns from a good model.
15. As a child, I want the customer bubble to stay visible while the audio plays, so that I can look at the order as long as I need.
16. As a child, I want a short praise phrase after each completed checkout, so that I feel encouraged.
17. As a child, I want the game to feel like a brand-consistent CCmama world (SVG art), so that the experience is coherent with the rest of the game site.

18. As a parent, I want a parent/settlement page reachable from the completion screen showing the latest session summary, so that I can see what my child practiced.
19. As a parent, I want the child-facing play screen to have no promotions, so that gameplay is not interrupted.
20. As the CCmama operator, I want the `market_parent` promo slot on the parent/settlement page using the shared promo component, so that it hides automatically while `PROMO_URL` is empty and uses the right campaign/UTM tracking when enabled.
21. As a parent, I want no account and no upload of my child's data, so that privacy is protected.
22. As a parent, I want the game to work standalone without creating a learning profile, so that I can open it and play immediately.
23. As a parent, I want staging tests not to pollute production local records, so that what my child sees on the live site stays clean.

24. As a future CCmamaEnglish host, I want to open the game with `?items=apple,banana` to limit the shelf and order pool, so that practice can focus on chosen words.
25. As a host, I want unknown or invalid `?items=` entries to be ignored and zero valid ids to fall back to the default pool, so that the game never breaks from a bad link.
26. As a host, I want the game to dispatch a completion event with a versioned result payload, so that the same page can react to a finished session.
27. As a host embedding the game in an iframe, I want a `postMessage` on completion, so that cross-origin integration needs no further game changes.
28. As a host, I want the result payload to include each order's item id, quantity, sentence template and wrong-tap count plus summary totals and a timestamp, so that I can tailor follow-up practice.
29. As a host, I want the result payload to contain no personal data, so that I do not need extra consent to receive it.
30. As a developer, I want catalog item ids aligned with the shared vocabulary ids, so that later vocabulary-bank integration is seamless.
31. As a developer, I want the game fully self-contained (pages, assets, tools, tests, docs), so that parallel game development never touches another game's files.
32. As a developer, I want every spoken sentence pre-recorded and verified by tests, so that iPad playback never depends on `speechSynthesis`.
33. As a developer, I want iOS-15-compatible JavaScript guarded by a syntax check, so that older iPads do not fail to parse the game.
34. As a developer, I want the game's state machine testable without a DOM, real timers or audio, so that behavior is deterministic and fast to verify.
35. As a developer, I want cache-busting version parameters on every JS/CSS reference plus a check tool, so that real devices never run stale code.
36. As a developer, I want `?items=` parsing to dedupe, lowercase and accept 1–8 valid ids with zero valid falling back to all 8, so that the rule is predictable.
37. As a reviewer, I want every audio string collected from the real source and compared against the manifest, so that template changes cannot silently drop a sentence.
38. As a reviewer, I want the specification's domain terms (顾客、订单、货架、购物篮、坑位、结账、一局、结算结果) used consistently, so that code, tests and docs share one language.

## Implementation Decisions

- **隔离与自包含**：新游戏作为与 balloon-game 同级的自包含目录，不修改根目录页面、共享脚本、CI 配置、词库/术语文档或其他游戏；根大厅卡片、CI 覆盖、根术语表合并等作为**合入时的外部跟进**，不在本分支做。
- **分层与脚本形态**：沿用 balloon-game 的纯静态、无构建、全局脚本顺序加载模式；数据层（商品目录/订单）→ 逻辑层（显式状态机）→ 渲染层（只读状态）→ 入口胶水。纯逻辑模块顶层不触碰 DOM/`fetch`/真实定时器，可在 Node `vm` 中直接加载测试。
- **商品目录**：8 个可数商品，覆盖规则复数模式与不规则可数——`apple`/`banana`（+s）、`tomato`/`potato`（+es）、`cherry`/`strawberry`（y→ies）、`fish`（单复同形）、`loaf`（loaves）。每个词条显式存 `id`、`en`（单数）、`plural`、`article`（`a`/`an`）、`cn`、SVG 资源引用；id 与共享词库中的同名词条对齐（游戏内自带目录副本，不读取其他游戏文件）。
- **数词与句型**：数词表 `one`–`five`；两个订单句型模板：`I want <number> <noun>, please.` 和 `Can I have <number> <noun>?`；数量为 1 用单数 `en`，2–5 用 `plural`。放错提示：`Oh, that's <article> <en>!`。固定短语：`Here you are!`、`Thank you!`、若干表扬语。
- **订单模型**：MVP 每单只有一行（一种商品 × 数量 1–5），但数据结构从一开始就是 `lines: [{ itemId, qty }]`，将来扩展多商品无需迁移。一局固定 5 单；同一商品不连续出现在相邻两单；数量取 1–5；随机数来源可注入，测试可复现。每单带 `template`（`want` / `can`）。
- **`?items=` 契约**：逗号分隔、小写去重、只保留 8 个已知 id 的**候选池**；1–8 个有效 id 生效（超过 8 截前 8），0 个有效回退默认 8 个；解析结果同时约束货架可见商品与订单池。
- **结果契约**：版本化、无个人信息，形如：

  ```json
  {
    "schema": "market-game/result@1",
    "game": "market-game",
    "itemsPool": ["apple", "banana"],
    "ordersTotal": 5,
    "ordersCompleted": 5,
    "perfectOrders": 4,
    "orders": [
      { "lines": [{ "itemId": "banana", "qty": 3 }], "template": "want", "wrongTaps": 1, "firstTry": false }
    ],
    "finishedAt": 1766476800000
  }
  ```

- **结果透传**：结算时（a）写入 localStorage 的 `market-last-result`（供家长页读取）；（b）在 `window` 上派发 `CustomEvent('market-game:complete', { detail: result })`；（c）若处于 iframe（`window.parent !== window`），再 `window.parent.postMessage({ type: 'market-game:complete', result }, '*')`。宿主自行校验 `event.origin`。不实现运行期双向 AI 指令协议。
- **输入与购物篮**：仅点选飞入（不拖拽）；订单出现时立即预显 N 个空坑位（视觉数量锚点）。点对商品 → 填下一个坑位；点错 → 商品弹回、不占坑、播 `Oh, that's a/an X!`、不扣分不限次；坑位满后再点货架 → 忽略 + 轻抖动；点顾客气泡 → 重播当前订单句；未凑齐时结账按钮置灰不可点，凑齐自动点亮。
- **状态机**：`IDLE → ORDER_INTRO → PICKING → READY → CHECKOUT →（下一单 ORDER_INTRO | COMPLETE）`，任意状态可回 `IDLE`。转换表校验非法转换；`orderId` 代际守卫使过期定时器/音频回调失效；统一托管定时器，切状态/返回/页面离开/销毁时清空并停语音；`CHECKOUT`/`COMPLETE` 期间忽略货架与结账点击；状态推进由自有定时器驱动，不依赖音频回调。
- **一局节奏**：结账后按序播 `Here you are!` → `Thank you!`（加一句表扬），约 1.8 秒后自动进下一单；第 5 单后进游戏内结算 overlay（再玩一次 / 返回 + 小的「家长」入口）。无倒计时、无失败态、无分数压力。
- **结算/家长页与推广位**：独立的家长/结算页挂 `<div data-promo="market_parent"></div>` 并引入共享推广脚本；幼儿主画面不放任何推广位；结算画面上用入口打开家长页，不自动跳转。家长页展示最近一局的结算结果（读 `market-last-result`）、重玩/返回入口与隐私说明。
- **数据持久化**：不存学习档案/掌握度/统计页；仅存 `market-last-result`。沿用 staging 同域隔离做法：路径含 `baby-balloon-game-dev` 时给 Storage 读写加 `stag:` 前缀，并转发全部参数（WebKit `setItem` 少参会抛异常）。
- **素材**：全部统一 SVG、统一 CCmama 品牌风格（商品、动物顾客、货架、购物篮、按钮等，不用 emoji）；色板变量与站点 `:root` 一致；品牌徽章/字标使用游戏内自包含副本；SVG 规格与存在性由测试守护。
- **语音**：全部英文句子用 CosyVoice（`cosyvoice-v3-flash` / `longshanshan_v3`）离线预录 mp3；manifest 映射「整句文本 → 文件名」，句按 `. ! ?` 切分、manifest key 为单句；Web Audio 解码缓存；首次用户手势解锁音频；`speechSynthesis` 仅作缺失兜底（iPad Chrome TTS 静音）。订单句与放错提示在回合开始前预载；新播报打断旧播报。语音文本收集工具通过 `vm` 执行真实源码枚举所有可能说出的句子，生成脚本从其输出增量生成（约 90–95 句），依赖 ccmamaenglish 的 venv、`DASHSCOPE_API_KEY` 与 ffmpeg。
- **iOS 兼容与触控**：遵守现有禁用清单（后行断言、`.at(`、`Object.hasOwn`、`structuredClone`、`.findLast*`、逻辑赋值 `??=` / `||=` / `&&=`），覆盖游戏 JS 与 HTML 内联脚本；viewport 禁缩放、`gesturestart`/`gesturechange` 拦截、`touch-action` 防误手势；大点击区、无 hover-only 交互。首页沿用启动期错误显示层；正式站 GoatCounter 统计、预览站不统计。
- **工程工具**：游戏内自带 `tools/` 副本（语音文本收集、语音生成、缓存版本检查、iOS 语法兼容检查），不引用 balloon-game 的文件；所有 HTML 引用的 JS/CSS 带 `?v=N`，改动必须递增。`ARCHITECT.md` ≤80 行并与代码同 commit 更新，另有 `README.md`；单功能单 commit，只暂存游戏目录内明确路径。

## Testing Decisions

**好测试的标准**：只测外部行为与数据契约，不测 DOM/CSS/Canvas 内部细节、动画时长或 Web Audio 播放实现；全部离线、确定性、无真实等待/网络，在仓库根可用 `node --test games/*/tests/*.test.js` 跑通（pre-commit 即此形态）。

**测试缝（共 4 条，尽量高）**：

1. **游戏逻辑缝（最高缝）**：`Game` 状态机对外只暴露「构造（注入 rng / 定时器 / 语音播放器）+ 动作（开始一局、点商品、点结账、重播订单、销毁）+ 状态快照」；测试驱动动作与假定时器，断言阶段转换、非法转换被拒、坑位填充、错误点击不占坑、满篮、结账、自动推进、第 5 单结算、Result 统计、销毁清理。渲染层不测，语音只断言「该说什么/被停止」。
2. **内容与数据契约缝**：用 `vm` 加载真实数据模块，断言 8 商品的 `plural`/`article`/模板在 8×5×2 全部组合下生成正确句子、id 与资源存在、`?items=` 解析规则、Result 结构与字段；SVG 资源存在且规格统一。
3. **语音覆盖缝**：语音文本收集工具执行真实源码枚举的句子集合 ⊆ `manifest`，manifest 对应 mp3 文件存在且非空，运行期 fetch 路径指向真实文件，预载句子都有 manifest 条目。
4. **工具守卫缝**：一个测试直接 spawn iOS 语法兼容检查工具，让 pre-commit 也能拦住禁用语法；缓存版本检查在本地/CI 以工具命令方式运行（沿用 balloon 的校验脚本与回归测试形态）。

**被测模块**：商品目录（数据）、订单生成与参数解析、游戏状态机、结果透传 payload、语音文本收集↔manifest↔mp3、SVG 资源契约、iOS 语法工具守卫、staging Storage 包装。**不测**：DOM 布局/动画、真实 Web Audio 解码播放、语音生成网络调用（只做手动冒烟与 `--limit` 生成）。

**先例**：数据契约沿 balloon-game 的 `levels.test.js`；语音覆盖沿 `voice.test.js`；纯逻辑公共接口测试沿 `spaced-rep.test.js`；Storage 前缀沿 `staging-storage.test.js`；工具守卫沿 `vocab-model-guard.test.js` / `check-versions.test.js`。状态机测试的假时钟/假语音播放器写在本游戏测试内（仓库暂无跨测试共享 fake 目录）。

## Out of Scope

- **不可数名词**（`milk`/`bread`/`juice`）及其句式（如 `some milk` / `a bottle of milk`）与计量/坑位模型——**二期必做**，见 Further Notes。
- 多商品订单与 `and` 句型（Schema 已留扩展位）。
- 拖拽进篮等其它输入方式。
- 学习档案、掌握度、间隔重复、统计页、与 balloon 共用孩子档案。
- 运行期双向 AI 对话/指令协议（只预留 `?items=` 与结算结果透传）。
- 账号、同步、支付、多语言界面。
- 根大厅游戏卡片、CI 工作流扩展、根 `GLOSSARY.md`/`README.md` 更新、ADR 落库、把本 spec 移入根 `specs/`——均为合入时的外部跟进（本分支禁止改游戏目录外文件）。

## Further Notes

- **领域词（合入时并入根 `GLOSSARY.md`）**：顾客 Customer、订单 Order（避免「关卡/题目」）、货架 Shelf、购物篮 Basket、坑位 Slot、点选装入 Tap-to-add、放错提示 Gentle hint（避免「错误/失败」）、结账 Checkout、一局 Session、结算结果 Result。
- **二期提醒（用户明确要求记得做）**：不可数名词需要单独设计句式与购物篮计量模型（`some milk`、容器量词或固定 1 坑），不要遗忘。
- **外部依赖**：语音生成需 ccmamaenglish 的 venv、`DASHSCOPE_API_KEY`、ffmpeg；约 90–95 句，增量生成。
- **可能的 ADR（合入时评估）**：① 商品目录复用共享词库 id 但游戏自带副本的取舍；② 跨仓结算透传契约 `market-game/result@1` + `CustomEvent`/`postMessage`。
- **环境提示**：实现位于游戏站仓库（`baby-balloon-game`）的 `feat/market-game` worktree。
