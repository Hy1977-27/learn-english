/* ====================== 开口练 · 情景问答（v0.2） ====================== */
var QAPACKS = QA_DATA.packs;
var QQ = {}, QPACK_OF = {};
QAPACKS.forEach(function(p){
  p.questions.forEach(function(q){ q.packId = p.id; QQ[q.id] = q; QPACK_OF[q.id] = p.id; });
});
var DLGS = DLG_DATA.dialogues;
var DLTURN = {}, DLGBY = {};
DLGS.forEach(function(d){
  DLGBY[d.id] = d;
  d.turns.forEach(function(t){ t.dlgId = d.id; DLTURN[t.id] = t; });
});
function dlgById(id){ return DLGBY[id] || null; }
function dlgTurnsDone(d){ var n = 0; d.turns.forEach(function(t){ if (state.dlg[t.id] && state.dlg[t.id].done) n++; }); return n; }
function dlgDoneCount(){ var n = 0; DLGS.forEach(function(d){ if (dlgTurnsDone(d) === d.turns.length) n++; }); return n; }
function dlgResumeIndex(d){
  var i = 0;
  while (i < d.turns.length && state.dlg[d.turns[i].id] && state.dlg[d.turns[i].id].done) i++;
  return i >= d.turns.length ? 0 : i;
}
function qaPackResumeIndex(p){
  var i = 0;
  while (i < p.questions.length && state.qa[p.questions[i].id] && state.qa[p.questions[i].id].done) i++;
  return i >= p.questions.length ? 0 : i;
}
function dlgHistoryFromState(d, upTo){
  var h = [];
  for (var j = 0; j < upTo && j < d.turns.length; j++) {
    var t = d.turns[j], st = state.dlg[t.id];
    if (st && st.done) {
      h.push({ id:t.id, transcript: st.transcript || '（之前练过）', result: st.result || null, rereadOk: !!st.reread });
    }
  }
  return h;
}
var KEY_STORE = 'travel-english-sf-key';
var SF_BASE = 'https://api.siliconflow.cn/v1';
var SF_ASR = 'Qwen/Qwen3-ASR-1.7B';
var SF_LLM = 'deepseek-ai/DeepSeek-V4.1-Flash';
var qa = null;
var rec = null;
var qaLast = null;

function packById(id){ for (var i = 0; i < QAPACKS.length; i++) if (QAPACKS[i].id === id) return QAPACKS[i]; return null; }
function getKey(){ try { return (localStorage.getItem(KEY_STORE) || '').trim(); } catch(e){ return ''; } }
function setKey(k){ try { if (k) localStorage.setItem(KEY_STORE, k); else localStorage.removeItem(KEY_STORE); } catch(e){} }
function qaTotal(){ var n = 0; QAPACKS.forEach(function(p){ n += p.questions.length; }); return n; }
function qaDoneCount(){ var n = 0; for (var k in state.qa) { if (state.qa[k] && state.qa[k].done) n++; } return n; }
function packDoneCount(p){ var n = 0; p.questions.forEach(function(q){ if (state.qa[q.id] && state.qa[q.id].done) n++; }); return n; }
function esc(s){ return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function pad2(n){ return (n < 10 ? '0' : '') + n; }

/* ---------- 首页入口 & 设置卡片 ---------- */
function qaBanner(){
  var done = qaDoneCount(), total = qaTotal();
  return '<section class="qa-banner" data-act="open-qa" role="button" tabindex="0">' +
    '<div class="qa-b-top"><span class="qa-badge">✨ 开口练 · 升级</span><span class="qa-b-count">单句 ' + done + ' / ' + total + ' · 长对话 ' + dlgDoneCount() + ' / ' + DLGS.length + '</span></div>' +
    '<div class="qa-b-title">开口练：单句问答 + 连续对话</div>' +
    '<div class="qa-b-desc">说错没关系，AI 帮你改语法、给更自然的说法</div>' +
    '<div class="qa-b-cta">去练一题 →</div>' +
  '</section>';
}

function qaSettingsCard(){
  var key = getKey();
  var ph = key ? ('已保存：' + key.slice(0, 5) + '••••' + key.slice(-4) + '（要更换就粘贴新的 Key）') : '粘贴 API Key（sk-...）';
  var ks = ui.qaKeyStatus || (key
    ? { text:'已保存 Key（只存在这台手机上，不会上传到别处）', cls:'ok' }
    : { text:'还没填写', cls:'' });
  return '<section class="set-card"><div class="set-title">开口练 · 语音服务（硅基流动）</div>' +
    '<div class="set-note key-help">开口练要用 AI 听写和批改，走你自己的硅基流动账号，按量计费，一个月大约几块钱。<br>拿 Key：打开 <b>cloud.siliconflow.cn</b> → 登录 → 找到「API 密钥」→ 新建一个密钥（名字可以写 travel-english）→ 复制 → 粘贴到下面 → 点保存。</div>' +
    '<input id="sf-key-input" class="key-input" type="password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="' + esc(ph) + '">' +
    '<div class="key-row"><button class="btn ghost" data-act="qa-key-save">保存 Key</button><button class="btn ghost" data-act="qa-key-test">测试连接</button></div>' +
    '<div class="key-status' + (ks.cls ? ' ' + ks.cls : '') + '" id="qa-key-status">' + esc(ks.text) + '</div>' +
    (key ? '<button class="key-clear" data-act="qa-key-clear">清除已保存的 Key</button>' : '') +
  '</section>';
}
function setKeyStatus(text, cls){
  ui.qaKeyStatus = { text:text, cls:cls || '' };
  var el = document.getElementById('qa-key-status');
  if (el) { el.textContent = text; el.className = 'key-status' + (cls ? ' ' + cls : ''); }
}
function qaKeySave(){
  var inp = document.getElementById('sf-key-input');
  var v = inp ? inp.value.trim() : '';
  if (!v) { toast(getKey() ? '没有新内容，原来的 Key 保留着' : '先把 API Key 粘贴进来'); return; }
  if (v.length < 12 || /\s/.test(v)) { toast('这个 Key 看起来不太对，检查一下有没有复制完整'); return; }
  setKey(v);
  ui.qaKeyStatus = { text:'已保存 ✓ 现在可以去「开口练」了', cls:'ok' };
  render(true);
  toast('Key 已保存');
}
function qaKeyTest(){
  var inp = document.getElementById('sf-key-input');
  var v = inp ? inp.value.trim() : '';
  var key = v || getKey();
  if (!key) { setKeyStatus('先粘贴 Key 再测试', 'err'); return; }
  setKeyStatus('正在测试连接…', '');
  fetchWithTimeout(SF_BASE + '/models', { method:'GET', headers:{ 'Authorization':'Bearer ' + key } }, 15000).then(function(r){
    if (r.ok) {
      if (v && !getKey()) setKeyStatus('连接正常 ✓ 别忘了点「保存 Key」', 'ok');
      else setKeyStatus('连接正常 ✓ 这个 Key 可以用了', 'ok');
    } else if (r.status === 401) setKeyStatus('Key 不对（401）：检查一下有没有复制完整', 'err');
    else setKeyStatus('连接失败（' + r.status + '），稍后再试', 'err');
  }).catch(function(err){ setKeyStatus('连不上硅基流动：' + qaErrText(err), 'err'); });
}

/* ---------- 开口练首页 / 题包页 ---------- */
function renderQA(){
  var total = qaTotal(), done = qaDoneCount(), hasKey = !!getKey();
  var ess = QAPACKS.filter(function(p){ return p.group === 'essentials'; });
  var scn = QAPACKS.filter(function(p){ return p.group === 'scenes'; });
  var dlgRows = DLGS.map(function(d){
    var n = d.turns.length, dn = dlgTurnsDone(d);
    var right = dn === n ? '<span class="check">✓</span>' : '<span class="chev">›</span>';
    return '<button class="row" data-act="dlg-open-pack" data-id="' + d.id + '"><span class="emoji qa-emoji">' + d.emoji + '</span>' +
      '<span class="row-main"><span class="row-title">' + esc(d.title) + '</span><span class="row-sub">' + n + ' 轮对话 · 已完成 ' + dn + ' / ' + n + ' 轮</span></span>' +
      '<span class="row-right">' + right + '</span></button>';
  }).join('');
  function row(p){
    var n = p.questions.length, dn = packDoneCount(p);
    var right = dn === n ? '<span class="check">✓</span>' : '<span class="chev">›</span>';
    return '<button class="row" data-act="qa-open-pack" data-id="' + p.id + '"><span class="emoji qa-emoji">' + p.emoji + '</span>' +
      '<span class="row-main"><span class="row-title">' + esc(p.title) + '</span><span class="row-sub">' + n + ' 个问题 · 已练 ' + dn + ' / ' + n + '</span></span>' +
      '<span class="row-right">' + right + '</span></button>';
  }
  var keyBox = hasKey
    ? '<div class="qa-ok">语音服务已就绪 ✓ <span>用你的硅基流动账号计费</span></div>'
    : '<div class="qa-warn"><div><b>还差一步：</b>先在「设置」里填写硅基流动 API Key，才能开口练。</div><button class="btn primary small" data-act="qa-go-settings">去设置</button></div>';
  return '<div class="sub-top"><button class="back-btn" data-act="back">‹ 返回</button><div class="sub-title">开口练 · 情景问答</div></div>' +
    '<section class="qa-intro"><div class="qa-intro-title">对方开口，你也开口答</div>' +
      '<div class="qa-intro-desc">单句问答 + 连续对话都在这。说错没关系：AI 会听懂你的意思，帮你改语法，再给你一句更自然的说法。</div>' +
      '<div class="qa-steps"><span>① 听对方说</span><span>② 点麦克风开口说</span><span>③ 看 AI 怎么改</span><span>④ 照着再说一遍</span></div>' +
      '<div class="qa-prog"><span>单句 ' + done + ' / ' + total + ' · 长对话 ' + dlgDoneCount() + ' / ' + DLGS.length + '</span><div class="mp-bar"><i style="width:' + (total ? Math.round((done + dlgDoneCount() * 6) / (total + DLGS.length * 6) * 100) : 0) + '%"></i></div></div>' +
    '</section>' + keyBox +
    '<div class="sec-head"><div><div class="sec-title">连续对话 · 完整流程 <span class="new-tag">新</span></div><div class="sec-desc">一整段聊下来，每轮马上批改，聊完还有总复盘</div></div></div>' +
    '<div class="list-card">' + dlgRows + '</div>' +
    '<div class="sec-head"><div><div class="sec-title">单句问答</div><div class="sec-desc">一题一句，先把常用句子练熟（33 题）</div></div></div>' +
    '<div class="mini-head">保命 50 句</div>' +
    '<div class="list-card">' + ess.map(row).join('') + '</div>' +
    '<div class="mini-head">旅行场景</div>' +
    '<div class="list-card">' + scn.map(row).join('') + '</div>' +
    '<div class="qa-foot-note">需要联网：录音会发给硅基流动做听写和批改，本 App 不留存你的录音。<br>第一次点麦克风会弹出「允许使用麦克风」，点允许就好。</div>';
}

function renderQAPack(id){
  var p = packById(id); if (!p) return renderQA();
  var dn = packDoneCount(p), n = p.questions.length, hasKey = !!getKey();
  var rows = p.questions.map(function(q, k){
    var st = state.qa[q.id], pill;
    if (st && st.done) pill = '<span class="st st-ok">练过' + (st.reread ? ' · 再读✓' : '') + '</span>';
    else pill = '<span class="st st-new">未练</span>';
    return '<div class="li"><button class="li-main" data-act="qa-open-q" data-id="' + q.id + '"><span class="li-no">' + pad2(k + 1) + '</span>' +
      '<span class="li-txt"><span class="row-zh">' + esc(q.q_zh) + '</span><span class="row-en">' + esc(q.q_en) + '</span></span></button>' +
      '<span class="li-right">' + pill + '<button class="li-play" data-act="play" data-id="Q_' + q.id + '" aria-label="播放">🔊</button></span></div>';
  }).join('');
  var startIdx = qaPackResumeIndex(p);
  var label = dn === 0 ? '开始练（共 ' + n + ' 题）' : (dn < n ? '继续练（还剩 ' + (n - dn) + ' 题）' : '再练一遍（共 ' + n + ' 题）');
  var ghost = (dn > 0 && dn < n) ? '<button class="btn ghost wide" style="margin-top:10px" data-act="qa-restart-pack" data-id="' + p.id + '">从头开始练</button>' : '';
  var warn = hasKey ? '' : '<div class="qa-warn"><div><b>还差一步：</b>先在「设置」里填写硅基流动 API Key，才能开口练。</div><button class="btn primary small" data-act="qa-go-settings">去设置</button></div>';
  return '<div class="sub-top"><button class="back-btn" data-act="back">‹ 返回</button></div>' +
    '<section class="scene-head">' +
      '<div class="scene-emoji qa-emoji">' + p.emoji + '</div>' +
      '<h1 class="scene-title">' + esc(p.title) + '</h1>' +
      '<div class="scene-note">' + esc(p.note) + '</div>' +
      '<div class="mini-prog"><div class="mp-bar"><i style="width:' + Math.round(dn / n * 100) + '%"></i></div><span>已练 ' + dn + ' / ' + n + ' 题</span></div>' +
      '<button class="btn primary big" data-act="qa-start-pack" data-id="' + p.id + '">' + label + '</button>' + ghost +
    '</section>' + warn +
    '<div class="list-card li-card">' + rows + '</div>' +
    '<div class="hint-line">点问题可以单独练这一题；点 🔊 可以先听对方怎么问</div>';
}

function renderDlgPack(id){
  var d = dlgById(id); if (!d) return renderQA();
  var n = d.turns.length, dn = dlgTurnsDone(d), hasKey = !!getKey();
  var rows = d.turns.map(function(t, k){
    var st = state.dlg[t.id], pill;
    if (st && st.done) pill = '<span class="st st-ok">已过' + (st.reread ? ' · 再读✓' : '') + '</span>';
    else pill = '<span class="st st-new">未练</span>';
    return '<div class="li"><div class="li-main li-static"><span class="li-no">' + pad2(k + 1) + '</span>' +
      '<span class="li-txt"><span class="row-zh">' + esc(t.q_en) + '</span><span class="row-en">' + esc(t.q_zh) + '</span></span></div>' +
      '<span class="li-right">' + pill + '<button class="li-play" data-act="play" data-id="Q_' + t.id + '" aria-label="播放">🔊</button></span></div>';
  }).join('');
  var startIdx = dlgResumeIndex(d);
  var label = dn === 0 ? '开始对话（共 ' + n + ' 轮）' : (dn < n ? '继续对话（第 ' + (startIdx + 1) + ' 轮）' : '再聊一遍（共 ' + n + ' 轮）');
  var ghost = (dn > 0 && dn < n) ? '<button class="btn ghost wide" style="margin-top:10px" data-act="dlg-restart" data-id="' + d.id + '">从头重新开始</button>' : '';
  var warn = hasKey ? '' : '<div class="qa-warn"><div><b>还差一步：</b>先在「设置」里填写硅基流动 API Key，才能开口练。</div><button class="btn primary small" data-act="qa-go-settings">去设置</button></div>';
  return '<div class="sub-top"><button class="back-btn" data-act="back">‹ 返回</button></div>' +
    '<section class="scene-head">' +
      '<div class="scene-emoji qa-emoji">' + d.emoji + '</div>' +
      '<h1 class="scene-title">' + esc(d.title) + '</h1>' +
      '<div class="scene-note">' + esc(d.note) + '</div>' +
      '<div class="mini-prog"><div class="mp-bar"><i style="width:' + Math.round(dn / n * 100) + '%"></i></div><span>已完成 ' + dn + ' / ' + n + ' 轮</span></div>' +
      '<button class="btn primary big" data-act="dlg-start" data-id="' + d.id + '">' + label + '</button>' + ghost +
    '</section>' + warn +
    '<div class="list-card li-card">' + rows + '</div>' +
    '<div class="hint-line">退出后会从上次停下的那一轮接着聊；点 🔊 可以先听对方要说什么</div>';
}

/* ---------- 开口练 · 答题会话 ---------- */
function qaStart(packId, qids, prevView, startIndex){
  if (rec) stopRecSilently();
  qids = qids.slice();
  var si = startIndex || 0; if (si < 0 || si >= qids.length) si = 0;
  qa = { kind:'single', packId:packId, qids:qids, i:si, phase:'ask', hintOpen:false, recMode:null,
         transcript:'', transcript2:'', result:null, recheck:null, error:'', editOpen:false,
         stageText:'', curDone:false, curRereadOk:false, history:[], curEntry:null,
         stats:{ practiced:0, corrected:0, off:0, rereadOk:0 } };
  view = { name:'qa_session', back: prevView || { name:'qa_pack', id:packId, back:{ name:'qa' } } };
  render();
  playAudio('Q_' + qa.qids[qa.i], false);
}
function dlgStart(dlgId, prevView, startIndex){
  if (rec) stopRecSilently();
  var d = dlgById(dlgId); if (!d) return;
  var si = startIndex || 0; if (si < 0 || si >= d.turns.length) si = 0;
  qa = { kind:'dialogue', dlgId:dlgId, packId:null, qids:d.turns.map(function(t){ return t.id; }), i:si, phase:'ask', hintOpen:false, recMode:null,
         transcript:'', transcript2:'', result:null, recheck:null, error:'', editOpen:false,
         stageText:'', curDone:false, curRereadOk:false, history:dlgHistoryFromState(d, si), curEntry:null,
         stats:{ practiced:0, corrected:0, off:0, rereadOk:0 } };
  view = { name:'qa_session', back: prevView || { name:'dlg_pack', id:dlgId, back:{ name:'qa' } } };
  render();
  playAudio('Q_' + qa.qids[qa.i], false);
}
function qaLeave(){
  if (rec) stopRecSilently();
  rec = null;
  var b = (view && view.back) || { name:'qa' };
  qa = null;
  view = b;
  render();
}
function qaNext(){
  if (!qa) return;
  if (rec) stopRecSilently();
  var isDlg = qa.kind === 'dialogue';
  if (isDlg && qa.curEntry) { qa.history.push(qa.curEntry); qa.curEntry = null; }
  if (qa.i + 1 >= qa.qids.length) {
    if (isDlg) {
      qaLast = { kind:'dialogue', dlgId:qa.dlgId, qids:qa.qids.slice(), stats:qa.stats, streak:shownStreak(), date:today(), history:qa.history.slice() };
      qa = null;
      view = { name:'qa_done', summary:qaLast, back:{ name:'dlg_pack', id:qaLast.dlgId, back:{ name:'qa' } } };
      render();
      return;
    }
    qaLast = { kind:'single', packId:qa.packId, qids:qa.qids.slice(), stats:qa.stats, streak:shownStreak(), date:today() };
    qa = null;
    view = { name:'qa_done', summary:qaLast, back:{ name:'qa_pack', id:qaLast.packId, back:{ name:'qa' } } };
    render();
    return;
  }
  qa.i++;
  qa.phase = 'ask'; qa.hintOpen = false; qa.recMode = null; qa.transcript = ''; qa.transcript2 = '';
  qa.result = null; qa.recheck = null; qa.error = ''; qa.editOpen = false; qa.curDone = false; qa.curRereadOk = false; qa.curEntry = null;
  render();
  playAudio('Q_' + qa.qids[qa.i], false);
}

function renderQASession(){
  if (!qa) return renderQA();
  var isDlg = qa.kind === 'dialogue';
  var q = isDlg ? DLTURN[qa.qids[qa.i]] : QQ[qa.qids[qa.i]];
  var p = isDlg ? dlgById(qa.dlgId) : packById(q.packId);
  var total = qa.qids.length, pct = Math.round(qa.i / total * 100);
  var tag = '<div class="scene-tag">' + p.emoji + ' ' + esc(p.title) + '</div>';
  var body = '', foot = '';
  var errBox = qa.error ? '<div class="qa-error">' + esc(qa.error) + '</div>' : '';
  var hasKey = !!getKey();
  var lastQ = (qa.i === total - 1);
  var enCls = 'en' + (q.q_en.length > 46 ? ' en-long' : '');
  var nextLabel = lastQ ? (isDlg ? '完成对话 ✓' : '完成 ✓') : (isDlg ? '下一轮 →' : '下一题 →');
  var histHtml = '';
  if (isDlg && qa.history && qa.history.length) {
    var hlines = qa.history.map(function(h){
      var ht = DLTURN[h.id];
      return '<div class="dlg-h-item"><div class="dlg-h-npc"><span class="who">对方</span>' + esc(ht.q_en) + '</div>' +
        '<div class="dlg-h-you"><span class="who me">你</span>' + esc(h.transcript) + '</div></div>';
    }).join('');
    histHtml = '<details class="dlg-prev"><summary>前面聊了 ' + qa.history.length + ' 轮（点开看）</summary>' + hlines + '</details>';
  }

  if (qa.phase === 'ask') {
    var hintHtml = '';
    if (qa.hintOpen) {
      var refs = q.answers.map(function(a, idx){
        return '<div class="ref-ans"><div class="ref-txt"><div class="ref-en">' + esc(a.en) + '</div><div class="ref-zh">' + esc(a.zh) + '</div></div>' +
          '<button class="ref-play" data-act="play" data-id="A_' + q.id + '_' + idx + '" data-slow="0" aria-label="播放">🔊</button></div>';
      }).join('');
      hintHtml = '<div class="hint-panel"><div class="hint-h">可以这样说（听了再答也行）</div>' +
        '<div class="hint-frames">' + (q.hints || []).map(function(h){ return '<span>' + esc(h) + '</span>'; }).join('') + '</div>' +
        (q.keys && q.keys.length ? '<div class="hint-keys"><b>关键词</b>　' + q.keys.map(function(k){ return esc(k); }).join('　·　') + '</div>' : '') +
        refs + (q.answers_tip ? '<div class="ref-tip">小提示：' + esc(q.answers_tip) + '</div>' : '') + '</div>';
    }
    body = histHtml + '<div class="card qa-q-card">' + tag +
        '<div class="qa-prompt">' + (isDlg ? '对方说' : '对方用英文问你') + '</div>' +
        '<div class="' + enCls + '">' + esc(q.q_en) + '</div>' + audioRow('Q_' + q.id) +
        '<div class="zh qa-zh">' + esc(q.q_zh) + '</div>' +
        '<div class="tip"><span class="tip-k">小提示</span>' + esc(q.tip) + '</div>' +
      '</div>' + hintHtml + errBox;
    var hintBtn = '<button class="btn hint-btn" data-act="qa-toggle-hint">' + (qa.hintOpen ? '收起提示' : '💡 不会说？看提示') + '</button>';
    if (!hasKey) {
      foot = '<div class="ask-actions">' + hintBtn + '<div class="qa-warn" style="margin-top:0"><div><b>还差一步：</b>先在「设置」里填写硅基流动 API Key，才能开口练。</div><button class="btn primary small" data-act="qa-go-settings">去设置</button></div></div>';
    } else {
      foot = '<div class="ask-actions">' + hintBtn +
        '<button class="btn primary record-btn" data-act="qa-record" data-mode="answer">🎤 点我开口说</button></div>' +
        '<div class="ask-tip">说完后再点一下结束 · 最多 20 秒</div>';
    }
  } else if (qa.phase === 'recording') {
    if (qa.recMode === 'reread' && qa.result) {
      body = '<div class="card qa-q-card">' + tag +
        '<div class="qa-prompt">照着这句说</div>' +
        '<div class="fb-nat-en">' + esc(qa.result.natural) + '</div>' +
        (qa.result.natural_zh ? '<div class="fb-nat-zh">' + esc(qa.result.natural_zh) + '</div>' : '') +
        '<div class="rec-box"><div class="rec-pulse">🎤</div><div class="rec-time" id="rec-time">0:00</div><div class="rec-label" id="rec-label">正在准备麦克风…</div></div>' +
      '</div>';
    } else {
      body = '<div class="card qa-q-card">' + tag +
        '<div class="qa-prompt">你的回答</div>' +
        '<div class="' + enCls + '">' + esc(q.q_en) + '</div>' +
        '<div class="zh qa-zh">' + esc(q.q_zh) + '</div>' +
        '<div class="rec-box"><div class="rec-pulse">🎤</div><div class="rec-time" id="rec-time">0:00</div><div class="rec-label" id="rec-label">正在准备麦克风…</div></div>' +
      '</div>';
    }
    foot = '<button class="btn danger big" data-act="qa-stop-record">说完了，提交</button><div class="ask-tip">最多 20 秒，会自动结束</div>';
  } else if (qa.phase === 'processing' || qa.phase === 'rechecking') {
    var stage = qa.stageText || '马上就好…';
    var tr = (qa.phase === 'processing' && qa.transcript) ? '<div class="stage-transcript">我听成了：' + esc(qa.transcript) + '</div>' : '';
    body = '<div class="card qa-process-card"><div class="spinner"></div><div class="stage-text">' + esc(stage) + '</div>' + tr + '<div class="stage-sub">别急，马上就好</div></div>';
  } else if (qa.phase === 'feedback') {
    if (!qa.result) {
      body = '<div class="card qa-fb-card">' + tag +
        '<div class="fb-heard"><div class="fb-label">我听成了</div><div class="fb-transcript">' + esc(qa.transcript) + '</div></div>' +
        errBox +
        '<div class="qa-retry-row"><button class="btn primary" data-act="qa-retry-llm">重新批改</button><button class="btn ghost" data-act="qa-redo-answer">重录一遍</button></div>' +
      '</div>';
    } else {
      var r = qa.result;
      var corrHtml;
      if (!r.corrections || !r.corrections.length) {
        corrHtml = '<div class="fb-good">这句话没什么毛病，可以直接用 ✓</div>';
      } else {
        corrHtml = '<div class="fb-block fb-fix"><div class="fb-label">小纠正</div>' + r.corrections.map(function(c){
          return '<div class="fix-item"><div class="fix-diff"><s>' + esc(c.wrong) + '</s> → <b>' + esc(c.right) + '</b></div>' + (c.why ? '<div class="fix-why">' + esc(c.why) + '</div>' : '') + '</div>';
        }).join('') + '</div>';
      }
      var editHtml = qa.editOpen
        ? '<div class="edit-box"><textarea id="fb-edit" rows="2">' + esc(qa.transcript) + '</textarea><div class="edit-btns"><button class="btn ghost small" data-act="qa-edit-cancel">取消</button><button class="btn primary small" data-act="qa-edit-save">用这段文字重新批改</button></div></div>'
        : '<button class="fb-edit-link" data-act="qa-edit-open">识别不准？改一下文字</button>';
      body = '<div class="card qa-fb-card">' + tag +
        '<div class="fb-heard"><div class="fb-label">我听成了</div><div class="fb-transcript">' + esc(qa.transcript) + '</div>' + editHtml + '</div>' +
        '<div class="fb-meaning ' + (r.meaning_ok ? 'ok' : 'off') + '"><b>' + (r.meaning_ok ? '意思答到了 ✓' : '还没答到点上') + '</b><span>' + esc(r.meaning_note || (r.meaning_ok ? '对方能听懂你的意思。' : '看看下面的说法，再试一次。')) + '</span></div>' +
        (r.praise ? '<div class="fb-praise">👍 ' + esc(r.praise) + '</div>' : '') +
        '<div class="fb-block"><div class="fb-label">更自然可以说</div>' +
          '<div class="fb-nat-en">' + esc(r.natural) + '</div>' +
          (r.natural_zh ? '<div class="fb-nat-zh">' + esc(r.natural_zh) + '</div>' : '') +
          '<div class="audio-row fb-audio"><button class="audio-btn" data-act="qa-play-nat">🔊 听这句</button>' + (r.alt ? '<button class="audio-btn" data-act="qa-play-alt">🔊 另一种说法</button>' : '') + '</div>' +
          (r.alt ? '<div class="fb-alt"><span>也可以说：</span>' + esc(r.alt) + (r.alt_zh ? '<em>' + esc(r.alt_zh) + '</em>' : '') + '</div>' : '') +
        '</div>' + corrHtml +
      '</div>' + errBox;
      foot = '<div class="qa-feedback-foot"><button class="btn ghost" data-act="qa-next">' + nextLabel + '</button>' +
        '<button class="btn primary" data-act="qa-record" data-mode="reread">🔁 照着说一遍</button></div>';
    }
  } else if (qa.phase === 'recheck') {
    var ck = qa.recheck || { ok:false, missing:[], heard:'' };
    var r2 = qa.result || { natural:'', natural_zh:'' };
    var resHtml;
    if (ck.ok) resHtml = '<div class="recheck-ok">🎉 说得很顺，这句过关！</div>';
    else resHtml = '<div class="recheck-miss"><b>还差一点</b><span>没听清：' + (ck.missing || []).map(function(w){ return '<em>' + esc(w) + '</em>'; }).join(' ') + '</span><div class="recheck-tip">没关系，再听一遍标准说法，慢慢读。</div></div>';
    body = '<div class="card qa-fb-card">' + tag +
      '<div class="fb-block fb-first"><div class="fb-label">这句更自然</div><div class="fb-nat-en">' + esc(r2.natural) + '</div>' + (r2.natural_zh ? '<div class="fb-nat-zh">' + esc(r2.natural_zh) + '</div>' : '') + '</div>' +
      '<div class="fb-block fb-heard"><div class="fb-label">我听成了</div><div class="fb-transcript">' + esc(ck.heard || '（没听到声音）') + '</div></div>' +
      resHtml +
      '<div class="audio-row fb-audio"><button class="audio-btn" data-act="qa-play-nat">🔊 听标准说法</button></div>' +
    '</div>' + errBox;
    foot = '<div class="qa-feedback-foot"><button class="btn ghost" data-act="qa-next">' + nextLabel + '</button>' +
      '<button class="btn primary" data-act="qa-record" data-mode="reread">🔁 再说一遍</button></div>';
  }
  var headLabel = (isDlg ? '连续对话 ' : '开口练 ') + (qa.i + 1) + ' / ' + total;
  if (qa.phase === 'processing' || qa.phase === 'rechecking') {
    return '<div class="session qa-session">' +
      '<div class="s-top"><button class="s-exit" data-act="back">‹ 退出</button><div class="s-phase">' + headLabel + '</div><button class="s-silent" data-act="silent-help">没声音？</button></div>' +
      '<div class="s-bar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="s-body">' + body + '</div>' +
    '</div>';
  }
  return '<div class="session qa-session">' +
    '<div class="s-top"><button class="s-exit" data-act="back">‹ 退出</button><div class="s-phase">' + headLabel + '</div><button class="s-silent" data-act="silent-help">没声音？</button></div>' +
    '<div class="s-bar"><i style="width:' + pct + '%"></i></div>' +
    '<div class="s-body">' + body + '</div>' +
    (foot ? '<div class="s-foot">' + foot + '</div>' : '') +
  '</div>';
}

function renderQADone(sm){
  if (!sm) return renderQA();
  var p = packById(sm.packId) || { title:'开口练', emoji:'🎉' };
  var total = sm.qids.length;
  var doneNow = 0, okCount = 0, rereadCnt = 0;
  sm.qids.forEach(function(id){
    var st = state.qa[id];
    if (st && st.done) { doneNow++; if (st.verdict === 'ok') okCount++; if (st.reread) rereadCnt++; }
  });
  if (doneNow === 0) doneNow = sm.stats.practiced || 0;
  if (rereadCnt === 0) rereadCnt = sm.stats.rereadOk || 0;
  var note;
  if (sm.stats.corrected > 0) note = '有 ' + sm.stats.corrected + ' 题 AI 给了更自然的说法，能记住 1 个就赚了。';
  else if (doneNow > 0) note = '每句都答在点上，状态不错！';
  else note = '慢慢来，下次接着练。';
  return '<div class="done-wrap">' +
    '<div class="done-emoji">🎉</div>' +
    '<h1 class="done-title">练完啦！</h1>' +
    '<div class="done-sub">' + esc(p.emoji + ' ' + p.title) + ' · 共 ' + total + ' 题</div>' +
    '<div class="done-tiles">' +
      '<div class="tile"><b>' + doneNow + ' / ' + total + '</b><span>已练几题</span></div>' +
      '<div class="tile"><b>' + okCount + '</b><span>意思答到</span></div>' +
      '<div class="tile"><b>' + rereadCnt + '</b><span>再读通过</span></div>' +
    '</div>' +
    '<div class="done-note good">' + note + '</div>' +
    '<div class="done-next">明天再来练，开口会越来越顺</div>' +
    '<button class="btn primary big" data-act="qa-done-home">回到首页</button>' +
    '<button class="btn ghost wide" style="margin-top:10px" data-act="qa-again">再练一遍</button>' +
  '</div>';
}

function renderDlgRecap(sm){
  if (!sm) return renderQA();
  var d = dlgById(sm.dlgId) || { title:'连续对话', emoji:'🎉' };
  var total = sm.qids.length;
  var histAll = sm.history || [];
  var doneCount = histAll.length || (sm.stats.practiced || 0);
  if (doneCount === 0) doneCount = sm.stats.practiced || 0;
  var okCount = 0, rereadCnt = 0;
  histAll.forEach(function(h){
    var st = state.dlg[h.id];
    if ((st && st.verdict === 'ok') || (!st && h.result && h.result.meaning_ok)) okCount++;
    if ((st && st.reread) || h.rereadOk) rereadCnt++;
  });
  var items = histAll.map(function(h, idx){
    var t = DLTURN[h.id], r = h.result || {};
    var corr = '';
    if (r.corrections && r.corrections.length) {
      corr = '<div class="recap-fix">' + r.corrections.map(function(c){
        return '<div>改：<s>' + esc(c.wrong) + '</s> → <b>' + esc(c.right) + '</b></div>';
      }).join('') + '</div>';
    }
    return '<div class="recap-item">' +
      '<div class="recap-no">第 ' + (idx + 1) + ' 轮' + (h.rereadOk ? ' · 再读✓' : '') + '</div>' +
      '<div class="recap-row npc"><span class="who">对方</span><div>' + esc(t.q_en) + '<em>' + esc(t.q_zh) + '</em></div></div>' +
      '<div class="recap-row you"><span class="who me">你</span><div>' + esc(h.transcript) + '</div></div>' +
      (r.natural ? '<div class="recap-row nat"><span class="who nat">更自然</span><div>' + esc(r.natural) + (r.natural_zh ? '<em>' + esc(r.natural_zh) + '</em>' : '') + '</div></div>' : '') +
      corr +
    '</div>';
  }).join('');
  return '<div class="done-wrap dlg-recap">' +
    '<div class="done-emoji">🎉</div>' +
    '<h1 class="done-title">整段对话完成！</h1>' +
    '<div class="done-sub">' + esc(d.emoji + ' ' + d.title) + ' · 共 ' + total + ' 轮</div>' +
    '<div class="done-tiles">' +
      '<div class="tile"><b>' + doneCount + ' / ' + total + '</b><span>聊了几轮</span></div>' +
      '<div class="tile"><b>' + okCount + '</b><span>意思答到</span></div>' +
      '<div class="tile"><b>' + rereadCnt + '</b><span>再读通过</span></div>' +
    '</div>' +
    '<div class="recap-title">整段对话复盘</div>' +
    '<div class="recap-list">' + items + '</div>' +
    '<div class="done-next">明天再聊一遍，整段流程会更顺</div>' +
    '<button class="btn primary big" data-act="qa-done-home">回到首页</button>' +
    '<button class="btn ghost wide" style="margin-top:10px" data-act="qa-again">再聊一遍</button>' +
  '</div>';
}

/* ---------- 点击分发 ---------- */
function qaClick(act, el){
  var id = el.getAttribute('data-id');
  if (act === 'open-qa') { view = { name:'qa', back:{ name:'home' } }; render(); return true; }
  if (act === 'qa-go-settings') {
    var backView = (view && view.name === 'qa_session') ? { name:'qa_session' }
      : ((view && view.name === 'dlg_pack') ? { name:'dlg_pack', id:view.id, back:{ name:'qa' } } : { name:'qa' });
    view = { name:'settings', back:backView }; render(); return true;
  }
  if (act === 'dlg-open-pack') { view = { name:'dlg_pack', id:id, back:{ name:'qa' } }; render(); return true; }
  if (act === 'dlg-start') {
    var dsel = dlgById(id);
    if (dsel) dlgStart(id, { name:'dlg_pack', id:id, back:{ name:'qa' } }, dlgResumeIndex(dsel));
    return true;
  }
  if (act === 'dlg-restart') { dlgStart(id, { name:'dlg_pack', id:id, back:{ name:'qa' } }, 0); return true; }
  if (act === 'qa-open-pack') { view = { name:'qa_pack', id:id, back:{ name:'qa' } }; render(); return true; }
  if (act === 'qa-start-pack') {
    var p = packById(id);
    if (p) qaStart(id, p.questions.map(function(q){ return q.id; }), { name:'qa_pack', id:id, back:{ name:'qa' } }, qaPackResumeIndex(p));
    return true;
  }
  if (act === 'qa-restart-pack') {
    var pr = packById(id);
    if (pr) qaStart(id, pr.questions.map(function(q){ return q.id; }), { name:'qa_pack', id:id, back:{ name:'qa' } }, 0);
    return true;
  }
  if (act === 'qa-open-q') { qaStart(QPACK_OF[id], [id], { name:'qa_pack', id:QPACK_OF[id], back:{ name:'qa' } }, 0); return true; }
  if (act === 'back' && view.name === 'qa_session') { qaLeave(); return true; }
  if (act === 'qa-toggle-hint') { if (qa) { qa.hintOpen = !qa.hintOpen; render(true); } return true; }
  if (act === 'qa-record') { qaBeginRecord(el.getAttribute('data-mode') === 'reread' ? 'reread' : 'answer'); return true; }
  if (act === 'qa-stop-record') { stopRecording(); return true; }
  if (act === 'qa-next') { qaNext(); return true; }
  if (act === 'qa-edit-open') { if (qa) { qa.editOpen = true; render(true); } return true; }
  if (act === 'qa-edit-cancel') { if (qa) { qa.editOpen = false; render(true); } return true; }
  if (act === 'qa-edit-save') { qaEditSave(); return true; }
  if (act === 'qa-retry-llm') { qaRetryLLM(); return true; }
  if (act === 'qa-redo-answer') {
    if (qa) { qa.phase = 'ask'; qa.transcript = ''; qa.result = null; qa.recheck = null; qa.error = ''; qa.editOpen = false; render(); }
    return true;
  }
  if (act === 'qa-play-nat') { if (qa && qa.result) speakText(qa.result.natural, 0.88); return true; }
  if (act === 'qa-play-alt') { if (qa && qa.result && qa.result.alt) speakText(qa.result.alt, 0.88); return true; }
  if (act === 'qa-key-save') { qaKeySave(); return true; }
  if (act === 'qa-key-test') { qaKeyTest(); return true; }
  if (act === 'qa-key-clear') { setKey(''); ui.qaKeyStatus = null; render(true); toast('已清除保存的 Key'); return true; }
  if (act === 'qa-done-home') { view = { name:'home' }; render(); return true; }
  if (act === 'qa-again') {
    if (qaLast) {
      if (qaLast.kind === 'dialogue') dlgStart(qaLast.dlgId, { name:'dlg_pack', id:qaLast.dlgId, back:{ name:'qa' } }, 0);
      else qaStart(qaLast.packId, qaLast.qids, { name:'qa_pack', id:qaLast.packId, back:{ name:'qa' } }, 0);
    }
    return true;
  }
  if (act === 'qa-done-pack') { if (qaLast) { view = { name:'qa_pack', id:qaLast.packId, back:{ name:'qa' } }; render(); } return true; }
  return false;
}
function qaInput(e){ /* 目前没有需要实时响应的输入框 */ }

/* ---------- 录音 ---------- */
function pickMime(){
  var cands = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
  for (var i = 0; i < cands.length; i++) { try { if (MediaRecorder.isTypeSupported(cands[i])) return cands[i]; } catch(e){} }
  return '';
}
function recExt(mime){
  if (/mp4|m4a|aac/i.test(mime)) return 'm4a';
  if (/ogg/i.test(mime)) return 'ogg';
  return 'webm';
}
function recErrText(err){
  var n = (err && err.name) || '';
  if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') return '没拿到麦克风权限：点弹窗里的「允许」；如果之前点过不允许，到 iPhone「设置」里打开这个 App 的麦克风权限。';
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError') return '没找到麦克风，检查手机是不是连着耳机。';
  if (n === 'NotReadableError' || n === 'TrackStartError') return '麦克风正被别的 App 占用，关掉通话或录音的 App 再试。';
  return '打不开麦克风：' + ((err && err.message) || '再试一次') + '。';
}
function qaBeginRecord(mode){
  if (!qa) return;
  if (!getKey()) { toast('先去「设置」里填好语音服务的 API Key'); return; }
  if (rec && rec.active) return;
  if (view.name !== 'qa_session') return;
  qa.error = ''; qa.editOpen = false; qa.recMode = mode; qa.phase = 'recording'; qa.transcript2 = ''; qa.recheck = null;
  render();
  startRecording();
}
function startRecording(){
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
    qaRecordFail('这个浏览器不支持录音，请用 iPhone 的 Safari 打开这个网页。'); return;
  }
  navigator.mediaDevices.getUserMedia({ audio:{ echoCancellation:true, noiseSuppression:true, autoGainControl:true } }).then(function(stream){
    if (!qa || qa.phase !== 'recording') { try { stream.getTracks().forEach(function(t){ t.stop(); }); } catch(e){} return; }
    var mime = pickMime();
    var mr;
    try { mr = mime ? new MediaRecorder(stream, { mimeType:mime }) : new MediaRecorder(stream); }
    catch(e1){
      try { mr = new MediaRecorder(stream); }
      catch(e2){ try { stream.getTracks().forEach(function(t){ t.stop(); }); } catch(e3){} qaRecordFail('录音初始化失败，再试一次。'); return; }
    }
    rec = { active:true, mr:mr, stream:stream, chunks:[], startedAt:Date.now(), mime:(mr.mimeType || mime || ''), tick:null, maxTimer:null };
    mr.ondataavailable = function(ev){ if (ev.data && ev.data.size > 0) rec.chunks.push(ev.data); };
    mr.onstop = function(){ handleRecStop(); };
    mr.onerror = function(){
      try { if (rec && rec.stream) rec.stream.getTracks().forEach(function(t){ t.stop(); }); } catch(e){}
      qaRecordFail('录音出了点问题，再试一次。');
    };
    try { mr.start(); } catch(e){ qaRecordFail('录音启动失败，再试一次。'); return; }
    rec.tick = setInterval(updateRecTimer, 200);
    rec.maxTimer = setTimeout(function(){ stopRecording(); }, 20000);
    var lb = document.getElementById('rec-label'); if (lb) lb.textContent = '正在听你说…';
  }).catch(function(err){ qaRecordFail(recErrText(err)); });
}
function stopRecSilently(){
  if (!rec) return;
  try { if (rec.mr && rec.mr.state !== 'inactive') { rec.mr.onstop = null; rec.mr.stop(); } } catch(e){}
  if (rec.tick) clearInterval(rec.tick);
  if (rec.maxTimer) clearTimeout(rec.maxTimer);
  if (rec.stream) { try { rec.stream.getTracks().forEach(function(t){ t.stop(); }); } catch(e){} }
  rec.active = false;
  rec = null;
}
function qaRecordFail(msg){
  stopRecSilently();
  if (!qa) return;
  qa.phase = (qa.recMode === 'reread') ? 'feedback' : 'ask';
  qa.error = msg;
  if (view.name === 'qa_session') render();
}
function updateRecTimer(){
  if (!rec || !rec.active) return;
  var sec = Math.floor((Date.now() - rec.startedAt) / 1000);
  var el = document.getElementById('rec-time');
  if (el) el.textContent = Math.floor(sec / 60) + ':' + pad2(sec % 60);
  if (sec >= 20) stopRecording();
}
function stopRecording(){
  if (!rec || !rec.active) return;
  rec.active = false;
  if (rec.tick) { clearInterval(rec.tick); rec.tick = null; }
  if (rec.maxTimer) { clearTimeout(rec.maxTimer); rec.maxTimer = null; }
  try {
    if (rec.mr && rec.mr.state !== 'inactive') rec.mr.stop();
    else handleRecStop();
  } catch(e){ handleRecStop(); }
}
function handleRecStop(){
  var local = rec;
  if (!local) return;
  if (local.tick) clearInterval(local.tick);
  if (local.maxTimer) clearTimeout(local.maxTimer);
  if (local.stream) { try { local.stream.getTracks().forEach(function(t){ t.stop(); }); } catch(e){} }
  local.active = false;
  rec = null;
  if (!qa) return;
  var mode = qa.recMode;
  var blob = null, mime = local.mime || (local.chunks[0] && local.chunks[0].type) || '';
  try { blob = new Blob(local.chunks, { type: mime || 'audio/mp4' }); } catch(e){ blob = null; }
  var dur = Date.now() - local.startedAt;
  if (!blob || blob.size < 1200 || dur < 500) {
    qa.phase = (mode === 'reread') ? 'feedback' : 'ask';
    qa.error = '没录到声音，靠近手机一点再说一遍？';
    if (view.name === 'qa_session') render();
    return;
  }
  var ext = recExt(mime);
  if (mode === 'reread') runRereadFlow(blob, ext);
  else runAnswerFlow(blob, ext);
}

/* ---------- 调硅基流动：听写 + 批改 ---------- */
function fetchWithTimeout(url, opts, ms){
  return new Promise(function(resolve, reject){
    var done = false;
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = setTimeout(function(){
      done = true;
      if (ctrl) { try { ctrl.abort(); } catch(e){} }
      var te = new Error('timeout'); te.name = 'TimeoutError'; reject(te);
    }, ms);
    var o = {}; for (var k in opts) o[k] = opts[k];
    if (ctrl) o.signal = ctrl.signal;
    fetch(url, o).then(function(r){ if (done) return; done = true; clearTimeout(timer); resolve(r); }, function(err){ if (done) return; done = true; clearTimeout(timer); reject(err); });
  });
}
function respJson(r){
  if (r.ok) return r.json();
  return r.text().then(function(t){
    var msg = '';
    try { var j = JSON.parse(t); msg = j.message || (j.error && j.error.message) || t; } catch(e){ msg = t; }
    var err = new Error(String(msg || ('HTTP ' + r.status)).slice(0, 200)); err.status = r.status; throw err;
  });
}
function qaErrText(err){
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return '网络好像断了，连上网再试一次。';
  if (err && err.name === 'TimeoutError') return '等太久了，网络有点慢，再试一次。';
  if (err && err.status === 401) return 'API Key 不对或失效了，去「设置」里检查一下。';
  if (err && (err.status === 402 || /insufficient|balance|余额|quota|额度|credit/i.test(err.message || ''))) return '硅基流动账户余额不足或没有额度，充值后再试。';
  if (err && err.status === 403) return '这个 Key 没有权限调用，去硅基流动控制台看看账号状态。';
  if (err && err.status === 429) return '请求太频繁啦，歇几秒再试。';
  if (err && err.name === 'TypeError') return '连不上服务器，检查一下网络再试一次。';
  return '出了点小问题：' + ((err && err.message) ? String(err.message).slice(0, 70) : '再试一次') + '。';
}
function sfAsr(blob, ext, key){
  var fd = new FormData();
  fd.append('file', blob, 'answer.' + ext);
  fd.append('model', SF_ASR);
  return fetchWithTimeout(SF_BASE + '/audio/transcriptions', { method:'POST', headers:{ 'Authorization':'Bearer ' + key }, body:fd }, 30000)
    .then(respJson).then(function(d){ return String((d && d.text) || '').trim(); });
}
function parseJsonLoose(txt){
  if (!txt) return null;
  var s = String(txt).trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/g, '');
  var a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch(e){ return null; }
}
var QA_SYSTEM_PROMPT = `你是一位耐心、鼓励的英语口语陪练老师。学生是一位50岁的中国人，正在为出国旅行练口语，基础是初级（大约A2，只认得常用词和简单句），最怕说错，常常不知道怎么说。
学生会看到一个旅行场景里对方问的英文问题，然后自己开口用英文回答。你会收到语音识别的转写文字。请给他简短、具体、友好的反馈。

请遵守：
1. 先肯定他敢开口。praise 用一句不超过 20 字的中文鼓励，必须真实、具体：只能夸他确实做对了的地方（比如答到了问题、用对了某个词、说完整了一句），绝对不能夸 corrections 里正在纠正的地方；如果找不到具体的优点，就写“敢开口说完整句，很棒！”之类的通用鼓励。
2. meaning_ok：他的回答意思是否答到了这个问题、对方能不能听懂。旅行口语只要答到点上、对方能懂就算 true；小语法错、口音、不完整都不影响 true。如果答非所问、完全听不懂，或用中文回答，则 meaning_ok=false，并在 meaning_note 用一句温和中文说明（例如“这次用中文答的，试着用英文说一句”或“没太听懂，看看下面的说法再试一次”）。
3. natural：给他一句最自然、最简单、适合他水平的英文回答。必须用第一人称直接回答这个问题，尽量沿用他原句里合理的信息；如果他的信息不清楚或不合理，就用参考答案改写。不要用复杂从句和生僻词。
4. alt：可选，一个更地道的替代表达（英文，可以比 natural 稍难一点）；没有就给空字符串 ""。alt_zh 是 alt 的中文意思，没有就 ""。
5. natural_zh：natural 的简体中文意思。
6. corrections：只列真正需要改的地方，最多 2 条。每条有 wrong（学生原句里的原话片段）、right（改后的片段）、why（用大白话简体中文解释为什么，一句话说清，绝对不要用语法术语，比如不说“定语从句、现在完成时、动名词、冠词”）。不要为了纠正而纠正：如果学生的句子语法和用词基本正确（哪怕简单），corrections 就给空数组 []。语音识别的小误差（比如大小写、标点、漏了一个无关紧要的词）不要当语法错误。
7. meaning_note：一句话中文，说明他的意思有没有答到（答到了可写“答到啦”之类；没答到就温和说明）。如果 meaning_ok=true，也可以给他一点鼓励（例如“对方一听就懂”）。
8. 全部内容必须是一个合法的 JSON 对象，不要输出 markdown、解释或多余文字。格式：
{"meaning_ok":true,"meaning_note":"答到啦","praise":"敢开口就是进步","natural":"...","natural_zh":"...","alt":"","alt_zh":"","corrections":[{"wrong":"...","right":"...","why":"..."}]}`;

function normalizeFeedback(obj){
  if (!obj || obj.natural == null || !String(obj.natural).trim()) { var e = new Error('AI 返回的内容格式不对，再试一次'); e.badFormat = true; throw e; }
  var corr = [];
  if (Object.prototype.toString.call(obj.corrections) === '[object Array]') {
    obj.corrections.slice(0, 2).forEach(function(c){
      if (c && c.wrong && c.right) corr.push({ wrong:String(c.wrong), right:String(c.right), why:String(c.why || '') });
    });
  }
  var natural = String(obj.natural || '').trim();
  var alt = String(obj.alt || '').trim();
  if (alt === natural) alt = '';
  return { meaning_ok: (obj.meaning_ok === true || obj.meaning_ok === 'true'),
    meaning_note:String(obj.meaning_note || ''), praise:String(obj.praise || ''),
    natural:natural, natural_zh:String(obj.natural_zh || ''), alt:alt, alt_zh:String(obj.alt_zh || ''),
    corrections:corr };
}
function chatJson(sysPrompt, userMsg, key){
  var body = { model:SF_LLM, temperature:0.2, max_tokens:1000, response_format:{ type:'json_object' },
    messages:[ { role:'system', content:sysPrompt }, { role:'user', content:userMsg } ] };
  return fetchWithTimeout(SF_BASE + '/chat/completions', { method:'POST', headers:{ 'Authorization':'Bearer ' + key, 'Content-Type':'application/json' }, body:JSON.stringify(body) }, 45000)
    .then(respJson).then(function(d){
      var txt = (d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || '';
      return normalizeFeedback(parseJsonLoose(txt));
    });
}
function sfFeedback(qid, transcript, key){
  var q = QQ[qid];
  var refs = q.answers.map(function(a, i){ return (i + 1) + '. ' + a.en; }).join('\n');
  var userMsg = '问题（对方问）：' + q.q_en + '\n问题中文：' + q.q_zh +
    '\n出题人想让学生说的意思：' + (q.tip || '') +
    '\n参考答案（仅供你判断，不必要求学生照搬）：\n' + refs +
    '\n学生的英文回答（语音识别转写，可能有个别识别小误差，小误差不要当语法错纠正）：' + transcript;
  return chatJson(QA_SYSTEM_PROMPT, userMsg, key);
}
var DL_SYSTEM_PROMPT = `你是一位耐心、鼓励的英语口语陪练老师。学生是一位50岁的中国人，正在为出国旅行练口语，基础是初级（大约A2，只认得常用词和简单句），最怕说错，常常不知道怎么说。
学生正在做一个连续多轮的旅行场景角色扮演：AI/对方扮演工作人员（例如海关官员、酒店前台、餐厅服务员），学生扮演旅客。你会收到到目前为止的对话，以及学生这一轮回答的语音识别转写。请只针对学生这一轮的回答给出简短、具体、友好的反馈。

请遵守：
1. 先肯定他敢开口。praise 用一句不超过 20 字的中文鼓励，必须真实、具体：只能夸他确实做对了的地方，绝对不能夸 corrections 里正在纠正的地方；找不到具体的优点就写“接得上话，很棒！”之类的通用鼓励。
2. meaning_ok：学生这一轮的回答是否回应了对方、意思是否正确、对方能不能听懂。只要接得上、答到点上就算 true；小语法错、口音、不完整都不影响 true。如果答非所问、完全听不懂，或用中文回答，则 meaning_ok=false，并在 meaning_note 用一句温和中文说明。
3. natural：这一轮学生最自然、最简单的英文回应（第一人称，直接对对方说）。尽量沿用学生原句里合理的信息；信息不清楚或不合理就用参考答案改写。不要用复杂从句和生僻词。
4. alt：可选，一个更地道的替代表达；没有就给空字符串 ""。alt_zh 是 alt 的中文意思，没有就 ""。
5. natural_zh：natural 的简体中文意思。
6. corrections：只列真正需要改的地方，最多 2 条：wrong（学生原句原话片段）、right（改后片段）、why（大白话简体中文，一句话说清，不用语法术语）。学生的句子基本正确（哪怕简单）就给空数组 []。语音识别的小误差不要当语法错误。
7. meaning_note：一句话中文，说明这轮有没有接上（答到了可写“接上啦，对方一听就懂”之类；没接上就温和说明）。
8. 只输出一个合法 JSON 对象，不要 markdown 或多余文字。格式：
{"meaning_ok":true,"meaning_note":"接上啦","praise":"敢开口就是进步","natural":"...","natural_zh":"...","alt":"","alt_zh":"","corrections":[{"wrong":"...","right":"...","why":"..."}]}`;
function dlFeedback(dlgId, index, history, qid, transcript, key){
  var d = dlgById(dlgId), q = DLTURN[qid];
  var lines = [];
  (history || []).forEach(function(h){
    var ht = DLTURN[h.id];
    lines.push('对方：' + ht.q_en);
    if (h.transcript && h.transcript !== '（之前练过）') lines.push('学生：' + h.transcript);
  });
  lines.push('对方：' + q.q_en + '（中文：' + q.q_zh + '）');
  var refs = q.answers.map(function(a, i){ return (i + 1) + '. ' + a.en; }).join('\n');
  var userMsg = '场景：' + d.title + '（第 ' + (index + 1) + ' 轮，共 ' + d.turns.length + ' 轮）' +
    '\n对话到目前为止：\n' + lines.join('\n') +
    '\n这一轮学生应该表达的意思：' + (q.tip || '') +
    '\n参考答案（仅供你判断，不必要求学生照搬）：\n' + refs +
    '\n学生这一轮的英文回答（语音识别转写，可能有个别识别小误差，小误差不要当语法错纠正）：' + transcript;
  return chatJson(DL_SYSTEM_PROMPT, userMsg, key);
}

function markQADone(qid, res){
  var t = today();
  touchStreak();
  var st = state.qa[qid] || { done:false, times:0, reread:false };
  st.done = true; st.times = (st.times || 0) + 1; st.last = t; st.verdict = res.meaning_ok ? 'ok' : 'off';
  state.qa[qid] = st;
  var d = dayRec(); d.q = (d.q || 0) + 1;
}
function markDlgTurnDone(qid, res){
  var t = today();
  touchStreak();
  var st = state.dlg[qid] || { done:false, times:0, reread:false };
  st.done = true; st.times = (st.times || 0) + 1; st.last = t; st.verdict = res.meaning_ok ? 'ok' : 'off';
  st.transcript = qa ? qa.transcript : (st.transcript || '');
  st.result = res;
  state.dlg[qid] = st;
  var d = dayRec(); d.q = (d.q || 0) + 1;
}
function applyFeedbackResult(res, qid){
  var isDlg = qa.kind === 'dialogue';
  var prevRereadOk = !!(qa.curEntry && qa.curEntry.rereadOk);
  qa.result = res; qa.phase = 'feedback'; qa.error = ''; qa.editOpen = false; qa.hintOpen = false;
  if (isDlg) qa.curEntry = { id:qid, transcript:qa.transcript, result:res, rereadOk:prevRereadOk };
  if (!qa.curDone) {
    qa.curDone = true;
    qa.stats.practiced++;
    if (!res.meaning_ok) qa.stats.off++;
    if (res.corrections.length) qa.stats.corrected++;
    if (isDlg) markDlgTurnDone(qid, res); else markQADone(qid, res);
  } else {
    // 改文字重批后，把本机保存的结果一并更新（退出一会儿再回来复盘/续聊看到的才是新的）
    if (isDlg) {
      var sd = state.dlg[qid];
      if (sd && sd.done) { sd.transcript = qa.transcript; sd.result = res; sd.verdict = res.meaning_ok ? 'ok' : 'off'; }
    } else {
      var sq = state.qa[qid];
      if (sq && sq.done) sq.verdict = res.meaning_ok ? 'ok' : 'off';
    }
  }
  save();
  render();
}
function runAnswerFlow(blob, ext){
  var key = getKey();
  if (!qa) return;
  if (!key) { qa.phase = 'ask'; qa.error = '还没填语音服务的 API Key，去「设置」里填一下。'; render(); return; }
  var qid = qa.qids[qa.i];
  var isDlg = qa.kind === 'dialogue';
  var histSnap = isDlg ? qa.history.slice() : null;
  qa.phase = 'processing'; qa.stageText = '正在听你说了什么…'; qa.transcript = ''; qa.result = null; qa.recheck = null; qa.error = ''; qa.editOpen = false; qa.curEntry = null;
  render();
  sfAsr(blob, ext, key).then(function(text){
    if (!qa || qa.phase !== 'processing') return null;
    qa.transcript = text;
    if (!/[a-zA-Z\u4e00-\u9fa5]/.test(text)) {
      qa.phase = 'ask';
      qa.error = '没听清你说的话——靠近手机一点、大声一点再说一遍？';
      render();
      return null;
    }
    qa.stageText = 'AI 老师正在想怎么说更自然…';
    if (view.name === 'qa_session') render();
    var fb = isDlg ? dlFeedback(qa.dlgId, qa.i, histSnap, qid, text, key) : sfFeedback(qid, text, key);
    return fb.then(function(res){
      if (!qa || qa.phase !== 'processing') return;
      applyFeedbackResult(res, qid);
    });
  }).catch(function(err){
    if (!qa) return;
    if (qa.transcript) { qa.phase = 'feedback'; qa.error = qaErrText(err); }
    else { qa.phase = 'ask'; qa.error = qaErrText(err); }
    if (view.name === 'qa_session') render();
  });
}
function qaRetryLLM(){
  if (!qa || !qa.transcript) return;
  var key = getKey();
  if (!key) { toast('先去「设置」里填好 API Key'); return; }
  var qid = qa.qids[qa.i];
  var isDlg = qa.kind === 'dialogue';
  var histSnap = isDlg ? qa.history.slice() : null;
  qa.phase = 'processing'; qa.stageText = 'AI 老师正在想怎么说更自然…'; qa.error = ''; qa.result = null;
  render();
  var fb = isDlg ? dlFeedback(qa.dlgId, qa.i, histSnap, qid, qa.transcript, key) : sfFeedback(qid, qa.transcript, key);
  fb.then(function(res){
    if (!qa || qa.phase !== 'processing') return;
    applyFeedbackResult(res, qid);
  }).catch(function(err){
    if (!qa) return;
    qa.phase = 'feedback'; qa.error = qaErrText(err); render();
  });
}
function qaEditSave(){
  if (!qa) return;
  var ta = document.getElementById('fb-edit');
  var v = ta ? ta.value.trim() : '';
  if (!v) { toast('文字不能为空'); return; }
  qa.transcript = v; qa.editOpen = false;
  qaRetryLLM();
}
var CONTRACTIONS = { "i'm":"i am", "i'd":"i would", "i'll":"i will", "i've":"i have", "you're":"you are", "you'd":"you would", "you'll":"you will", "you've":"you have", "we're":"we are", "we'd":"we would", "we'll":"we will", "we've":"we have", "they're":"they are", "they'd":"they would", "they'll":"they will", "they've":"they have", "he's":"he is", "she's":"she is", "it's":"it is", "that's":"that is", "there's":"there is", "here's":"here is", "what's":"what is", "who's":"who is", "where's":"where is", "how's":"how is", "let's":"let us", "don't":"do not", "doesn't":"does not", "didn't":"did not", "isn't":"is not", "aren't":"are not", "wasn't":"was not", "weren't":"were not", "can't":"cannot", "couldn't":"could not", "won't":"will not", "wouldn't":"would not", "shouldn't":"should not", "haven't":"have not", "hasn't":"has not", "hadn't":"had not", "mustn't":"must not", "needn't":"need not" };
function normWords(s){
  var t = String(s || '').toLowerCase().replace(/[\u2018\u2019`]/g, "'").replace(/[^a-z0-9' ]+/g, ' ');
  var raw = t.split(/\s+/).filter(Boolean), out = [];
  raw.forEach(function(w){
    w = w.replace(/^'+|'+$/g, '');
    if (!w) return;
    if (CONTRACTIONS[w]) { CONTRACTIONS[w].split(' ').forEach(function(x){ out.push(x); }); }
    else out.push(w);
  });
  return out;
}
function compareSpeech(heard, target){
  var tw = normWords(target), hw = normWords(heard);
  var pool = {}; hw.forEach(function(w){ pool[w] = (pool[w] || 0) + 1; });
  var missing = [], hit = 0;
  tw.forEach(function(w){ if (pool[w] > 0) { pool[w]--; hit++; } else missing.push(w); });
  var sim = tw.length ? hit / tw.length : 0;
  return { ok: (tw.length > 0 && (missing.length === 0 || sim >= 0.82)), missing: missing, sim: sim };
}
function runRereadFlow(blob, ext){
  var key = getKey();
  if (!qa) return;
  var qid = qa.qids[qa.i];
  qa.phase = 'rechecking'; qa.stageText = '正在听你读得怎么样…'; qa.error = ''; qa.recheck = null; qa.transcript2 = '';
  render();
  sfAsr(blob, ext, key).then(function(text){
    if (!qa || qa.phase !== 'rechecking') return;
    qa.transcript2 = text;
    if (!/[a-zA-Z]/.test(text)) {
      qa.phase = 'feedback'; qa.error = '没听清你读的——靠近手机一点、大声一点再试一次？'; render(); return;
    }
    var target = (qa.result && qa.result.natural) || '';
    var cmp = compareSpeech(text, target);
    qa.recheck = { heard:text, ok:cmp.ok, missing:cmp.missing, sim:cmp.sim };
    qa.phase = 'recheck';
    if (cmp.ok && !qa.curRereadOk) {
      qa.curRereadOk = true; qa.stats.rereadOk++;
      var isDlg = qa.kind === 'dialogue';
      var store = isDlg ? state.dlg : state.qa;
      var st = store[qid];
      if (!st) { st = store[qid] = { done:true, times:1, last:today(), reread:false }; }
      st.reread = true;
      if (isDlg && qa.curEntry) qa.curEntry.rereadOk = true;
      touchStreak(); save();
    }
    render();
  }).catch(function(err){
    if (!qa) return;
    qa.phase = 'feedback'; qa.error = qaErrText(err); render();
  });
}
function speakText(text, rate){
  try {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { toast('这个手机不支持朗读，听不了这一句'); return; }
    window.speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US'; u.rate = rate || 0.88;
    var voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    for (var i = 0; i < voices.length; i++) { if (/en[-_]US/i.test(voices[i].lang)) { u.voice = voices[i]; break; } }
    window.speechSynthesis.speak(u);
  } catch(e){ toast('朗读失败，再点一次试试'); }
}
