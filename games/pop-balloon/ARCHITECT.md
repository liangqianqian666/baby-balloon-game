# ARCHITECT.md — 架构字典

> 架构唯一事实源；任何代码结构修改后必须同步本文件（见 CLAUDE.md §3）。

## 目录树
```
freegame/
├── index.html / parent.html / stats.html  # 游戏主页 / 进度面板 / 统计面板
├── style.css
├── js/            # 全局变量模块，靠 index.html <script> 顺序串联（无打包）
│   ├── config.js → levels.js → spaced-rep.js      # 配置 → 数据 → 算法
│   ├── balloon.js / hand-cursor.js / camera.js / audio.js  # 实体与设备
│   ├── shooter.js # 泡泡枪纯逻辑（瞄准角/单发状态机/飞行摆动/点选与三路分类）
│   ├── game.js    # GameState 状态机 + Game（逻辑/碰撞/计分/特效状态）
│   ├── render.js  # Renderer（纯渲染，只读状态）+ UI（DOM 垫片）
│   └── main.js    # 入口胶水 + 渲染循环启停 + 角色管理
├── tools/         # gen-voices.py CosyVoice 语音生成 · voice-texts.js 语句收集（--json 喂生成器）· check-syntax-compat.js · check-versions.js · preview.js
└── assets/        # images/ 按专题 SVG+WebP 照片（320px） · icons/ 品牌 SVG 图标（levels/ 专题封面 · ui/ 按钮） · voices/ 预录 mp3 · brand/ CCmama 徽章+字标
```

## 架构模式
- **分层 + 单向数据流**：数据层（config/levels/spaced-rep）→ 逻辑层（Game：状态机/计分/特效状态）→ 渲染层（Renderer 只读绘制、UI 管 DOM）；渲染层永不写回状态
- **显式状态机**：`IDLE→PLAYING⇄TRANSITION→COMPLETE→IDLE`；`setState` 校验转换表、拦截非法转换；进 IDLE 停 update + 清定时器 + 断语音
- **代际守卫 + 定时器驱动推进**：`roundId` 切关自增，过期回调作废；定时器统一 `_setTimeout` 托管，切关/回首页/销毁清空；答对推进由自有定时器驱动（`correctProgressDelayMs`），与 TTS 回调完全解耦；补气球槽位防撞兜底（重叠不可能）
- **生命周期配对**：init↔destroy（Game.destroy / Camera.stop / Analytics.flush）；rAF `startLoop/stopLoop`；`pagehide` 统一拆除
- **输入模式双分支**：camera（桌面挥手/鼠标）与 touch（移动端手指戳，`pointer:coarse` 判定 + `?input=` 覆盖）；touch 跳过摄像头、仅首指映射光标（双指不参与操作），命中仍是停留判定；禁页面捏合缩放（touch-action + gesturestart）
- **双视图选关**：`levelScreenView`（home 开始页 / shooter 泡泡枪版选主题页）— 同一 `#level-screen`，标题/返回/输入提示随视图切换，主题列表、档案、星星、词汇预览共用；开始页触屏多一张「泡泡枪打气球」入口卡；大厅卡 `?shooter=1` 直达 shooter 视图，返回/通关回大厅（`leaveToStart`）
- **双玩法模式**：`game.playMode`（classic 经典戳戳 / shooter 泡泡枪）；shooter 仅触屏入口进入，跳过经典停留命中与蓄力，炮台状态（`game.turret`）由 CONFIG.shooter 参数驱动

## 文件职责表
| 文件 | 职责 | 全局导出 |
|---|---|---|
| config.js | 全部可调参数（玩法/提示/连击/特效/星星瓶/移动端半径/射击分组） | `CONFIG` |
| levels.js | 扁平词库（词条 en/label/cn/tags/媒体）+ 受控标签表 + 选题单（显式 wordIds + prompt/correctSay/wrongSay 模板）+ 专题导航（首页两级分组：`LEVEL_GROUPS` 大类 → `LEVEL_CATEGORIES` 专题；图标均为 `assets/icons/levels/*.svg`）+ 词条分档（`TIER_DEFAULTS` 专题默认档 + `TIER_EXCEPTIONS` 词条例外；`resolveLevelItems(level, tier)` 按档过滤，不传档同历史；`pickDistractors(pool, target, mode, count, rng)` 干扰项三策略 cross/same/similar + 降级） | `WORDS` `WORD_TAGS` `LEVELS` `LEVEL_CATEGORIES` `LEVEL_GROUPS` `resolveLevelItems` `TIER_DEFAULTS` `TIER_EXCEPTIONS` `wordTier` `allTierItems` `pickDistractors` |
| spaced-rep.js | 记录/掌握度/遗忘权重选题 + 今日推荐混合词池（`buildTodayLevel(tier)` 按档过滤，进度按 item 的 `_levelKey` 写回原组） | `SpacedRep` |
| shooter.js | 泡泡枪纯逻辑（无 DOM/Canvas）：瞄准角与平滑转向、单发状态机（aiming→flying→landed，锁定）、飞行位置与拖尾、宽容点选气球、三路分类 | `Shooter` |
| game.js | 状态机校验、碰撞、计分、特效状态更新、托管定时器、布局按输入模式与玩法模式（shooter 炮台/单发/水花/三路结算）、短按提示；`setLevel` 克隆关卡挂 `tier` 并读 `Difficulty.preset('balloon', tier)`；选词/补球/选目标只在当前档词池内；档位旋钮：选定目标后 `_applyDistractors` 替换干扰项、提示帧/中文提示显隐、停留帧、泡泡枪容错倍率、S3 错题回流队列 `reflowQueue`（补球优先出队、仍在场则留队；回流球 `_reflow` 不被干扰项替换；回首页清空） | `GameState` `Game` |
| render.js | 纯渲染（品牌场景/星星瓶/气球/特效/水花/泡泡枪飞行泡泡与 SVG 炮台 `assets/icons/ui/cannon-*.svg`/提示文字）+ DOM 代理 | `Renderer` `UI` |
| balloon.js | 气球实体 + 图片缓存/预载/dispose + 蓄力进度环 | `Balloon` `_imageCache` |
| hand-cursor.js | 手掌光标 + 连击光环拖尾 | `HandCursor` |
| camera.js | 摄像头 + MediaPipe Hands 手部追踪（含 stop()） | `Camera` |
| audio.js | 预录语音（manifest 查表 + Web Audio 解码缓存，按句排队）+ TTS 兜底 + 合成音效（含泡泡枪开火 `playFire` / 水花 `playSplash`）+ 手势解锁 | `AudioManager` `PRAISE_TIERS` |
| analytics.js | 本地埋点（幂等 init + flush） | `Analytics` |
| main.js | 初始化（`Difficulty.resolve(?s=)`）、rAF 循环启停、关卡 UI 双视图（home/shooter：顶部档位条 `tier-track` + 当前档统计 + 按档过滤专题/今日推荐 + 通关 `markDone` 提示）、角色/设置（切档案重解析档位）、输入模式检测与触屏绑定、词汇预览弹层（VocabPreview 按档过滤）、`iconImg` 图标渲染 | `game` `renderer` `VocabPreview` 等 |

## 核心逻辑流
1. 加载：`DOMContentLoaded` → `Difficulty.resolve({search})`（`?s=` 写回本机档案）→ UI.init/恢复设置 → `showLevelSelect('home')`（顶部 `Difficulty.mountTrack('balloon')` 档位条 + `?s` 当前档统计；「今日推荐」= `SpacedRep.buildTodayLevel(tier)` 临时关卡对象；专题卡只显示当前档 ≥2 词的专题；`startGame(key|level, mode)` 可收 key 或 level 对象，mode=`classic`|`shooter`）
2. 开局：`startGame` → 预载图片（先清旧缓存）+ `AudioManager.preloadLevel` → `new Game + Renderer`（仅首次）→ 按输入模式初始化（camera:`Camera.init` / touch:`bindTouchInput`）→ `startLoop()`
3. 每帧：`update()`（手部→摆动→提示计时→停留命中）与 `renderer.draw()`（纯渲染）分离
3b. 泡泡枪（仅 touch）：`bindShooterInput` 点按 → `requestFire`（`Shooter.pickBalloon` 宽容选球，点空白也能开火）→ 每帧 `_updateShooter` 调 `Shooter.step` 推进单发（aiming 平滑转向 → 发射后坐/闪光 → flying 落点跟随气球 → landed）→ `_resolveShot` 三路：correct→`onCorrect`、wrong→水花+`onWrong`、empty→只出水花不写记录；锁定期间 `canShooterFire` 拒绝新点击
4. 答对：`onCorrect`→TRANSITION → **语音回调链**结束（roundId 校验）→ 补气球 + `pickTarget`→PLAYING
5. 答错：抖动 + streak 清零 + 语音锁，保持 PLAYING（S2/S3 答错语音末尾补「意思是××」，等播完再触发提示）；通关：星满→COMPLETE→延迟回首页（`startNextLevel` 调 `Difficulty.markDone('balloon')` 点亮当前档 + 绿色提示条；试玩局 `useTrial` 不点亮并弹 `Difficulty.showUnlockCard`；S3 未开通时游戏内显示「试玩局」标识，试玩已用点专题直接进解锁卡）
6. 拆除：回首页 `setState(IDLE)` + `stopLoop()`；`pagehide` → destroy + Camera.stop + flush

## 数据流
- 设置：`CONFIG` ← localStorage 覆盖（starsToWin / currentProfile）
- 学习数据：`SpacedRep._data` ⇄ `balloon-learning-data-<角色>`；埋点 ⇄ `balloon-analytics-<角色>`
- 语音：句子 → `voices/manifest.json` 查文件 → fetch + decodeAudioData 缓存 → BufferSource 依次播；缺条目才回退 speechSynthesis（iPad Chrome TTS 静音，开局 `preloadLevel` 预热）；预录由 `tools/gen-voices.py` 用 CosyVoice（`longshanshan_v3` 龙闪闪）离线合成
- staging 隔离：路径含 `-dev` 时 Storage 读写自动加 `stag:` 前缀（config.js 顶部，与正式站同域）
- 档位：`shared/difficulty.js`（config.js 后加载）按本机档案存 `freegame-tier/journey/trial-<档案>` + `freegame-entitlement`；本游戏 `gameId='balloon'`（大厅泡泡枪卡同 ID）
- 旋钮：S1 同类干扰/2s 轻提示+中文/8 帧/容错 1.9×；S2 同类/4s/12 帧/1.6×（与历史默认一致）；S3 形近近音/6s/16 帧/1.3×/错题回流；S2/S3 答错语音补中文释义（showCnHint=false 时）；全部按局读预设，不写回 CONFIG
- 渲染：Canvas 2D 单层（视频镜像背景 → 星星瓶 → 气球 → 特效 → 手光标）；DOM 仅提示/计分，由 UI 垫片读写
- 移动端（touch）：气球 2×2 网格 + 大半径（`balloonRadiusTouch`）；桌面有摄像头画全屏镜像，无摄像头降级 CCmama 夜空场景（深蓝渐变天幕/星点/月牙/描边纸云山丘）
- 视觉：首页与游戏内统一 CCmama 品牌（`ccmamaenglish/docs/BRAND.md` 色板 + `assets/brand/` 徽章/字标 + `assets/icons/` 专题封面/按钮 SVG；词条图实拍优先、无实拍用品牌扁平 SVG（`assets/images/`），不用 emoji；style.css `:root` 变量与画布色值同步）
- 推广位：`../../shared/promo.js`（`parent.html` 放 `<div data-promo="balloon_parent">`；`PROMO_URL` 空时自动隐藏）；大厅 `../../index.html`
