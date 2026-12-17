#!/usr/bin/env python3
"""用 Playwright Chromium 把 icon.svg 渲染成各尺寸 PNG。"""
import os, pathlib
from playwright.sync_api import sync_playwright

BASE = pathlib.Path(__file__).resolve().parent
svg = (BASE / "icon.svg").read_text(encoding="utf-8")
html = '<!doctype html><html><body style="margin:0;background:#1A5240">' + svg.replace('width="512" height="512"', 'width="100%" height="100%" style="display:block"') + '</body></html>'

with sync_playwright() as p:
    b = p.chromium.launch()
    for size in (512, 192, 180):
        pg = b.new_page(viewport={"width": size, "height": size}, device_scale_factor=1)
        pg.set_content(html)
        pg.screenshot(path=str(BASE / ("icon-%d.png" % size)), clip={"x": 0, "y": 0, "width": size, "height": size})
        pg.close()
    b.close()
print("icons done")
