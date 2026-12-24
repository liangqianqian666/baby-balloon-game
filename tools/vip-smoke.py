#!/usr/bin/env python3
"""VIP 门同域冒烟：起 ccmama-cloud（挂免费游戏站到 /）→ 未注册 → 注册 → 7 天体验 → 到期 → 解锁卡。

依赖：python3 + playwright（系统 Chrome，headless）+ 同级仓库 ../ccmama-cloud（含 .venv）。
用法：python3 tools/vip-smoke.py [--shots /tmp/vip-smoke]
"""
import argparse
import os
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLOUD_DIR = os.path.normpath(os.path.join(ROOT, "..", "ccmama-cloud"))
CLOUD_PY = os.path.join(CLOUD_DIR, ".venv", "bin", "python")


class Report:
    def __init__(self):
        self.failed = []

    def check(self, ok, msg):
        print(("PASS " if ok else "FAIL ") + msg)
        if not ok:
            self.failed.append(msg)


def free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def start_cloud(tmp: str, port: int):
    env = dict(os.environ)
    env.update({
        "CC_CLOUD_DB": os.path.join(tmp, "vip-smoke.db"),
        "CC_FREEGAME_DIR": ROOT,
        "CC_COOKIE_SECURE": "false",
        "CC_FORCE_HTTPS": "false",
        "CC_BIND_HOST": "127.0.0.1",
        "CC_BIND_PORT": str(port),
        "PYTHONPATH": os.path.join(CLOUD_DIR, "src"),
    })
    proc = subprocess.Popen(
        [CLOUD_PY, "-m", "ccmama_cloud.main"],
        cwd=tmp,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.STDOUT,
    )
    deadline = time.time() + 20
    while time.time() < deadline:
        if proc.poll() is not None:
            raise RuntimeError("ccmama-cloud 启动失败")
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/healthz", timeout=1) as r:
                if r.status == 200:
                    return proc, env["CC_CLOUD_DB"]
        except Exception:
            time.sleep(0.2)
    proc.terminate()
    raise RuntimeError("ccmama-cloud 健康检查超时")


def set_trial_remaining(db_path: str, phone: str, seconds: float) -> None:
    expires = time.time() + seconds
    conn = sqlite3.connect(db_path)
    conn.execute(
        "UPDATE accounts SET entitlement_expires_at = ?, signup_trial_expires_at = ?"
        " WHERE phone = ?",
        (expires, expires, phone),
    )
    conn.commit()
    conn.close()


def feedback_rows(db_path: str):
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        "SELECT id, account_id, category, body FROM feedback ORDER BY id"
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def expire_account(db_path: str, phone: str) -> None:
    conn = sqlite3.connect(db_path)
    conn.execute(
        "UPDATE accounts SET entitlement_expires_at = 1.0, signup_trial_expires_at = 1.0"
        " WHERE phone = ?",
        (phone,),
    )
    conn.commit()
    conn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shots", default="/tmp/vip-smoke", help="截图输出目录")
    args = ap.parse_args()
    if not os.path.exists(CLOUD_PY):
        print(f"跳过：找不到 {CLOUD_PY}（需要同级 ccmama-cloud 仓库与 .venv）")
        return 0
    os.makedirs(args.shots, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="vip-smoke-")
    port = free_port()
    base = f"http://127.0.0.1:{port}"
    proc = None
    rep = Report()
    try:
        proc, db_path = start_cloud(tmp, port)
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, channel="chrome")
            ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
            page = ctx.new_page()
            errs = []
            page.on("pageerror", lambda e: errs.append(str(e)))

            # 1) 未注册：路线首页右上角显示「登录 / 注册」；自由挑选页 VIP 卡上锁；点击 → 注册引导
            page.goto(base + "/index.html")
            page.wait_for_function("document.querySelector('#account-pill') && document.querySelector('#account-pill').textContent.indexOf('登录 / 注册') >= 0", timeout=5000)
            rep.check(True, "路线首页右上角显示「登录 / 注册」")
            page.screenshot(path=os.path.join(args.shots, "guest-route.png"))

            page.goto(base + "/games.html")
            page.wait_for_selector("#games-root .card[data-vip]")
            page.wait_for_function("document.querySelector('.card[data-game=\"sentence\"]').classList.contains('locked')", timeout=5000)
            rep.check(page.locator('.card[data-game="sentence"] .vip-badge').count() == 1, "句型拼图卡片有 VIP 标记")
            rep.check(page.locator('.card[data-game="sentence"] .go').inner_text().strip() == "注册后玩 →", "未注册：VIP 卡片按钮为「注册后玩 →」")
            rep.check(not page.locator('.card[data-game="balloon"]').evaluate("el => el.classList.contains('locked')"), "免费卡片（戳气球）不上锁")
            page.screenshot(path=os.path.join(args.shots, "guest-games.png"))

            # 看成果（未注册免费态）：简版今日成果 + 难度微调可见；详细报告上锁
            page.goto(base + "/report.html")
            page.wait_for_selector("#today-card", state="visible", timeout=5000)
            rep.check(page.locator("#vip-locked").is_visible() and page.locator("#vip-detail").is_hidden(), "看成果：免费态显示简版今日成果，详细报告上锁")
            rep.check(page.locator("#today-minutes").count() == 1 and page.locator("#today-mastered").count() == 1 and page.locator("#today-station").count() == 1, "看成果：简版今日成果三项（时长/掌握/站）")
            page.locator("#vip-unlock-btn").click()
            page.wait_for_selector("#vip-gate", state="visible", timeout=4000)
            rep.check("注册就送 7 天 VIP 体验" in page.locator("#vip-gate").inner_text(), "看成果：未注册点详细报告 → 注册引导")
            page.locator("#vip-secondary").click()
            page.wait_for_timeout(120)
            page.goto(base + "/games.html")
            page.locator('.card[data-game="sentence"]').click()
            page.wait_for_selector("#vip-gate", state="visible", timeout=5000)
            gate_text = page.locator("#vip-gate").inner_text()
            rep.check("注册就送 7 天 VIP 体验" in gate_text, "未注册点 VIP 游戏 → 注册引导（送 7 天体验）")
            rep.check(page.locator("#vip-gate .learn-card").count() == 1 and page.locator("#vip-gate .learn-card li").count() == 3, "注册引导复用「能学到什么」卡片（3 行）")
            rep.check(page.locator("#vip-primary").get_attribute("href") == "/register", "注册引导主按钮去 /register")
            page.screenshot(path=os.path.join(args.shots, "guest-register-guide.png"))
            page.locator("#vip-secondary").click()
            page.wait_for_timeout(150)
            rep.check(page.locator("#vip-gate").count() == 0, "「先玩免费的」关闭引导留在自由挑选页")

            # 2) 注册 → 7 天体验生效
            page.goto(base + "/register")
            page.fill('input[name="phone"]', "13800138000")
            page.fill('input[name="password"]', "secret1")
            page.fill('input[name="password2"]', "secret1")
            page.click('button[type="submit"]')
            page.wait_for_url("**/account", timeout=5000)
            rep.check("体验中" in page.locator("main").inner_text(), "注册后账号页显示体验中")

            page.goto(base + "/index.html")
            page.wait_for_function("document.querySelector('#account-pill') && document.querySelector('#account-pill').textContent.indexOf('我的账号') >= 0", timeout=5000)
            rep.check(True, "登录后右上角显示「我的账号」")
            rep.check("我的成果 · 会员" in page.locator("#quick-login").inner_text(), "首页小入口变成「我的成果 · 会员」")
            rep.check(page.locator("#quick-login").get_attribute("href") == "/account", "「我的成果 · 会员」跳账号端 /account")
            page.screenshot(path=os.path.join(args.shots, "trial-route.png"))

            # 看成果（体验中 VIP）：详细报告 + 跨设备同步 + 难度微调
            page.goto(base + "/report.html")
            page.wait_for_selector("#vip-detail", state="visible", timeout=5000)
            page.wait_for_timeout(400)
            rep.check(page.locator("#vip-locked").is_hidden(), "看成果：体验中隐藏解锁框")
            rep.check(page.locator("#growth-chart .bar").count() == 14, "看成果：VIP 成长曲线 14 天")
            rep.check(page.locator("#certificate").is_visible(), "看成果：VIP 可打印证书")
            rep.check("VIP：学习成果记在账号里，换手机换平板都在。未开通：只在这台设备上" in page.locator(".cross-device").inner_text(), "看成果：跨设备文案与「怎么学」一致")
            before_diff = page.locator("#diff-now").inner_text()
            page.locator("#diff-harder").click()
            page.wait_for_timeout(150)
            rep.check(page.locator("#diff-now").inner_text() != before_diff, "看成果：难度微调「难一点」生效")
            rep.check(page.evaluate("localStorage.getItem('freegame-tier-Luna')") == "S2", "看成果：难度微调写入本机覆盖")
            # 跨设备模拟：另一台设备把成果写进账号（掌握 50 词），本机无本机进度 → 看成果读账号同步
            page.evaluate("fetch('/api/results', {method: 'PUT', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({mastered_words: 50, games: {balloon: {mastered: 50}}})}).then(r => r.status)")
            page.wait_for_timeout(300)
            page.reload()
            page.wait_for_selector("#cloud-line", state="visible", timeout=5000)
            cloud_text = ""
            for _ in range(40):
                cloud_text = page.locator("#cloud-line").inner_text()
                if "已掌握 50 词" in cloud_text:
                    break
                page.wait_for_timeout(150)
            rep.check("已掌握 50 词" in cloud_text, "看成果：跨设备模拟（账号里的 50 词在本机可见）")
            page.screenshot(path=os.path.join(args.shots, "trial-report.png"))

            # 轻问①：体验卡第 6 天（到期前一天）→ 值 / 不值 + 可选一句话 → 落反馈表，不重复弹
            set_trial_remaining(db_path, "13800138000", 12 * 3600)
            page.goto(base + "/index.html")
            page.wait_for_selector("#qf-card", state="visible", timeout=5000)
            rep.check("这几天体验怎么样" in page.locator("#qf-card .qf-title").inner_text(), "体验卡第 6 天弹轻问（值 / 不值）")
            rep.check(page.locator("#qf-card .qf-opt").count() == 2, "轻问有 值 / 不值 两个选项")
            page.locator('#qf-card .qf-opt[data-opt="值"]').click()
            page.fill("#qf-card .qf-input", "孩子挺喜欢的")
            page.locator("#qf-card .qf-submit").click()
            page.wait_for_timeout(1200)
            rows = feedback_rows(db_path)
            rep.check(len(rows) == 1 and rows[0]["category"] == "快速反馈·体验第6天", "体验轻问答案进现有反馈表")
            rep.check("值" in rows[0]["body"] and "孩子挺喜欢的" in rows[0]["body"], "体验轻问内容完整（值 + 一句话）")
            page.reload()
            page.wait_for_timeout(700)
            rep.check(page.locator("#qf-card").count() == 0, "同一人不重复弹（刷新后不再出现）")

            # 轻问②：免费（未注册游客）玩完第 3 局 → 哪里不顺手 → 落反馈表，不重复弹
            guest_ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
            guest = guest_ctx.new_page()
            guest_errs = []
            guest.on("pageerror", lambda e: guest_errs.append(str(e)))
            guest.goto(base + "/games/pop-balloon/index.html?input=touch")
            guest.wait_for_timeout(600)
            for _ in range(3):
                guest.evaluate("Difficulty.finishRound('balloon')")
                guest.wait_for_timeout(250)
            guest.wait_for_selector("#qf-card", state="visible", timeout=5000)
            rep.check("有没有哪里不顺手" in guest.locator("#qf-card .qf-title").inner_text(), "免费第 3 局弹轻问（哪里不顺手）")
            guest.fill("#qf-card .qf-input", "戳气球偶尔卡一下")
            guest.locator("#qf-card .qf-submit").click()
            guest.wait_for_timeout(1200)
            rows = feedback_rows(db_path)
            guest_rows = [r for r in rows if r["category"] == "快速反馈·免费第3局"]
            rep.check(len(guest_rows) == 1 and guest_rows[0]["account_id"] is None, "游客免费轻问落现有反馈表（account_id 为空）")
            rep.check("戳气球偶尔卡一下" in guest_rows[0]["body"], "免费轻问内容完整")
            guest.evaluate("Difficulty.finishRound('balloon')")
            guest.wait_for_timeout(500)
            rep.check(guest.locator("#qf-card").count() == 0, "免费第 3 局轻问同一人不重复弹")
            rep.check(not guest_errs, f"免费轻问流程无页面报错 {guest_errs}")
            guest_ctx.close()
            page.goto(base + "/games.html")
            page.wait_for_function("document.querySelector('.card[data-game=\"sentence\"]').classList.contains('locked') === false", timeout=5000)
            rep.check(page.locator('.card[data-game="sentence"] .go').inner_text().strip() == "开始玩 →", "体验中：VIP 卡片解锁显示「开始玩 →」")
            page.locator('.card[data-game="sentence"]').click()
            page.wait_for_selector("#play-screen, #home-screen", timeout=5000)
            page.wait_for_timeout(500)
            rep.check("#vip-gate" not in page.content() or page.locator("#vip-gate").count() == 0, "体验中进句型拼图不弹门")
            rep.check("sentence-game" in page.url, "体验中可正常进入 VIP 游戏页")

            # 站 3 拼读滑滑梯（VIP）：体验中可正常打开
            page.goto(base + "/games/phonics-game/index.html")
            page.wait_for_selector("#app, main, body", timeout=5000)
            page.wait_for_timeout(500)
            rep.check(page.locator("#vip-gate").count() == 0, "体验中可正常进入拼读滑滑梯")
            rep.check("phonics-game" in page.url, "拼读滑滑梯页面已合入免费游戏站")

            # 3) 到期 → 解锁卡
            expire_account(db_path, "13800138000")
            page.goto(base + "/games.html")
            page.wait_for_selector(".card[data-game=\"sentence\"].locked", timeout=5000)
            rep.check(page.locator('.card[data-game="sentence"] .go').inner_text().strip() == "开通后玩 →", "到期：VIP 卡片变「开通后玩 →」")
            page.locator('.card[data-game="sentence"]').click()
            page.wait_for_selector("#vip-gate", state="visible", timeout=5000)
            unlock_text = page.locator("#vip-gate").inner_text()
            rep.check("开通会员继续玩" in unlock_text, "到期点 VIP 游戏 → 解锁卡")
            rep.check(page.locator("#vip-gate .learn-card").count() == 1, "解锁卡复用「能学到什么」卡片")
            rep.check("开通会员" in page.locator("#vip-primary").inner_text(), "解锁卡有开通按钮")
            rep.check("VIP：学习成果记在账号里，换手机换平板都在。未开通：只在这台设备上" in unlock_text, "解锁卡含跨设备说明")
            page.screenshot(path=os.path.join(args.shots, "expired-unlock-card.png"))

            # 看成果（到期免费态）：详细报告重新上锁 → 解锁卡
            page.goto(base + "/report.html")
            page.wait_for_selector("#vip-locked", state="visible", timeout=5000)
            page.wait_for_timeout(300)
            rep.check(page.locator("#vip-detail").is_hidden(), "看成果：到期后详细报告重新上锁")
            page.locator("#vip-unlock-btn").click()
            page.wait_for_selector("#vip-gate", state="visible", timeout=4000)
            rep.check("开通会员继续玩" in page.locator("#vip-gate").inner_text(), "看成果：到期点解锁 → 解锁卡")
            page.locator("#vip-secondary").click()
            page.wait_for_timeout(120)
            page.goto(base + "/games.html")
            page.wait_for_selector(".card[data-game=\"sentence\"].locked", timeout=5000)
            page.locator('.card[data-game="sentence"]').click()
            page.wait_for_selector("#vip-gate", state="visible", timeout=5000)
            page.locator("#vip-primary").click()
            page.wait_for_url("**/membership", timeout=5000)
            rep.check("月卡" in page.locator("main").inner_text() and "年卡" in page.locator("main").inner_text(), "解锁卡开通按钮进同域开通会员页")

            # 到期后拼读滑滑梯同样被 VIP 门拦住
            page.goto(base + "/games/phonics-game/index.html")
            page.wait_for_selector("#vip-gate", state="visible", timeout=5000)
            rep.check("开通会员继续玩" in page.locator("#vip-gate").inner_text(), "到期直接打开拼读滑滑梯也被 VIP 门拦住")
            page.locator("#vip-secondary").click()
            page.wait_for_url("**/games.html", timeout=5000)

            # 4) 直接进 VIP 游戏页 URL 也会被拦
            page.goto(base + "/games/action-stage/index.html")
            page.wait_for_selector("#vip-gate", state="visible", timeout=5000)
            rep.check("开通会员继续玩" in page.locator("#vip-gate").inner_text(), "到期直接打开动作舞台也被 VIP 门拦住")
            page.locator("#vip-secondary").click()
            page.wait_for_url("**/games.html", timeout=5000)
            rep.check("games.html" in page.url, "关闭解锁卡回自由挑选页")

            rep.check(not errs, f"VIP 门流程无页面报错 {errs}")
            browser.close()
    finally:
        if proc is not None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except Exception:
                proc.kill()
        shutil.rmtree(tmp, ignore_errors=True)

    if rep.failed:
        print(f"\n冒烟失败 {len(rep.failed)} 项：\n- " + "\n- ".join(rep.failed))
        sys.exit(1)
    print(f"\nVIP 门同域冒烟通过，截图在 {args.shots}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
