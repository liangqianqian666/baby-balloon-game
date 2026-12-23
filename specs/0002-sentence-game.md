# 0002 — 句型拼图游戏 (sentence-game)
**Status:** ready-for-agent
## Problem Statement
免费游戏站只有气球戳单词一个游戏，练的是「听音找词」；3～5 岁（可延伸到小学低年级）孩子缺一个把**词条**放进句型里开口的游戏：打开就能玩、不用注册、大按钮、无挫败感，点词听词、拼完听整句。还要能被外部链接用 `?words=` 带入今天学过的词优先出题，并在结算时露出 CCmama 推广位。新游戏必须与气球游戏平级、自包含，不碰公共文件以免与并行新游戏冲突。
## Solution
新增第二个游戏「句型拼图」：固定句型骨架 + 可点按替换的槽位，两档难度，开放式拼句、没有对错；点**词块**先读单词并自动填入下一个空槽，填满自动朗读整句，停约 2 秒自动下一句；一局 6 句后出结算层（本局句子 + 推广位 + 再玩一次/回首页）。语音全部逐句预录（iPad Chrome TTS 静音）。支持 `?words=` 优先出题；结算层挂 `sentence_parent` 推广位，幼儿主画面不挂。
- 难度 1（3～4 岁，1 槽）：`I see a [cat].`（pets）/ `I like [apples].`（fruits 复数）/ `I like [red].`（colors）
- 难度 2（4～6 岁，2 槽）：`I want [two] [apples].`（numbers 1–30+100 × fruits；`one` 用单数）/ `I see a [red] [apple].`（colors × fruits，现实配色表）
## User Stories
1. 作为 3～4 岁孩子的监护人，我想孩子打开就能选 1 槽难度玩、不用注册，以便孩子自己上手。
2. 作为 4～6 岁孩子的监护人，我想有 2 槽难度，以便孩子从单词过渡到双词句型。
3. 作为孩子，我想看到固定句子骨架和空槽，以便知道要填几个词。
4. 作为孩子，我想点一个词块就先听到这个词，以便先学词再拼句。
5. 作为孩子，我想点词块后它自动填进下一个空槽，以便不用拖拽也能拼句。
6. 作为孩子，我想点已填的槽位能换词，以便改主意不用重来。
7. 作为孩子，我想填满后自动听到整句，以便听到自己「说」出的句子。
8. 作为孩子，我想点句子能重听，以便多听几遍。
9. 作为孩子，我想填满后约 2 秒自动出下一题，以便不用找按钮继续玩。
10. 作为孩子，我想任何同域词块都能填、没有错误提示/扣分/失败，以便没有挫败感。
11. 作为孩子，我想 2 槽题一次只显示一个槽位的 3 个候选词块，以便一屏只有 3 个大按钮。
12. 作为孩子，我想一局拼 6 句后看到这局拼过的句子，以便回味/重听。
13. 作为孩子，我想在结算层点「再玩一次」或「回首页」，以便接着玩或换难度。
14. 作为孩子，我想玩到一半点 🏠 能直接回首页且不弹结算，以便随时退出。
15. 作为孩子，我想候选词块来自同一类词（动物/水果/颜色/数字），以便句子自然。
16. 作为孩子，我想 `I want [数字] [水果]` 覆盖 1–30 和 100 配任意水果，以便顺带练数词。
17. 作为孩子，我想 `one` 接单数 `one apple`、其他数字接复数 `two apples`，以便语法正确。
18. 作为孩子，我想 `I see a [red] [apple]` 只出现现实存在的配色，以便说法符合现实。
19. 作为孩子，我想颜色显示为色块、动物/水果为图、数字为数字，以便一眼认出词。
20. 作为监护人，我想同一槽位域内词图风格统一，以便画面不杂乱。
21. 作为监护人，我想所有语音都是预录音（不依赖浏览器合成朗读），以便 iPad Chrome 上有声。
22. 作为监护人，我想学习数据只存本机浏览器、不上传不要账号，以便放心给孩子用。
23. 作为监护人，我想结算页有 CCmama 推广位（推广链接为空时自动隐藏），以便不打断孩子了解产品。
24. 作为监护人，我想两个游戏共用同一组**本机档案**，以便看到同一批孩子。
25. 作为监护人，我想本机轻量记录拼过几局、听过/用过哪些词条，以便了解玩了什么。
26. 作为串联方，我想用 `?words=cat,apple,dog` 把词带进来优先出题，以便练刚学过的词。
27. 作为串联方，我想未知词被忽略、全无效时等同没传，以便传错也不出错。
28. 作为串联方，我想文档写清 `?words=` 格式/匹配/优先级与预留的 `?mode=1|2`，以便正确对接。
29. 作为串联方，我想按词条 id 匹配（`orange` 是水果、颜色用 `orange_color`）、多词 id 可 URL 编码，以便精确指定。
30. 作为开发者，我想新游戏全自包含（词库快照/图/语音/工具/测试/文档都在本目录），以便与并行游戏互不冲突。
31. 作为开发者，我想快照由测试对照气球词库守一致性，以便气球改词时提醒同步。
32. 作为开发者，我想句型/出题/URL 解析都是纯函数可直接单测，以便改句型不依赖 UI 也能验。
33. 作为开发者，我想可说句子集合由工具执行真实数据穷举并被测试覆盖，以便漏录立刻发现。
34. 作为开发者，我想游戏在旧 iOS WebKit 可解析且改 JS 会递增 `?v=N`，以便不黑屏、不吃旧缓存。
35. 作为开发者，我想有启动期错误提示层（iOS 无控制台时显示到页面），以便定位黑屏。
36. 作为开发者，我想 staging 路径 `stag:` 前缀隔离与气球同款，以便验证不污染正式站数据。
37. 作为开发者，我想单测能被仓库 pre-commit 自动发现，以便提交前跑通。
38. 作为开发者，我想合并回 dev 前不改根大厅/CI/GLOSSARY 等公共文件，以便三路并行合并无冲突。
## Implementation Decisions
- **用语/隔离**：**词块**＝可点的候选卡片；**槽位**；**句型模板**；**词库快照**＝自词库拷贝的切片（合并后补 GLOSSARY）；只在 `games/sentence-game/` 新增文件，worktree 分支 `feat/sentence-game` 从 `dev` 切。
- **玩法**：点块读词并填下一个空槽；点已填槽换词；2 槽逐槽出；每槽 3 个候选词块；一局 6 句；填满读整句→~2s 自动下一句；点句子重听；🏠 回首页不弹结算；结算层 `data-promo="sentence_parent"` + 共享 promo 脚本（不改它）；首页选难度 + 档案。
- **词库快照**：pets 8 + fruits 17 + colors 10 + numbers 1–20 来自气球词库；自建 21–30 与 `one hundred`（文本数字、无图）→ 66 词；补 `plural`/`article`；切片图片复制到本目录（相对路径不变）。
- **Schema 形状**：
```js
WORDS[id] = { id, en, cn, display, tags, plural?, article?, color?, lightColor? }
SLOT_DOMAINS = { pets, fruits, colors, numbers /* 1–30 + 100 */ }
COLOR_FRUIT_PAIRS = { red:[apple,strawberry,cherry], yellow:[banana,lemon,pineapple,mango,pear],
  green:[apple,watermelon,kiwi,avocado,pear], orange_color:[orange,mango], pink:[peach],
  purple:[grape], blue:[blueberry], brown:[coconut,kiwi] }            // 20 对
TEMPLATES[id] = { mode, parts:[文本|{slot}], slots:{ [k]:{ domain, form, countBy?, pairWith?, pairedBy? } } }
SLOT_FORMS = { indefinite: a/an+en, plural: plural, bare: en, counted: one→en 其余→plural }
```
- **语法**：`see_color` 冠词看颜色首字母（`an orange mango`）；`counted` 由数字定单复数；`?words=` 只认快照内词条。
- **语音**：CosyVoice `cosyvoice-v3-flash`/`longshanshan_v3` 逐句预录（增量/原子写/清孤儿/限速重试 + manifest，沿气球生成链）；句集合 = see1 8 + like_fruit 17 + like_color 10 + want2 31×17=527 + see_color 20 = 582 整句 + 66 单词；运行期 Web Audio（手势解锁、代际打断），TTS 仅兜底。
- **`?words=`**：逗号分隔；URL 解码、去空白、大小写不敏感；先按词条 id 精确匹配、再按 en 唯一匹配；未知忽略；按槽位域当「优先候选」（优先选模板/优先占候选词块）；无有效词等同没传。`?mode=1|2` 仅文档预留。
- **档案/进度**：档案沿用气球 key（`balloon-profiles` / `balloon-current-profile`）；进度写 `sentence-progress-<档案>`（局数 + 听过/用过的词条）；不做**掌握度**/跨游戏同步。
- **工程**：无构建无依赖；staging `stag:` 前缀、GoatCounter 守卫、启动期错误层、禁捏合缩放沿气球；`?v=N` 从 1 起。
## Testing Decisions
- 好测试只测外部行为与数据契约（vm 加载真实源码 + 纯函数、注入 rng/localStorage），不测 DOM/Canvas/UI 内部或音频时序；先例见气球 `tests/*.test.js`。
- **词库快照契约**：快照 ⊆ 气球词库（id/en/display 一致）、自建数字词条、屈折字段完整、槽位域画风单一、图片存在（沿 `levels.test.js`）。
- **纯函数**：`buildSentence`（a/an、复数、one 单数、配色约束）、`buildRound`（注入 rng：6 句/3 候选/逐槽/URL 优先）、`parseWords`（id 优先、en 匹配、忽略未知、URL 解码）（沿 `today.test.js`）。
- **语音覆盖**：收集工具执行真实词库/模板穷举全部可说句子 ⊆ manifest、mp3 存在非空、fetch 路径正确（沿 `voice.test.js`）。
- **进度存储**：注入 `localStorage` 测 `sentence-progress-<档案>`、`balloon-profiles` 读取、staging `stag:` 前缀（沿 `today.test.js`/`staging-storage.test.js`）。
- **静态检查**：iOS 语法兼容 + `?v=N`（气球两份 tools 拷入本目录）；单测须能从仓库根 `node --test games/sentence-game/tests/*.test.js` 跑通（pre-commit）。
## Out of Scope
- `The [cat] is [happy].` 与情绪词（照片/词性问题，第二批）；拖拽交互、摄像头/手势输入；独立进度面板/统计页。
- 跨游戏掌握度、同步、账号、贡献/个人词包；`?mode=` 实现（仅文档预留）；根大厅卡片、CI 接入、GLOSSARY/VOCAB 更新（合并回 dev 后另做）；新图生成；更多专题与词条。
## Further Notes
- 术语以根 GLOSSARY.md 为准（词条/词库/专题/选题单/本机档案），本 spec 新增「词块/槽位/句型模板/词库快照」合并后补入。
- 硬约束：iPad Chrome TTS 静音 → 语音必须预录；纯静态无构建；`node --test` 单测体系；iOS 语法黑名单（无后置断言等）。
- 并行：同仓另有游戏分支在开发，本分支只动 `games/sentence-game/`；音量级估算 ~648 个 mp3（582 整句 + 66 单词），约 10MB。
