# CCmama 免费游戏站

## 项目概述
CCmama 免费游戏站：打开就能玩、**不用注册、无账号**；学习数据只存本机 localStorage。
- **站点边界**：词库贡献 / 个人词包 / 监护人账号 / 跨设备同步只在 CCmama 产品（`ccmama-cloud`）里，不在本站
- **推广位**：`shared/promo.js`（页面放 `<div data-promo="<campaign>"></div>` 自动挂载；`PROMO_URL` 空 = 仍展示但不可点，填上后整卡跳转并带 utm + GoatCounter 事件；本地预览加 `?promo_preview=<url>`，仅 localhost 生效；存在 `Difficulty` 时推广链接自动附当前档位 `s=`）；只放看成果页（根 `report.html`）/ 进度面板 / 结算，不放路线首页与幼儿主画面
- **全站档位**：S1/S2/S3 为后台难度分组（`shared/difficulty.js`；每游戏每档能力声明 `GAME_BANDS`）；前台不出现档位选择器/档位条/试玩解锁——难度按**掌握量**自动配（掌握 10 词起基础 / 40 词起进阶）、定级小测给起点站+起点难度（`freegame-placement-<档案>`）、监护人「简单一点/难一点」写覆盖（`freegame-tier-<档案>`）。**改版中**：学习路线首页（ticket 01）与难度自动配（ticket 02）已实现；VIP 分层 / 注册送 7 天体验卡待实现——规格 `specs/0008-learning-route-and-vip.md`、ADR-0005/0006/0007；旧规格 `specs/0005-difficulty-tiers.md`
- 当前游戏：`games/pop-balloon/`（气球戳单词；手机端自由挑选游戏页卡「泡泡枪打气球」= 同目录 `?shooter=1` 直达射击模式）· `games/sentence-game/`（句型拼图，词库快照自气球词库）· `games/market-game/`（迷你点餐/超市打包台，词库快照自气球词库）· `games/action-stage/`（动作舞台：听动作短语点 CC 动作卡，TPR 听口令；动作短语不是词条）· `games/phonics-game/`（拼读滑滑梯：18 词/15 音素/4 词族，VIP 站 3；音频待原始录音）；新游戏并列 `games/<game>/`
- 界面用语：**路线首页** = 根 `index.html`（4 站学习路线图 + 吉祥物 + 今日一步大按钮 + 3 个小入口）；**自由挑选游戏页** = 根 `games.html`（按站分组的全部游戏卡 + 定级小测）；**看成果** = 根 `report.html`（现为本周报告，改版中）；**开始页** = 某个游戏内选主题/模式的那一屏（如气球游戏的 `#level-screen` home 视图）
- **单域名（正式站）**：`sisilab.cn/` 是本站路线首页与游戏，`/login` `/register` `/account` `/chat` `/api/*` 走 ccmama-cloud（同域同登录态）；本地同域验证见 ccmama-cloud `deploy/README.md`
- 跨仓统一 TODO（唯一真相源）：`~/sisiprojects/ccmama-cloud/docs/TODO.md`

## 部署
- **线上地址（路线首页）**: https://liangqianqian666.github.io/freegame/
- **气球游戏**: .../games/pop-balloon/ · **进度面板**: .../games/pop-balloon/parent.html · **Little Market**: .../games/market-game/（进度页 `parent.html`）
- **部署目标（别混）**: 用户说「部署 / 更新 / 上线」默认指**正式站**：`gh pr create --base main --head dev` → `gh pr merge <N> --merge` → `sh tools/release.sh vX.Y.Z`；只有明确说「staging / 真机验证」才 `git push staging dev:main`（只更新 staging 站，不更新正式站）
- **staging 地址**: https://liangqianqian666.github.io/freegame-dev/（真机验证用，`git push staging dev:main`）
- **部署方式**: GitHub Pages（仓库为 public；push 到 main 后自动通过 `.github/workflows/pages.yml` 部署，约 1 分钟生效）
- **Pages 部署失败重发**: 用 `gh workflow run pages.yml --ref main` 新起一次运行；别用 `gh run rerun --failed`（会重复上传 artifact 再次失败）
- **发版后验证**: 等 Pages 任务成功（`gh run list --workflow=pages.yml -L 1`）后 `curl -s --max-time 20 https://liangqianqian666.github.io/freegame/games/pop-balloon/index.html | grep -o 'style.css?v=[0-9]*'` 与本地 `index.html` 一致即生效（手机端用 `?nocache=1`；GitHub Pages `cache-control: max-age=600`；curl 不加 `--max-time` 会挂满 2 分钟）
- **GitHub 443 偶发超时**: `git fetch`/`git push` 失败先重试（fetch 可能挂 2 分钟；判领先用 `git rev-parse dev origin/dev`，不必 fetch）；tag 可 `gh api repos/liangqianqian666/freegame/git/refs -X POST -f ref=refs/tags/vX.Y.Z -f sha=<main sha>` 补建
- **许可**: 代码 MIT（根 `LICENSE`）；CCmama 品牌素材保留所有权利（根 `NOTICE`）

## 分支与发布流程
- **main** = 线上，永远可玩；只接受 dev 合入，禁止直推
- **dev** = 日常累积，允许随时坏；本地自测在 `games/<game>/` 下 `python3 -m http.server`（localhost 可用摄像头）；一次性 UI 原型 `games/<game>/_prototype-*.html`（大厅原型放根目录 `_prototype-*.html`；gitignore，复用 `style.css` + `js/levels.js`，用完删）
- **feat/xxx** = 单功能/修复，自测通过后合入 dev
- **并行会话**：各用 `git worktree` 从 dev 切：`git worktree add ../freegame-wt/<name> -b feat/<name> dev`，建完用 `EnterWorktree(path)` 把会话切进去（勿从 origin/main 切；**进入已有 worktree 动手前先 `git log --oneline HEAD..dev`，非空先合/变基 dev**，否则会在根 `index.html` 等公共文件上冲突返工；worktree 根 = 仓根，游戏文件仍在 `<worktree>/games/<game>/`；未提交的 `specs/`/`GLOSSARY.md` 与不入库的 `.scratch/` 不随 worktree 带过去，跨 worktree 用绝对路径读）；合入 dev 后收尾 `git worktree remove ../freegame-wt/<name>` + `git branch -D feat/<name>`（会话在 worktree 内时先 `ExitWorktree(keep)` 回到主仓再执行；本地未推时 `-d` 会因 origin/dev 落后而拒绝，用 `-D`）；主检出若 `git status` 报 `must be run in a work tree` 且 `git worktree list` 显示 `(bare)`，在主仓执行 `git config core.bare false` 恢复
- 发布：GitHub 开 PR（dev → main）→ Merge → `tools/release.sh vX.Y.Z`（fetch/push 重试 + 校验 main==origin/main 才打 tag；main 有 Ruleset 禁直推）
- 改仓库名 / 移目录后：同步改 remote 与 GitHub 仓库名；`rg '<旧名>' ~/sisiprojects -g '!**/.git/**'` 清兄弟仓库引用；`git worktree repair <worktree 路径>` 修 worktree 链接
- 版本号（简化 semver）：Z+1 = bug 修复/微调（默认）；Y+1 = 新功能/新专题/新关卡；X 保持 0，用户规模起来再谈 1.0
- 发布前冒烟：大厅进游戏 → 鼠标进一关 → 答对/答错 → 通关 → 摄像头模式 → 刷新后学习数据仍在
- 回滚：Actions 找到上个 tag 的 deploy run → Re-run，或 revert 合入提交

## 技术栈
- 纯静态 HTML/JS/Canvas，无构建工具
- MediaPipe Hands — 手部追踪
- 摄像头视频镜像 — 游戏背景
- localStorage — 所有学习数据存在用户本地

## 文件结构
```
index.html / games.html / how.html / README.md / LICENSE / NOTICE   — 路线首页 / 自由挑选游戏页 / 怎么学·给监护人看 + 站点说明
listen.html / placement.html / report.html / printables.html — 听单熏听 / 定级小测 / 看成果（简版每日成果免费 + 难度微调 + VIP 详细报告/成长曲线/证书/跨设备 + 本周报告）/ 可打印奖励（根页）
shared/            — route.js 学习路线纯逻辑（4 站/过站/当前站/今日一步）· learn-card.js 「能学到什么」通用卡片（每站 3 行 ≤12 字，VIP 解锁卡复用）· account-pill.js 登录/账号入口挂件（读同域 `/api/entitlement`；静态预览自动占位）· vip.js 免费/VIP 门（VIP 游戏：动作舞台/句型拼图/自然拼读/AI 对话 + 内容门：进阶词库/句子听单/详细报告；未注册→注册引导、到期→解锁卡、体验中/会员→可玩）· word-banks.js 词库分层（基础 S1+S2 / 进阶 S3）· listen-zh.json 句子听单中文对照（`tools/gen-listen-zh.js` 生成）· quick-feedback.js 反馈轻问（体验卡第 6 天 / 免费第 3 局各弹一次，POST /api/feedback/quick）· difficulty.js 后台难度层（自动配档/定级起点/监护人微调/预设）· promo.js 推广位 · daily.js 每日小任务+按时间推荐 · listen.js 听单核心 · placement.js 定级核心 · report.js 周报聚合 · eye-rest.js 护眼休息提醒 · mascot.js 吉祥物挂件 · rec-banner.js 每局配套推荐 · brand/ 品牌图 · icons/ 自由挑选游戏页卡片封面与挂件装饰
tests/             — 根单测（公共档位层等跨游戏逻辑；CI 与 pre-commit 都跑）
games/pop-balloon/
  index.html / parent.html / stats.html     — 游戏主页 / 进度面板 / 统计面板
  style.css
  js/              — config · levels（扁平 WORDS + WORD_TAGS + LEVELS）· spaced-rep · balloon · hand-cursor · camera · game · render · audio · analytics · main
  assets/images/   — SVG + 实拍 WebP（320px）
  assets/icons/    — 品牌 SVG 图标：levels/ 专题封面 · ui/ 按钮与标记（首页、游戏内、词汇预览不再用 emoji）
  assets/voices/   — 预录 mp3（manifest.json + phrases/）
  assets/brand/    — CCmama 徽章 + 字标（裁自 ccmamaenglish web/h5/assets/）
  tools/           — gen-voices.py（CosyVoice 语音生成）· voice-texts.js · check-versions.js · check-syntax-compat.js · preview.js
  tests/ · ARCHITECT.md · REFACTORING_TODO.md
games/sentence-game/
  index.html / style.css                    — 首页(难度/档案) → 游戏(骨架+词块) → 结算层(挂推广位)
  js/              — config · words(词库快照) · sentences · rounds · state · progress · audio · voice-record（录一句）· ui · main
  assets/          — voices/ 预录 mp3 · images/ 词条 SVG（拷自气球）· icons/ui 品牌图标 · brand/
  tools/ · tests/ · ARCHITECT.md · REFACTORING_TODO.md · README.md（含 ?words= 协议）
games/action-stage/
  index.html / parent.html / style.css      — 首页(档位/档案) → 舞台(CC+动作卡) → 结算层 / 进度页
games/phonics-game/
  index.html / parent.html / style.css      — 拼读主画面（点字母听音素、滑下拼词、一轮 6 词，VIP 门）/ 进度页（词条进度 + 推广）
  js/              — config · data（15 音素/4 词族/18 词）· progress（phonics-learning-data-<档案>）· audio · slide · ui · main
  assets/          — images/ · voices/（phonemes/、words/ 待录音落库）· brand/
  tools/ · tests/ · ARCHITECT.md · README.md · docs/recording-brief.md
  js/              — config · actions · phrases · rounds · state · progress · audio · ui · main
  assets/          — images/ CC 动作姿势图（占位 SVG）· voices/ 预录 mp3 · icons/ui · brand/
  tools/ · tests/ · ARCHITECT.md · REFACTORING_TODO.md · README.md
.claude/ · GLOSSARY.md · specs/ · docs/agents/   — 站点规则 / 跨游戏词汇领域 / 规格 / 流程
```

## 视觉与品牌
- 配色 / 字体 / 描边 / logo 规范 → `~/sisiprojects/ccmamaenglish/docs/BRAND.md`（跨仓唯一来源）
- 色板 CSS 变量集中在游戏 `style.css :root`（大厅内联同色值）；画布内色值与之同步
- `shared/brand/` 与游戏 `assets/brand/` 源头在 ccmamaenglish，更新时从那边重新裁取
- 界面图标（专题封面 / 游戏内按钮 / 首页 pill / 词汇预览）：品牌描边扁平 SVG，深蓝 `#133a73` 描边 + 品牌色平涂，放 `assets/icons/`；界面控件与词条图都不用 emoji；画风细则与自动校验 → `games/pop-balloon/docs/ICON-STYLE.md`

## 关键设计决策
- 生词/熟词配比：40% 新词 + 40% 复习（reviewing+mastered 同池）+ 20% 兜底（`newItemRatio`/`reviewItemRatio`）；今日推荐另见 `CONFIG.today`
- 掌握判定：连续正确 ≥3 次 且 正确率 ≥85% 且 总正确 ≥5 次
- 词条图：**有实拍优先用实拍**（320×320 WebP，生成 prompt 默认要 320×320 小图省 token）；没有实拍用**品牌扁平 SVG**（200×200、深蓝描边，与关卡封面同一套）；词条图不用 emoji（颜色=纯色气球、数字=数字文本例外）
- 语音：游戏语句全部预录 mp3（CosyVoice `cosyvoice-v3-flash` 音色 `longshanshan_v3` 龙闪闪离线生成，`~/sisiprojects/ccmamaenglish/.venv/bin/python games/pop-balloon/tools/gen-voices.py` 重生成，增量只补新句），Web Audio 解码播放；speechSynthesis 仅兜底（iPad Chrome 的 TTS 全程静音）；改文案后必须重跑生成并通过 `tests/voice.test.js`

## 未来扩展（等用户多了再做）
- 埋点上报到 Cloudflare Workers + D1
- 用户体系/排行榜

## 开发规范
- **新增/修改词汇** → 先读 `.claude/VOCAB.md`（分组 / 组内统一画风 / AI prompt / 接入清单），预览用 `node tools/preview.js [levelKey]`
- **跨游戏共用逻辑**：结算点亮/试玩、按钮文案、档位条/选择器/解锁卡等挂件放 `shared/difficulty.js`（参照 `Difficulty.finishRound` / `startLabel`），各游戏 `main.js` 只接线
- **分次提交**：每个 commit 只包含一个功能，不混合多个功能
- **push 前核对**：`git log --oneline origin/dev..HEAD`，多出不属于本次任务的提交（别的会话积压）先告诉用户再推；属于自己的提交完成后自动 push（用户 2026-12-24 要求）。
- **只暂存本次改动的文件**：`git add <文件...>`，不用 `git add -A`/`git add .`（工作区常有并行会话的改动）；**并行会话必须用 worktree**，同一检出里若混进别人的改动，整文件 `git add` 会把别人的 hunk 一起暂存——先隔离到 worktree，或确认 `git diff` 后再暂存（pre-commit 会拒绝「同文件既有暂存又有未暂存」的提交）
- **版本缓存**：每次改动游戏 JS 文件 / style.css 后，**所有引用它的页面**（`index.html` / `parent.html` / `stats.html` 等）里对应那个文件的 `?v=N` 都要 +1（CI `check.yml` 自动校验；本地必须在游戏目录内运行：`cd games/<game> && BASE=origin/dev node tools/check-versions.js`，错误目录会显式失败）；`shared/*.js` 同理，引用它的页面（路线首页 / 自由挑选游戏页 / 各游戏页）都要带 `?v=N` 并递增，由仓库根 `node tools/check-shared-versions.js` 校验（pre-commit / CI 自动跑）；改了 JS/CSS 可先跑 `node tools/bump-version.js <文件路径>` 把所有引用页的 `?v=N` 一键 +1（`--dry` 只看不改）
- **自动检查**：仓库根 `node --test tests/*.test.js`（公共档位层）+ 各游戏目录内（`cd games/<game>`）跑 `node --test tests/*.test.js` + 各 JS 文件 `node --check` + `node tools/check-syntax-compat.js`（游戏与根 `shared/*.js` 各一份，CI `check.yml` 同步运行）；本地钩子 `git config core.hooksPath .githooks`（pre-commit 查暂存区 JS 语法 + iOS 语法兼容（含 shared）+ 单测（根 + 各游戏）+ 暂存区缓存版本检查（`STAGED=1`，不受工作区并行改动干扰））
- **真机问题**：先问清 4 项再动手——iPadOS 版本（设置→通用→关于本机）/ 正式站还是 staging / 完全失效还是偶发 / 屏幕顶部是否有白底红字 `ERROR:`（首页自带启动期错误提示层）
- **真机复现**：优先本机复现（`?input=touch` 或 Chrome DevTools 设备模拟）；需看 iPad 控制台时用 Safari Web Inspector（iPad 设置→Safari→高级→网页检查器 + Mac Safari 开发菜单）
- **UI 冒烟**：先跑 `python3 tools/ui-smoke.py`（起本地服务 + 系统 Chrome headless，走 pop-balloon 泡泡枪/经典流程并截图到 `/tmp/pop-balloon-smoke`；改游戏界面后必跑；戳气球进关后等 ~1.2s 再点——气球淡入 + 免疫帧，通关回首页等 ~3.5s）；档位相关改动再跑 `python3 tools/difficulty-smoke.py`（三档 × 三游戏 + 试玩/解锁/开通 + `?s=` 深链 + staging 隔离，截图到 `/tmp/difficulty-smoke`）；VIP 门改动跑 `python3 tools/vip-smoke.py`（起 ccmama-cloud 挂免费站到 /，走 未注册→注册→7 天体验→到期→解锁卡，截图 `/tmp/vip-smoke`）；别的游戏或临时流程用 Playwright（系统 Chrome、**headless**）按 390×844 走，要快跑可 `page.evaluate` 里 `AudioManager.speak = (t, cb) => cb && cb()`、`CONFIG.nextSentenceDelayMs = 60`；别依赖 headed 窗口（会被误关，报 TargetClosedError）

## TODO（手动）
- [x] GitHub 给 main 设 Ruleset 禁止直推（2026-08 完成）
- [x] 建 staging 仓库 `freegame-dev`（2026-08 完成）；真机测试 `git push staging dev:main`
