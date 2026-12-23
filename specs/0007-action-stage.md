# 0007 — 动作舞台（action-stage）：听动作短语点动作

**Status:** ready-for-agent

## Problem Statement

免费游戏站已有词义识别（戳气球）、句型拼图、场景打包台，但没有「听英语指令、认出动作」的 TPR（Total Physical Response）玩法。常见儿童英语 App 里这一路是听到 `Clap your hands!` 这类**动作短语**后跟着做或选出对应动作，练的是把短语听成动作。本站要求：无账号、离线、纯静态、手机与 iPad 可用、幼儿主画面无推广；纯点击（不用麦克风判定）；不挫败、不打分。

与戳气球（听词选图）的区别：动作短语不是**词条**，不进**词库**也不写**掌握度**；爽点是角色把动作**演出来**，不是戳破气球。

## Solution

新增自包含游戏「动作舞台」（`games/action-stage/`，gameId `action`）：CC（CCmama 角色）站在舞台上当教练，语音说一个**动作短语**，台下 2–3 张 CC 动作卡（静态姿势图），孩子点对的那张 → CC 当场把动作演出来（CSS 动效，两连短语按顺序演两段）+ 语音再说一遍短语 + 约 2 秒自动进下一题；点错不扣分：卡轻抖变灰 + 语音重说 + 继续选。

- 内容 18 条：S1 6 条单步；S2 再 6 条单步（共 12 条池）；S3 6 条两连指令（`... and ...`），卡片由两张动作图并排。
- 一轮 6 题；S1 选项 2 张，S2/S3 选项 3 张；S3 干扰卡优先共享同一动作（形近策略）。
- 听音辨图：主画面不显示英文文案；可点喇叭重听；可点「换一个」跳过当前题。
- 语音：CosyVoice 预录 mp3（`longshanshan_v3`，与全站一致）+ 提示/表扬句；不用 TTS 兜底外露。
- 记录：短语级 `action-progress-<本机档案>`（次数 + 最近时间），不写对错/掌握度；进度页 `parent.html` 列已练短语 + 推广位 `action_parent`。
- 档位：声明 `GAME_BANDS`；S1/S2 免费，S3 高阶档试玩 1 局（`Difficulty.finishRound` / `useTrial` / 解锁卡）。
- 美术：12 张 CC 动作姿势图 + 待命图（`tools/gen-poses.py` · qwen-image-2.0 按 CC 三视图/贴纸参考图生成 → 去白底 → 透明 WebP 放 `assets/images/`）。

## 动作与短语数据

- 12 个动作 id：`jump` `clap` `stomp` `wave` `sit` `stand` `touch-nose` `touch-head` `turn` `wash` `brush` `dance`（en 为短语里出现的动词短语，cn 仅进度页用）。
- S1：`jump` / `clap your hands` / `stomp your feet` / `wave your hands` / `sit down` / `stand up`。
- S2 新增：`touch your nose` / `touch your head` / `turn around` / `wash your hands` / `brush your teeth` / `dance`。
- S3 两连（6 条首尾相接成环，每条与两条其它短语共享一个动作，保证「形近」干扰卡总能找到）：`clap+jump` `jump+wave` `wave+dance` `dance+stomp` `stomp+turn` `turn+clap`。

## User Stories

1. 孩子：打开看到 CC 站在舞台和开始按钮，点一下就开始。
2. 孩子：听到口令后从 2–3 张 CC 动作卡里点出对应的那张。
3. 孩子：点对后 CC 真的把动作做出来、短语再说一遍，我看得懂也听得懂。
4. 孩子：点错不挨罚——卡抖一下变灰，语音重说，我还能再选。
5. 孩子：听不清可以点喇叭重听；不想玩这题可以点「换一个」。
6. 孩子：两连口令（`Clap your hands and jump.`）时 CC 先拍手再跳。
7. 孩子：主画面只有舞台、卡和按钮，没有推广、没有大段文字。
8. 孩子：竖屏手机、横竖 iPad 都能清楚看到卡片并点到。
9. 监护人：进度页说明玩法 + 列出孩子练过哪些短语、几次、最近时间。
10. 监护人：记录按**本机档案**区分；不冒充词条**掌握度**；staging 不污染正式站。
11. 监护人：进度页有 CCmama 推广位（未配地址自动隐藏），幼儿主画面没有。
12. 开发者：数据单一来源 `js/actions.js` + `js/phrases.js`；会话逻辑纯函数可单测（注入 rng）。
13. 开发者：所有语音文本由 `tools/voice-texts.js` 收集、`gen-voices.py` 生成，`tests/voice.test.js` 守护。
14. 开发者：档位旋钮来自 `Difficulty.preset('action', tier)`，不在游戏里另写档位表。
15. 开发者：新游戏自包含目录；只改根 `shared/difficulty.js`、根大厅入口、根测试等必要接线。

## Out of Scope

- 麦克风/摄像头判定孩子有没有真做动作（不做）。
- 进度页以外的统计、账号、跨设备同步（属 CCmama 产品）。
- 两连以上指令、短语级掌握度算法。
