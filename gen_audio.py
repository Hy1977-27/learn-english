#!/usr/bin/env python3
"""为 data.json（215 句卡片）和 qa.json（开口练：提问 + 参考答法）生成美式发音 mp3。
输出到 audio/：卡片用 <id>.mp3；开口练提问 Q-<qid>.mp3；参考答法 A-<qid>-<i>.mp3。已存在的跳过。"""
import asyncio, json, os, sys
import edge_tts

BASE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(BASE, "audio")
VOICE = "en-US-AvaNeural"
CONC = 4

def tasks_from_cards():
    data = json.load(open(os.path.join(BASE, "data.json"), encoding="utf-8"))
    out = []
    for s in data["scenes"]:
        for it in s["items"]:
            out.append((it["id"], it["id"] + ".mp3", it["en"]))
    return out

def tasks_from_qa():
    path = os.path.join(BASE, "qa.json")
    if not os.path.exists(path):
        return []
    data = json.load(open(path, encoding="utf-8"))
    out = []
    for p in data["packs"]:
        for q in p["questions"]:
            out.append(("Q_" + q["id"], "Q-" + q["id"] + ".mp3", q["q_en"]))
            for i, a in enumerate(q["answers"]):
                out.append(("A_%s_%d" % (q["id"], i), "A-%s-%d.mp3" % (q["id"], i), a["en"]))
    return out

async def synth(task, sem, results):
    key, fname, text = task
    path = os.path.join(OUT, fname)
    if os.path.exists(path) and os.path.getsize(path) > 2000:
        results[key] = "skip"
        return
    async with sem:
        for attempt in range(4):
            try:
                c = edge_tts.Communicate(text, VOICE)
                await c.save(path)
                if os.path.getsize(path) > 2000:
                    results[key] = "ok"
                    return
            except Exception as e:
                err = repr(e)
                await asyncio.sleep(1.5 * (attempt + 1))
        results[key] = "FAIL " + err

async def main():
    tasks = tasks_from_cards() + tasks_from_qa()
    os.makedirs(OUT, exist_ok=True)
    sem = asyncio.Semaphore(CONC)
    results = {}
    await asyncio.gather(*[synth(t, sem, results) for t in tasks])
    bad = {k: v for k, v in results.items() if not (v == "ok" or v == "skip")}
    print("total", len(tasks), "ok", sum(1 for v in results.values() if v == "ok"),
          "skip", sum(1 for v in results.values() if v == "skip"), "fail", len(bad))
    for k, v in bad.items():
        print(" ", k, v)
    sys.exit(1 if bad else 0)

asyncio.run(main())
