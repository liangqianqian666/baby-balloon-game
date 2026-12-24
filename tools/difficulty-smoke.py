#!/usr/bin/env python3
"""三档全量 UI 冒烟：本地起静态服务 + 无头系统 Chrome（390×844）走通 S1/S2/S3 全流程并截图。

覆盖：路线首页（4 站/大按钮/自由挑选/看成果）→ 付费门（试玩 1 局 → 解锁卡 → 开通）→ 三档 × 三游戏各一局并点亮 →
      S3 错题回流/隐藏英文/档位旋钮 → staging 路径 `stag:` 隔离。

依赖：python3 + playwright（系统 Chrome，headless）。用法：
    python3 tools/difficulty-smoke.py [--shots /tmp/difficulty-smoke]
"""
import argparse
import functools
import http.server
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


def hold_target(page, ctx):
    pos = page.evaluate(
        "(() => { const b = game.balloons.find(b => b.item.id === game.targetItem.id && !b.popping); return { x: b.x, y: b.y }; })()"
    )
    cdp = ctx.new_cdp_session(page)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": pos["x"], "y": pos["y"], "id": 1}]})
    page.wait_for_timeout(420)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})


def stop_state(page, tier):
    return page.evaluate(
        """(t) => {
          const el = document.querySelector('#tier-track .stop[data-tier="' + t + '"]');
          return el ? { cls: el.className, text: el.textContent } : null;
        }""",
        tier,
    )


# ---------------- 1. 路线首页：路线图 / 大按钮 / 自由挑选游戏 / 看成果 ----------------
def smoke_lobby(browser, base, shots, rep):
    errs = []
    ctx, page = new_page(browser, errs)
    page.goto(base + "/index.html")
    page.wait_for_timeout(300)
    rep.check(page.locator("#tier-widget").count() == 0 and page.locator(".tier-chip").count() == 0, "首页不再有档位胶囊")
    rep.check(page.locator(".card[data-game]").count() == 0 and page.locator("#today-quests").count() == 0 and page.locator("#rec-card-slot").count() == 0, "旧 8 卡 / 推荐卡 / 小任务条已撤")
    rep.check(page.locator(".ccmama-promo").count() == 0, "推广位不再放首页")
    rep.check(page.locator("#route-stations .station").count() == 4, "路线图 4 站齐全")
    rep.check(page.locator("#route-stations .station.current").get_attribute("data-station") == "listen-words", "新用户当前站高亮站 1")
    rep.check("已掌握 0 / 30 词" in page.locator('[data-station="listen-words"] .station-progress').inner_text(), "当前站显示进度文案")
    rep.check(page.locator("#mascot-buddy .mascot-emblem").is_visible(), "吉祥物站在当前站")
    href0 = page.locator("#today-step-btn").get_attribute("href") or ""
    rep.check("pop-balloon" in href0 or href0.endswith("listen.html"), "大按钮「开始今天这一步」直达当前站 1 的游戏")
    rep.check("今天的小任务" in (page.locator("#today-step-daily").text_content() or ""), "今日小任务并入大按钮说明")
    rep.check(page.locator(".quick-link").count() == 3, "3 个小入口齐全")
    page.screenshot(path=os.path.join(shots, "route-home.png"))

    # 站 1 过站（30 词）→ 站 1 标完成、站 2 亮起、大按钮改动作舞台
    page.evaluate("""() => {
      const items = {};
      for (let i = 0; i < 30; i++) items['w' + i] = { correct: 5, wrong: 0, streak: 3, lastSeen: 1 };
      localStorage.setItem('balloon-learning-data-Luna', JSON.stringify({ fruits: items }));
    }""")
    page.reload()
    page.wait_for_timeout(250)
    rep.check("done" in page.locator('[data-station="listen-words"]').get_attribute("class"), "站 1 过站标已完成")
    rep.check(page.locator("#route-stations .station.current").get_attribute("data-station") == "use-words", "站 2 亮起为当前站")
    href1 = page.locator("#today-step-btn").get_attribute("href") or ""
    rep.check("action-stage" in href1 or "sentence-game" in href1, "站 2 大按钮直达站 2 的游戏（口令 / 句子）")
    page.screenshot(path=os.path.join(shots, "route-home-st2.png"))

    # 自由挑选游戏页：按 4 站分组 + 8 个游戏 + 定级小测 + 一键回路线
    page.locator("#quick-freeplay").click()
    page.wait_for_selector("#games-root .station-group")
    rep.check(page.locator("#games-root .station-group").count() == 4, "自由挑选游戏页按 4 站分组")
    rep.check(page.locator("#games-root [data-game]").count() == 8, "全部 8 个游戏都在")
    rep.check(page.locator('a[href="placement.html"]').count() >= 1, "定级小测入口在自由挑选游戏页")
    page.screenshot(path=os.path.join(shots, "games.png"))
    page.locator('a[href="index.html"]').first.click()
    page.wait_for_selector("#route-stations .station")
    rep.check("index.html" in page.url, "一键回路线页")

    # 看成果页：推广位 + 可打印入口都收在这里
    page.goto(base + "/report.html")
    page.wait_for_selector(".ccmama-promo")
    rep.check(page.locator(".ccmama-promo").count() == 1, "看成果页有推广位")
    rep.check(page.locator('a[href="printables.html"]').count() >= 1, "可打印入口在看成果页")
    page.screenshot(path=os.path.join(shots, "report.png"))
    ctx.close()
    rep.check(not errs, f"路线首页流程无页面报错 {errs}")


# ---------------- 2. 付费门 + 三档 × 三游戏轮转 ----------------
def get_s3_balloon_trial(page, ctx, base, shots, rep):
    page.goto(base + "/games/pop-balloon/index.html?input=touch")
    page.wait_for_timeout(300)
    page.evaluate("CONFIG.starsToWin = 1; localStorage.setItem('starsToWin', '1')")
    page.evaluate(FAST_AUDIO)
    page.evaluate("CONFIG.correctProgressDelayMs = 80; CONFIG.levelCompleteDelayMs = 80;")
    rep.check("高阶" in stop_state(page, "S3")["text"], "戳气球 S3 站标「高阶 · 可试玩」")
    page.locator("#level-buttons .level-group-grid .level-btn", has_text="Sports").first.click()
    page.wait_for_function("typeof game !== 'undefined' && game && game.state === 'playing'", timeout=5000)
    page.wait_for_timeout(1200)  # 等气球淡入完成 + 免疫帧结束
    rep.check(page.locator("#trial-badge").is_visible() and "完成这一局（试玩结束）" in page.locator("#trial-badge").text_content(), "戳气球试玩局显示「试玩局 · 完成这一局（试玩结束）」标识")
    page.screenshot(path=os.path.join(shots, "balloon-trial.png"))
    hold_target(page, ctx)
    page.wait_for_selector("#difficulty-unlock", state="visible", timeout=8000)
    rep.check(page.locator("#difficulty-unlock .unlock-tag").text_content() == "S3 · 高阶内容", "戳气球试玩完弹解锁卡")
    rep.check(page.evaluate("Difficulty.journey().S3.balloon") is False, "试玩不点亮闯关")
    rep.check(page.evaluate("Difficulty.access('balloon', 'S3')") == "locked", "试玩用完 → S3 locked")
    if not os.path.exists(os.path.join(shots, "unlock-card.png")):
        page.screenshot(path=os.path.join(shots, "unlock-card.png"))
    page.locator("#unlock-free").click()
    page.wait_for_timeout(200)
    rep.check(page.locator("#difficulty-unlock").count() == 0, "「先玩免费的 S1 / S2」关闭解锁卡")
    rep.check(page.evaluate("Difficulty.current()") == "S1", "点免费档回到 S1")


def sentence_trial(page, base, shots, rep):
    page.goto(base + "/games/sentence-game/index.html")
    page.wait_for_timeout(300)
    page.evaluate("Difficulty.set('S3')")
    page.wait_for_timeout(200)
    page.evaluate(FAST_AUDIO)
    page.evaluate("CONFIG.nextSentenceDelayMs = 20")
    rep.check(page.locator("#btn-start").text_content().strip() == "试玩这一档 →", "句型 S3 开始按钮为「试玩这一档 →」")
    page.locator("#btn-start").click()
    page.wait_for_selector("#play-screen", state="visible")
    rep.check(page.locator("#trial-badge").is_visible() and "完成这一局（试玩结束）" in page.locator("#trial-badge").text_content(), "句型试玩局显示「试玩局 · 完成这一局（试玩结束）」标识")
    for _ in range(150):
        if page.locator("#difficulty-unlock").count():
            break
        tile = page.locator("#options .tile").first
        if tile.count():
            tile.click()
            page.wait_for_timeout(70)
        else:
            page.wait_for_timeout(70)
    rep.check(page.locator("#difficulty-unlock").is_visible(), "句型试玩完成弹解锁卡")
    rep.check(page.evaluate("Difficulty.journey().S3.sentence") is False, "句型试玩不点亮闯关")
    rep.check(page.evaluate("Difficulty.access('sentence', 'S3')") == "locked", "句型试玩用完 → locked")
    page.locator("#unlock-free").click()
    page.wait_for_timeout(200)


def market_trial(page, base, shots, rep):
    page.goto(base + "/games/market-game/index.html")
    page.wait_for_timeout(300)
    page.evaluate("Difficulty.set('S3')")
    page.wait_for_timeout(200)
    page.evaluate(FAST_AUDIO)
    page.evaluate("CONFIG.orderAdvanceDelayMs = 10")
    rep.check(page.locator("#btn-start").text_content().strip() == "试玩这一档 →", "超市 S3 开始按钮为「试玩这一档 →」")
    page.locator("#btn-start").click()
    page.wait_for_timeout(120)
    rep.check(page.locator("#trial-badge").is_visible() and "完成这一局（试玩结束）" in page.locator("#trial-badge").text_content(), "超市试玩局显示「试玩局 · 完成这一局（试玩结束）」标识")
    page.evaluate("""async () => {
      game.backToStart(); game._introDelayMs = 5; game.startSession();
      for (let i = 0; i < 12 && game.state !== 'complete'; i++) {
        await new Promise(r => setTimeout(r, 30));
        if (game.state === 'picking' && game.order) {
          const line = game.order.lines[0];
          for (let k = 0; k < line.qty; k++) game.tapItem(line.itemId);
          game.tapCheckout();
        }
      }
      await new Promise(r => setTimeout(r, 60));
    }""")
    page.wait_for_selector("#difficulty-unlock", state="visible", timeout=4000)
    rep.check(page.evaluate("Difficulty.journey().S3.market") is False, "超市试玩不点亮闯关")
    rep.check(page.evaluate("Difficulty.access('market', 'S3')") == "locked", "超市试玩用完 → locked")
    page.locator("#unlock-free").click()
    page.wait_for_timeout(200)


def play_balloon_round(page, ctx, base, shots, tier, topic, stars, expect_reflow, rep):
    page.goto(base + "/games/pop-balloon/index.html?input=touch")
    page.wait_for_timeout(300)
    page.evaluate(f"CONFIG.starsToWin = {stars}; localStorage.setItem('starsToWin', '{stars}')")
    page.locator(f'#tier-track .stop[data-tier="{tier}"]').click()
    page.wait_for_timeout(200)
    stats = page.locator("#tier-stats").text_content()
    counts = {"S1": "23 个专题 · 166 个词", "S2": "28 个专题 · 147 个词", "S3": "25 个专题 · 177 个词"}
    rep.check(counts[tier] in stats, f"戳气球 {tier} 统计：{counts[tier]}")
    rep.check(page.locator("#level-buttons .level-group-grid .level-btn").count() == int(counts[tier].split(" ")[0]), f"戳气球 {tier} 专题卡数量与统计一致")
    page.screenshot(path=os.path.join(shots, f"balloon-home-{tier.lower()}.png"))
    page.locator("#level-buttons .level-group-grid .level-btn", has_text=topic).first.click()
    page.wait_for_function("typeof game !== 'undefined' && game && game.state === 'playing'", timeout=5000)
    page.wait_for_timeout(1200)  # 等气球淡入完成 + 免疫帧结束
    page.evaluate(FAST_AUDIO)
    page.evaluate("CONFIG.correctProgressDelayMs = 80; CONFIG.levelCompleteDelayMs = 80;")
    rep.check(page.locator("#trial-badge").is_hidden(), f"戳气球 {tier} 非试玩局不显示「试玩局」标识")
    info = page.evaluate("""() => {
      const t = game.targetItem;
      const others = game.balloons.filter(b => b.item.id !== t.id).map(b => b.item.tags);
      const same = others.filter(tags => tags.some(x => t.tags.includes(x))).length;
      return { mode: game.preset.distractorMode, tier: game.tier, dwell: game.balloons[0].dwellThreshold, light: game.preset.hintLightFrames, same };
    }""")
    modes = {"S1": "cross", "S2": "same", "S3": "similar"}
    rep.check(info["mode"] == modes[tier] and info["tier"] == tier, f"戳气球 {tier} 干扰项策略 {modes[tier]}")
    if tier == "S1":
        rep.check(info["same"] == 0, "S1 干扰项跨类（不同标签）")
        rep.check(info["dwell"] == 8 and info["light"] == 120, "S1 停留 8 帧 / 轻提示 120 帧")
    if tier == "S2":
        rep.check(info["same"] == 3, "S2 干扰项同类（同标签）")
        rep.check(info["dwell"] == 12 and info["light"] == 240, "S2 停留 12 帧 / 轻提示 240 帧")
    if tier == "S3":
        rep.check(info["dwell"] == 16 and info["light"] == 360, "S3 停留 16 帧 / 轻提示 360 帧")
        page.screenshot(path=os.path.join(shots, "balloon-play-s3.png"))
    wrong_id = None
    if expect_reflow:
        wrong_id = page.evaluate("""() => {
          const wrong = game.balloons.find(b => b.item.id !== game.targetItem.id && !b.popping);
          game._speaking = false;
          game.onWrong(wrong);
          window.__wrongId = wrong.item.id;
          return wrong.item.id;
        }""")
    hold_target(page, ctx)
    page.wait_for_function(f"game.score === 1 && (game.state === 'playing' || game.state === 'complete')", timeout=5000)
    if expect_reflow and wrong_id:
        page.wait_for_function("game.state === 'playing'", timeout=3000)
        rep.check(wrong_id in (page.evaluate("game.reflowQueue") or []), f"S3 答错词条 {wrong_id} 留在回流队列中")
        popped = page.evaluate("""() => {
          const b = game.balloons.find(b => b.item.id === window.__wrongId && !b.popping);
          if (b) b.popping = true; // 临时排除，模拟该词已不在场上
          const pick = game._pickBalloonItem();
          if (b) b.popping = false;
          return { id: pick.item && pick.item.id, reflow: pick.reflow, queue: game.reflowQueue.slice() };
        }""")
        rep.check(popped["id"] == wrong_id and popped["reflow"] is True and popped["queue"] == [], "S3 补气球时优先出队回流词")
        page.wait_for_timeout(1100)  # 新气球免疫帧结束
        hold_target(page, ctx)
        page.wait_for_function("game.score === 2", timeout=5000)
    page.wait_for_selector("#level-screen", state="visible", timeout=6000)
    page.wait_for_timeout(150)
    st = stop_state(page, tier)
    rep.check("done" in st["cls"] and "已点亮" in st["text"], f"戳气球 {tier} 完成一局点亮档位条")
    rep.check("点亮" in (page.locator("#home-flash").text_content() or ""), f"戳气球 {tier} 首页绿色提示条")
    if tier == "S3":
        page.screenshot(path=os.path.join(shots, "balloon-done-s3.png"))


def play_sentence_round(page, base, shots, tier, expect, rep):
    page.goto(base + "/games/sentence-game/index.html")
    page.wait_for_timeout(300)
    page.locator(f'#tier-track .stop[data-tier="{tier}"]').click()
    page.wait_for_timeout(200)
    rep.check(expect["desc"] in page.locator("#start-desc").text_content(), f"句型 {tier} 开始卡说明")
    page.screenshot(path=os.path.join(shots, f"sentence-home-{tier.lower()}.png"))
    page.evaluate(FAST_AUDIO)
    page.evaluate("CONFIG.nextSentenceDelayMs = 20")
    page.locator("#btn-start").click()
    page.wait_for_selector("#play-screen", state="visible")
    info = page.evaluate("({ mode: session.mode, per: session.optionsPerSlot, label: session.showWordLabel })")
    rep.check(info == {"mode": expect["mode"], "per": expect["per"], "label": expect["label"]}, f"句型 {tier} 会话预设 {info}")
    rep.check(page.locator("#options .tile").count() == expect["per"], f"句型 {tier} 候选词块 {expect['per']} 个")
    labels = page.locator("#options .tile .tile-label").count()
    rep.check(labels == (expect["per"] if expect["label"] else 0), f"句型 {tier} 词块英文{'显示' if expect['label'] else '隐藏'}")
    if tier == "S3":
        page.screenshot(path=os.path.join(shots, "sentence-play-s3.png"))
    for _ in range(200):
        if page.locator("#settle-screen").is_visible():
            break
        tile = page.locator("#options .tile").first
        if tile.count():
            tile.click()
            page.wait_for_timeout(70)
        else:
            page.wait_for_timeout(70)
    rep.check(page.locator("#settle-screen").is_visible(), f"句型 {tier} 一局 6 句完成进结算")
    rep.check("点亮" in (page.locator("#settle-flash").text_content() or ""), f"句型 {tier} 结算提示点亮")
    rep.check(page.evaluate(f"Difficulty.journey()['{tier}'].sentence") is True, f"句型 {tier} 闯关已点亮")
    page.locator("#btn-settle-home").click()
    page.wait_for_timeout(200)
    st = stop_state(page, tier)
    rep.check("done" in st["cls"] and "已点亮" in st["text"], f"句型 {tier} 回首页档位条打勾")


def play_market_round(page, base, shots, tier, expect, rep):
    page.goto(base + "/games/market-game/index.html")
    page.wait_for_timeout(300)
    page.locator(f'#tier-track .stop[data-tier="{tier}"]').click()
    page.wait_for_timeout(200)
    rep.check(expect["desc"] in page.locator("#tier-desc").text_content(), f"超市 {tier} 开始卡说明")
    rep.check(page.locator("#shelf .shelf-item").count() == expect["shelf"], f"超市 {tier} 货架 {expect['shelf']} 个商品")
    page.screenshot(path=os.path.join(shots, f"market-home-{tier.lower()}.png"))
    page.evaluate(FAST_AUDIO)
    page.evaluate("CONFIG.orderAdvanceDelayMs = 10")
    page.locator("#btn-start").click()
    page.wait_for_timeout(100)
    page.evaluate("game.backToStart(); game._introDelayMs = 5; game.startSession();")
    orders = page.evaluate("game.orders.map(o => ({ itemId: o.lines[0].itemId, qty: o.lines[0].qty, template: o.template }))")
    rep.check(all(1 <= o["qty"] <= expect["max"] for o in orders), f"超市 {tier} 数量 ≤ {expect['max']}")
    rep.check(all(o["template"] in expect["templates"] for o in orders), f"超市 {tier} 句型 ⊆ {expect['templates']}")
    allowed_items = expect["items"]
    rep.check(all(o["itemId"] in allowed_items for o in orders), f"超市 {tier} 商品 ⊆ 档位商品池")
    if tier == "S3":
        wrong_id = page.evaluate("""async () => {
          await new Promise(r => setTimeout(r, 40));
          const upcoming = [0, 1, 2].map(i => game.orders[i] && game.orders[i].lines[0].itemId);
          const shelf = Array.from(document.querySelectorAll('#shelf .shelf-item')).map(b => b.dataset.itemId);
          const wrongId = shelf.find(id => upcoming.indexOf(id) < 0);
          game.tapItem(wrongId);
          const line = game.order.lines[0];
          for (let k = 0; k < line.qty; k++) game.tapItem(line.itemId);
          game.tapCheckout();
          await new Promise(r => setTimeout(r, 60));
          return { wrongId, nextItem: game.order && game.order.lines[0].itemId };
        }""")
        rep.check(wrong_id["nextItem"] == wrong_id["wrongId"], f"S3 错题回流：点错 {wrong_id['wrongId']} 换进下一单")
    page.evaluate("""async () => {
      for (let i = 0; i < 16 && game.state !== 'complete'; i++) {
        await new Promise(r => setTimeout(r, 30));
        if (game.state === 'picking' && game.order) {
          const line = game.order.lines[0];
          for (let k = 0; k < line.qty; k++) game.tapItem(line.itemId);
          game.tapCheckout();
        }
      }
      await new Promise(r => setTimeout(r, 60));
    }""")
    page.wait_for_selector("#complete-screen", state="visible", timeout=4000)
    rep.check("点亮" in (page.locator("#complete-flash").text_content() or ""), f"超市 {tier} 结算提示点亮")
    rep.check(page.evaluate(f"Difficulty.journey()['{tier}'].market") is True, f"超市 {tier} 闯关已点亮")
    page.locator("#btn-back").click()
    page.wait_for_timeout(200)
    st = stop_state(page, tier)
    rep.check("done" in st["cls"] and "已点亮" in st["text"], f"超市 {tier} 回首页档位条打勾")


def smoke_gate_and_rounds(browser, base, shots, rep):
    errs = []
    ctx, page = new_page(browser, errs)

    # ?s=S3 只切档不绕过未开通门（游戏页内）；非法 ?s=S9 回退 S1
    page.goto(base + "/games/pop-balloon/index.html?input=touch")
    page.evaluate("localStorage.clear()")
    page.goto(base + "/games/pop-balloon/index.html?input=touch&s=S3")
    page.wait_for_timeout(300)
    rep.check(page.evaluate("Difficulty.current()") == "S3", "?s=S3 深链生效")
    rep.check(page.evaluate("Difficulty.access('balloon', 'S3')") == "trial", "?s=S3 不绕过未开通门（仍是试玩 1 局）")
    page.goto(base + "/games/pop-balloon/index.html?input=touch")
    page.evaluate("localStorage.clear()")
    page.goto(base + "/games/pop-balloon/index.html?input=touch&s=S9")
    page.wait_for_timeout(300)
    rep.check(page.evaluate("Difficulty.current()") == "S1", "?s=S9 非法回退 S1")
    page.goto(base + "/games/pop-balloon/index.html?input=touch&s=S3")
    page.wait_for_timeout(300)

    # 三游戏各试玩 1 局
    get_s3_balloon_trial(page, ctx, base, shots, rep)
    sentence_trial(page, base, shots, rep)
    market_trial(page, base, shots, rep)

    # 三游戏试玩均用完：句型首页开始按钮提示去解锁，点击直接进解锁卡；开通
    page.goto(base + "/games/sentence-game/index.html?s=S3")
    page.wait_for_timeout(300)
    rep.check(page.evaluate("Difficulty.current()") == "S3", "句型页沿用 S3 档")
    rep.check("试玩已用完" in (page.locator("#btn-start").text_content() or ""), "试玩已用：开始按钮提示去解锁")
    page.screenshot(path=os.path.join(shots, "lobby-locked.png"))
    url_before = page.url
    page.locator("#btn-start").click()
    page.wait_for_timeout(250)
    rep.check(page.url == url_before, "试玩已用点开始不跳转（留在原地）")
    rep.check(page.locator("#difficulty-unlock").is_visible(), "试玩已用点开始直接进解锁卡")
    rep.check("用完" in page.locator(".unlock-sub").text_content(), "从「试玩已用完」进入的解锁卡文案区分")
    cta = page.locator("#unlock-cta")
    rep.check(cta.text_content().strip() == "去 CCmama 英语教练开通", "解锁卡主按钮文案")
    rep.check(page.locator("#unlock-free").text_content().strip() == "先玩免费的 S1 / S2", "解锁卡次按钮文案")
    page.screenshot(path=os.path.join(shots, "unlock-card.png"))
    cta.click()
    page.wait_for_timeout(250)
    rep.check(page.evaluate("Difficulty.access('balloon', 'S3')") == "unlocked", "开通后 S3 unlocked")
    page.reload()
    page.wait_for_timeout(300)
    rep.check("开始玩" in (page.locator("#btn-start").text_content() or ""), "开通后句型开始按钮恢复「开始玩 →」")
    page.screenshot(path=os.path.join(shots, "lobby-unlocked.png"))

    # 三档 × 三游戏各一局并点亮
    sentence_expect = {
        "S1": {"mode": 1, "per": 2, "label": True, "desc": "填 1 个空 · 每槽 2 个候选词"},
        "S2": {"mode": 2, "per": 3, "label": True, "desc": "填 2 个空 · 每槽 3 个候选词"},
        "S3": {"mode": 2, "per": 4, "label": False, "desc": "填 2 个空 · 每槽 4 个候选词 · 听音选图（隐藏英文）"},
    }
    market_expect = {
        "S1": {"desc": "4 个常见商品，每单 1–2 个", "shelf": 4, "max": 2, "templates": ["want"], "items": ["apple", "banana", "cherry", "strawberry"]},
        "S2": {"desc": "全部 8 个商品，每单 1–3 个", "shelf": 8, "max": 3, "templates": ["want", "can"], "items": ["apple", "banana", "cherry", "strawberry", "tomato", "potato", "fish", "loaf"]},
        "S3": {"desc": "全部 8 个商品，每单 1–5 个，点错的商品下一单还会出现（已开通）", "shelf": 8, "max": 5, "templates": ["want", "can"], "items": ["apple", "banana", "cherry", "strawberry", "tomato", "potato", "fish", "loaf"]},
    }
    balloon_plan = {"S1": ("Fruits", 1, False), "S2": ("Fruits", 1, False), "S3": ("Sports", 2, True)}
    for game in ["balloon", "sentence", "market"]:
        for tier in ["S1", "S2", "S3"]:
            if game == "balloon":
                topic, stars, reflow = balloon_plan[tier]
                play_balloon_round(page, ctx, base, shots, tier, topic, stars, reflow, rep)
            elif game == "sentence":
                play_sentence_round(page, base, shots, tier, sentence_expect[tier], rep)
            else:
                play_market_round(page, base, shots, tier, market_expect[tier], rep)
    rep.check(page.evaluate("Difficulty.journey()['S3'].balloon && Difficulty.journey()['S3'].sentence && Difficulty.journey()['S3'].market") is True, "开通后三游戏 S3 全部点亮")
    page.goto(base + "/index.html")
    page.wait_for_timeout(250)
    rep.check(not errs, f"付费门 + 三档轮转无页面报错 {errs}")
    ctx.close()


# ---------------- 3. staging 路径隔离 ----------------
def smoke_staging(browser, staging_base, rep):
    errs = []
    ctx, page = new_page(browser, errs)
    page.goto(staging_base + "/index.html")
    page.evaluate("localStorage.clear()")
    page.goto(staging_base + "/games/pop-balloon/index.html?s=S2&input=touch")
    page.wait_for_timeout(300)
    keys = page.evaluate("Object.keys(localStorage)")
    rep.check("stag:freegame-tier-Luna" in keys and "freegame-tier-Luna" not in keys, "staging 游戏页档位写 stag: 前缀")
    rep.check(page.evaluate("localStorage.getItem('freegame-tier-Luna')") == "S2", "staging 档位值 S2（经 stag: 包装读回）")
    page.goto(staging_base + "/games/pop-balloon/index.html?input=touch")
    page.wait_for_timeout(300)
    rep.check(page.evaluate("Difficulty.current()") == "S2", "staging 游戏读到同一档位（S2）")
    page.evaluate("Difficulty.useTrial('balloon'); Difficulty.markDone('balloon'); Difficulty.unlock('S3')")
    keys = page.evaluate("Object.keys(localStorage)")
    bad = [k for k in keys if k.startswith("freegame-") or k.startswith("balloon-current") and not k.startswith("stag:")]
    rep.check("stag:freegame-journey-Luna" in keys and "stag:freegame-trial-Luna" in keys and "stag:freegame-entitlement" in keys, "staging 试玩/闯关/开通均 stag: 隔离")
    rep.check(bad == [], f"staging 不污染正式键 {bad}")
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
            smoke_lobby(browser, base + "/freegame", args.shots, rep)
            smoke_gate_and_rounds(browser, base + "/freegame", args.shots, rep)
            smoke_staging(browser, base + "/freegame-dev", rep)
            browser.close()
    finally:
        httpd.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)

    if rep.failed:
        print(f"\n冒烟失败 {len(rep.failed)} 项：\n- " + "\n- ".join(rep.failed))
        sys.exit(1)
    print(f"\n三档 UI 冒烟通过，截图在 {args.shots}")


if __name__ == "__main__":
    main()
