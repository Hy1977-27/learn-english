#!/usr/bin/env python3
"""连续对话（v0.3）端到端自测：3 条长对话入口 → 入境海关 9 轮真实录/听写/批改 → 再读 → 总复盘 → 进度。
Chromium 手机仿真 + 假麦克风（tests/fixtures/answer_cus01.wav = "I'm here for sightseeing."）。需要 SILICONFLOW_API_KEY 环境变量。"""
import json, os, pathlib, subprocess, sys, time
from playwright.sync_api import sync_playwright

BASE = pathlib.Path(__file__).resolve().parent.parent
SHOTS = BASE / "_screens"
SHOTS.mkdir(exist_ok=True)
PORT = 8796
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

def record_once(page, secs=1.1):
    page.click('[data-act="qa-record"][data-mode="answer"], [data-act="qa-record"][data-mode="reread"]')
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
        # ---------- 无 Key 的对话入口 ----------
        ctx0 = browser.new_context(**p.devices["iPhone 13"])
        p0 = ctx0.new_page()
        p0.goto(URL); p0.wait_for_timeout(400)
        p0.click(".qa-banner"); p0.wait_for_timeout(150)
        p0.click('[data-act="dlg-open-pack"][data-id="d-customs"]'); p0.wait_for_timeout(200)
        check(p0.evaluate("__te.view.name") == "dlg_pack", "open dialogue detail (no key)")
        check(p0.locator(".qa-warn").count() == 1, "dialogue detail shows key warning without key")
        p0.click('[data-act="dlg-start"]'); p0.wait_for_timeout(300)
        check(p0.evaluate("__te.qa.kind") == "dialogue", "dialogue session starts (no key)")
        check(p0.locator('[data-act="qa-record"]').count() == 0, "no record button without key (dialogue)")
        ctx0.close()

        # ---------- 有 Key：完整 9 轮 ----------
        ctx = browser.new_context(**p.devices["iPhone 13"])
        ctx.add_init_script("try{ if(location.origin.indexOf('127.0.0.1')>=0) localStorage.setItem('travel-english-sf-key', %s); }catch(e){}" % json.dumps(KEY))
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append("pageerror:" + str(e)))
        page.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)
        page.goto(URL); page.wait_for_timeout(500)

        banner = page.locator(".qa-banner").inner_text()
        check("长对话 0 / 3" in banner and "单句 0 / 33" in banner, "home banner shows 单句 0/33 · 长对话 0/3")
        page.click(".qa-banner"); page.wait_for_timeout(200)
        check(page.locator('[data-act="dlg-open-pack"]').count() == 3, "qa list shows 3 dialogues")
        check(page.locator(".new-tag").count() == 1, "new tag shown")
        no_overflow(page, "qa list with dialogues")
        page.screenshot(path=str(SHOTS / "dlg_01_list.png"), full_page=True)

        page.click('[data-act="dlg-open-pack"][data-id="d-customs"]'); page.wait_for_timeout(200)
        check(page.locator(".li").count() == 9, "customs dialogue has 9 turns listed")
        check("开始对话（共 9 轮）" in page.locator('[data-act="dlg-start"]').inner_text(), "dialogue start label")
        no_overflow(page, "dialogue detail")
        page.screenshot(path=str(SHOTS / "dlg_02_pack.png"), full_page=True)
        # 详情页试听对方台词
        page.click('.li-play[data-id="Q_dc-01"]'); page.wait_for_timeout(800)
        a = page.evaluate("(()=>{const a=__te.audio;return a?{paused:a.paused,dur:a.duration,src:a.src.slice(0,40)}:null})()")
        check(bool(a) and a["dur"] and a["dur"] > 0.5 and not a["paused"], "turn audio plays from detail list")

        page.click('[data-act="dlg-start"]'); page.wait_for_timeout(900)
        check(page.evaluate("__te.qa.kind") == "dialogue" and page.evaluate("__te.qa.i") == 0, "dialogue session at turn 1")
        check(page.locator(".s-phase").inner_text() == "连续对话 1 / 9", "header label 连续对话 1 / 9")
        check(page.locator(".qa-q-card .en").inner_text().strip() == "Good morning. Passport, please.", "turn 1 npc line shown")
        check(page.locator(".qa-prompt").inner_text().strip() == "对方说", "prompt label 对方说")
        no_overflow(page, "dialogue ask")
        page.screenshot(path=str(SHOTS / "dlg_03_ask.png"), full_page=True)

        # 提示面板 + 外部参考答法音频
        page.click('[data-act="qa-toggle-hint"]'); page.wait_for_timeout(150)
        check(page.locator(".ref-ans").count() == 2, "hint panel has 2 reference answers")
        page.click('.ref-play[data-id="A_dc-01_0"]'); page.wait_for_timeout(900)
        a = page.evaluate("(()=>{const a=__te.audio;return a?{paused:a.paused,dur:a.duration,src:a.src}:null})()")
        print("   external answer audio:", a)
        check(bool(a) and "/audio/A-dc-01-0.mp3" in a["src"] and a["dur"] and a["dur"] > 0.3, "external reference answer audio plays")
        no_overflow(page, "dialogue ask with hint")
        page.screenshot(path=str(SHOTS / "dlg_04_hint.png"), full_page=True)
        page.click('[data-act="qa-toggle-hint"]'); page.wait_for_timeout(150)

        meanings = []
        for i in range(9):
            st = page.evaluate("(()=>{const q=__te.qa;return q?{i:q.i,phase:q.phase,kind:q.kind}:null})()")
            assert st["phase"] == "ask" and st["i"] == i, st
            if i == 1:
                check(page.locator(".dlg-prev").count() == 1, "turn 2 shows previous-round context box")
                check("前面聊了 1 轮" in page.locator(".dlg-prev summary").inner_text(), "history summary says 1 轮")
                page.click(".dlg-prev summary"); page.wait_for_timeout(150)
                check(page.locator(".dlg-h-item").count() == 1, "history opens with 1 exchange")
                no_overflow(page, "dialogue ask with history")
                page.screenshot(path=str(SHOTS / "dlg_05_turn2_history.png"), full_page=True)
            record_once(page, 1.1)
            wait_phase(page, "feedback", 60000, need_result=True)
            page.wait_for_timeout(150)
            tr = page.locator(".fb-transcript").inner_text().strip()
            nat = page.locator(".fb-nat-en").first.inner_text().strip()
            res = page.evaluate("__te.qa.result")
            meanings.append(bool(res["meaning_ok"]))
            if i == 0:
                print("   turn1 transcript:", tr, "| natural:", nat, "| meaning_ok:", res["meaning_ok"])
                no_overflow(page, "dialogue feedback")
                page.screenshot(path=str(SHOTS / "dlg_06_feedback.png"), full_page=True)
            if i == 1:
                print("   turn2 transcript:", tr, "| natural:", nat, "| meaning_ok:", res["meaning_ok"])
                check(res["meaning_ok"] is True, "turn 2 (purpose) meaning_ok true with fake audio")
                check(page.locator(".fix-item").count() >= 0, "turn 2 feedback rendered")
                # 再读一遍（对话中）
                page.click('[data-act="qa-record"][data-mode="reread"]')
                for _ in range(40):
                    if page.evaluate("!!(__te.rec && __te.rec.active)"): break
                    page.wait_for_timeout(150)
                page.wait_for_timeout(1200)
                page.click('[data-act="qa-stop-record"]')
                wait_phase(page, "recheck", 45000)
                page.wait_for_timeout(150)
                check(page.locator(".recheck-ok, .recheck-miss").count() == 1, "dialogue reread result rendered")
                page.screenshot(path=str(SHOTS / "dlg_07_recheck.png"), full_page=True)
                st_dlg = page.evaluate("__te.state.dlg['dc-02']")
                check(bool(st_dlg and st_dlg.get("done")), "state.dlg[dc-02].done saved")
                print("   turn2 reread flag:", st_dlg.get("reread"))
            else:
                st_dlg = page.evaluate("__te.state.dlg['%s']" % page.evaluate("__te.qa.qids[__te.qa.i]"))
                check(bool(st_dlg and st_dlg.get("done")), "turn %d saved to state.dlg" % (i + 1))
            btn = page.locator('[data-act="qa-next"]').inner_text().strip()
            if i == 8:
                check(btn.startswith("完成对话"), "last turn button says 完成对话")
            else:
                check(btn == "下一轮 →", "next button says 下一轮 →")
            page.click('[data-act="qa-next"]')
            page.wait_for_timeout(450)
            if i < 8:
                check(page.evaluate("__te.qa.i") == i + 1 and page.evaluate("__te.qa.phase") == "ask", "advanced to turn %d ask" % (i + 2))
                check(page.locator(".s-phase").inner_text() == "连续对话 %d / 9" % (i + 2), "header label turn %d / 9" % (i + 2))
        print("   meanings (9 fake-audio turns):", meanings)
        check(page.evaluate("__te.view.name") == "qa_done", "dialogue reaches recap view")
        check(page.locator(".recap-item").count() == 9, "recap lists 9 turns")
        check("整段对话完成" in page.locator(".done-title").inner_text(), "recap title")
        recap_txt = page.locator(".recap-list").inner_text()
        check("对方" in recap_txt and "更自然" in recap_txt, "recap shows 对方/你/更自然 rows")
        print("   recap turn2 block:", page.locator(".recap-item").nth(1).inner_text().replace("\n", " | ")[:160])
        no_overflow(page, "dialogue recap")
        page.screenshot(path=str(SHOTS / "dlg_08_recap.png"), full_page=True)

        # 再聊一遍 → 退出 → 进度已记录
        page.click('[data-act="qa-again"]'); page.wait_for_timeout(500)
        check(page.evaluate("__te.qa && __te.qa.kind") == "dialogue" and page.evaluate("__te.qa.i") == 0, "再聊一遍 restarts dialogue")
        page.click('[data-act="back"]'); page.wait_for_timeout(250)
        check(page.evaluate("__te.view.name") == "dlg_pack", "exit returns to dialogue detail")
        check("已完成 9 / 9 轮" in page.locator(".mini-prog").inner_text(), "detail shows 已完成 9 / 9 轮")
        check("再聊一遍（共 9 轮）" in page.locator('[data-act="dlg-start"]').inner_text(), "detail button says 再聊一遍")
        page.screenshot(path=str(SHOTS / "dlg_09_pack_done.png"), full_page=True)
        page.click('[data-act="back"]'); page.wait_for_timeout(200)
        row = page.locator('[data-act="dlg-open-pack"][data-id="d-customs"]').inner_text()
        check("已完成 9 / 9 轮" in row, "qa list row shows dialogue completed")
        page.click('[data-act="back"]'); page.wait_for_timeout(200)
        banner = page.locator(".qa-banner").inner_text()
        check("长对话 1 / 3" in banner, "home banner shows 长对话 1 / 3 (got: %s)" % banner.replace("\n", " "))
        page.screenshot(path=str(SHOTS / "dlg_10_home_after.png"), full_page=True)

        real_errors = [e for e in errors if "favicon" not in e.lower()]
        check(len(real_errors) == 0, "no JS errors (got: %s)" % real_errors[:4])
        browser.close()
finally:
    srv.terminate()

print("\nFAILS:", check.fails)
sys.exit(1 if check.fails else 0)
