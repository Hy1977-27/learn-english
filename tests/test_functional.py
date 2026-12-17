#!/usr/bin/env python3
"""功能自测：Chromium 手机仿真，跑完 首页→新学→巩固→完成→复习→场景→设置→离线。"""
import json, os, pathlib, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright

BASE = pathlib.Path(__file__).resolve().parent.parent
SHOTS = BASE / "_screens"
SHOTS.mkdir(exist_ok=True)
PORT = 8791
URL = "http://127.0.0.1:%d/index.html" % PORT

srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
                       cwd=str(BASE), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)

def check(cond, msg):
    print(("  ok  " if cond else "  FAIL") + "  " + msg)
    if not cond:
        check.fails += 1
check.fails = 0

def no_overflow(page, label):
    w = page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
    check(w[0] <= w[1], "no horizontal overflow: %s (%s <= %s)" % (label, w[0], w[1]))

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        ctx = browser.new_context(**p.devices["iPhone 13"])
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)
        page.goto(URL)
        page.wait_for_timeout(500)
        check("旅行英语" in page.title(), "title loaded")
        check(page.locator('[data-act="start-daily"]').count() == 1, "home shows start-daily")
        no_overflow(page, "home")
        page.screenshot(path=str(SHOTS / "01_home.png"), full_page=True)

        # ---- start daily session ----
        page.click('[data-act="start-daily"]')
        page.wait_for_timeout(700)
        a = page.evaluate("(()=>{const a=__te.audio;return a?{paused:a.paused,ct:a.currentTime,dur:a.duration,ready:a.readyState,rate:a.playbackRate,err:a.error?a.error.code:null}:null})()")
        print("   audio state:", a)
        check(bool(a) and a["dur"] and a["dur"] > 0.5, "mp3 decoded (duration > 0.5s)")
        check(page.locator(".s-phase").inner_text().startswith("新学 1"), "phase label 新学 1")
        no_overflow(page, "learn card")
        page.screenshot(path=str(SHOTS / "02_learn.png"), full_page=True)

        # slow button
        page.click('.audio-btn[data-slow="1"]')
        page.wait_for_timeout(300)
        rate = page.evaluate("__te.audio.playbackRate")
        check(abs(rate - 0.72) < 0.02, "slow playbackRate 0.72 (got %s)" % rate)
        page.click('.audio-btn[data-slow="0"]')
        page.wait_for_timeout(200)
        rate = page.evaluate("__te.audio.playbackRate")
        check(abs(rate - 1) < 0.02, "normal playbackRate 1 (got %s)" % rate)

        # ---- walk through whole session ----
        k = 0
        guard = 0
        forgot_plan = {2: 0, 5: 0, 11: 1}   # quiz index -> grade
        while page.evaluate("__te.view.name") == "session" and guard < 80:
            guard += 1
            info = page.evaluate("(()=>{const c=__te.session.cards[__te.session.i];return {mode:c.mode,phase:c.phase,requeued:!!c.requeued,seg:c.segIndex,id:c.id}})()")
            if info["mode"] == "learn":
                if info["seg"] == 1:
                    page.screenshot(path=str(SHOTS / "02b_learn2.png"), full_page=True)
                page.click('[data-act="next-learn"]')
                page.wait_for_timeout(40)
            else:
                if not page.locator('[data-act="reveal"]').count():
                    raise RuntimeError("expected reveal button")
                if k == 0:
                    page.screenshot(path=str(SHOTS / "03_recall.png"), full_page=True)
                page.click('[data-act="reveal"]')
                page.wait_for_timeout(150)
                if k == 0:
                    page.screenshot(path=str(SHOTS / "04_revealed.png"), full_page=True)
                    a = page.evaluate("(()=>{const a=__te.audio;return {paused:a.paused,dur:a.duration,ct:a.currentTime}})()")
                    print("   revealed audio:", a)
                if info["requeued"]:
                    g = 2
                elif info["phase"] == "quiz":
                    g = forgot_plan.get(k, 2)
                else:
                    g = 2
                page.click('[data-act="grade"][data-g="%d"]' % g)
                page.wait_for_timeout(50)
                if info["phase"] == "quiz" and not info["requeued"]:
                    k += 1
        check(page.evaluate("__te.view.name") == "done", "session reached done view")
        no_overflow(page, "done")
        page.screenshot(path=str(SHOTS / "05_done.png"), full_page=True)
        st = page.evaluate("__te.state")
        ids = list(st["prog"].keys())
        t = page.evaluate("(()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())})()")
        check(len(ids) == 10, "10 items learned (got %d)" % len(ids))
        check(st["stats"]["days"][t]["n"] == 10, "today new count == 10")
        check(st["stats"]["streak"] == 1 and st["stats"]["last"] == t, "streak == 1 today")
        check(st["prog"]["a1-03"]["step"] == 0 and st["prog"]["a1-03"]["wrong"] >= 1, "forgot item a1-03 step 0 & wrong counted")
        check(st["prog"]["a1-01"]["step"] == 1, "remembered item a1-01 step 1")
        check(page.locator(".done-note").inner_text().find("3 句") >= 0 or "没想起来" in page.locator(".done-note").inner_text(), "done note mentions forgot")

        # ---- back home ----
        page.click('[data-act="back"]')
        page.wait_for_timeout(200)
        check(page.evaluate("__te.view.name") == "home", "back to home")
        check("完成啦" in page.locator(".hero-title").inner_text(), "home shows completed hero")
        check(page.locator('[data-act="start-extra"]').count() == 1, "home shows extra button")
        page.screenshot(path=str(SHOTS / "06_home_done.png"), full_page=True)

        # ---- scene detail + item peek ----
        page.click('[data-act="open-scene"][data-id="s1"]')
        page.wait_for_timeout(200)
        check(page.evaluate("__te.view.name") == "scene", "open scene detail")
        no_overflow(page, "scene detail")
        page.screenshot(path=str(SHOTS / "07_scene.png"), full_page=True)
        page.click('[data-act="open-item"][data-id="s1-03"]')
        page.wait_for_timeout(400)
        check(page.evaluate("__te.view.name") == "item", "open item peek")
        page.screenshot(path=str(SHOTS / "08_item.png"), full_page=True)
        page.click('[data-act="back"]')
        page.wait_for_timeout(150)
        check(page.evaluate("__te.view.name") == "scene", "back to scene from item")
        page.click('[data-act="back"]')
        page.wait_for_timeout(150)
        check(page.evaluate("__te.view.name") == "home", "back to home from scene")

        # ---- settings ----
        page.click('[data-act="settings"]')
        page.wait_for_timeout(200)
        check(page.evaluate("__te.view.name") == "settings", "open settings")
        no_overflow(page, "settings")
        page.screenshot(path=str(SHOTS / "09_settings.png"), full_page=True)
        page.click('[data-act="set-daily"][data-n="5"]')
        page.wait_for_timeout(100)
        check(page.evaluate("__te.state.settings.dailyNew") == 5, "dailyNew changed to 5")
        page.click('[data-act="ask-reset"]')
        page.wait_for_timeout(100)
        page.screenshot(path=str(SHOTS / "10_settings_confirm.png"), full_page=True)
        page.click('[data-act="cancel-reset"]')
        page.wait_for_timeout(100)
        check(page.locator('[data-act="ask-reset"]').count() == 1, "cancel reset works")
        page.click('[data-act="back"]')
        page.wait_for_timeout(150)

        # ---- simulate a review day ----
        sim = page.evaluate("""(()=>{
          const s = __te.state;
          const t = s.stats.last;
          const p = (n)=>String(n).padStart(2,'0');
          const d = new Date(); d.setDate(d.getDate()-1);
          const y = d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());
          s.stats.last = y; s.stats.streak = 3;
          const ids = Object.keys(s.prog);
          s.prog[ids[0]].due = y; s.prog[ids[0]].step = 1;   // 忘了
          s.prog[ids[1]].due = y; s.prog[ids[1]].step = 1;   // 模糊
          s.prog[ids[2]].due = y; s.prog[ids[2]].step = 1;   // 记住了
          s.stats.days[t].n = 10;  // 今天新学已经完成，只剩复习
          localStorage.setItem('travel-english-v1', JSON.stringify(s));
          return {ids: ids.slice(0,3), y};
        })()""")
        print("   simulated due ids:", sim["ids"])
        page.reload()
        page.wait_for_timeout(400)
        hero_txt = page.locator(".hero-chips").inner_text()
        check("复习 3 句" in hero_txt and "新学" not in hero_txt, "home shows only 复习 3 句: %s" % hero_txt.replace("\n", " "))
        check("3" in page.locator(".streak").inner_text(), "streak shows 3")
        page.screenshot(path=str(SHOTS / "11_home_review_day.png"), full_page=True)
        page.click('[data-act="start-daily"]')
        page.wait_for_timeout(200)
        # 3 review cards; grade by id: ids[0] 忘了, ids[1] 模糊, ids[2] 记住了; requeued card graded 2
        grade_by_id = {sim["ids"][0]: 0, sim["ids"][1]: 1, sim["ids"][2]: 2}
        seen = set()
        guard = 0
        while page.evaluate("__te.view.name") == "session" and guard < 20:
            guard += 1
            info = page.evaluate("(()=>{const c=__te.session.cards[__te.session.i];return {id:c.id,requeued:!!c.requeued}})()")
            page.click('[data-act="reveal"]')
            page.wait_for_timeout(80)
            if info["requeued"]:
                g = 2
            elif info["id"] in seen:
                g = 2
            else:
                g = grade_by_id[info["id"]]
                seen.add(info["id"])
            page.click('[data-act="grade"][data-g="%d"]' % g)
            page.wait_for_timeout(60)
        st2 = page.evaluate("__te.state")
        ids = sim["ids"]
        y = sim["y"]
        t = page.evaluate("(()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())})()")
        def plus(n):
            return page.evaluate("(()=>{const d=new Date();d.setDate(d.getDate()+%d);const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())})()" % n)
        check(st2["prog"][ids[0]]["step"] == 0 and st2["prog"][ids[0]]["due"] == plus(1), "forgot review -> step0, due tomorrow")
        check(st2["prog"][ids[1]]["step"] == 1 and st2["prog"][ids[1]]["due"] == plus(1), "fuzzy review -> step stays 1, due tomorrow")
        check(st2["prog"][ids[2]]["step"] == 2 and st2["prog"][ids[2]]["due"] == plus(7), "good review -> step 2, due +7d")
        check(st2["stats"]["streak"] == 4, "streak incremented from 3 to 4 (got %s)" % st2["stats"]["streak"])
        check(st2["stats"]["days"][t]["r"] == 3, "reviewed count == 3")
        check(page.evaluate("__te.view.name") == "done", "review session done")
        page.screenshot(path=str(SHOTS / "12_done_review.png"), full_page=True)

        # ---- scene session (new scene, 5 per day setting) ----
        page.click('[data-act="back"]')
        page.wait_for_timeout(150)
        page.click('[data-act="open-scene"][data-id="a2"]')
        page.wait_for_timeout(150)
        btn_txt = page.locator('[data-act="start-scene"]').inner_text()
        print("   scene a2 button:", btn_txt)
        page.click('[data-act="start-scene"]')
        page.wait_for_timeout(200)
        info = page.evaluate("(()=>{const s=__te.session;return {n:s.cards.filter(c=>c.phase==='learn').length,q:s.cards.filter(c=>c.phase==='quiz').length,r:s.cards.filter(c=>c.phase==='review').length}})()")
        print("   scene session:", info)
        check(info["n"] == 5 and info["q"] == 5, "scene session uses dailyNew=5 batch")
        # quit mid-session via back
        page.click('[data-act="back"]')
        page.wait_for_timeout(150)
        check(page.evaluate("__te.view.name") == "scene", "exit session returns to scene view")

        # ---- reset all ----
        page.click('[data-act="back"]')
        page.wait_for_timeout(150)
        page.click('[data-act="settings"]')
        page.wait_for_timeout(150)
        page.click('[data-act="ask-reset"]')
        page.wait_for_timeout(100)
        page.click('[data-act="do-reset"]')
        page.wait_for_timeout(200)
        check(page.evaluate("Object.keys(__te.state.prog).length") == 0, "reset clears progress")
        check(page.evaluate("__te.view.name") == "home", "reset returns home")

        # ---- service worker / offline ----
        sw_ok = page.evaluate("navigator.serviceWorker.ready.then(r=>!!r.active)")
        check(sw_ok, "service worker active")
        ctx.set_offline(True)
        page.reload()
        page.wait_for_timeout(600)
        check(page.locator('[data-act="start-daily"]').count() == 1, "offline reload renders home")
        check("旅行英语" in page.title(), "offline title ok")
        ctx.set_offline(False)

        real_errors = [e for e in errors if "favicon" not in e.lower()]
        check(len(real_errors) == 0, "no JS errors (got: %s)" % real_errors[:3])
        browser.close()
finally:
    srv.terminate()

print("\nFAILS:", check.fails)
sys.exit(1 if check.fails else 0)
