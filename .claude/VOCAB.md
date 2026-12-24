# VOCAB.md — 新增/修改词汇规范

> 「组内统一画风」的落地流程；改词库前先读这里。以下路径均相对 `games/pop-balloon/`（词库 `js/levels.js` 为跨游戏唯一事实源）。

## 分组
- 先补全常用词，再出图；新词禁止与既有词条重复 id 或同义图（颜色/水果 `orange` 已拆为 `orange_color` / `orange`）；同组内 `display` 不能重复。
- 动物按栖息地分组（Pets/Farm/Grassland/Forest/Sea Animals），不建大杂烩动物组。
- 新词必须定档：有效档 = `TIER_EXCEPTIONS` 词条例外 || `TIER_DEFAULTS` 专题默认档 || S2（`wordTier`）；**词库分层（`shared/word-banks.js`）**：S1/S2 → 基础词库（免费），S3 + 以后新增进阶词 → 进阶词库（VIP）；新增词按 `wordTier` 归类自动进对应词库（不另设清单）。听单句子中文对照改了词库/句子模板后跑 `node tools/gen-listen-zh.js` 重生成 `shared/listen-zh.json`；需要跨档就加例外；句型快照 `games/sentence-game/js/words.js` 同步 `tier` 字段；`tests/tier.test.js` / `words.test.js` 守护——增删词后记得同步 `tier.test.js` 里写死的总词数与三档词数断言。
- 词条 `id` 全局唯一；同一词属多个专题用 `tags`；改/合并词条 id 必须同步 `spaced-rep.js` 的 `LEGACY_*` 迁移表（`tests/spaced-rep.test.js` 校验）。新专题必须同步：`WORDS`（词条含 cn + tags）、`WORD_TAGS`、`LEVELS`（选题单 wordIds + 模板）、`LEVEL_CATEGORIES`（导航）、`LEVEL_GROUPS`（首页两级分组：大类 → 专题，顺序与 `LEVEL_CATEGORIES` 一致），缺一 `tests/levels.test.js` 会挂。
- 合并/拆分专题必须同步 `js/spaced-rep.js` 的 `LEGACY_LEVEL_KEYS`（整组合并）/ `LEGACY_MOVED_ITEMS`（拆分挪 item），否则孩子旧进度变孤儿。
- 词条图**不用 emoji**：有实拍优先用实拍，没有实拍用品牌扁平 SVG；画风细则与自动校验 → `games/pop-balloon/docs/ICON-STYLE.md`；`tests/levels.test.js` 守护无 emoji 且组内画风单一。
- 其他游戏不直接读 `js/levels.js`：用**词库快照**（拷贝切片 + 契约测试守一致，如 `games/sentence-game/js/words.js`）；改了气球词条后按该游戏 README 同步快照。

## 组内统一画风（每组只选一种）
| 风格 | 适用 | 规格 |
|---|---|---|
| 实拍照片（优先） | 人物/身体/表情/职业等有实拍图时 | 320×320 WebP（q80），纯白底，放 `assets/images/<levelKey>/<id>.webp` |
| 品牌扁平 SVG | 没有实拍的所有词（动物/食物/天气/用品/运动…） | 200×200、透明底、深蓝 `#133a73` 6px 描边 + 品牌色平涂（与首页关卡封面同一套），放 `assets/images/<levelKey>/<id>.svg` |

- 例外：Colors 组用纯色气球（`display` 留空 + `color`）；Numbers 组用数字文本（`display: '1'`），不做图。有实拍时不混用，整组切换并按实拍优先覆盖旧 SVG。

- 照片命名：id 小写、空格→下划线、去撇号（`washing_machine.webp`）；用户只给文件夹路径，我负责识别映射与命名。
- 尺寸：气球显示最大 130 CSS px（2x 屏 260 设备 px），320 已够；生成即要小图（prompt 写 320×320），省生图/读图 token。
- 标注：目标部位藏在整图里时（配饰/小物件），在原图上用橘黄色圆角框 `#FF9F1C` 框出（2048 图上线宽 26、圆角 36）；先出预览再确认。找坐标用 `tools/grid.py <图片>`（生成带原图坐标的网格缩略图，需 ccmamaenglish venv 的 Pillow）。生成不出的词可删。

## AI 生图 prompt
- 每条**完整可复制**（不只给模板），必须包含：
  - 固定角色描述（同一人物/发型/服装跨组一致）：用品牌真人版角色 `~/sisiprojects/ccmamaenglish/brand/ccmama-character-real-girl.png` 当参考图，写明「成年女性，成人身材比例，不是小孩」（换装词只固定发型+眼镜）
  - 排除约束（`ONLY X in frame, Y NOT in frame`）
  - 规格尾缀：`pure white background, soft even studio lighting, 320x320 pixels, square 1:1, no text, no logo, no watermark`
- 出完让用户把图片目录路径发来即可。

- 改词库结构/批量迁移：`levels.js` 千余行，别全文读（会被截断）；用 node 脚本在 vm 里加载 `WORDS`/`LEVELS` 转换，再跑单测与 `node tools/preview.js`。

## 接入 checklist
1. 看图识别映射 → 转 320×320 WebP（`cwebp -quiet -resize 320 320 -q 80 in -o assets/images/<levelKey>/<id>.webp`，非方图先裁方；依赖 `cwebp` = `brew install webp`，sips/ffmpeg 写不了 WebP），接入 `levels.js` 的 `display`（`.webp` 路径）
2. 删旧 SVG / 不再引用的资源
3. `node tools/preview.js [levelKey]` 生成预览页给用户核对（`_preview.html` 已 gitignore）
4. `~/sisiprojects/ccmamaenglish/.venv/bin/python games/pop-balloon/tools/gen-voices.py` 增量补生成新句语音（新词 ~4 句/词；CosyVoice 有限速会重试）
5. `index.html` 对应 `?v=N` +1；更新 `ARCHITECT.md` / `.claude/CLAUDE.md`（只改结构不写死数字）
6. 跑 `node --test tests/*.test.js`、`BASE=origin/dev node tools/check-versions.js`、`node tools/check-syntax-compat.js`
7. 提交（单功能一次 commit，文档同 commit）→ 合入 dev；删临时预览页
