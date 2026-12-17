# 旅行英语 · 开口就能用

手机网页 App：215 句出国旅行英语（5 组保命 50 句 + 11 个旅行场景 × 15 句），每天 15～20 分钟，听发音、开口跟读、按 1/3/7/15/30/60/120 天自动复习。

- 线上地址：https://hy1977-27.github.io/travel-english/
- 单文件离线可用：全部句子和 mp3 发音（美式女声，edge-tts）都内嵌在 `index.html`（约 2.9 MB）
- 学习记录存在手机浏览器 localStorage，不上传
- 支持添加到 iPhone 主屏幕（Safari → 分享 → 添加到主屏幕），Service Worker 离线缓存

## 目录

| 文件 | 说明 |
|---|---|
| `data.json` | 全部 215 句内容：场景、中文、英文、小提示 |
| `audio/*.mp3` | 每句一个发音文件（edge-tts en-US-AvaNeural） |
| `app_template.html` | App 模板（CSS + JS，数据与音频用占位符注入） |
| `build.py` | 打包生成 `index.html`、`manifest.webmanifest`、`sw.js` |
| `gen_audio.py` | 生成/补全音频（已存在的跳过） |
| `gen_icons.py` | 由 `icon.svg` 生成 icon-180/192/512.png |
| `tests/test_functional.py` | Playwright 功能自测（手机仿真，离线/复习算法/重置） |
| `_screens/` | 测试截图（未入库） |

## 修改内容后重新发布

```bash
# 1. 改 data.json 里的句子（id 不要改，新增句子记得补 mp3）
python3 gen_audio.py      # 2. 补新句子的音频
python3 build.py          # 3. 重新打包
python3 tests/test_functional.py   # 4. 自测
git add -A && git commit -m "update" && git push
```

> 发音规则：`I'd like ...` 读作 /aɪd laɪk/；`n't` 结尾的句子（isn't / didn't / won't）用常速和慢速各听一遍，最容易听丢。

## 复习算法

- 新学：学习卡（英+中+提示+慢速/常速）→ 当次巩固卡（看中文说英文）
- 巩固「记住了」→ 3 天后；「有点模糊」→ 明天；「忘了」→ 当天再练一次，明天再见
- 复习：记住 → 间隔升一级（1→3→7→15→30→60→120 天）；模糊 → 保持等级，明天再见；忘了 → 回到 1 天
