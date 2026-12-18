#!/usr/bin/env python3
"""断点续练自测：连续对话练 2 轮退出→刷新重进→从第 3 轮接着聊（带前 2 轮上下文）→聊完 10 轮看总复盘；
单句问答包练 1 题后显示「继续练（还剩 5 题）」并从第 2 题开始。需要 SILICONFLOW_API_KEY 环境变量。"""
import json, os, pathlib, subprocess, sys, time
from playwright.sync_api import sync_playwright

BASE = pathlib.Path(__file__).resolve().parent.parent
SHOTS = BASE / "_screens"
SHOTS.mkdir(exist_ok=True)
PORT = 8799
URL = "http://127.0.0.1:%d/index.html" % PORT
KEY = os.environ.get("SILICONFLOW_API_KEY", "").strip()
WAV = str((BASE / "tests" / "fixtures" / "answer_cus01.wav").resolve())

def check(cond, msg):
    print(("  ok  " if cond else "  FAIL") + "  " + msg)
    if not cond:
        check.fails += 1
check.fails = 0

def wait_phase(page, phase, timeout=60000, need_result=False):
    t0 = time.time()
    while time.time() - t0 < timeout / 1000:
        st = page.evaluate("(()=>{const q=__te.qa;return q?{phase:q.phase,hasResult:!!q.result,err:q.error||''}:null})()")
        if st and st["phase"] == phase and (not need_result or st["hasResult"]):
            return st
        page.wait_for_timeout(150)
    st = page.evaluate("(()=>{const q=__te.qa;return q?{phase:q.phase,hasResult:!!q.result,err:q.error||''}:null})()")
    raise RuntimeError("wait_phase %s timeout; state=%s" % (phase, st))

def record_once(page, secs=1.0):
    page.click('[data-act="qa-record"]')
    for _ in range(40):
        if page.evaluate("!!(__te.rec && __te.rec.active)"): break
        page.wait_for_timeout(150)
    page.wait_for_timeout(int(secs * 1000))
    page.click('[data-act="qa-stop-record"]')

def no_overflow(page, label):
    w = page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
    check(w[0] <= w[1], "no horizontal overflow: %s (%s <= %s)" % (label, w[0], w[1]))

if not KEY:
    print("缺少 SILICONFLOW_API_KEY 环境变量"); sys.exit(1)

srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
                       cwd=str(BASE), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(args=[
            "--autoplay-policy=no-user-gesture-required",
            "--use-fake-ui-for-media-stream",
            "--use-fake-device-for-media-stream",
            "--use-file-for-fake-audio-capture=" + WAV,
        ])
        ctx = browser.new_context(**p.devices["iPhone 13"])
        ctx.add_init_script("try{ if(location.origin.indexOf('127.0.0.1')>=0) localStorage.setItem('travel-english-sf-key', %s); }catch(e){}" % json.dumps(KEY))
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append("pageerror:" + str(e)))
        page.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)
        page.goto(URL); page.wait_for_timeout(500)

        # ---------- A. 连续对话：练 2 轮后退出 ----------
        page.click(".qa-banner"); page.wait_for_timeout(200)
        page.click('[data-act="dlg-open-pack"][data-id="d-hotel"]'); page.wait_for_timeout(200)
        check("开始对话（共 10 轮）" in page.locator('[data-act="dlg-start"]').inner_text(), "fresh hotel detail: 开始对话")
        check(page.locator('[data-act="dlg-restart"]').count() == 0, "no restart button before any progress")
        page.click('[data-act="dlg-start"]'); page.wait_for_timeout(500)

        for i in range(2):
            record_once(page, 1.0)
            wait_phase(page, "feedback", 60000, need_result=True)
            page.wait_for_timeout(120)
            check(page.evaluate("__te.qa.i") == i, "finished hotel turn %d" % (i + 1))
            page.click('[data-act="qa-next"]'); page.wait_for_timeout(400)
        check(page.evaluate("__te.qa.i") == 2 and page.evaluate("__te.qa.phase") == "ask", "now at turn 3 ask")
        # 退出
        page.click(".s-exit"); page.wait_for_timeout(250)
        check(page.evaluate("__te.view.name") == "dlg_pack", "exit mid-dialogue returns to detail page")
        check("已完成 2 / 10 轮" in page.locator(".mini-prog").inner_text(), "detail shows 已完成 2 / 10 轮")
        btn = page.locator('[data-act="dlg-start"]').inner_text()
        check("继续对话（第 3 轮）" in btn, "primary button says 继续对话（第 3 轮）(got: %s)" % btn)
        check(page.locator('[data-act="dlg-restart"]').count() == 1, "ghost 从头重新开始 shown")
        no_overflow(page, "hotel detail with resume")
        page.screenshot(path=str(SHOTS / "res_01_pack_resume.png"), full_page=True)
        st1 = page.evaluate("__te.state.dlg['dh-01']")
        check(bool(st1 and st1.get("transcript") and st1.get("result") and st1["result"].get("natural")), "turn 1 transcript+result persisted in state.dlg")
        tr1 = st1["transcript"]

        # ---------- 重新打开（刷新页面）---------- 
        page.reload(); page.wait_for_timeout(500)
        page.click(".qa-banner"); page.wait_for_timeout(200)
        row = page.locator('[data-act="dlg-open-pack"][data-id="d-hotel"]').inner_text()
        check("已完成 2 / 10 轮" in row, "after reload, list row still shows 2 / 10 轮")
        page.click('[data-act="dlg-open-pack"][data-id="d-hotel"]'); page.wait_for_timeout(200)
        check("继续对话（第 3 轮）" in page.locator('[data-act="dlg-start"]').inner_text(), "after reload, detail still offers 继续对话（第 3 轮）")

        # 先试「从头重新开始」：从第 1 轮开始但不影响已存进度
        page.click('[data-act="dlg-restart"]'); page.wait_for_timeout(400)
        check(page.evaluate("__te.qa.i") == 0 and page.evaluate("__te.qa.history.length") == 0, "从头重新开始 starts at turn 1 with empty history")
        check(page.locator(".s-phase").inner_text() == "连续对话 1 / 10", "restart header 1 / 10")
        page.click(".s-exit"); page.wait_for_timeout(250)
        check("已完成 2 / 10 轮" in page.locator(".mini-prog").inner_text(), "restart without answering kept saved progress")
        check("继续对话（第 3 轮）" in page.locator('[data-act="dlg-start"]').inner_text(), "still 继续对话（第 3 轮）after restart-exit")

        # 点「继续对话」→ 从第 3 轮继续，带前 2 轮上下文
        page.click('[data-act="dlg-start"]'); page.wait_for_timeout(500)
        check(page.evaluate("__te.qa.i") == 2, "resume starts at index 2 (turn 3)")
        check(page.locator(".s-phase").inner_text() == "连续对话 3 / 10", "resume header 连续对话 3 / 10")
        check(page.locator(".qa-q-card .en").inner_text().strip().startswith("Thank you. You booked a double room"), "resume shows hotel turn 3 npc line")
        check(page.locator(".dlg-prev").count() == 1, "resume shows previous-round context box")
        check("前面聊了 2 轮" in page.locator(".dlg-prev summary").inner_text(), "history summary says 前面聊了 2 轮")
        page.click(".dlg-prev summary"); page.wait_for_timeout(150)
        check(page.locator(".dlg-h-item").count() == 2, "history opens with 2 exchanges")
        check(tr1 in page.locator(".dlg-h-item").first.inner_text(), "history first item shows stored transcript from turn 1")
        no_overflow(page, "resumed ask with history")
        page.screenshot(path=str(SHOTS / "res_02_resumed_ask.png"), full_page=True)

        # 接着聊完第 3～10 轮
        for i in range(2, 10):
            st = page.evaluate("(()=>{const q=__te.qa;return q?{i:q.i,phase:q.phase}:null})()")
            assert st["phase"] == "ask" and st["i"] == i, st
            record_once(page, 1.0)
            wait_phase(page, "feedback", 60000, need_result=True)
            page.wait_for_timeout(120)
            if i == 2:
                page.screenshot(path=str(SHOTS / "res_03_resumed_feedback.png"), full_page=True)
                check(page.evaluate("__te.qa.history.length") == 2, "during resumed turn, history length stays 2 before next")
            tid = page.evaluate("__te.qa.qids[__te.qa.i]")
            st_d = page.evaluate("__te.state.dlg['%s']" % tid)
            check(bool(st_d and st_d.get("done") and st_d.get("transcript")), "turn %s saved with transcript" % tid)
            b = page.locator('[data-act="qa-next"]').inner_text().strip()
            if i == 9:
                check(b.startswith("完成对话"), "last turn button says 完成对话")
            else:
                check(b == "下一轮 →", "next button says 下一轮 →")
            page.click('[data-act="qa-next"]'); page.wait_for_timeout(420)

        check(page.evaluate("__te.view.name") == "qa_done", "resumed dialogue reaches recap")
        check(page.locator(".recap-item").count() == 10, "recap lists all 10 turns (including pre-exit 2)")
        tiles = page.locator(".done-tiles").inner_text()
        check("10 / 10" in tiles, "recap tile shows 10 / 10 (got: %s)" % tiles.replace("\n", " "))
        recap_first = page.locator(".recap-item").first.inner_text()
        check(tr1 in recap_first, "recap first item contains turn 1 transcript from before exit")
        check("对方" in recap_first and "更自然" in recap_first, "recap first item shows 对方/更自然")
        no_overflow(page, "resumed recap")
        page.screenshot(path=str(SHOTS / "res_04_recap.png"), full_page=True)
        page.click('[data-act="qa-done-home"]'); page.wait_for_timeout(250)
        check("长对话 1 / 3" in page.locator(".qa-banner").inner_text(), "home banner shows 长对话 1 / 3")

        # ---------- B. 单句问答包：练 1 题后接着练 ----------
        page.click(".qa-banner"); page.wait_for_timeout(200)
        page.click('[data-act="qa-open-pack"][data-id="p-customs"]'); page.wait_for_timeout(200)
        page.click('[data-act="qa-open-q"][data-id="cus-01"]'); page.wait_for_timeout(400)
        record_once(page, 1.0)
        wait_phase(page, "feedback", 60000, need_result=True)
        page.wait_for_timeout(120)
        page.click('[data-act="qa-next"]'); page.wait_for_timeout(300)
        page.click('[data-act="qa-done-home"]'); page.wait_for_timeout(200)
        page.click(".qa-banner"); page.wait_for_timeout(200)
        page.click('[data-act="qa-open-pack"][data-id="p-customs"]'); page.wait_for_timeout(200)
        check("已练 1 / 6 题" in page.locator(".mini-prog").inner_text(), "single pack progress 1 / 6")
        btn = page.locator('[data-act="qa-start-pack"]').inner_text()
        check("继续练（还剩 5 题）" in btn, "single pack button 继续练（还剩 5 题）(got: %s)" % btn)
        check(page.locator('[data-act="qa-restart-pack"]').count() == 1, "single pack ghost 从头开始练 shown")
        no_overflow(page, "single pack with resume")
        page.screenshot(path=str(SHOTS / "res_05_single_pack_resume.png"), full_page=True)
        page.click('[data-act="qa-start-pack"]'); page.wait_for_timeout(500)
        check(page.evaluate("__te.qa.i") == 1, "single pack resumes at first undone question (index 1)")
        check(page.locator(".s-phase").inner_text() == "开口练 2 / 6", "single pack header 开口练 2 / 6")
        page.click(".s-exit"); page.wait_for_timeout(200)
        check(page.evaluate("__te.view.name") == "qa_pack", "exit returns to single pack detail")
        page.click('[data-act="qa-restart-pack"]'); page.wait_for_timeout(400)
        check(page.evaluate("__te.qa.i") == 0, "从头开始练 starts at index 0")
        page.click(".s-exit"); page.wait_for_timeout(200)

        real_errors = [e for e in errors if "favicon" not in e.lower()]
        check(len(real_errors) == 0, "no JS errors (got: %s)" % real_errors[:4])
        browser.close()
finally:
    srv.terminate()

print("\nFAILS:", check.fails)
sys.exit(1 if check.fails else 0)
