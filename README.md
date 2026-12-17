# 旅行英语 · 开口就能用

手机网页 App（PWA）：215 句出国旅行英语卡片 + **33 道「开口练 · 情景问答」**（说错没关系，AI 帮你改语法、给更自然的说法）。

- 线上地址：https://hy1977-27.github.io/travel-english/
- 卡片部分单文件离线可用：全部句子和 mp3 发音（美式女声，edge-tts）内嵌在 `index.html`（约 4.8 MB）
- 开口练需要联网：iPhone 录音（m4a）→ 硅基流动 `Qwen3-ASR-1.7B` 听写 → `DeepSeek-V4.1-Flash` 批改；费用走用户自己的硅基流动账号（一个月约 2～5 元）
- 学习记录存手机浏览器 localStorage；API Key 单独存 `travel-english-sf-key`，不写进代码、不进仓库
- 添加到 iPhone 主屏幕：Safari → 分享 → 添加到主屏幕；Service Worker 离线缓存

## 目录

| 文件 | 说明 |
|---|---|
| `data.json` | 215 句卡片内容：场景、中文、英文、小提示 |
| `qa.json` | 开口练 33 题：5 组保命句 15 问 + 3 个场景各 6 问（提问/中文/小提示/句型/关键词/2 个参考答法） |
| `audio/*.mp3` | 卡片 `<id>.mp3`；提问 `Q-<qid>.mp3`；参考答法 `A-<qid>-<i>.mp3` |
| `app_template.html` | App 模板（CSS + 主逻辑，`/*__QA_CODE__*/` 注入开口练代码） |
| `qa_part.js` | 开口练逻辑：录音（MediaRecorder）、听写、AI 批改、改文字重批、再读校验、Key 设置 |
| `build.py` | 打包生成 `index.html`、`manifest.webmanifest`、`sw.js` |
| `gen_audio.py` | 生成/补全卡片 + 开口练全部音频（已存在的跳过） |
| `gen_icons.py` | 由 `icon.svg` 生成 icon-180/192/512.png |
| `tests/test_functional.py` | 卡片复习流程功能自测（手机仿真） |
| `tests/test_qa.py` | 开口练端到端自测：假麦克风播放答案 → 真实听写/批改 → 改文字 → 再读 → 完成页（需 `SILICONFLOW_API_KEY` 环境变量） |
| `_screens/` | 测试截图（未入库） |

## 修改内容后重新发布

```bash
# 1. 改 data.json / qa.json（id 不要改；新增句子/问题记得补音频）
python3 gen_audio.py                  # 2. 补新音频
python3 build.py                      # 3. 重新打包
python3 tests/test_functional.py      # 4. 自测（卡片）
SILICONFLOW_API_KEY=sk-xxx python3 tests/test_qa.py   # 5. 自测（开口练，真实调用约几分钱）
git add -A && git commit -m "update" && git push
```

## 开口练流程（v0.2）

1. 听对方问（英文大字 + 慢速/常速 + 中文 + 小提示）
2. 不会说？点「💡 不会说？看提示」：句型骨架 + 中英关键词 + 2 个参考答法（各有发音）
3. 点「🎤 点我开口说」→ 说完点「说完了，提交」（最长 20 秒自动结束）
4. 显示：我听成了… / 意思答到了没有 / 更自然可以说（可听）/ 小纠正（最多 2 条、大白话中文）
5. 「识别不准？改一下文字」可手动改转写后重新批改
6. 「🔁 照着说一遍」再录一次，与更自然的句子做词级对比，通过给「说得很顺 ✓」
7. 练习记录进 `state.qa`，并计入连续天数与累计学习天数；与 215 句卡片复习进度互不影响

## 语音接口（硅基流动）

- 直连浏览器（CORS `*`），不需要自建服务器；Key 在 App「设置 → 开口练 · 语音服务」里粘贴保存到本机
- 听写：`POST https://api.siliconflow.cn/v1/audio/transcriptions`，`model=Qwen/Qwen3-ASR-1.7B`，支持 m4a / mp3 等；¥0.00022/秒
- 批改：`POST https://api.siliconflow.cn/v1/chat/completions`，`model=deepseek-ai/DeepSeek-V4.1-Flash`，`response_format=json_object`，返回 `meaning_ok / meaning_note / praise / natural / natural_zh / alt / alt_zh / corrections`
- 提示：同账号的 `FunAudioLLM/SenseVoiceSmall` 实测识别不准且慢（14~20 秒），不要用；`Qwen3.8-27B` 等模型实测 24~43 秒，太慢
- 实测：ASR ≈ 0.45 秒，LLM ≈ 2.6 秒；一次问答不到 1 分钱
- 错误处理：401 Key 不对 / 余额不足 / 429 太频繁 / 网络断开 / 超时，都有中文提示；LLM 失败保留转写可「重新批改」

## 复习算法（215 句卡片）

- 新学：学习卡（英+中+提示+慢速/常速）→ 当次巩固卡（看中文说英文）
- 巩固「记住了」→ 3 天后；「有点模糊」→ 明天；「忘了」→ 当天再练一次，明天再见
- 复习：记住 → 间隔升一级（1→3→7→15→30→60→120 天）；模糊 → 保持等级，明天再见；忘了 → 回到 1 天
