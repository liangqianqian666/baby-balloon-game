# S1 / S2 免费，S3 高阶档收费（试玩 + 解锁）

免费游戏站负责获客与练词：S1、S2 永久免费、不限次数；S3 标记为**高阶档**（`paid: true`），未解锁时每个游戏只可**试玩**一局，试玩结束弹解锁卡，引导去 CCmama 英语教练开通。理由：真实的账号、兑换码与权益只在 `ccmama-cloud`，免费站是纯静态 GitHub Pages，不应自建账号、支付或服务端校验；S3 解锁与付费教练绑定，把「玩词 → 开口聊」串成一条转化路径。

**Consequences**：档位元数据带 `paid`；`Difficulty.access(gameId, tier)` 返回 `free / trial / unlocked / locked`；`useTrial` / `unlock` 写本机状态（`freegame-trial-<档案>`、`freegame-entitlement`）；未解锁时 S3 闯关不点亮；解锁 CTA 推广链接带 `utm_campaign=s3_unlock&s=S3`。以后接入真实权益（账号回跳或兑换码校验）只替换 `unlock` / `access` 的判断来源，游戏侧代码不变。
