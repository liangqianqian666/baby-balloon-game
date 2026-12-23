// 缓存版本检查：index.html 里每个被修改的 js/*.js 与 style.css 的 ?v=N 必须各自递增
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

// 必须在游戏目录内运行：仓库根也有 index.html（大厅）但没有 js/，错误目录会静默检查 0 个资源
if (!fs.existsSync(path.join(process.cwd(), 'index.html')) || !fs.existsSync(path.join(process.cwd(), 'js'))) {
  console.error('check-versions: 请在游戏目录内运行（当前目录缺少 index.html / js）');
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

const base = resolveBase();
if (!base) {
  console.log('无基准 commit，跳过版本检查');
  process.exit(0);
}

const git = (cmd) => execSync(`git ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
// 游戏在 monorepo 子目录（games/<game>/）：diff 路径相对当前目录，show 需补仓库前缀
const prefix = git('rev-parse --show-prefix');
// pre-commit 传 STAGED=1：只看暂存区 + 读暂存内容，避开并行会话留在工作区的改动
const staged = process.env.STAGED === '1';
let changed;
if (staged) {
  changed = git('diff --cached --name-only --relative HEAD').split('\n').filter(Boolean);
} else {
  try {
    changed = git(`diff --name-only --relative ${base}...HEAD`).split('\n').filter(Boolean);
  } catch (e) {
    try {
      changed = git(`diff --name-only --relative ${base} HEAD`).split('\n').filter(Boolean);
    } catch (e2) {
      console.log(`基准 commit ${base} 不存在，跳过版本检查`);
      process.exit(0);
    }
  }
  // 本地 commit 前也要能校验：并入暂存区/工作区相对 HEAD 的改动（含未跟踪新文件）
  try {
    const dirty = git('diff --name-only --relative HEAD').split('\n').filter(Boolean);
    const untracked = git('ls-files --others --exclude-standard').split('\n').filter(Boolean);
    changed = [...new Set([...changed, ...dirty, ...untracked])];
  } catch (e) {}
}

const version = (html, asset) => {
  const m = html.match(new RegExp(asset.replace(/\./g, '\\.') + '\\?v=(\\d+)'));
  return m ? parseInt(m[1], 10) : null;
};

// 只看受跟踪的根目录 html（排除 _preview.html 等生成文件）
const htmlFiles = git("ls-files '*.html'").split('\n').filter((f) => f && !f.includes('/'));
const headHtml = {};
const baseHtml = {};
for (const f of htmlFiles) {
  headHtml[f] = staged ? git(`show :${prefix}${f}`) : fs.readFileSync(f, 'utf8');
  try {
    baseHtml[f] = git(`show ${base}:${prefix}${f}`);
  } catch (e) {
    baseHtml[f] = null; // 基准里没有这个页面（新增/路径迁移），无从比较
  }
}
const failures = [];

const assets = changed.filter((f) => /^js\/[^/]+\.js$/.test(f) || f === 'style.css');
for (const asset of assets) {
  for (const f of htmlFiles) {
    if (baseHtml[f] === null) continue;
    const before = version(baseHtml[f], asset);
    const after = version(headHtml[f], asset);
    if (after !== null) {
      // 基准里没有的新资源（before === null）只要带上 ?v= 即可，无需递增
      if (before !== null && !(after > before)) {
        failures.push(`改了 ${asset}，但 ${f} 的 ${asset}?v 未递增（${before} → ${after}）`);
      }
    } else if (headHtml[f].includes(asset)) {
      // 页面引用了该资源却没带 ?v=；不引用它的页面（如 parent-only 脚本）不受影响
      failures.push(`${f} 缺少 ${asset} 的 ?v= 版本参数`);
    }
  }
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`版本检查通过（检查 ${assets.length} 个资源）`);
