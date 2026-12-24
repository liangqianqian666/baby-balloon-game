# REFACTORING_TODO.md — 缺陷诊断 + 重构清单

## 已知待办
- [x] CC 动作姿势图：13 张 WebP（`tools/gen-poses.py` · qwen-image-2.0）
- [x] CC 动作循环动图（2026-12-24）：12 个透明底 WebP（`tools/gen-anims.py` · wan2.2-i2v-flash），替换舞台 CSS 晃动；卡片仍用静态姿势图
- [x] Playwright UI 冒烟：`python3 tools/smoke.py`（大厅→S1 一局→进度页→S3 试玩解锁→S2）
- [ ] 等用户补图（2026-12-24）：若用户提供自己的 CC 姿势图，按同名覆盖 `assets/images/<id>.webp`（id：jump clap stomp wave sit stand touch-nose touch-head turn wash brush dance coach）；想重画某张 → `tools/gen-poses.py --only <id>`（prompts 在脚本 `POSES` 里）
- [ ] 真机验收：iPhone 竖屏 + iPad 横竖各走一轮（点对/点错/换一个/再听一遍/两连/试玩/解锁）
- [ ] 合入 dev / 上线（等用户说「部署」：PR dev→main → `sh tools/release.sh vX.Y.Z`）
- [ ] 与 `feat/age-tiers-3-10` 合流后，开始页可考虑挂 `shared/resources.js` 配套推荐（dev 上暂无该脚本）
