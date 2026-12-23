# Sentence Puzzle! 🧩

CCmama 免费游戏站的句型拼图游戏（3～5 岁）：点词块填进句子空位，听整句。

## 运行

```bash
cd games/sentence-game
python3 -m http.server 8080
```

浏览器打开 <http://localhost:8080>（正式站：`/games/sentence-game/`）。

## 玩法

选难度 → 看句子骨架 + 3 个词块 → 点词块（先读单词）自动填槽 → 填满自动朗读整句 → 约 2 秒下一句 → 一局 6 句后结算。

## URL 参数

- `?words=cat,apple,dog`：带入优先练习的词条（开放链接用）。逗号分隔、URL 解码、去空白、大小写不敏感；先按词条 id 精确匹配，再按 en 唯一匹配（歧义忽略）；未知词忽略，无有效词等同没传。
  - 按词条 id 匹配：`orange` 是水果，橙色写 `orange_color`；含空格 id 用 URL 编码（`one%20hundred`）。
  - 优先选涉及这些词的句型，并把词条放进对应槽位的候选词块，其余候选照常随机；该难度用不上的词不影响出题。
- `?mode=1|2`：预留（仅文档，未实现；难度仍由首页选择）。

## 语音重生成

改词表/句型后：

```bash
~/sisiprojects/ccmamaenglish/.venv/bin/python tools/gen-voices.py
```

（CosyVoice `cosyvoice-v3-flash` / 龙闪闪；增量只补新句；生成后 `node --test tests/*.test.js` 验证覆盖）

## 档案、进度与推广位

- 本机档案与气球游戏共用（`balloon-profiles` / `balloon-current-profile`）；首页可切换、新增。
- 每局结束写 `sentence-progress-<档案>`：局数 + 词条听过/用过次数（`{ rounds, words: { [id]: { heard, used } } }`），不存掌握度、不上传。
- 结算层挂 `<div data-promo="sentence_parent">`，由 `../../shared/promo.js` 挂载（推广链接为空时自动隐藏）；首页与游戏画面不放推广位。

## 开发

架构 → `ARCHITECT.md`；词库快照来自 `../balloon-game/js/levels.js`（契约测试守一致性）；改 JS/CSS 记得把 `index.html` 对应 `?v=N` +1。
