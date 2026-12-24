# 0005 — 全站档位 S1 / S2 / S3（难度适配层 + 闯关 + 高阶收费预留）
**Status:** ready-for-agent
## Problem Statement
三个游戏各管各的难度：气球 36 专题 490 词没有分级字段、句型拼图首页选 Level 1/2、迷你超市没有难度；全站无计时/无失败态，iPad Chrome 必须预录语音。需要用全站统一的 S1/S2/S3 **档位**，在不重写各游戏引擎、不新增预录音频的前提下同时决定三个游戏的内容池与交互难度，与现有 36 专题/9 大类分类兼容，衔接付费 AI 教练（CCmamaEnglish，Level L1–L5，手动调级）与自然拼读（未合入的 phonics-game），并为「S1/S2 免费、S3 **高阶档**收费」预留开关与转化路径。
## Solution
- **全站一个档位**：S1/S2/S3 按**本机档案**存本机，大厅与三游戏首页共用同一选择器；默认 S1；`?s=S2` 可带入并写回；**只手动切换，不自动升降**（对齐教练 ADR-0004）。
- **免费 / 高阶分层**：S1、S2 免费不限次；S3 是**高阶档**（`paid: true`），未解锁时每个游戏可**试玩** 1 局，试玩后弹解锁卡引流去 CCmama 英语教练开通；已开通即全解锁；试玩不点亮闯关，开通后正常点亮。免费站不建账号、不收支付，真实权益以后由 `ccmama-cloud` 下发。
- **内容分级**对齐斑马英语 S1–S3 主题进阶：每**词条**一个有效档（专题默认档 + 词条例外），现有 36 专题 / 9 大类 / 选题单结构不动；专题在当前档 ≥2 词才显示。提案分布：S1 166 词·23 专题 / S2 147 词·28 专题 / S3 177 词·25 专题。
- **五个旋钮**：选项数、干扰项策略（跨类 / 同类 / 形近近音）、提示时机与中文提示、命中容错、**错题回流**；**全档位无倒计时、无失败态**，沿用现有预录语音（零新增 mp3）。
- **闯关**：进入每个游戏后**保持原有首页原样**（戳气球仍是原版 9 大类奶油纸面专题卡 + 星点夜空），只在顶部加一条**紧凑档位条**（S1/S2/S3 三站，深蓝星空 + 金色虚线，含点亮/高阶状态，约 70px 高）；戳气球下方专题按当前档过滤；每档玩完一局点亮该档，三档全亮 = 该游戏通关并只**建议**下一档，不锁档、不自动切；试玩不点亮；大厅只放选水平 + 原样游戏大卡（不改卡面 UI）。
- **教练衔接**：`S1↔L1–L2 / S2↔L3 / S3↔L4–L5`；免费站→教练推广链接附 `s=`；教练→免费站沿用现有 `?words=`/`?items=` 深链；不做账号、不上传（站点边界不变）；phonics-game 合入后只挂 S2 并接入同一档位层。
## User Stories
1. As a 监护人, I want 在大厅或三个游戏首页都能切 S1/S2/S3 且三处同步, so that 随时按孩子水平出题、不用回大厅重设。
2. As a 监护人, I want 每个本机档案各自记档位, so that 两个不同水平的孩子互不干扰。
3. As a 监护人, I want 链接 `?s=S2` 直接带入档位、非法或缺失时忽略回退, so that 从 CCmama 产品跳来或链接写错都不出错。
4. As a 监护人, I want 档位不按答题表现自动升降, so that 孩子不会连对几题就被升档或卡壳被降档。
5. As a 孩子, I want S1 气球保持 4 个、干扰项同类、更早中文提示, so that 原来是零基础也不改画面也轻松玩懂。
6. As a 孩子, I want S2 气球是同类干扰项, so that 练到同主题词汇辨析。
7. As a 孩子, I want S3 气球是形近近音干扰且答错词稍后再出现, so that 错词得到复习。
8. As a 孩子, I want 泡泡枪模式也享受同档位球数与容错, so that 触屏玩法难度一致。
9. As a 孩子, I want S1 句型拼图只拼 1 槽、2 个候选, so that 一点就能拼完整句。
10. As a 孩子, I want S2 句型拼图拼 2 槽、3 个候选并显示词块英文, so that 能看拼写、练整句。
11. As a 孩子, I want S3 句型拼图 4 个候选且隐藏词块英文（听音选图）, so that 难度再上一级。
12. As a 孩子, I want S1 超市只有 4 个常见商品、数量 1–2、只考 want 句型, so that 容易装对。
13. As a 孩子, I want S2 超市出现全 8 商品、数量 1–3、want+can 双句型, so that 场景词和问句都练到。
14. As a 孩子, I want S3 超市数量到 5 且点错的商品变成下一单, so that 错题也会回流复习。
15. As a 孩子, I want 首页只看到当前档有词的专题, so that 不会点进空关卡。
16. As a 孩子, I want 同一专题三档都出现但词不同（S1 水果=apple/banana…，S2 才有 pineapple/mango…）, so that 同主题逐级加难。
17. As a 孩子, I want 今日推荐与词汇预览也只出现当前档的词, so that 复习内容不超纲。
18. As a 孩子, I want 进入游戏后顶部只是多一条小小的太空档位条、原页面不变, so that 一眼看出在玩哪一档又不觉得换了游戏。
19. As a 监护人, I want 玩完一局点亮对应站、三站全亮提示通关但不自动切, so that 有成就感又不替我做主。
20. As a 监护人, I want 未开通时 S3 每个游戏可试玩 1 局、试玩完弹解锁卡, so that 先体验再决定要不要付费。
21. As a 监护人, I want 解锁卡写清 S3 能玩什么并一键去 CCmama 英语教练开通, so that 知道高阶值在哪里、去哪里开通。
22. As a 监护人, I want 开通后三个游戏 S3 全解锁且 S3 闯关开始点亮, so that 付费后马上有完整体验。
23. As a 监护人, I want 未开通时 S3 闯关不点亮、可一键回到免费的 S1/S2, so that 不被卡住也不被诱导误付费。
24. As a 监护人, I want 所有档位不倒计时、不扣分、无失败态, so that 孩子没有焦虑和挫败。
25. As a 监护人, I want 语音仍走预录 mp3、本方案不新增句子, so that iPad Chrome 上始终有声。
26. As a 监护人, I want 词池不足/缺图/缺音频时自动降级（借词、减选项、隐藏专题、色块文字兜底）, so that 数据边界不崩。
27. As a 监护人, I want 局中切换档位只在下一局生效, so that 当前这局不会突然变题。
28. As a 监护人, I want 旧学习记录与进度键不变、档位不迁移, so that 升级后历史数据不丢。
29. As a 监护人, I want 去 CCmama 英语教练的推广链接带当前档位 `s=`, so that 教练端能接续同一水平。
30. As a 监护人, I want CCmama 产品能用 `?words=`/`?items=` 把孩子练过的词带回免费游戏, so that 对话生词能立刻在游戏里练。
31. As an operator, I want staging 路径下档位、试玩、开通与闯关数据都走 `stag:` 隔离, so that 测试不污染正式数据。
32. As a 开发者, I want 公开档位接口、契约测试、三档 UI 冒烟与最小接线范围, so that 新游戏/新词接入有章可循、现有功能零回归。
## Implementation Decisions
- 公共档位层是一个全局 `Difficulty` 对象（纯静态全局脚本，核心逻辑无 DOM、可 vm 测试），单文件放 `shared/` 根才受现有共享脚本缓存版本校验守护；各页面在 `config.js` 之后、`promo.js` 之前加载；大厅补与游戏同款 `stag:` Storage 包装。
- 档位元数据：S1 启蒙（3–5 岁 / 蓝思 BR / Pre-A1 / 教练 L1–L2 / 免费）、S2 基础（5–7 岁 / 0L–190L / Pre-Starters / L3 / 免费）、S3 进阶（7–10 岁 / 200L–390L / Starters–Movers / L4–L5 / `paid: true`）；每游戏每档的能力声明 `GAME_BANDS`（`caps` + `note`，大厅卡片「本档 · …」）见 ADR-0004；存储键 `freegame-tier-<档案>`、`freegame-journey-<档案>`、`freegame-trial-<档案>`（每游戏试玩是否已用）、`freegame-entitlement`（不按档案，本机；`{ S3: { unlocked } }`）；档案读 `balloon-current-profile` 缺省 `Luna`；所有存储读写 try/catch，坏数据回退 S1 / 空进度 / 未开通。
- 接口形状（由原型定稿精简而来）：
```js
Difficulty = {
  TIERS: ['S1','S2','S3'], LEVELS: { S1: { id, order, name, age, lexile, cefr, coachLevels, paid }, /* ... */ },
  parseTier(search), resolve({ search, storage, profile }), current(), set(tier), preset(gameId, tier),
  onChange(fn), mountPicker(el), markDone(gameId), journey(),
  access(gameId, tier), useTrial(gameId), unlock(tier)   // 'free' | 'trial' | 'unlocked' | 'locked'
}
```
- 优先级：合法 `?s=` > 存储 > 默认 S1；`set` 写存储并通知订阅者；`markDone` 幂等并返回 `{ changed, tierComplete }`；`access` 免费档返回 `free`、高阶档已开通返回 `unlocked`、未开通且该游戏未试玩返回 `trial`、否则 `locked`；`useTrial` 标记该游戏试玩已用；`unlock` 写本机开通状态（v1 由演示/解锁 CTA 调用，以后改由 ccmama-cloud 授权）。
- 词条分级 = **专题默认档 + 词条例外**：36 个受控标签各有一个默认档，个别词条可覆盖；有效档 = 例外 || 专题默认 || S2；现有受控标签、选题单、专题导航、大分组不改；句型快照同步有效档；超市商品带档；新词须定档（写进词表规范），测试守。
- 专题可见性：按当前档过滤选题单词条，专题当前档 < 2 词隐藏、空大类隐藏；今日推荐与词汇预览同池；候选不足先同档跨专题借词，仍不足减选项（≥2）。
- 气球/泡泡枪旋钮：球数全档 4（保持原 2×2 玩法与画面不动）；干扰项 S1/S2 同类、S3 形近近音（新纯函数按标签/韵尾/编辑距离选，逐级降级）；轻提示 2/4/6 秒；中文提示 开/关/关（S2/S3 答错语音末尾补中文释义）；停留帧 8/12/16；泡泡枪点选容错 1.9×/1.6×/1.3×；S3 答错词条入队优先补球。
- 句型拼图旋钮：模板档 [1]/[2]/[2]；每槽候选 2/3/4；S3 隐藏词块英文（图/色块/数字仍显）；首页档位条下按当前档显示开始卡；一局结束点亮闯关。
- 迷你超市旋钮：商品档 S1 四品（apple/banana/cherry/strawberry）→ 全 8 品；数量 1–2 / 1–3 / 1–5；句型 want / want+can / want+can；开场展示 1200/800/500ms；S3 错点商品替换下一单商品；`?items=` 与档位商品池取交集，<2 回退档位池。
- 高档门：三个游戏在大厅/首页对 S3 未开通显示「试玩 1 局 / 需解锁」；**大厅原 4 张游戏卡的 UI/结构/文案保持原样**，只把侧重写进现有简介（戳气球/泡泡枪=学单词、句型拼图=学句型、迷你超市=学场景），可保留同款灰色占位卡「拼读滑滑梯 · 学自然拼读（S2 起）· 即将上线」；试玩局完成后进解锁卡（列出 S3 价值 + 去 CCmama 英语教练开通 CTA + 先玩免费 S1/S2），不写闯关；已试玩过的游戏点击直接进解锁卡；已开通则正常开局并点亮 S3 档位条。
- 闯关：各游戏原有首页视觉与结构不改，只在顶部加紧凑档位条（3 站 S1/S2/S3，当前档高亮；状态 已点亮/未点亮/高阶·可试玩/试玩已用）；点站切档；戳气球下方是原版 9 大类专题卡（按当前档过滤 ≥2 词，点专题开玩；S3 未开通点专题进试玩，试玩用完去解锁）；句型/迷你超市在档位条下按当前档给出「开始玩」（无专题网格）；完成一局调用 `markDone` 回首页并提示；`journey[tier][game]` 不变、按本机档案存；大厅不放档位条/地图。
- 教练衔接与推广：推广组件在存在 `Difficulty` 时给链接附当前档 `s=`（保留 utm），解锁卡 CTA 用 `utm_campaign=s3_unlock`；教练端消费 `?s=`、对话生词回流、phonics-game 合入记入跨仓 TODO，不在本仓实现。
- 缓存与文档 + 边界：引用新共享脚本的页面带 `?v=1`，改动游戏 JS 递增 `?v=N`，各游戏架构文档与站点说明同提交更新，一次性原型不入库；不改各游戏状态机、渲染、音频与预录音频清单，旋钮在每局开局读档位预设并作用于本局（不永久改写全局配置）；`?s=S3` 深链只切档，不绕过未开通门。
## Testing Decisions
- 好测试只测外部行为与数据契约：纯函数、配置与加载真实源码后的公开接口；不测 DOM/Canvas/动画内部，不依赖真实等待与网络（沿现有 `levels`/`rounds`/`orders`/`game` 测试的 vm 加载先例）。
- 最高缝（一个）：`Difficulty` 纯逻辑（`parseTier`/`resolve`/`set`/`onChange`/`preset`/`markDone`/`journey`/`access`/`useTrial`/`unlock`），用假 storage/search 断言优先级、兜底、幂等、按档案隔离、`tierComplete`、免费/试玩/已开通/锁定四态与开通后变化。
- 数据契约缝：气球全部 490 词有效档合法且三档非空；句型快照档位与气球一致；超市商品档位齐全；各游戏三档预设覆盖且引用的商品/模板合法。
- 游戏逻辑缝（注入 rng）：干扰项三策略与降级、今日推荐按档、句型各档候选数/模板/隐藏字标、超市各档数量区间/句型/回流替换/`?items=` 兜底、`markDone` 触发、试玩不点亮闯关。
- UI 冒烟：无头 Playwright 390×844 走大厅选三档 → 进游戏顶部档位条切档（戳气球专题卡随档过滤）→ S3 未开通试玩一局 → 解锁卡 → 模拟开通 → S3 正常玩并点亮档位条，三游戏各一局并截图到 `/tmp/difficulty-smoke`；`?s=S2` 生效、`?s=S9` 回 S1；staging 路径隔离；回归 `tools/ui-smoke.py` 与全部旧单测。
- 全量门槛：`node --check`、iOS 语法兼容检查、`node --test`（根测试与各游戏）、`check-versions`、`check-shared-versions` 全过；根测试纳入 CI 与 pre-commit。
## Out of Scope
- 自动升降档、账号/同步/上传、计时/倒计时/失败态、新预录语音句子、新玩法/新模板（微阅读 2–3 句、拼写题、连线）、音标数据、中英双语提示手动开关（v1 由档位决定是否显示中文提示）。
- 真实支付、权益校验、兑换码/账号回跳（以后由 `ccmama-cloud` 下发解锁，免费站只保留 `unlock` 接口与本机状态）；教练端/云端实现与 phonics-game 合入另行开票，记跨仓 TODO。
## Further Notes
- 术语以根 `GLOSSARY.md` 为准（新增：档位/干扰项/错题回流/闯关/高阶档/试玩）；决策见 `docs/adr/0001-global-manual-tier.md`、`docs/adr/0002-no-timer-tier-knobs.md`、`docs/adr/0003-paid-high-tier.md`。
- 词条分档提案与可点击原型（一次性，不入库）：`.scratch/difficulty-tiers/tier-proposal.json`、`_prototype-difficulty.html`。
- 硬约束：纯静态无构建、iPad Chrome TTS 静音（语音必须预录）、`?v=N` 缓存版本、iOS 语法黑名单；实施拆解见 `.scratch/difficulty-tiers/issues/01–07`。
