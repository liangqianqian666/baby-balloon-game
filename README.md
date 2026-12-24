# CCmama 免费游戏

CCmama 免费游戏站：打开就能玩，**不用注册、无账号**；学习数据只存在你本机浏览器（localStorage），不上传。

## 在线试玩

👉 https://liangqianqian666.github.io/freegame/

| 游戏 | 说明 |
|---|---|
| 🎈 [Pop the Balloon!](games/pop-balloon/) | 摄像头举手 / 鼠标 / 手指戳气球学英语单词（36 专题 · 490 词） |
| 🧩 [Sentence Puzzle!](games/sentence-game/) | 点词块拼句子 · 1 槽 / 2 槽两档难度 · 听整句（66 词） |
| 🛒 [Little Market!](games/market-game/) | 听动物顾客点单，点选商品装进购物篮坑位 · 8 商品 · 数词 1–5 与单复数 |
| 🎬 [Action Stage!](games/action-stage/) | 听动作短语，点出 CC 做的动作 · TPR 听口令 · 18 条短语（含两连指令）· 不用麦克风 |
| 🔤 [Phonics Slide!](games/phonics-game/) | 拼读滑滑梯：点字母听音素、滑下拼词 · 15 音素 / 4 词族 / 18 词 · VIP 站 3（音频待录音） |

## 目录结构

```
index.html          路线首页（学习路线 4 站 + 今日一步大按钮 + 3 个小入口）
games.html          自由挑选游戏页（按站分组的全部游戏 + 定级小测）
how.html            「怎么学 · 给监护人看」页（4 站道理 / VIP 内容 / 跨设备说明）
shared/             跨游戏共享：route.js 学习路线纯逻辑、learn-card.js「能学到什么」通用卡片、account-pill.js 登录/账号入口挂件、word-banks.js 词库分层（基础/进阶）、vip.js 免费/VIP 门、difficulty.js 后台难度层（自动配档/定级/微调/预设）、promo.js 推广位、brand/ 品牌图、icons/ 游戏卡片封面
tests/              根单测（公共档位层；node --test tests/*.test.js）
games/pop-balloon/  气球游戏（自包含：页面/JS/资源/工具/测试/文档）
games/sentence-game/ 句型拼图游戏（自包含：页面/JS/资源/工具/测试/文档）
games/market-game/   迷你点餐 / 超市打包台（自包含：页面/JS/资源/工具/测试/文档/进度页）
games/action-stage/  动作舞台：听动作短语点 CC 动作卡（自包含：页面/JS/资源/工具/测试/文档/进度页）
games/phonics-game/  拼读滑滑梯：18 词/15 音素/4 词族（VIP 站 3；原始录音待落库）
.github/workflows/  CI（游戏检查）+ GitHub Pages 部署
tools/release.sh    发布脚本（fetch/push 重试 + main 一致性校验后打 tag）
tools/ui-smoke.py / tools/difficulty-smoke.py / tools/vip-smoke.py  无头 Chrome UI 冒烟（泡泡枪/经典；定级+自动难度+微调；VIP 门同域 未注册→注册→体验→到期→解锁卡）
tools/bump-version.js  改 JS/CSS 后一键把引用页的 ?v=N +1
```

## 运行

```bash
python3 -m http.server 8080
```

浏览器打开 <http://localhost:8080>（路线首页，自由挑选游戏页 `games.html`）或 <http://localhost:8080/games/pop-balloon/>（气球）/ <http://localhost:8080/games/sentence-game/>（句型拼图）/ <http://localhost:8080/games/market-game/>（迷你超市，进度页 `parent.html`）/ <http://localhost:8080/games/action-stage/>（动作舞台，进度页 `parent.html`）。
> 摄像头必须走 localhost / HTTPS。

全站 **S1 / S2 / S3** 是后台难度层（`shared/difficulty.js`）：前台不再出现档位选择器 / 档位条 / 试玩解锁，难度按掌握量自动配（10 词起基础、40 词起进阶）；首次进入可做 3 分钟定级小测得到起点站 + 起点难度；监护人可「简单一点 / 难一点」覆盖。学习路线 + VIP 重设计见 `specs/0008-learning-route-and-vip.md` 与 ADR-0005/0006/0007。

检查：`node --test tests/*.test.js`（根）+ 各游戏单测 / 语法 / 版本（见 `.claude/CLAUDE.md`）；三档 UI 冒烟 `python3 tools/difficulty-smoke.py`（截图 `/tmp/difficulty-smoke`）。

## CCmama 推广位

`shared/promo.js`：页面放 `<div data-promo="<campaign>"></div>` 即自动挂载（只放看成果页 / 进度面板 / 结算，不放路线首页与幼儿主画面）；`PROMO_URL` 为空时仍展示但不可点，`sisilab.cn` 备案放通后改成 `https://sisilab.cn/` 即生效（带 utm 参数 + GoatCounter 点击事件）。

## 开发与发布流程

- 详见 `.claude/CLAUDE.md`；各游戏架构见 `games/<game>/ARCHITECT.md`
- 改：`dev` 分支；改了游戏 JS/style 把该游戏 `index.html` 对应 `?v=N` +1
- 试：`git push staging dev:main` → 预览站 <https://liangqianqian666.github.io/freegame-dev/>
- 发：PR `dev → main` 合并后自动部署；`tools/release.sh vX.Y.Z` 打 tag（含 fetch/push 重试与 main 一致性校验）

## 许可

- 代码、文档与测试：**MIT**（见 [LICENSE](LICENSE)）
- CCmama 名称、logo、角色形象等品牌素材：**保留所有权利**，不在 MIT 范围（见 [NOTICE](NOTICE)）
