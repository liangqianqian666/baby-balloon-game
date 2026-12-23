#!/usr/bin/env node
// 本地浏览器冒烟：从仓库根起静态服务 + 系统 Chrome headless + CDP 驱动 390×844 全流程
// 用法：node games/market-game/tools/smoke.js（可用 CHROME_BIN / SMOKE_PORT / SMOKE_DEBUG_PORT 覆盖）
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = Number(process.env.SMOKE_PORT || 8137);
const DBG = Number(process.env.SMOKE_DEBUG_PORT || 9237);
const BASE = `http://127.0.0.1:${PORT}`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function waitFor(fn, timeout, label) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = await fn();
    if (value) return value;
    await sleep(80);
  }
  throw new Error(`timeout: ${label}`);
}

function connectCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    let id = 0;
    ws.onerror = reject;
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    };
    ws.onopen = () => {
      const send = (method, params) => new Promise((res) => {
        const mid = ++id;
        pending.set(mid, res);
        ws.send(JSON.stringify({ id: mid, method, params }));
      });
      const evalJs = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
        return r.result && r.result.result ? r.result.result.value : undefined;
      };
      resolve({ send, evalJs, close: () => ws.close() });
    };
  });
}

async function main() {
  assert(fs.existsSync(path.join(ROOT, 'index.html')), '请在游戏站仓库内的 worktree 运行');
  assert(fs.existsSync(CHROME), `找不到 Chrome：${CHROME}（可用 CHROME_BIN 指定）`);

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'market-smoke-'));
  const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required',
    `--user-data-dir=${profile}`,
    `--remote-debugging-port=${DBG}`,
    `${BASE}/games/market-game/`,
  ], { stdio: 'ignore' });

  const cleanup = () => {
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch (e) {}
  };

  try {
    const page = await waitFor(async () => {
      try {
        const targets = await (await fetch(`http://127.0.0.1:${DBG}/json`)).json();
        return targets.find((t) => t.type === 'page');
      } catch (e) {
        return null;
      }
    }, 8000, 'Chrome DevTools');
    const { send, evalJs, close } = await connectCdp(page.webSocketDebuggerUrl);
    const waitGame = (expr, timeout = 6000) => waitFor(() => evalJs(expr), timeout, expr);

    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.reload');
    await sleep(700);

    const shelf = JSON.parse(await evalJs('JSON.stringify([...document.querySelectorAll(".shelf-item")].map(b => b.dataset.itemId))'));
    assert(shelf.length === 8, `货架应有 8 个商品，实际 ${shelf.length}`);
    assert(await evalJs('document.documentElement.scrollWidth <= window.innerWidth'), '移动视口不应横向溢出');

    // 缩短定时器让全流程几秒跑完（CONFIG 在调度时读取）
    await evalJs('CONFIG.introDelayMs = 40; CONFIG.orderAdvanceDelayMs = 60;');
    await evalJs('document.getElementById("btn-start").click()');
    await waitGame('game.state === "picking"');

    const line = JSON.parse(await evalJs('JSON.stringify(game.order.lines[0])'));
    const wrong = await evalJs(`[...document.querySelectorAll('.shelf-item')].map(b => b.dataset.itemId).find(id => id !== '${line.itemId}')`);
    await evalJs(`document.querySelector('[data-item-id="${wrong}"]').click()`);
    const hint = JSON.parse(await evalJs('JSON.stringify({ text: document.getElementById("hint-text").textContent, hidden: document.getElementById("hint-text").hidden, filled: document.querySelectorAll(".slot.filled").length })'));
    assert(!hint.hidden && hint.filled === 0 && hint.text.startsWith("Oh, that's"), `错点提示异常: ${JSON.stringify(hint)}`);

    let completed = 0;
    for (let n = 0; n < 5; n++) {
      await waitGame('game.state === "picking"');
      const ln = JSON.parse(await evalJs('JSON.stringify(game.order.lines[0])'));
      for (let i = 0; i < ln.qty; i++) await evalJs(`document.querySelector('[data-item-id="${ln.itemId}"]').click()`);
      await waitGame('game.state === "ready"');
      await evalJs('document.getElementById("btn-checkout").click()');
      completed += 1;
      await waitGame(n < 4 ? 'game.state === "order_intro"' : 'game.state === "complete"', 4000);
    }
    const overlay = JSON.parse(await evalJs('JSON.stringify({ hidden: document.getElementById("complete-screen").hidden, stored: !!localStorage.getItem("market-last-result"), playAgain: !!document.getElementById("btn-play-again"), back: !!document.getElementById("btn-back"), parent: document.querySelector(".parent-entry").getAttribute("href") })'));
    assert(completed === 5 && !overlay.hidden && overlay.stored && overlay.playAgain && overlay.back && overlay.parent === 'parent.html', `结算异常: ${JSON.stringify(overlay)}`);

    await send('Page.reload');
    await sleep(600);
    assert(await evalJs('!!localStorage.getItem("market-last-result")'), '刷新后应保留最近结果');

    await send('Page.navigate', { url: `${BASE}/games/market-game/parent.html` });
    await sleep(700);
    const parent = JSON.parse(await evalJs('JSON.stringify({ stats: [...document.querySelectorAll("#summary .stat .num")].map(e => e.textContent), rows: document.querySelectorAll("#summary .order-row").length, promoShown: !!document.querySelector("[data-promo] .ccmama-promo"), overflow: document.documentElement.scrollWidth <= window.innerWidth })'));
    assert(parent.stats[0] === '5 / 5' && parent.stats[1] === '4' && parent.rows === 5 && parent.promoShown && parent.overflow, `进度页异常: ${JSON.stringify(parent)}`);

    console.log('smoke ok: 8 商品 · 错点提示 · 5 单 · 结算 · 刷新保留 · 进度页 · 推广位显示 · 390x844 无溢出');
    close();
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error('smoke failed:', err.message);
  process.exit(1);
});
