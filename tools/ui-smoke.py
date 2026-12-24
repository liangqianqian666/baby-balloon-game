#!/usr/bin/env python3
"""UI 冒烟：本地起静态服务 + 无头系统 Chrome，走 pop-balloon 泡泡枪/经典核心流程并截图。

依赖：python3 + playwright（系统 Chrome，headless）。用法：
    python3 tools/ui-smoke.py [--shots /tmp/pop-balloon-smoke]
"""
import argparse
import functools
import http.server
import os
import socketserver
import sys
import threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BALLOON = "/games/pop-balloon/index.html"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve():
    handler = functools.partial(QuietHandler, directory=ROOT)
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, f"http://127.0.0.1:{httpd.server_address[1]}"


class Report:
    def __init__(self):
        self.failed = []

    def check(self, ok, msg):
        print(("PASS " if ok else "FAIL ") + msg)
        if not ok:
            self.failed.append(msg)


def enter_shooter(page, topic_idx=0):
    page.locator("#shooter-entry-card").click()
    page.wait_for_timeout(200)
    page.locator("#level-buttons .level-group-grid .level-btn").nth(topic_idx).click()
    page.wait_for_timeout(1300)


def smoke_touch(browser, base, shots, rep):
    """390×844 触屏：开始页入口 → 选主题 → 点气球答对 → 通关回开始页 → 经典戳戳回归。"""
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(base + BALLOON + "?input=touch")
    page.evaluate("localStorage.clear(); localStorage.setItem('starsToWin', '1')")
    page.reload()
    page.wait_for_timeout(300)
    rep.check(page.locator("#shooter-entry-card").is_visible(), "开始页显示泡泡枪入口卡（触屏）")
    page.screenshot(path=os.path.join(shots, "home.png"))

    page.locator("#shooter-entry-card").click()
    page.wait_for_timeout(200)
    rep.check(page.locator("#level-title").text_content() == "泡泡枪打气球", "进入泡泡枪版选主题页")
    rep.check(page.locator("#shooter-back-btn").is_visible(), "选主题页有返回按钮")
    page.screenshot(path=os.path.join(shots, "topics.png"))

    page.locator("#level-buttons .level-group-grid .level-btn").nth(0).click()
    page.wait_for_timeout(1300)
    rep.check(page.evaluate("game.playMode") == "shooter", "选主题后进入 shooter 模式")
    rep.check(page.locator("#color-hint").get_attribute("class") == "shooter-top", "泡泡枪目标提示移到顶部")
    page.screenshot(path=os.path.join(shots, "shooter.png"))

    # 点目标气球：锁定 → 落地答对 → 星星够 1 → 通关回开始页
    pos = page.evaluate("(() => { const b = game.balloons.find(b => b.item.id === game.targetItem.id && !b.popping); return { x: b.x, y: b.y }; })()")
    page.touchscreen.tap(pos["x"], pos["y"])
    page.wait_for_timeout(40)
    rep.check(page.evaluate("!!game.shot && !game.canShooterFire()"), "点按后进入单发锁定")
    page.wait_for_timeout(700)
    rep.check(page.evaluate("game.score") == 1, "命中目标得分 +1")
    page.wait_for_timeout(5300)
    rep.check(page.locator("#level-screen").is_visible(), "通关后回到开始页")
    rep.check(page.locator("#level-title").text_content() == "Pop the Balloon!", "回开始页标题恢复经典")

    # 返回按钮
    enter_shooter(page, 0)
    page.locator("#btn-back").click()
    page.wait_for_timeout(300)
    rep.check(page.locator("#level-screen").is_visible(), "游戏内返回按钮回开始页")

    # 经典戳戳回归：直接点主题（不经过泡泡枪入口）
    page.evaluate("CONFIG.starsToWin = 10")  # 前面为了快速通关设过 1，经典要留在 PLAYING
    page.locator("#level-buttons .level-group-grid .level-btn").nth(0).click()
    page.wait_for_timeout(1400)
    rep.check(page.evaluate("game.playMode") == "classic", "经典模式仍可直接开局")
    pos = page.evaluate("(() => { const b = game.balloons.find(b => b.item.id === game.targetItem.id && !b.popping); return { x: b.x, y: b.y }; })()")
    cdp = ctx.new_cdp_session(page)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": pos["x"], "y": pos["y"], "id": 1}]})
    page.wait_for_timeout(400)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    page.wait_for_timeout(300)
    rep.check(page.evaluate("game.score") == 1, "经典按住 0.4s 命中计分")
    page.wait_for_timeout(2200)
    pos2 = page.evaluate("(() => { const b = game.balloons.find(b => b.item.id !== game.targetItem.id && !b.popping && b.immunity <= 0); return { x: b.x, y: b.y }; })()")
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": pos2["x"], "y": pos2["y"], "id": 2}]})
    page.wait_for_timeout(100)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    page.wait_for_timeout(50)
    rep.check(page.evaluate("game.holdHint") > 0, "经典短按仍提示「请多按一会儿」")
    page.screenshot(path=os.path.join(shots, "classic.png"))
    rep.check(not errs, f"触屏流程无页面报错 {errs}")
    ctx.close()


def smoke_lobby(browser, base, shots, rep):
    """路线首页（触屏 390×844）：4 站路线图 + 大按钮 + 3 小入口 → 自由挑选游戏页 → 泡泡枪 → 返回。"""
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(base + "/index.html")
    page.wait_for_timeout(300)
    rep.check(page.locator("#route-stations .station").count() == 4, "路线首页显示 4 站路线图")
    rep.check(page.locator("#route-stations .station.current").get_attribute("data-station") == "listen-words", "当前站高亮站 1")
    rep.check(page.locator("#today-step-btn").is_visible(), "路线首页显示「开始今天这一步」大按钮")
    href0 = page.locator("#today-step-btn").get_attribute("href") or ""
    rep.check("pop-balloon" in href0 or href0.endswith("listen.html"), "大按钮直达当前站游戏（戳气球 / 听单）")
    page.screenshot(path=os.path.join(shots, "lobby.png"))
    page.locator("#quick-freeplay").click()
    page.wait_for_selector("#card-shooter", state="visible")
    rep.check("games.html" in page.url, "自由挑选游戏入口进入 games.html")
    card = page.locator("#card-shooter")
    rep.check(card.is_visible(), "自由挑选游戏页触屏显示泡泡枪卡")
    page.screenshot(path=os.path.join(shots, "games.png"))
    card.click()
    page.wait_for_selector("#shooter-back-btn", state="visible")
    page.wait_for_timeout(200)
    rep.check("shooter=1" in page.url, "泡泡枪卡带 ?shooter=1 进入")
    rep.check(page.locator("#level-title").text_content() == "泡泡枪打气球", "泡泡枪卡直达泡泡枪版选主题页")
    page.locator("#shooter-back-btn").click()
    page.wait_for_selector("#route-stations .station")
    rep.check("pop-balloon" not in page.url, "泡泡枪选主题页返回回路线首页")
    rep.check(not errs, f"路线首页流程无页面报错 {errs}")
    ctx.close()


def smoke_ipad(browser, base, shots, rep):
    """1180×820 触屏 iPad 横屏：泡泡枪网格不与炮台重叠。"""
    ctx = browser.new_context(viewport={"width": 1180, "height": 820}, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    page.goto(base + BALLOON + "?input=touch")
    page.wait_for_timeout(300)
    enter_shooter(page, 0)
    boundary = page.evaluate("(() => { const cannonTop = game.turretPos().y - 58; const bottom = Math.max(...game.balloons.map(b => b.y + b.radius * 1.1)); return { bottom, cannonTop }; })()")
    rep.check(boundary["bottom"] < boundary["cannonTop"], f"iPad 泡泡枪气球不压炮台（{boundary}）")
    page.screenshot(path=os.path.join(shots, "ipad.png"))
    ctx.close()


def smoke_desktop(browser, base, rep):
    """电脑（摄像头模式）：不显示泡泡枪入口卡。"""
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    page.goto(base + BALLOON + "?input=camera")
    page.wait_for_timeout(400)
    rep.check(page.locator("#shooter-entry-card").count() == 0, "电脑端隐藏泡泡枪入口卡")
    page.goto(base + "/games.html")
    page.wait_for_timeout(300)
    rep.check(not page.locator("#card-shooter").is_visible(), "电脑端自由挑选游戏页隐藏泡泡枪卡")
    ctx.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shots", default="/tmp/pop-balloon-smoke", help="截图输出目录")
    args = ap.parse_args()
    os.makedirs(args.shots, exist_ok=True)

    httpd, base = serve()
    rep = Report()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, channel="chrome")
            smoke_touch(browser, base, args.shots, rep)
            smoke_lobby(browser, base, args.shots, rep)
            smoke_ipad(browser, base, args.shots, rep)
            smoke_desktop(browser, base, rep)
            browser.close()
    finally:
        httpd.shutdown()

    if rep.failed:
        print(f"\n冒烟失败 {len(rep.failed)} 项：\n- " + "\n- ".join(rep.failed))
        sys.exit(1)
    print(f"\nUI 冒烟通过，截图在 {args.shots}")


if __name__ == "__main__":
    main()
