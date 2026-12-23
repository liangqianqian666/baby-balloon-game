#!/usr/bin/env python3
"""动作舞台 UI 冒烟（Playwright 无头 Chromium，390×844）：
大厅卡 → S1 一局（点错/点对揭晓/换一个/结算/进度页）→ S3 试玩解锁卡 → S2 3 选 1；截图到 /tmp/action-smoke。

用法（需 python playwright）：
  python3 tools/smoke.py
"""

from __future__ import annotations

import functools
import http.server
import socketserver
import sys
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

GAME = Path(__file__).resolve().parent.parent
REPO = GAME.parent.parent
SHOTS = Path("/tmp/action-smoke")
PORT = 8029


def serve() -> socketserver.TCPServer:
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=str(REPO)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


STUB = """() => {
  window.__spoken = [];
  AudioManager.speak = (t, cb) => { window.__spoken.push(t); if (cb) cb(); };
  CONFIG.listenLeadMs = 0; CONFIG.stepAnimMs = 20; CONFIG.revealDelayMs = 300;
}"""


def current_target(page) -> str:
    return page.evaluate("ActionSession.current(session).targetId")


def run() -> None:
    SHOTS.mkdir(parents=True, exist_ok=True)
    base = f"http://127.0.0.1:{PORT}"
    errors: list[str] = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        page = b.new_context(viewport={"width": 390, "height": 844}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))

        # 大厅
        page.goto(base + "/index.html")
        page.wait_for_selector('.card[data-game="action"]')
        page.screenshot(path=str(SHOTS / "lobby.png"))
        page.click('.card[data-game="action"]')
        page.wait_for_selector("#home-screen:not([hidden])")
        assert "Action Stage" in page.title()

        # S1：2 选 1、点错不禁进、点对揭晓、换一个不记练习、一局结算
        page.evaluate(STUB)
        page.click("#btn-start")
        page.wait_for_selector("#play-screen:not([hidden])")
        assert page.locator(".action-card").count() == 2
        wrong = page.evaluate("(() => { const it = ActionSession.current(session); return it.optionIds.find(id => id !== it.targetId); })()")
        page.click(f'.action-card[data-phrase="{wrong}"]')
        assert "is-wrong" in page.eval_on_selector(f'.action-card[data-phrase="{wrong}"]', "el => el.className")
        page.click(f'.action-card[data-phrase="{current_target(page)}"]')
        assert page.evaluate("session.revealed")
        page.screenshot(path=str(SHOTS / "s1-revealed.png"))
        page.wait_for_timeout(450)
        assert page.text_content("#progress") == "2 / 6"
        before = page.evaluate("session.practiced.length")
        page.click("#btn-skip")
        page.wait_for_timeout(120)
        assert page.text_content("#progress") == "3 / 6"
        assert page.evaluate("session.practiced.length") == before
        for _ in range(4):
            page.wait_for_timeout(150)
            page.click(f'.action-card[data-phrase="{current_target(page)}"]')
            page.wait_for_timeout(450)
        page.wait_for_selector("#settle-screen:not([hidden])")
        assert page.locator("#settle-list li").count() == 5
        page.screenshot(path=str(SHOTS / "s1-settle.png"))
        assert page.evaluate("JSON.parse(localStorage.getItem('action-progress-Luna')).rounds") == 1

        # 进度页
        page.click(".settle-link")
        page.wait_for_selector("#progress-card .phrase-row")
        page.screenshot(path=str(SHOTS / "parent.png"), full_page=True)

        # S3：试玩局 → 一局后弹解锁卡、按钮变「试玩已用完」
        page.goto(base + "/games/action-stage/index.html?s=S3")
        page.wait_for_selector("#home-screen:not([hidden])")
        page.evaluate(STUB)
        assert page.text_content("#btn-start") == "试玩这一档 →"
        page.click("#btn-start")
        page.wait_for_timeout(150)
        assert page.locator(".action-card").count() == 3
        assert not page.eval_on_selector("#trial-badge", "el => el.hidden")
        page.screenshot(path=str(SHOTS / "s3-play.png"))
        for _ in range(6):
            page.wait_for_timeout(150)
            page.click(f'.action-card[data-phrase="{current_target(page)}"]')
            page.wait_for_timeout(450)
        page.wait_for_timeout(200)
        assert page.locator("#difficulty-unlock").count() == 1
        assert page.text_content("#btn-start") == "试玩已用完 · 去解锁"

        # S2：3 选 1
        page.goto(base + "/games/action-stage/index.html?s=S2")
        page.wait_for_selector("#home-screen:not([hidden])")
        page.evaluate(STUB)
        page.click("#btn-start")
        page.wait_for_timeout(150)
        assert page.locator(".action-card").count() == 3
        page.screenshot(path=str(SHOTS / "s2-play.png"))
        b.close()

    if errors:
        print("PAGEERROR:", errors, file=sys.stderr)
        sys.exit(1)
    print(f"动作舞台冒烟通过，截图 → {SHOTS}")


if __name__ == "__main__":
    httpd = serve()
    try:
        time.sleep(0.3)
        run()
    finally:
        httpd.shutdown()
