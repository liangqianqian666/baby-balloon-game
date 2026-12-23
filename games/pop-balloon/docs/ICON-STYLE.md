# ICON-STYLE.md — 图标与词条图画风

> 画新图 / 改图标前读这里；`tests/levels.test.js` 会校验机械规则。

## 两套 SVG

### 界面图标 `assets/icons/`
- `levels/<key>.svg`（36 张专题封面，`LEVEL_GROUPS` 复用对应专题封面）：
  `viewBox="0 0 64 64"`，圆形徽章底 `r=29`（`#fff3c9` / `#e3f0ff` 交替），深蓝 `#133a73` 2.4px 描边，内部平涂图标。
- `ui/*.svg`（home / shuffle / book / player / star / touch / mouse / close / bubble）：
  `viewBox="0 0 64 64"`，透明底，深蓝 3px 描边，平涂。
  - 画布内放大绘制素材（`cannon-base.svg` / `cannon-barrel.svg`，132px 绘制）：`viewBox="0 0 64 64"`、深蓝描边 `stroke-width="2.4"`（放大后屏幕约 5px，与炮台原型线条一致），透明底、平涂。
- 站大厅卡片封面在 `shared/icons/`（`balloon.svg` / `sentence.svg`，同 64×64 规）。

### 词条图 `assets/images/<tag>/<id>.svg`
- **有实拍优先用实拍**（320×320 WebP，见 `VOCAB.md`）；没有实拍才用 SVG。
- `viewBox="0 0 200 200"`，**透明底**，主体居中占 140–170，四周留 15–25 边距，不裁边。
- 全部图形包在 `<g stroke="#133a73" stroke-width="6" stroke-linejoin="round" stroke-linecap="round">` 里（细节/高光可 `stroke="none"` 或细线）。
- 纯平涂：无渐变、无滤镜/阴影、无 `<image>`、无 `<text>`、无外部引用/脚本/emoji。
- 一个词一个主体（必要时 1–2 个道具），3–8 个形状，48px 下可辨；动物统一可爱圆润风（点眼）。
- 色板：`#133a73` `#f5a65b` `#e2873a` `#fbe08a` `#f2b73d` `#a7c8f2` `#e3f0ff` `#5b9bef` `#fffdf8` `#fff3c9` `#7bc47f` `#3f9a5a` `#b9793f` `#8b5a2b` `#e05a4f` `#ffb0d0` `#ffd9b8` `#ffffff`；自然物可少量加紫/浅绿。
- 例外：Colors 组留空 `display` + `color`（纯色气球）；Numbers 组 `display` 为数字文本。

## 自动校验（`tests/levels.test.js`）
- 词条 `display` 不得是 emoji；资源路径必须存在；组内画风单一（svg / photo 不混排）。
- 词条 SVG：`viewBox 200×200`、无外链/`<image>`/`<script>`/`<foreignObject>`；非旧版（`tests/legacy-svg-style.json` 白名单）还必须含 `#133a73` 描边、`stroke-width="6"`、无 `<text>`。
- 界面文件（`index.html` / `style.css` / `js/*.js` 除 `levels.js` / `parent.html` / `stats.html` / 站大厅）不得出现 emoji 字符。
- 旧版 174 张词图（`tests/legacy-svg-style.json`）是历史画风，未重画前白名单放行；新画/重画的图必须满足上述契约。

## 生成流程（批量新图）
1. 把待画词条整理成 plan JSON（`id/en/cn/path`），按专题分给子代理；每个子代理严格按本文件规格直接写 SVG。
2. 合并后用 headless Chrome 拼 contact sheet 截图逐组目检（48px / 92px）。
3. 更新 `js/levels.js` 的 `display`，跑 `node --test tests/*.test.js` + `tools/check-syntax-compat.js`；改 JS 记得递增 `index.html`/`parent.html` 对应 `?v=`。
