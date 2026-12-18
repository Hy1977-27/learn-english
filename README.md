# 旅行英语 · 开口就能用

手机网页 App（PWA）：215 句出国旅行英语卡片 + **33 道单句问答** + **3 条连续对话（9/10/10 轮）**，均属「开口练」：说错没关系，AI 帮你改语法、给更自然的说法。

- 线上地址：https://hy1977-27.github.io/learn-english/
- 主体离线可用：卡片音频、提问/对方台词音频内嵌在 `index.html`（约 4.3 MB）；**参考答法音频不内嵌**，放 `audio/A-*.mp3` 按需加载（离线未缓存时自动回退手机朗读）
- 开口练需要联网：iPhone 录音（m4a）→ 硅基流动 `Qwen3-ASR-1.7B` 听写 → `DeepSeek-V4.1-Flash` 批改；费用走用户自己的硅基流动账号（一个月约 2～5 元）
- 学习记录存手机浏览器 localStorage；API Key 单独存 `travel-english-sf-key`，不写进代码、不进仓库
- 添加到 iPhone 主屏幕：Safari → 分享 → 添加到主屏幕；Service Worker 离线缓存

## 目录

| 文件 | 说明 |
|---|---|
| `data.json` | 215 句卡片内容：场景、中文、英文、小提示 |
| `qa.json` | 单句问答 33 题：5 组保命句 15 问 + 3 个场景各 6 问（提问/中文/小提示/句型/关键词/2 个参考答法） |
| `dialogue.json` | 连续对话 3 条 29 轮：入境海关 9 轮、酒店入住 10 轮、餐厅点餐 10 轮 |
| `audio/*.mp3` | 卡片 `<id>.mp3`；提问/对方台词 `Q-<id>.mp3`（内嵌）；参考答法 `A-<id>-<i>.mp3`（外置按需加载） |
| `app_template.html` | App 模板（CSS + 主逻辑，`/*__QA_CODE__*/` 注入开口练代码） |
| `qa_part.js` | 开口练逻辑：录音（MediaRecorder）、听写、AI 批改、改文字重批、再读校验、连续对话与总复盘、Key 设置 |
| `build.py` | 打包生成 `index.html`、`manifest.webmanifest`、`sw.js` |
| `gen_audio.py` | 生成/补全卡片 + 开口练全部音频（已存在的跳过） |
| `gen_icons.py` | 由 `icon.svg` 生成 icon-180/192/512.png |
| `tests/test_functional.py` | 卡片复习流程功能自测（手机仿真） |
| `tests/test_qa.py` | 单句问答端到端自测：假麦克风播放答案 → 真实听写/批改 → 改文字 → 再读 → 完成页（需 `SILICONFLOW_API_KEY` 环境变量） |
| `tests/test_dialogue.py` | 连续对话端到端自测：3 条长对话入口 → 入境海关 9 轮真实录/听写/批改 → 再读 → 总复盘 → 进度（需 `SILICONFLOW_API_KEY`） |
| `tests/test_resume.py` | 断点续练自测：酒店对话练 2 轮退出→刷新→从第 3 轮继续（带前 2 轮上下文）→聊完 10 轮看复盘；单句问答包接着练（需 `SILICONFLOW_API_KEY`） |
| `_screens/` | 测试截图（未入库） |

## 修改内容后重新发布

```bash
# 1. 改 data.json / qa.json（id 不要改；新增句子/问题记得补音频）
python3 gen_audio.py                  # 2. 补新音频
python3 build.py                      # 3. 重新打包
python3 tests/test_functional.py      # 4. 自测（卡片）
SILICONFLOW_API_KEY=pk-xxx python3 tests/test_qa.py        # 5. 自测（单句问答，真实调用约几分钱）
SILICONFLOW_API_KEY=pk-xxx python3 tests/test_dialogue.py # 6. 自测（连续对话，约 4 分钱）
git add -A && git commit -m "update" && git push
```

## 连续对话流程（v0.3 · 方式 A）

1. 开口练首页 →「连续对话 · 完整流程」→ 选一条（入境海关 9 轮 / 酒店入住 10 轮 / 餐厅点餐 10 轮）
2. 每轮：听对方说（慢速/常速 + 中文 + 小提示）→ 可看提示（句型/关键词/2 个参考答法）→ 录音提交 → 马上批改
3. 第 2 轮起顶部有「前面聊了 N 轮（点开看）」可回看对话上下文
4. 每轮可「🔁 照着说一遍」；点「下一轮 →」继续（9～10 轮一口气聊完）
5. **断点续练**：中途退出后，详情页按钮变成「继续对话（第 N 轮）」，点进去直接从第一条没练过的轮次继续；前面聊过的内容（对方台词 + 你的转写 + AI 结果）存在 `state.dlg[turnId]`，续聊时作为「前面聊了 N 轮」上下文和 AI 判断依据，最后的总复盘也包含退出前练过的轮次；想重来可点「从头重新开始」（不删已存进度）。单句问答包同理：按钮「继续练（还剩 N 题）」从第一道没练的题开始
6. 最后一轮「完成对话 ✓」→ 总复盘：聊了几轮 / 意思答到 / 再读通过 + 逐轮「对方 / 你 / 更自然 / 改」
7. 进度按轮记在 `state.dlg`（含 transcript / result / verdict / reread）；整条全部完成才在列表显示 ✓；计入连续天数与累计学习天数

- 对话批改用独立提示词 `DL_SYSTEM_PROMPT`，把之前的对话历史 + 本轮对方台词 + 参考答法一起给模型，判断「这轮有没有接上」
- 详情页的对方台词可点 🔊 试听；列表点开只读，整段必须按顺序从第 1 轮开始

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
