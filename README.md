# baby-balloon-game

Pop the Balloon! — 幼儿英语体感游戏（摄像头举手戳气球学单词）

## 在线试玩

👉 https://liangqianqian666.github.io/baby-balloon-game/

> 学习数据只存在你本机浏览器（不上传）；访问量用 [GoatCounter](https://www.goatcounter.com/) 做无 Cookie 统计。

## 运行

```bash
cd baby-balloon-game
python3 -m http.server 8080
```

浏览器打开 <http://localhost:8080>

> 必须走 localhost / HTTPS，否则摄像头权限不可用

## 玩法

点 START → 允许摄像头 → 举手戳对应颜色的气球（语音提示颜色）

## 开发与发布流程

- 改：在本地 `dev` 分支开发；改了 JS 把 `index.html` 的 `?v=N` +1
- 试：`git push staging dev:main` → 预览站（真机内测）<https://liangqianqian666.github.io/baby-balloon-game-dev/>
- 发：正式仓开 PR `dev → main` 合并（`main` 受保护必须走 PR），合并后自动部署
- 标：`git checkout main && git pull && git tag vX.Y.Z && git push origin vX.Y.Z`
- 版本号：`Z+1` = 修复/微调；`Y+1` = 新功能/新关卡

> 只有 `dev` 合进 `main` 才会改变线上；本地/预览站测试不影响正式站。
