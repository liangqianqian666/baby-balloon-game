# ARCHITECT.md — 架构字典

> 架构唯一事实源；任何代码结构修改后必须同步本文件（见仓库 CLAUDE.md §3）。

## 目录树
```
games/market-game/
├── index.html / style.css        # 幼儿主画面（无推广位） / CCmama 品牌色板
├── js/                           # 全局变量模块，靠 index.html <script> 顺序串联（无打包）
│   ├── config.js                # 可调参数
│   ├── catalog.js               # 商品目录 ITEMS · 数词 · 订单句型 · 固定短语（纯数据）
│   ├── orders.js                # 订单生成（随机源可注入）· 订单句生成 · 结账短语（纯函数）
│   ├── game.js                  # GameState 转换表 + Game 状态机逻辑（5 单/局，无 DOM / 无真实定时器）
│   ├── ui.js                    # UI DOM 渲染垫片（只读快照）
│   └── main.js                  # 入口胶水：初始化、事件绑定、清理
├── tools/                        # check-versions.js · check-syntax-compat.js（自包含副本）
├── assets/
│   ├── brand/                    # CCmama 徽章 + 字标（自包含副本）
│   └── images/                   # items/ 商品 SVG · customers/ 动物顾客 SVG
├── tests/                        # catalog · orders · game · syntax-compat · check-versions 单测（load.js 共用 vm 加载器）
└── SPEC.md / README.md
```

## 架构模式
- **分层 + 单向数据流**：数据层（config/catalog/orders）→ 逻辑层（Game 状态机）→ 渲染层（UI 只读快照写 DOM）→ main 胶水；渲染层永不写回状态
- **显式状态机**：`IDLE → ORDER_INTRO → PICKING → READY → CHECKOUT →（下一单 ORDER_INTRO | COMPLETE）`（任意状态可回 IDLE）；`setState` 按转换表校验，非法转换拦截并返回 false
- **可测纯逻辑**：catalog/orders/game 顶层不碰 DOM；测试在 Node `vm` 里加载真实源码，经公共动作/快照断言
- **真机兜底**：首页自带启动错误层；iOS 禁用语法由 `tools/check-syntax-compat.js`（+ pre-commit 守卫测试）守护；资源引用带 `?v=N`

## 文件职责表
| 文件 | 职责 | 全局导出 |
|---|---|---|
| config.js | 全部可调参数 | `CONFIG` |
| catalog.js | 商品词条（id/en/plural/article/cn/display）、数词、订单句型、固定短语 | `ITEMS` `NUMBER_WORDS` `ORDER_TEMPLATES` `PHRASES` |
| orders.js | 订单生成（`lines` 形状，随机源可注入、相邻不同商品）、订单句生成、结账短语 | `generateOrder` `generateSession` `orderText` `checkoutPhrases` |
| game.js | 状态机转换表、动作处理、5 单/局、完成态、状态快照 | `GameState` `Game` |
| ui.js | DOM 渲染垫片（只读快照）：气泡/坑位/结账按钮/反馈/完成画面 | `UI` |
| main.js | 初始化、事件绑定、开场/推进定时器、防缩放、`pagehide` 清理 | — |

## 核心逻辑流
1. 加载：`DOMContentLoaded` → `UI.init` → `new Game()` → 构建 8 商品货架 → 渲染初始快照（开始画面）
2. 开局：点开始 → `startSession()` 生成 5 单进入 `ORDER_INTRO`；`CONFIG.introDelayMs` 后 `beginPicking()` 进入 `PICKING`
3. 点选：货架点商品 → `tapItem(itemId)` 填坑位（数量 1–5）；填满自动转 `READY`（结账按钮点亮）
4. 结账：点结账 → `tapCheckout()` 进入 `CHECKOUT`，显示 `Here you are! Thank you!`；`CONFIG.orderAdvanceDelayMs` 后 `nextOrder()`
5. 下一单：`CHECKOUT → ORDER_INTRO`（第 5 单后 `→ COMPLETE`，显示完成画面）
6. 拆除：`pagehide` 清理开场/推进定时器

## 数据流
- 订单：`{ lines: [{ itemId, qty }], template }`（当前 MVP 单品，lines 保留扩展位）；每局由 `generateSession` 生成 5 单
- 快照：`{ state, order, orderText, slots, filled, checkoutFeedback }` → UI 只读渲染（`complete` 时 order 为 null）
