// 共享脚本版本检查：改了 shared/*.js，所有引用它的页面 ?v=N 必须递增（规则同各游戏 tools/check-versions.js）
const fs = require('node:fs');
const { execSync } = require('node:child_process');

if (!fs.existsSync('shared') || !fs.existsSync('index.html')) {
  console.error('check-shared-versions: 请在仓库根目录运行');
  process.exit(1);
}

// CI 注入 BASE（PR base.sha / push before）；本地退回与开发分支的 merge-base
function resolveBase() {
  if (process.env.BASE && !/^0+$/.test(process.env.BASE)) return process.env.BASE;
  for (const ref of ['origin/dev', 'origin/main']) {
    try {
      const base = execSync(`git merge-base ${ref} HEAD`, { encoding: 'utf8' }).trim();
      if (base) return base;
    } catch (e) {}
  }
  return null;
}

const git = (cmd) => {
  try {
    return execSync(`git ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    return '';
  }
};

const base = resolveBase();
// pre-commit 传 STAGED=1：只看暂存区 + 读暂存内容，避开并行会话留在工作区的改动
const staged = process.env.STAGED === '1';
let changed;
if (staged) {
  changed = git('diff --cached --name-only -- shared').split('\n');
} else {
  changed = base ? git(`diff --name-only ${base}...HEAD -- shared`).split('\n') : [];
  // 本地：并入暂存区/工作区与未跟踪文件（pre-commit 传 BASE=HEAD）
  changed = [
    ...changed,
    ...git('diff --name-only HEAD -- shared').split('\n'),
    ...git('ls-files --others --exclude-standard -- shared').split('\n'),
  ];
}
const assets = [...new Set(changed)].filter((f) => /^shared\/[^/]+\.js$/.test(f));

const version = (html, asset) => {
  const m = html.match(new RegExp(asset.replace(/\./g, '\\.') + '\\?v=(\\d+)'));
  return m ? parseInt(m[1], 10) : null;
};

const htmlFiles = git("ls-files '*.html'").split('\n').filter(Boolean);
const failures = [];
for (const asset of assets) {
  for (const f of htmlFiles) {
    const head = staged ? git(`show :${f}`) : fs.readFileSync(f, 'utf8');
    if (!head.includes(asset)) continue;
    const beforeHtml = base ? git(`show ${base}:${f}`) : '';
    const before = beforeHtml.includes(asset) ? version(beforeHtml, asset) : null;
    const after = version(head, asset);
    if (after === null) {
      failures.push(`${f} 引用了 ${asset} 却缺少 ?v= 版本参数`);
    } else if (before !== null && !(after > before)) {
      failures.push(`改了 ${asset}，但 ${f} 的 ?v 未递增（${before} → ${after}）`);
    }
  }
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`共享脚本版本检查通过（检查 ${assets.length} 个资源）`);
