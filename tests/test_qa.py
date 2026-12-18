#!/usr/bin/env python3
"""开口练（情景问答）自测：无 Key 引导 → 设置 Key → 真实录音→听写→AI 批改→改文字→再读→完成。
Chromium 手机仿真 + 假麦克风（把 tests/fixtures/answer_cus01.wav 当作用户在说话）。需要环境变量 SILICONFLOW_API_KEY。"""
import os, pathlib, subprocess, sys, time
from playwright.sync_api import sync_playwright

BASE = pathlib.Path(__file__).resolve().parent.parent
SHOTS = BASE / "_screens"
SHOTS.mkdir(exist_ok=True)
PORT = 8794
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

def no_overflow(page, label):
    w = page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
    check(w[0] <= w[1], "no horizontal overflow: %s (%s <= %s)" % (label, w[0], w[1]))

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
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append("pageerror:" + str(e)))
        page.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)
        page.goto(URL)
        page.wait_for_timeout(500)

        # ---------- A. 无 Key 状态 ----------
        check(page.locator(".qa-banner").count() == 1, "home shows qa banner")
        check("单句 0 / 33" in page.locator(".qa-banner").inner_text(), "banner shows 单句 0 / 33")
        no_overflow(page, "home with banner")
        page.screenshot(path=str(SHOTS / "qa_01_home.png"), full_page=True)

        page.click(".qa-banner")
        page.wait_for_timeout(200)
        check(page.evaluate("__te.view.name") == "qa", "open qa list")
        check(page.locator(".qa-warn").count() >= 1, "qa list shows key warning when no key")
        no_overflow(page, "qa list")
        page.screenshot(path=str(SHOTS / "qa_02_list_nokey.png"), full_page=True)
        page.click('[data-act="qa-open-pack"][data-id="p-customs"]')
        page.wait_for_timeout(200)
        check(page.evaluate("__te.view.name") == "qa_pack", "open qa pack")
        check(page.locator(".li").count() == 6, "pack has 6 questions")
        page.screenshot(path=str(SHOTS / "qa_03_pack.png"), full_page=True)
        page.click('[data-act="qa-open-q"][data-id="cus-01"]')
        page.wait_for_timeout(300)
        check(page.evaluate("__te.view.name") == "qa_session", "open single question session")
        check(page.locator('[data-act="qa-record"]').count() == 0, "no record button without key")
        check(page.locator(".qa-q-card .en").inner_text().strip() == "What's the purpose of your visit?", "question text shown")
        page.click('[data-act="qa-toggle-hint"]')
        page.wait_for_timeout(150)
        check(page.locator(".hint-panel").count() == 1 and page.locator(".ref-ans").count() == 2, "hint panel with 2 reference answers")
        no_overflow(page, "qa ask with hint (no key)")
        page.screenshot(path=str(SHOTS / "qa_04_ask_hint_nokey.png"), full_page=True)
        page.click('[data-act="back"]')
        page.wait_for_timeout(150)
        check(page.evaluate("__te.view.name") == "qa_pack", "exit session returns to pack")
        page.click('[data-act="back"]'); page.wait_for_timeout(120)
        page.click('[data-act="back"]'); page.wait_for_timeout(120)
        check(page.evaluate("__te.view.name") == "home", "back to home")

        # ---------- B. 设置 Key ----------
        page.click('[data-act="settings"]')
        page.wait_for_timeout(200)
        check(page.locator("#sf-key-input").count() == 1, "settings has key input")
        if not KEY:
            print("SKIP E2E: 未设置 SILICONFLOW_API_KEY 环境变量")
            browser.close(); srv.terminate(); sys.exit(1)
        page.fill("#sf-key-input", KEY)
        page.click('[data-act="qa-key-save"]')
        page.wait_for_timeout(200)
        check(page.evaluate("localStorage.getItem('travel-english-sf-key')") == KEY, "key saved to localStorage")
        check("已保存" in page.locator("#qa-key-status").inner_text(), "key status shows saved")
        page.wait_for_timeout(150)
        page.click('[data-act="qa-key-test"]')
        ok = False
        for _ in range(60):
            txt = page.locator("#qa-key-status").inner_text()
            if "连接正常" in txt: ok = True; break
            if "失败" in txt or "不对" in txt: break
            page.wait_for_timeout(250)
        check(ok, "key test connection succeeded: " + page.locator("#qa-key-status").inner_text())
        page.screenshot(path=str(SHOTS / "qa_05_settings_key.png"), full_page=True)
        page.click('[data-act="back"]'); page.wait_for_timeout(150)

        # ---------- C. 真实答题：录音 → 听写 → 批改 ----------
        page.click(".qa-banner"); page.wait_for_timeout(200)
        check(page.locator(".qa-ok").count() == 1, "qa list shows ready state with key")
        page.screenshot(path=str(SHOTS / "qa_06_list_ready.png"), full_page=True)
        page.click('[data-act="qa-open-pack"][data-id="p-customs"]'); page.wait_for_timeout(200)
        page.click('[data-act="qa-start-pack"]'); page.wait_for_timeout(900)
        check(page.evaluate("__te.view.name") == "qa_session" and page.evaluate("__te.qa.phase") == "ask", "pack session starts at ask")
        check(page.locator(".s-phase").inner_text() == "开口练 1 / 6", "session label 1 / 6")
        a = page.evaluate("(()=>{const a=__te.audio;return a?{paused:a.paused,dur:a.duration}:null})()")
        check(bool(a) and a["dur"] and a["dur"] > 0.5, "question audio auto-plays (dur>0.5)")
        no_overflow(page, "qa ask")
        page.screenshot(path=str(SHOTS / "qa_07_ask.png"), full_page=True)
        page.click('[data-act="qa-toggle-hint"]'); page.wait_for_timeout(200)
        page.screenshot(path=str(SHOTS / "qa_08_hint.png"), full_page=True)
        page.click('[data-act="qa-toggle-hint"]'); page.wait_for_timeout(150)

        page.click('[data-act="qa-record"]')
        for _ in range(40):
            if page.evaluate("!!(__te.rec && __te.rec.active)"): break
            page.wait_for_timeout(150)
        check(page.evaluate("!!(__te.rec && __te.rec.active)"), "recorder active after tapping record")
        check(page.locator("#rec-time").count() == 1, "recording screen visible")
        page.wait_for_timeout(1500)
        check(page.locator("#rec-label").inner_text() == "正在听你说…", "recording label says listening")
        check(page.locator("#rec-time").inner_text() != "0:00", "recording timer ticks: " + page.locator("#rec-time").inner_text())
        page.screenshot(path=str(SHOTS / "qa_09_recording.png"), full_page=True)
        page.click('[data-act="qa-stop-record"]')
        st = wait_phase(page, "feedback", 60000, need_result=True)
        check(True, "answer flow reached feedback with result")
        tr = page.locator(".fb-transcript").inner_text()
        print("   transcript:", tr)
        print("   natural:", page.locator(".fb-nat-en").first.inner_text())
        print("   meaning:", page.locator(".fb-meaning").inner_text().replace("\n", " | "))
        check(len(tr.strip()) > 2, "transcript shown")
        check(len(page.locator(".fb-nat-en").first.inner_text().strip()) > 5, "natural sentence shown")
        check(len(page.locator(".fb-meaning").inner_text().strip()) > 4, "meaning block shown")
        check(page.locator('[data-act="qa-record"][data-mode="reread"]').count() == 1, "reread button present")
        no_overflow(page, "qa feedback")
        page.screenshot(path=str(SHOTS / "qa_10_feedback.png"), full_page=True)
        s = page.evaluate("__te.state")
        t = page.evaluate("(()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())})()")
        check(bool(s["qa"].get("cus-01") and s["qa"]["cus-01"]["done"]), "state.qa[cus-01].done saved")
        check(s["stats"]["days"][t].get("q", 0) == 1, "today qa count == 1")
        check(s["stats"]["streak"] >= 1 and s["stats"]["last"] == t, "streak touched")

        # ---------- D. 识别不准 → 改文字 → 重新批改（故意语法错） ----------
        page.click('[data-act="qa-edit-open"]'); page.wait_for_timeout(150)
        check(page.locator("#fb-edit").count() == 1, "edit textarea opens")
        page.fill("#fb-edit", "I am go to travel, and stay five day.")
        page.click('[data-act="qa-edit-save"]')
        page.wait_for_timeout(300)
        # wait for new result
        for _ in range(300):
            same = page.evaluate("__te.qa && __te.qa.phase === 'feedback' && __te.qa.result && __te.qa.transcript.indexOf('go to travel') >= 0 && __te.qa.editOpen === false")
            if same: break
            page.wait_for_timeout(150)
        page.wait_for_timeout(400)
        check("go to travel" in page.locator(".fb-transcript").inner_text(), "edited transcript displayed")
        check(page.locator(".fix-item").count() >= 1 or page.locator(".fb-good").count() >= 1, "corrections block rendered (fix-item or fb-good)")
        check(page.locator(".fix-item").count() >= 1, "wrong-grammar sentence produced at least 1 correction")
        if page.locator(".fix-item").count():
            print("   fix:", page.locator(".fix-item").first.inner_text().replace("\n", " | ")[:120])
        page.screenshot(path=str(SHOTS / "qa_11_feedback_fixed.png"), full_page=True)

        # ---------- E. 照着说一遍（再读） ----------
        page.click('[data-act="qa-record"][data-mode="reread"]')
        for _ in range(40):
            if page.evaluate("!!(__te.rec && __te.rec.active)"): break
            page.wait_for_timeout(150)
        check(page.evaluate("!!(__te.rec && __te.rec.active)"), "reread recorder active")
        check(page.locator(".qa-prompt").inner_text().strip() == "照着这句说", "reread screen shows target")
        page.wait_for_timeout(1500)
        page.screenshot(path=str(SHOTS / "qa_12_reread_recording.png"), full_page=True)
        page.click('[data-act="qa-stop-record"]')
        wait_phase(page, "recheck", 45000)
        page.wait_for_timeout(200)
        check(page.locator(".recheck-ok, .recheck-miss").count() == 1, "recheck result rendered")
        print("   recheck:", page.locator(".recheck-ok, .recheck-miss").inner_text().replace("\n", " | ")[:100])
        page.screenshot(path=str(SHOTS / "qa_13_recheck.png"), full_page=True)

        # ---------- F. 下一题 / 退出 / 再读标记 ----------
        page.click('[data-act="qa-next"]')
        page.wait_for_timeout(500)
        check(page.evaluate("__te.qa.i") == 1 and page.evaluate("__te.qa.phase") == "ask", "next goes to question 2 ask")
        check(page.locator(".s-phase").inner_text() == "开口练 2 / 6", "label 2 / 6")
        page.click('[data-act="back"]')
        page.wait_for_timeout(200)
        check(page.evaluate("__te.view.name") == "qa_pack", "exit returns to pack detail")
        row1 = page.locator(".li").first.inner_text()
        check("练过" in row1, "pack row shows 练过: " + row1.replace("\n", " ")[:40])

        # ---------- G. 单题 → 完成页 ----------
        page.click('[data-act="qa-open-q"][data-id="cus-01"]')
        page.wait_for_timeout(500)
        check(page.evaluate("__te.qa.qids.length") == 1, "single-question session")
        page.click('[data-act="qa-record"]')
        page.wait_for_timeout(2000)
        page.click('[data-act="qa-stop-record"]')
        wait_phase(page, "feedback", 60000, need_result=True)
        check(page.locator('[data-act="qa-next"]').inner_text().strip().startswith("完成"), "last question button says 完成")
        page.screenshot(path=str(SHOTS / "qa_14_feedback_single.png"), full_page=True)
        page.click('[data-act="qa-next"]')
        page.wait_for_timeout(300)
        check(page.evaluate("__te.view.name") == "qa_done", "done view shown")
        check("练完啦" in page.locator(".done-title").inner_text(), "done title")
        no_overflow(page, "qa done")
        page.screenshot(path=str(SHOTS / "qa_15_done.png"), full_page=True)
        page.click('[data-act="qa-done-home"]')
        page.wait_for_timeout(200)
        check(page.evaluate("__te.view.name") == "home", "done → home")
        check("单句 1 / 33" in page.locator(".qa-banner").inner_text(), "banner updated to 单句 1 / 33")
        page.screenshot(path=str(SHOTS / "qa_16_home_after.png"), full_page=True)

        real_errors = [e for e in errors if "favicon" not in e.lower()]
        check(len(real_errors) == 0, "no JS errors (got: %s)" % real_errors[:4])
        browser.close()
finally:
    srv.terminate()

print("\nFAILS:", check.fails)
sys.exit(1 if check.fails else 0)
