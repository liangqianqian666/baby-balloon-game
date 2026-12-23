# 分龄扩到 3–10 岁：沿用全站单一档位轴 S1 / S2 / S3

**决定**：3–10 岁分龄不新增第二条「年龄轴」；沿用全站统一、按**本机档案**手动的 **档位** S1 / S2 / S3，只把展示年龄改为 S1 3–5 岁 / S2 5–7 岁 / S3 7–10 岁。每游戏每档用 `Difficulty.GAME_BANDS` 声明**能力声明**（`caps` + 一句话 `note`，大厅卡片「本档 · …」由此渲染）；未声明的档位大厅不展示该游戏。S3 继续是**高阶档**（付费 + 试玩，见 ADR-0003），7–10 岁内容全部落在 S3。不新增 `?age=` / `tier=` URL 参数、不新增 localStorage 键、不新增通用 `mode` 枚举。**修订 ADR-0002**：S1/S2 保持无倒计时、无失败态；S3（7–10 岁）可引入轻计时 / 连击 / 拼写，但计时默认关、永不判失败或扣分、随时可停；S1/S2 预设禁止出现计时字段（根测试守卫）。

**Consequences**：`GAMES` / `GAME_NAMES` / `GAME_BANDS` / `_PRESETS` 同处 `shared/difficulty.js` 登记，新增游戏必须声明档位能力并接入 `Difficulty`；根测试扫描 `games/*/index.html` 而非写死页面清单。7–10 押韵 / 听音拼写词条补 `phonemes` + `family`，音素 id 复用唯一音素源（phonics-game 合入后抽取）。推广位仍只透传 utm + `s=`；`targetWords` / `targetSentences` 等统一学习数据层后再做。
