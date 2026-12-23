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

## 美术（待替换占位图）
当前 `assets/images/*.svg` 是占位图。豆包成图后：按动作 id 命名，转 WebP（约 400×400）放 `assets/images/`，并把 `js/actions.js` 里 `img` 扩展名改成 `.webp`。

## 目录
见 `ARCHITECT.md`。改 JS/样式后记得递增页面 `?v=N`（`node tools/bump-version.js <文件>`）。
