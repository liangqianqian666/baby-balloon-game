# 正式站单域名 sisilab.cn：游戏站 `/`、账号端 `/login` 等、对话 `/chat`

备案通过后，免费游戏站迁到 `sisilab.cn`，与 `ccmama-cloud` 账号端 / 对话页同域同一登录态：`/` 学习路线首页与全部游戏，`/login`、`/register`、`/account`、`/chat` 沿用现有账号端；GitHub Pages 只留作测试预览。理由：国内访问 GitHub Pages 不稳定；一个域名一个登录态，监护人不用在两个地址之间迷路；两边色板已同源。

**Considered Options**：游戏站留 GitHub Pages、账号端在 `sisilab.cn` 互相链接——两个地址、两个登录态；把聊天页内嵌进游戏站——耦合太重。

**Consequences**：ECS 上 Nginx 同时服务静态游戏站与 FastAPI 账号端路由；游戏站需要读登录态的小接口；备案放通前不启用 `sisilab.cn`。
