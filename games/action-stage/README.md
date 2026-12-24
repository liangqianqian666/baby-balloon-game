# Action Stage! — 动作舞台

听英语动作短语（`Clap your hands!` / `Jump!`），从 2–3 张 CC 动作卡里点出对应的动作；点对后 CC 把动作演一遍。TPR（全身反应法）听口令玩法，纯点击、不判对错、不用麦克风。

- 规格：`specs/0007-action-stage.md`
- 18 条动作短语：S1 6 条单步 / S2 12 条单步池 / S3 6 条两连（`... and ...`）
- 一轮 6 题；S1 2 选 1 · S2 3 选 1 · S3 3 选 1（干扰卡优先共享动作）；S3 高阶档可试玩 1 局
- 记录：短语级 `action-progress-<本机档案>`（次数 + 最近时间），不写掌握度；进度页 `parent.html`

## 本地预览
必须从仓库（工作区）根起静态服务（否则 `../../shared/promo.js` 404）：

```
python3 -m http.server 8019 --directory <repo根>
# 打开 /games/action-stage/index.html
```

## 语音
`node tools/voice-texts.js --json` 给出文本清单；`gen-voices.py` 用 CosyVoice（`longshanshan_v3`）生成 `assets/voices/phrases/*.mp3` + `manifest.json`：

```
~/sisiprojects/ccmamaenglish/.venv/bin/python tools/gen-voices.py
```

改文案后重跑；`tests/voice.test.js` 守护每个文本都有非空 mp3。

## 美术
`assets/images/*.webp` 是 CC 的 12 个动作姿势 + 待命图（透明底，512px 内）。重新生成：

```
~/sisiprojects/ccmamaenglish/.venv/bin/python tools/gen-poses.py [--only jump,clap]
```

脚本用 DashScope `qwen-image-2.0`，参考图取 `~/sisiprojects/ccmamaenglish/brand/` 的三视图与贴纸图，key 读 `ccmamaenglish/.env`；原始 PNG 留 `assets/images/_raw/`（gitignore）。

动作动图 `assets/images/anim/<id>.webp`（揭晓舞台播的 1.4s 循环动图，透明底）由姿势图经 `wan2.2-i2v-flash` 图生视频后裁剪生成：

```
~/sisiprojects/ccmamaenglish/.venv/bin/python tools/gen-anims.py [--only jump,clap] [--reuse]
```

原始视频留 `assets/images/_raw/anim/`（gitignore）；`--reuse` 复用已下载视频只重做动图。改动作 prompt 在脚本 `ANIMS` 里；`BASE` 可让某动作从别的姿势图起（stand 从坐姿起立、sit 从站姿坐下）。当前 `stand.webp` 是 `sit.webp` 逐帧倒放（站↔坐互为逆过程；DashScope 欠费期间未重新生成，充值后可 `--only stand` 重跑）。

## 目录
见 `ARCHITECT.md`。改 JS/样式后记得递增页面 `?v=N`（`node tools/bump-version.js <文件>`）。

## 冒烟
`python3 tools/smoke.py`（Playwright 无头 Chromium 390×844，自动起本地服务）：大厅卡 → S1 一局（点错/点对/换一个/结算/进度页）→ S3 试玩解锁卡 → S2 3 选 1；截图在 `/tmp/action-smoke`。
