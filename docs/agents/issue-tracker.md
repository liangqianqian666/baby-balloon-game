# Issue tracker：本地 Markdown

本仓 issue / 规格以 markdown 文件管理；与 `ccmamaenglish` 同款约定。

## 约定

- **规格（spec）**：`specs/000N-<slug>.md`（入库、从 `0001` 编号）。`/to-spec` 写这里。
- **ticket**：每票一个文件 `.scratch/<feature-slug>/issues/<NN>-<slug>.md`，从 `01` 编号，绝不合并成单一 tickets 文件。`.scratch/` 已 gitignore。
- 状态用文件顶部的 `Status:` 行记录（角色字符串见 `triage-labels.md`）。
- 评论与对话历史追加在文件底部 `## Comments` 标题下。
- 并行分支可能同时创建同号 `specs/000N-*`：合入时由集成者按 dev 现有最大编号重排；spec 同样受仓库 Markdown ≤80 行约束，用户故事需压缩。

## 现有 ticket 形态

```
# NN: 标题

**What to build:** …

**Blocked by:** NN, NN — 或 `None (can start immediately)`

**Status:** ready-for-agent

- [ ] checklist 项
```

## 当 skill 说「发布到 issue tracker」

写新规格到 `specs/000N-<slug>.md`；写 ticket 到 `.scratch/<feature-slug>/issues/`（目录不存在则创建）。

## 当 skill 说「取相关 ticket」

读指定路径的文件；用户通常直接给路径或票号。

## 跨 worktree

`specs/` 入库可随分支走；`.scratch/` 不入库、不随 worktree 带过去，新 worktree 里用绝对路径读主工作区的 ticket。在 worktree 里跑 `/to-tickets` 时把票写进主仓库的 `.scratch/<feature>/issues/`（绝对路径）；若写在了 worktree 里，收尾 `git worktree remove` 前先拷回主检出（`.scratch/` gitignore，删 worktree 即删票）。
