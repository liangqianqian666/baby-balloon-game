#!/usr/bin/env python3
"""难度 / 定级 UI 冒烟：本地起静态服务 + 无头系统 Chrome（390×844）走通学习路线难度流程。

覆盖：首次进入定级引导（可跳过）→ 定级小测推荐起点站 + 起点难度 → 路线首页提示 →
      4 个游戏无档位条 / 试玩 / 解锁 + 掌握量自动配难度 → 监护人微调覆盖 → staging 路径 `stag:` 隔离。

依赖：python3 + playwright（系统 Chrome，headless）。用法：
    python3 tools/difficulty-smoke.py [--shots /tmp/difficulty-smoke]
"""
import argparse
import functools
import http.server
import json
import os
import shutil
import socketserver
import sys
import tempfile
import threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Report:
    def __init__(self):
        self.failed = []

    def check(self, ok, msg):
        print(("PASS " if ok else "FAIL ") + msg)
        if not ok:
            self.failed.append(msg)


def make_slots():
    """临时目录放两个软链：freegame（正式路径）/ freegame-dev（staging 路径复刻）。"""
    tmp = tempfile.mkdtemp(prefix="difficulty-smoke-")
    os.symlink(ROOT, os.path.join(tmp, "freegame"))
    os.symlink(ROOT, os.path.join(tmp, "freegame-dev"))
    handler = functools.partial(QuietHandler, directory=tmp)
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return tmp, httpd, f"http://127.0.0.1:{httpd.server_address[1]}"


def new_page(browser, errs):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errs.append(str(e)))
    return ctx, page


FAST_AUDIO = """() => {
  if (typeof AudioManager === 'undefined') return;
  AudioManager.speak = (t, cb) => { if (cb) cb(); };
  AudioManager.stopSpeech = () => {};
  ['playPop', 'playCheer', 'playStreakBonus', 'playWrong', 'playFire', 'playSplash'].forEach((m) => {
    if (AudioManager[m]) AudioManager[m] = () => {};
  });
}"""


def seed_mastered(page, n):
    page.evaluate("""(n) => {
      const items = {};
      for (let i = 0; i < n; i++) items['w' + i] = { correct: 5, wrong: 0, streak: 3, lastSeen: 1 };
      localStorage.setItem('balloon-learning-data-Luna', JSON.stringify({ fruits: items }));
    }""", n)


def mock_vip(page, state: str = "trial"):
    """静态冒烟服务没有账号端：把 /api/entitlement 拦成体验中，VIP 游戏页才放行。"""
    labels = {"trial": "体验中", "member": "会员", "free": "免费"}
    payload = {"authenticated": True, "state": state, "state_label": labels.get(state, ""), "expires_at": None, "expires_text": ""}
    page.route("**/api/entitlement", lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(payload)))


def no_tier_ui(page):
    """4 个游戏页前台档位 / 试玩 / 解锁界面都已退场。"""
    return (
        page.locator("#tier-track").count() == 0
        and page.locator("#trial-badge").count() == 0
        and page.locator(".tier-picker").count() == 0
        and page.locator("#difficulty-unlock").count() == 0
    )


# ---------------- 1. 首次进入引导 + 定级小测 ----------------
def smoke_placement(browser, base, shots, rep):
    errs = []
    ctx, page = new_page(browser, errs)
    page.goto(base + "/index.html")
    page.evaluate("localStorage.clear()")
    page.reload()
    page.wait_for_timeout(300)
    rep.check(page.locator("#placement-prompt").is_visible(), "首次进入路线首页出现定级小测引导")
    rep.check(not page.locator("#placement-hint").is_visible(), "未定级时不显示定级建议")
    page.screenshot(path=os.path.join(shots, "placement-prompt.png"))
    page.locator("#placement-skip").click()
    page.wait_for_timeout(200)
    rep.check(not page.locator("#placement-prompt").is_visible(), "点「先跳过」收起引导")
    page.reload()
    page.wait_for_timeout(250)
    rep.check(not page.locator("#placement-prompt").is_visible(), "跳过后再进首页不再弹")

    # 定级小测：选择 S2 起点（stub 计分），校验结果页与路线首页提示
    page.goto(base + "/placement.html")
    page.wait_for_timeout(300)
    rep.check("岁" not in page.locator("header").inner_text(), "定级页不再提年龄")
    page.evaluate("Placement.score = () => ({ correct: 5, total: 8, tier: 'S2' })")
    page.locator("#start-btn").click()
    page.wait_for_selector("#options .option", state="visible", timeout=8000)
    for _ in range(8):
        page.locator("#options .option:not([disabled])").first.click()
        page.wait_for_timeout(1100)
    page.wait_for_selector("#result", state="visible", timeout=6000)
    result_text = page.locator("#result").inner_text()
    rep.check("从 站 2 · 把词用起来 开始" in result_text, "定级结果推荐起点站（站 2 · 把词用起来）")
    rep.check("起点难度：基础" in result_text, "定级结果给出起点难度（基础）")
    rep.check("岁" not in result_text and "S1" not in result_text and "S2" not in result_text, "结果页不提年龄 / S1-S3")
    saved = json.loads(page.evaluate("localStorage.getItem('freegame-placement-Luna')") or "{}")
    rep.check(saved.get("tier") == "S2" and saved.get("stationId") == "use-words", "定级结果写入本机档案（S2 / use-words）")
    page.screenshot(path=os.path.join(shots, "placement-result.png"))

    page.locator("#go-btn").click()
    page.wait_for_selector("#route-stations .station", timeout=5000)
    rep.check("index.html" in page.url, "结果页回到路线首页")
    rep.check(not page.locator("#placement-prompt").is_visible(), "定级后不再弹首次引导")
    hint = page.locator("#placement-hint").inner_text()
    rep.check("站 2 · 把词用起来" in hint and "起点难度：基础" in hint, "路线首页显示定级建议")
    rep.check(page.evaluate("Difficulty.current()") == "S2", "起点难度生效（有效档 S2）")
    page.screenshot(path=os.path.join(shots, "route-placement-hint.png"))
    ctx.close()
    rep.check(not errs, f"定级流程无页面报错 {errs}")


# ---------------- 2. 4 个游戏：无档位条 + 掌握量自动配难度 ----------------
def check_balloon(browser, base, shots, rep, mastered, tier, mode, light):
    errs = []
    ctx, page = new_page(browser, errs)
    if tier == "S3":
        mock_vip(page, "trial")  # 进阶词库是 VIP：先给体验中权益，才验证 S3 预设
    page.goto(base + "/games/pop-balloon/index.html?input=touch")
    page.evaluate("localStorage.clear()")
    if mastered:
        seed_mastered(page, mastered)
    page.reload()
    page.wait_for_timeout(300)
    rep.check(no_tier_ui(page), f"戳气球（{tier}）无档位条 / 试玩 / 解锁")
    rep.check(page.locator("#tier-stats").count() == 0, f"戳气球（{tier}）无档位统计文案")
    page.evaluate(FAST_AUDIO)
    page.evaluate("CONFIG.starsToWin = 1")
    page.locator("#level-buttons .level-group-grid .level-btn").first.click()
    page.wait_for_function("typeof game !== 'undefined' && game && game.state === 'playing'", timeout=5000)
    info = page.evaluate("({ tier: game.tier, mode: game.preset.distractorMode, light: game.preset.hintLightFrames })")
    rep.check(info["tier"] == tier, f"戳气球掌握 {mastered} 词 → 自动档 {tier}")
    rep.check(info["mode"] == mode and info["light"] == light, f"戳气球 {tier} 预设生效（{mode} / {light}）")
    page.screenshot(path=os.path.join(shots, f"balloon-{tier.lower()}.png"))
    ctx.close()
    rep.check(not errs, f"戳气球 {tier} 无页面报错 {errs}")


def check_sentence(browser, base, shots, rep, mastered, tier, per, label, mode):
    errs = []
    ctx, page = new_page(browser, errs)
    mock_vip(page, "trial")
    page.goto(base + "/games/sentence-game/index.html")
    page.evaluate("localStorage.clear()")
    if mastered:
        seed_mastered(page, mastered)
    page.reload()
    page.wait_for_timeout(300)
    rep.check(no_tier_ui(page), f"句型拼图（{tier}）无档位条 / 试玩 / 解锁")
    desc = page.locator("#start-desc").inner_text()
    rep.check("S1" not in desc and "S2" not in desc and "S3" not in desc and "试玩" not in desc, "句型开始卡文案不提档位 / 试玩")
    page.evaluate(FAST_AUDIO)
    page.evaluate("CONFIG.nextSentenceDelayMs = 20")
    page.locator("#btn-start").click()
    page.wait_for_selector("#play-screen", state="visible")
    info = page.evaluate("({ mode: session.mode, per: session.optionsPerSlot, label: session.showWordLabel })")
    rep.check(info == {"mode": mode, "per": per, "label": label}, f"句型 {tier} 预设生效（{info}）")
    ctx.close()
    rep.check(not errs, f"句型 {tier} 无页面报错 {errs}")


def check_action(browser, base, shots, rep, mastered, tier, options):
    errs = []
    ctx, page = new_page(browser, errs)
    mock_vip(page, "trial")
    page.goto(base + "/games/action-stage/index.html")
    page.evaluate("localStorage.clear()")
    if mastered:
        seed_mastered(page, mastered)
    page.reload()
    page.wait_for_timeout(300)
    rep.check(no_tier_ui(page), f"动作舞台（{tier}）无档位条 / 试玩 / 解锁")
    desc = page.locator("#start-desc").inner_text()
    rep.check("S1" not in desc and "S2" not in desc and "S3" not in desc and "试玩" not in desc, "动作舞台开始卡文案不提档位 / 试玩")
    page.evaluate(FAST_AUDIO)
    page.locator("#btn-start").click()
    page.wait_for_selector("#play-screen", state="visible")
    info = page.evaluate("({ per: session.optionsPerQuestion, n: session.items[0].optionIds.length })")
    rep.check(info["per"] == options and info["n"] == options, f"动作舞台 {tier} 选项卡数 {options}")
    ctx.close()
    rep.check(not errs, f"动作舞台 {tier} 无页面报错 {errs}")


def check_market(browser, base, shots, rep, mastered, tier, max_qty):
    errs = []
    ctx, page = new_page(browser, errs)
    page.goto(base + "/games/market-game/index.html")
    page.evaluate("localStorage.clear()")
    if mastered:
        seed_mastered(page, mastered)
    page.reload()
    page.wait_for_timeout(300)
    rep.check(no_tier_ui(page), f"迷你超市（{tier}）无档位条 / 试玩 / 解锁")
    desc = page.locator("#tier-desc").inner_text()
    rep.check("S1" not in desc and "S2" not in desc and "S3" not in desc and "试玩" not in desc, "超市开始卡文案不提档位 / 试玩")
    page.evaluate(FAST_AUDIO)
    preset = page.evaluate("({ max: currentPreset.qtyRange.max, tiers: currentPreset.itemTiers })")
    rep.check(preset["max"] == max_qty, f"迷你超市 {tier} 预设生效（数量上限 {max_qty}）")
    page.locator("#btn-start").click()
    page.wait_for_timeout(200)
    ctx.close()
    rep.check(not errs, f"迷你超市 {tier} 无页面报错 {errs}")


def smoke_games(browser, base, shots, rep):
    check_balloon(browser, base, shots, rep, 0, "S1", "same", 120)
    check_balloon(browser, base, shots, rep, 12, "S2", "same", 240)
    check_balloon(browser, base, shots, rep, 40, "S3", "similar", 360)
    check_sentence(browser, base, shots, rep, 0, "S1", 2, True, 1)
    check_sentence(browser, base, shots, rep, 40, "S3", 4, False, 2)
    check_action(browser, base, shots, rep, 0, "S1", 2)
    check_action(browser, base, shots, rep, 40, "S3", 3)
    check_market(browser, base, shots, rep, 0, "S1", 2)
    check_market(browser, base, shots, rep, 40, "S3", 5)

    # 听单：无档位选择器，徽标只显示难度名（不带 S1 / 年龄）
    errs = []
    ctx, page = new_page(browser, errs)
    page.goto(base + "/listen.html")
    page.evaluate("localStorage.clear()")
    page.reload()
    page.wait_for_timeout(400)
    rep.check(page.locator("#tier-picker").count() == 0 and page.locator(".tier-picker").count() == 0, "听单无档位选择器")
    badge = page.locator("#tier-badge").inner_text()
    rep.check(badge == "启蒙", f"听单徽标只显示难度名（{badge}）")
    rep.check("岁" not in page.locator("main").inner_text(), "听单不提年龄")
    page.screenshot(path=os.path.join(shots, "listen.png"))
    ctx.close()
    rep.check(not errs, f"听单无页面报错 {errs}")


# ---------------- 3. 监护人「简单一点 / 难一点」覆盖 ----------------
def smoke_adjust(browser, base, shots, rep):
    errs = []
    ctx, page = new_page(browser, errs)
    page.goto(base + "/games/pop-balloon/index.html?input=touch")
    page.evaluate("localStorage.clear()")
    seed_mastered(page, 12)
    page.reload()
    page.wait_for_timeout(300)
    rep.check(page.evaluate("Difficulty.current()") == "S2", "自动档 S2（掌握 12 词）")
    r = page.evaluate("Difficulty.adjust('easier')")
    rep.check(r["tier"] == "S1" and r["changed"] is True, "简单一点 → S1")
    rep.check(page.evaluate("localStorage.getItem('freegame-tier-Luna')") == "S1", "微调写入本机覆盖")
    page.reload()
    page.wait_for_timeout(300)
    rep.check(page.evaluate("Difficulty.current()") == "S1", "刷新后覆盖仍生效")
    page.evaluate(FAST_AUDIO)
    page.evaluate("CONFIG.starsToWin = 1")
    page.locator("#level-buttons .level-group-grid .level-btn").first.click()
    page.wait_for_function("typeof game !== 'undefined' && game && game.state === 'playing'", timeout=5000)
    rep.check(page.evaluate("game.tier") == "S1", "覆盖后游戏按 S1 预设开局")
    page.evaluate("Difficulty.adjust('harder')")
    page.evaluate("Difficulty.adjust('harder')")
    rep.check(page.evaluate("Difficulty.current()") == "S3", "难一点 ×2 → S3")
    r2 = page.evaluate("Difficulty.adjust('harder')")
    rep.check(r2["tier"] == "S3" and r2["changed"] is False, "已在最上面不再升")
    ctx.close()
    rep.check(not errs, f"难度微调流程无页面报错 {errs}")


# ---------------- 4. staging 路径隔离 ----------------
def smoke_staging(browser, staging_base, rep):
    errs = []
    ctx, page = new_page(browser, errs)
    page.goto(staging_base + "/index.html")
    page.evaluate("localStorage.clear()")
    page.reload()
    page.wait_for_timeout(300)
    page.locator("#placement-skip").click()
    page.wait_for_timeout(200)
    keys = page.evaluate("Object.keys(localStorage)")
    rep.check("stag:freegame-placement-skipped-Luna" in keys, "staging 首次引导跳过写 stag: 前缀")
    bad = [k for k in keys if (k.startswith("freegame-") or k.startswith("balloon-current")) and not k.startswith("stag:")]
    rep.check(bad == [], f"staging 不污染正式键 {bad}")
    page.goto(staging_base + "/games/pop-balloon/index.html?input=touch")
    page.wait_for_timeout(300)
    page.evaluate("localStorage.clear(); localStorage.setItem('balloon-learning-data-Luna', JSON.stringify({ fruits: Object.fromEntries(Array.from({length: 12}, (_, i) => ['w' + i, { correct: 5, wrong: 0, streak: 3 }])) }))")
    page.evaluate("Difficulty.resolve()")
    rep.check(page.evaluate("Difficulty.current()") == "S2", "staging 掌握 12 词自动档 S2")
    ctx.close()
    rep.check(not errs, f"staging 流程无页面报错 {errs}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shots", default="/tmp/difficulty-smoke", help="截图输出目录")
    args = ap.parse_args()
    os.makedirs(args.shots, exist_ok=True)
    tmp, httpd, base = make_slots()
    rep = Report()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, channel="chrome")
            smoke_placement(browser, base + "/freegame", args.shots, rep)
            smoke_games(browser, base + "/freegame", args.shots, rep)
            smoke_adjust(browser, base + "/freegame", args.shots, rep)
            smoke_staging(browser, base + "/freegame-dev", rep)
            browser.close()
    finally:
        httpd.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)

    if rep.failed:
        print(f"\n冒烟失败 {len(rep.failed)} 项：\n- " + "\n- ".join(rep.failed))
        sys.exit(1)
    print(f"\n难度 / 定级 UI 冒烟通过，截图在 {args.shots}")


if __name__ == "__main__":
    main()
