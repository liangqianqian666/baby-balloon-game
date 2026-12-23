// check-versions.js 回归：monorepo 子目录 + BASE 中不存在的页面不误报
// 隔离 GIT_* 环境变量：pre-commit 钩子会导出 GIT_DIR 等，泄露进临时仓的 git 调用会写坏父仓
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const script = path.join(__dirname, '..', 'tools', 'check-versions.js');

const cleanEnv = {};
for (const k of Object.keys(process.env)) {
  if (!k.startsWith('GIT_')) cleanEnv[k] = process.env[k];
}

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: cleanEnv,
  }).trim();
}

function makeRepo() {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'market-cv-test-'));
  const dir = path.join(repo, 'games', 'g');
  fs.mkdirSync(path.join(dir, 'js'), { recursive: true });
  git(repo, ['init', '-q']);
  git(repo, ['config', 'user.email', 't@example.com']);
  git(repo, ['config', 'user.name', 't']);
  fs.writeFileSync(path.join(dir, 'index.html'), '<script src="js/a.js?v=1"></script>\n');
  fs.writeFileSync(path.join(dir, 'js', 'a.js'), '1;\n');
  git(repo, ['add', '.']);
  git(repo, ['commit', '-qm', 'base']);
  return { repo, dir, base: git(repo, ['rev-parse', 'HEAD']) };
}

function run(dir, base) {
  try {
    const out = execFileSync('node', [script], {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: Object.assign({}, cleanEnv, { BASE: base }),
    });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status, out: String(e.stderr || e.stdout || '') };
  }
}

test('子目录游戏：改了 js 并递增 index.html 的 ?v 通过', () => {
  const { dir, base } = makeRepo();
  fs.writeFileSync(path.join(dir, 'js', 'a.js'), '2;\n');
  fs.writeFileSync(path.join(dir, 'index.html'), '<script src="js/a.js?v=2"></script>\n');
  const r = run(dir, base);
  assert.strictEqual(r.code, 0, r.out);
  assert.match(r.out, /版本检查通过/);
});

test('子目录游戏：改了 js 没递增 ?v 失败', () => {
  const { dir, base } = makeRepo();
  fs.writeFileSync(path.join(dir, 'js', 'a.js'), '2;\n');
  const r = run(dir, base);
  assert.notStrictEqual(r.code, 0);
  assert.match(r.out, /js\/a\.js\?v 未递增/);
});

test('BASE 中不存在的新页面不误报', () => {
  const { repo, dir, base } = makeRepo();
  fs.writeFileSync(path.join(dir, 'js', 'a.js'), '2;\n');
  fs.writeFileSync(path.join(dir, 'index.html'), '<script src="js/a.js?v=2"></script>\n');
  fs.writeFileSync(path.join(dir, 'new.html'), '<script src="js/a.js?v=1"></script>\n');
  git(repo, ['add', '.']);
  git(repo, ['commit', '-qm', 'add page']);
  const r = run(dir, base);
  assert.strictEqual(r.code, 0, r.out);
});

test('既有页面新增 JS 资源并带 ?v 通过', () => {
  const { repo, dir, base } = makeRepo();
  fs.writeFileSync(path.join(dir, 'js', 'b.js'), '2;\n');
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    '<script src="js/a.js?v=1"></script>\n<script src="js/b.js?v=1"></script>\n',
  );
  git(repo, ['add', '.']);
  const r = run(dir, base);
  assert.strictEqual(r.code, 0, r.out);
});

test('既有页面新增 JS 资源漏 ?v 失败', () => {
  const { repo, dir, base } = makeRepo();
  fs.writeFileSync(path.join(dir, 'js', 'b.js'), '2;\n');
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    '<script src="js/a.js?v=1"></script>\n<script src="js/b.js"></script>\n',
  );
  git(repo, ['add', '.']);
  const r = run(dir, base);
  assert.notStrictEqual(r.code, 0);
  assert.match(r.out, /index\.html 缺少 js\/b\.js 的 \?v= 版本参数/);
});

test('仅在其他页面引用的新增 JS 不要求出现在 index.html', () => {
  const { repo, dir, base } = makeRepo();
  fs.writeFileSync(path.join(dir, 'js', 'b.js'), '2;\n');
  fs.writeFileSync(path.join(dir, 'parent.html'), '<script src="js/b.js?v=1"></script>\n');
  git(repo, ['add', '.']);
  const r = run(dir, base);
  assert.strictEqual(r.code, 0, r.out);
});

test('不在游戏目录运行会显式失败（不静默通过）', () => {
  const { repo, base } = makeRepo();
  // 仓库根也可能有 index.html（大厅）：补一个根 index.html 模拟真实仓库，但没有 js/
  fs.writeFileSync(path.join(repo, 'index.html'), '<script src="js/a.js?v=1"></script>\n');
  let failed = false;
  let out = '';
  try {
    execFileSync('node', [script], {
      cwd: repo,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: Object.assign({}, cleanEnv, { BASE: base }),
    });
  } catch (e) {
    failed = true;
    out = String(e.stderr || e.stdout || '');
  }
  assert.ok(failed, '应非零退出');
  assert.match(out, /请在游戏目录内运行/);
});

test('未跟踪的新 JS 也会被检查：漏 ?v 失败、带 ?v 通过', () => {
  const { dir, base } = makeRepo();
  fs.writeFileSync(path.join(dir, 'js', 'b.js'), '2;\n');
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    '<script src="js/a.js?v=1"></script>\n<script src="js/b.js"></script>\n',
  );
  const bad = run(dir, base);
  assert.notStrictEqual(bad.code, 0);
  assert.match(bad.out, /index\.html 缺少 js\/b\.js 的 \?v= 版本参数/);

  fs.writeFileSync(
    path.join(dir, 'index.html'),
    '<script src="js/a.js?v=1"></script>\n<script src="js/b.js?v=1"></script>\n',
  );
  const ok = run(dir, base);
  assert.strictEqual(ok.code, 0, ok.out);
});
