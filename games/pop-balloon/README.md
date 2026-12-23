# Pop the Balloon! 🎈

Pop the Balloon! — 幼儿英语体感游戏（摄像头挥手 / 鼠标 / 手指戳气球学单词）

## 在线试玩

👉 https://liangqianqian666.github.io/freegame/games/pop-balloon/

> 学习数据只存在你本机浏览器（不上传、无需注册）；访问量用 [GoatCounter](https://www.goatcounter.com/) 做无 Cookie 统计。

## 运行

```bash
cd games/pop-balloon
python3 -m http.server 8080
```

浏览器打开 <http://localhost:8080>

> 必须走 localhost / HTTPS，否则摄像头权限不可用

## 玩法

点 START → 允许摄像头 → 举手戳对应颜色的气球（语音提示颜色）；移动端手指戳（2×2 网格）。
移动端开始页还有「泡泡枪打气球」入口：点一下气球，底部泡泡炮发射慢飘大泡泡；点错/点空白只出小水花，不扣分。

## 开发

架构 → `ARCHITECT.md`；词库编辑 → `../../.claude/VOCAB.md`；语音重生成 → `tools/gen-voices.py`（见 `../../.claude/CLAUDE.md`）。
