// 测试用源码加载器：在 Node vm 里加载真实游戏脚本，避免各测试重复样板
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function loadSources(files) {
  const ctx = { console };
  vm.createContext(ctx);
  for (const f of files) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  }
  return ctx;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

module.exports = { root, loadSources, clone };
