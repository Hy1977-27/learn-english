#!/usr/bin/env python3
"""把 data.json + audio/*.mp3 打包进单文件 index.html，并生成 manifest 与 sw.js。"""
import base64, hashlib, json, os, sys

BASE = os.path.dirname(os.path.abspath(__file__))

def main():
    data = json.load(open(os.path.join(BASE, "data.json"), encoding="utf-8"))
    qa = json.load(open(os.path.join(BASE, "qa.json"), encoding="utf-8"))
    dlg = json.load(open(os.path.join(BASE, "dialogue.json"), encoding="utf-8"))
    audio = {}
    ext = {}   # 参考答法音频不内嵌，放 audio/ 按需加载（离线未缓存时回退手机朗读），减小首页体积
    missing = []
    # 215 句卡片音频
    for s in data["scenes"]:
        for it in s["items"]:
            p = os.path.join(BASE, "audio", it["id"] + ".mp3")
            if not os.path.exists(p):
                missing.append(it["id"]); continue
            audio[it["id"]] = base64.b64encode(open(p, "rb").read()).decode("ascii")
    # 开口练：提问 + 参考答法音频
    for pack in qa["packs"]:
        for q in pack["questions"]:
            p = os.path.join(BASE, "audio", "Q-" + q["id"] + ".mp3")
            if not os.path.exists(p):
                missing.append("Q_" + q["id"]); continue
            audio["Q_" + q["id"]] = base64.b64encode(open(p, "rb").read()).decode("ascii")
            for i, _a in enumerate(q["answers"]):
                fn = "A-%s-%d.mp3" % (q["id"], i)
                p = os.path.join(BASE, "audio", fn)
                if not os.path.exists(p):
                    missing.append("A_%s_%d" % (q["id"], i)); continue
                ext["A_%s_%d" % (q["id"], i)] = "./audio/" + fn
    # 连续对话：对方台词 + 参考答法音频
    for dl in dlg["dialogues"]:
        for t in dl["turns"]:
            p = os.path.join(BASE, "audio", "Q-" + t["id"] + ".mp3")
            if not os.path.exists(p):
                missing.append("Q_" + t["id"]); continue
            audio["Q_" + t["id"]] = base64.b64encode(open(p, "rb").read()).decode("ascii")
            for i, _a in enumerate(t["answers"]):
                fn = "A-%s-%d.mp3" % (t["id"], i)
                p = os.path.join(BASE, "audio", fn)
                if not os.path.exists(p):
                    missing.append("A_%s_%d" % (t["id"], i)); continue
                ext["A_%s_%d" % (t["id"], i)] = "./audio/" + fn
    if missing:
        print("缺少音频:", missing); sys.exit(1)

    tpl = open(os.path.join(BASE, "app_template.html"), encoding="utf-8").read()
    qa_code = open(os.path.join(BASE, "qa_part.js"), encoding="utf-8").read()
    html = tpl.replace("/*__DATA__*/", json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    html = html.replace("/*__QA_DATA__*/", json.dumps(qa, ensure_ascii=False, separators=(",", ":")))
    html = html.replace("/*__DLG_DATA__*/", json.dumps(dlg, ensure_ascii=False, separators=(",", ":")))
    html = html.replace("/*__AUDIO__*/", json.dumps(audio, separators=(",", ":")))
    html = html.replace("/*__EXT_AUDIO__*/", json.dumps(ext, separators=(",", ":")))
    html = html.replace("/*__QA_CODE__*/", qa_code)
    out = os.path.join(BASE, "index.html")
    open(out, "w", encoding="utf-8").write(html)
    ver = hashlib.sha256(html.encode("utf-8")).hexdigest()[:10]

    manifest = {
        "name": "旅行英语 · 开口就能用",
        "short_name": "旅行英语",
        "description": "215 句旅行英语 + 33 道单句问答 + 3 条连续对话（AI 帮你改语法、给更自然的说法）。",
        "start_url": "./index.html",
        "scope": "./",
        "display": "standalone",
        "orientation": "portrait",
        "background_color": "#FAF4EA",
        "theme_color": "#FAF4EA",
        "lang": "zh-CN",
        "icons": [
            {"src": "./icon-192.png", "sizes": "192x192", "type": "image/png"},
            {"src": "./icon-512.png", "sizes": "512x512", "type": "image/png"},
        ],
    }
    open(os.path.join(BASE, "manifest.webmanifest"), "w", encoding="utf-8").write(
        json.dumps(manifest, ensure_ascii=False, indent=2))

    sw = """const CACHE = 'travel-english-%s';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // 打开 App：在线时优先拿最新版，断网时用缓存
    e.respondWith(fetch(req).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put('./index.html', copy); }); }
      return res;
    }).catch(function () { return caches.match('./index.html'); }));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    return fetch(req).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
      return res;
    });
  }));
});
""" % ver
    open(os.path.join(BASE, "sw.js"), "w", encoding="utf-8").write(sw)

    items = sum(len(s["items"]) for s in data["scenes"])
    qa_items = sum(len(p["questions"]) for p in qa["packs"])
    dlg_turns = sum(len(d["turns"]) for d in dlg["dialogues"])
    print("index.html %.2f MB, cards %d, qa %d, dialogues %d (%d turns), embedded audio %d, external audio %d, cache %s" % (len(html.encode("utf-8")) / 1048576.0, items, qa_items, len(dlg["dialogues"]), dlg_turns, len(audio), len(ext), ver))

if __name__ == "__main__":
    main()
