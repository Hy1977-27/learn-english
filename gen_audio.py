#!/usr/bin/env python3
"""为 data.json 里每一句生成美式发音 mp3（edge-tts，Ava 女声）。已存在的跳过。"""
import asyncio, json, os, sys
import edge_tts

BASE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(BASE, "audio")
VOICE = "en-US-AvaNeural"
CONC = 4

async def synth(item, sem, results):
    path = os.path.join(OUT, item["id"] + ".mp3")
    if os.path.exists(path) and os.path.getsize(path) > 2000:
        results[item["id"]] = "skip"
        return
    async with sem:
        for attempt in range(4):
            try:
                c = edge_tts.Communicate(item["en"], VOICE)
                await c.save(path)
                if os.path.getsize(path) > 2000:
                    results[item["id"]] = "ok"
                    return
            except Exception as e:
                err = repr(e)
                await asyncio.sleep(1.5 * (attempt + 1))
        results[item["id"]] = "FAIL " + err

async def main():
    data = json.load(open(os.path.join(BASE, "data.json"), encoding="utf-8"))
    items = [it for s in data["scenes"] for it in s["items"]]
    os.makedirs(OUT, exist_ok=True)
    sem = asyncio.Semaphore(CONC)
    results = {}
    await asyncio.gather(*[synth(it, sem, results) for it in items])
    bad = {k: v for k, v in results.items() if not (v == "ok" or v == "skip")}
    print("total", len(items), "ok", sum(1 for v in results.values() if v == "ok"),
          "skip", sum(1 for v in results.values() if v == "skip"), "fail", len(bad))
    for k, v in bad.items():
        print(" ", k, v)
    sys.exit(1 if bad else 0)

asyncio.run(main())
