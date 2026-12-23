#!/bin/sh
# 发布：PR 合并后给 origin/main 打 tag 并推送（GitHub 443 偶发超时会重试）
# 不切换分支：在任意 worktree 里都能跑（旧版 git checkout main 在 worktree 里会失败）
# 用法: tools/release.sh vX.Y.Z
set -eu

tag=${1:-}
if [ -z "$tag" ]; then
  echo "usage: $0 vX.Y.Z" >&2
  exit 2
fi

retry() {
  n=0
  while [ "$n" -lt 5 ]; do
    if "$@"; then return 0; fi
    n=$((n + 1))
    echo "retry $n/5: $*" >&2
    sleep 5
  done
  return 1
}

retry git fetch origin main
sha=$(git rev-parse origin/main)
if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
  echo "tag $tag 已存在" >&2
  exit 1
fi
git tag "$tag" "$sha"
retry git push origin "$tag"
retry sh -c "git ls-remote --tags origin refs/tags/$tag | grep -q $sha" || {
  echo "远端 tag 校验失败（期望 $sha）" >&2
  exit 1
}

# 本地 main 顺手对齐：当前就在 main 时快进，否则只提示（worktree 里不要动被主仓检出的 main）
if [ "$(git rev-parse --abbrev-ref HEAD)" = "main" ]; then
  git merge --ff-only "$sha" >/dev/null 2>&1 || true
elif [ "$(git rev-parse -q --verify refs/heads/main 2>/dev/null || true)" != "$sha" ]; then
  echo "提示：本地 main 未更新；回主仓后执行 git merge --ff-only origin/main" >&2
fi
echo "已发布 $tag -> $sha"
