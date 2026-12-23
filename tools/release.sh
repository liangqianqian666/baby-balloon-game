#!/bin/sh
# 发布：PR 合并后本地打 tag 并推送（GitHub 443 偶发超时会重试；tag 前校验 main == origin/main）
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

git checkout main
retry git fetch origin main
git merge --ff-only origin/main
sha=$(git rev-parse HEAD)
if [ "$sha" != "$(git rev-parse origin/main)" ]; then
  echo "本地 main 与 origin/main 不一致，停止打 tag" >&2
  exit 1
fi
if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
  echo "tag $tag 已存在" >&2
  exit 1
fi
git tag "$tag"
retry git push origin "$tag"
retry sh -c "git ls-remote --tags origin refs/tags/$tag | grep -q $sha" || {
  echo "远端 tag 校验失败（期望 $sha）" >&2
  exit 1
}
echo "已发布 $tag -> $sha"
