/* ============================================================
   ai.js — AI 智能大脑（v26）
   两个核心功能：
   ① 智能速记：自然语言 → 自动拆解为记账/心情/日记/任务
   ② 问过去的自己：对话式回顾日记与生活数据
   使用 Gemini REST API，零依赖，与项目一致。
   ============================================================ */
(function (global) {
  'use strict';

  var API_KEY_STORAGE = 'aaaai.geminiKey';
  var API_BASE_STORAGE = 'aaaai.geminiBase';
  var MODEL_STORAGE = 'aaaai.geminiModel';
  var CHAT_HISTORY_KEY = 'aaaai.aiChatHistory';
  var DEFAULT_MODEL = 'gemini-3.8-flash';
  var DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';
  var FETCH_TIMEOUT = 25000;

  var _inited = false;
  var _sendingQuick = false;
  var _sendingChat = false;
  var _activeCtrl = null;
  var _lastUndo = null;

  /* ---------- API Key / 端点 / 模型管理 ---------- */
  function getApiKey() {
    try { return global.localStorage.getItem(API_KEY_STORAGE) || ''; } catch (e) { return ''; }
  }
  function setApiKey(k) {
    try { global.localStorage.setItem(API_KEY_STORAGE, String(k || '').trim()); } catch (e) {}
  }

  function sanitizeBase(u) {
    u = String(u || '').trim().replace(/\/+$/, '');
    if (!u) return '';
    if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(u)) return '';
    return u;
  }

  function getApiBase() {
    try {
      var saved = sanitizeBase(global.localStorage.getItem(API_BASE_STORAGE));
      return saved || DEFAULT_BASE;
    } catch (e) { return DEFAULT_BASE; }
  }

  function setApiBase(u) {
    var clean = sanitizeBase(u);
    try {
      if (clean && clean !== DEFAULT_BASE) global.localStorage.setItem(API_BASE_STORAGE, clean);
      else global.localStorage.removeItem(API_BASE_STORAGE);
    } catch (e) {}
    return clean || DEFAULT_BASE;
  }

  function sanitizeModel(m) {
    m = String(m || '').trim();
    if (!m) return '';
    if (!/^[a-zA-Z0-9._-]+$/.test(m)) return '';
    return m;
  }

  function getModel() {
    try {
      var saved = sanitizeModel(global.localStorage.getItem(MODEL_STORAGE));
      return saved || DEFAULT_MODEL;
    } catch (e) { return DEFAULT_MODEL; }
  }

  function setModel(m) {
    var clean = sanitizeModel(m);
    try {
      if (clean && clean !== DEFAULT_MODEL) global.localStorage.setItem(MODEL_STORAGE, clean);
      else global.localStorage.removeItem(MODEL_STORAGE);
    } catch (e) {}
    return clean || DEFAULT_MODEL;
  }

  /* ---------- Gemini REST 调用 ---------- */
  function callGemini(systemPrompt, userMessage, opts) {
    var key = getApiKey();
    if (!key) return Promise.reject(new Error('请先在设置里填写 Gemini API Key'));

    opts = opts || {};
    var contents = [];

    /* 如果有多轮历史 */
    if (opts.history && opts.history.length) {
      opts.history.forEach(function (h) {
        contents.push({ role: h.role, parts: [{ text: h.text }] });
      });
    }

    contents.push({ role: 'user', parts: [{ text: userMessage }] });

    var body = {
      contents: contents,
      generationConfig: {
        temperature: opts.temperature !== undefined ? opts.temperature : 0.7,
        maxOutputTokens: opts.maxTokens || 2048
      }
    };

    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }

    if (opts.jsonMode) {
      body.generationConfig.responseMimeType = 'application/json';
    }

    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    if (_activeCtrl) { try { _activeCtrl.abort(); } catch (e) {} }
    _activeCtrl = ctrl;
    var tid = ctrl ? setTimeout(function () { ctrl.abort(); }, FETCH_TIMEOUT) : null;

    var reqOpts = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key
      },
      body: JSON.stringify(body)
    };
    if (ctrl) reqOpts.signal = ctrl.signal;

    return fetch(getApiBase() + '/models/' + encodeURIComponent(getModel()) + ':generateContent', reqOpts).then(function (r) {
      if (tid) clearTimeout(tid);
      if (_activeCtrl === ctrl) _activeCtrl = null;
      if (!r.ok) {
        return r.text().then(function (t) {
          throw new Error('Gemini API 错误 (' + r.status + '): ' + String(t || '').slice(0, 160));
        });
      }
      return r.json();
    }, function (err) {
      if (tid) clearTimeout(tid);
      if (_activeCtrl === ctrl) _activeCtrl = null;
      if (err && err.name === 'AbortError') throw new Error('请求超时或已取消，请稍后重试');
      throw err;
    }).then(function (j) {
      if (!j.candidates || !j.candidates[0]) throw new Error('Gemini 没有返回结果');
      var parts = j.candidates[0].content && j.candidates[0].content.parts;
      if (!parts || !parts.length) throw new Error('Gemini 返回为空');
      return parts.map(function (p) { return p.text || ''; }).join('');
    });
  }

  /* ---------- 构建用户上下文摘要（给 AI 看的） ---------- */
  function buildContext() {
    var d = Store.data;
    var today = Store.dateStr();
    var lines = [];

    lines.push('今天是 ' + today + '（' + UI.weekday(today) + '）。');
    lines.push('用户叫「' + (d.settings.userName || '小宝') + '」。');

    /* 心情 */
    var mood = Store.moodOn(today);
    if (mood) {
      var mIdx = Math.max(0, Math.min(4, (Number(mood.score) || 3) - 1));
      lines.push('今天心情：' + Store.MOOD_LABELS[mIdx] + '（' + mood.score + '/5）。');
    }

    /* 今日专注 */
    var sp = Store.minutesSplitOn(today);
    if (sp.total > 0) lines.push('今日专注：考研 ' + sp.exam + ' 分钟，课业 ' + sp.work + ' 分钟。');

    /* 本月支出与预算 */
    var fin = Store.financeOfMonth(today.slice(0, 7));
    var budget = (d.finance && Number(d.finance.monthlyBudget)) || 0;
    if (fin) {
      lines.push('本月已支出 ¥' + fin.expense.toFixed(0) + (budget > 0 ? '（预算 ¥' + budget + '）' : '（未设预算）') + '。');
    }

    /* 最近5条日记 */
    var recentDiary = d.diary.slice().sort(function (a, b) {
      return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
    }).slice(0, 5);
    if (recentDiary.length) {
      lines.push('\n最近的日记：');
      recentDiary.forEach(function (entry) {
        var content = String(entry.content || '').slice(0, 200);
        lines.push('  [' + entry.date + '] ' + content);
      });
    }

    /* 最近心情趋势 */
    var moodData = Store.moodsLastNDays(7);
    var moodStr = moodData.filter(function (m) { return m.value > 0; })
      .map(function (m) { return m.date.slice(5) + ':' + m.value; }).join(', ');
    if (moodStr) lines.push('\n近7天心情：' + moodStr);

    /* 最近支出 */
    var recentExpenses = (d.finance && d.finance.records || []).slice(-5);
    if (recentExpenses.length) {
      lines.push('\n最近支出：');
      recentExpenses.forEach(function (r) {
        lines.push('  [' + r.date + '] ' + (r.category || '') + ' ¥' + r.amount + (r.note ? ' ' + r.note : ''));
      });
    }

    /* 睡眠（使用 Store.sleepHours 计算，兼容 sleepAt/wakeAt） */
    var health = Store.healthOn(today);
    var sleepH = Store.sleepHours(health);
    if (sleepH > 0) lines.push('今天睡了 ' + sleepH.toFixed(1) + ' 小时。');

    /* 习惯 */
    var habitsToday = d.habits.filter(function (h) { return h.log && h.log[today]; })
      .map(function (h) { return h.name; });
    if (habitsToday.length) lines.push('今天已打卡习惯：' + habitsToday.join('、') + '。');

    return lines.join('\n');
  }

  /* ---------- 功能一：智能速记 ---------- */
  var QUICK_SYSTEM = [
    '你是「日常」应用的 AI 助手。用户会用自然语言随手记录生活碎片，你需要把它拆解成结构化的操作。',
    '你必须返回一个严格的 JSON 数组，每个元素是一个操作对象。支持的操作类型：',
    '',
    '1. 记账：{"action":"expense","amount":数字,"category":"餐饮|交通|学习|娱乐|购物|医疗|人情|住宿|其他","note":"备注"}',
    '2. 收入：{"action":"income","amount":数字,"category":"分类","note":"备注"}',
    '3. 心情：{"action":"mood","score":1到5的整数,"note":"可选备注"} （1=很差 2=一般 3=还行 4=不错 5=很好）',
    '4. 日记：{"action":"diary","content":"日记内容"}',
    '5. 任务：{"action":"task","title":"任务标题","type":"exam|work|life"} （exam=考研 work=课业 life=杂事）',
    '6. 速记：{"action":"note","content":"灵感内容"}',
    '7. 饮水：{"action":"water","cups":数字}',
    '',
    '规则：',
    '- 如果一句话包含多种信息，拆成多个操作',
    '- 金额一定要是数字，不要带￥符号',
    '- 如果用户只是随便聊天且没有需要记录的内容，返回 [{"action":"diary","content":"用户原文"}]',
    '- 只返回 JSON 数组，不要加任何解释文字',
    '- 如果提到花钱相关的（吃饭、买东西、打车等），要自动提取金额和分类'
  ].join('\n');

  function parseQuickEntry(text) {
    return callGemini(QUICK_SYSTEM, text, { temperature: 0.2, jsonMode: true, maxTokens: 1024 })
      .then(function (raw) {
        var cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
        var parsed;
        try {
          parsed = JSON.parse(cleaned);
        } catch (e) {
          throw new Error('AI 返回的数据格式有误: ' + cleaned.slice(0, 160));
        }
        /* 兼容模型偶发把数组包在 { actions: [...] } 里的情况 */
        if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.actions)) {
          return parsed.actions;
        }
        return Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
      });
  }

  /* 执行解析出的操作（同时记录精确回滚清单，支持一键撤回本次写入） */
  function executeActions(actions) {
    var d = Store.data;
    var today = Store.dateStr();
    var results = [];
    var undoOps = [];
    var ALLOWED_TASK_TYPES = { exam: true, work: true, life: true };

    (actions || []).forEach(function (a) {
      if (!a || !a.action) return;

      switch (a.action) {
        case 'expense':
        case 'income': {
          var amount = parseFloat(a.amount);
          if (!isFinite(amount) || amount <= 0) break;
          amount = Math.round(amount * 100) / 100;
          var fnId = Store.uid('fn');
          d.finance.records.push({
            id: fnId,
            date: today,
            type: a.action === 'income' ? 'income' : 'expense',
            amount: amount,
            category: String(a.category || '其他').slice(0, 20),
            note: String(a.note || '').slice(0, 120),
            createdAt: Date.now()
          });
          undoOps.push({ op: 'removeFinance', id: fnId });
          results.push((a.action === 'income' ? '💰 收入' : '💸 支出') + ' ¥' + amount + '（' + (a.category || '其他') + '）');
          break;
        }

        case 'mood': {
          var score = Math.max(1, Math.min(5, parseInt(a.score, 10) || 3));
          var existing = Store.moodOn(today);
          if (existing) {
            undoOps.push({ op: 'restoreMood', date: today, prevScore: existing.score, prevNote: existing.note });
            existing.score = score;
            if (a.note) existing.note = String(a.note).slice(0, 200);
          } else {
            d.moods.push({ date: today, score: score, note: String(a.note || '').slice(0, 200) });
            undoOps.push({ op: 'removeMood', date: today });
          }
          results.push(Store.MOOD_FACES[score - 1] + ' 心情：' + Store.MOOD_LABELS[score - 1]);
          break;
        }

        case 'diary': {
          var dContent = String(a.content || '').trim();
          if (!dContent) break;
          var existingDiary = null;
          for (var i = 0; i < d.diary.length; i++) {
            if (d.diary[i].date === today) { existingDiary = d.diary[i]; break; }
          }
          if (existingDiary) {
            undoOps.push({
              op: 'restoreDiary',
              id: existingDiary.id,
              prevContent: existingDiary.content,
              prevTime: existingDiary.time,
              prevUpdatedAt: existingDiary.updatedAt
            });
            existingDiary.content = (existingDiary.content ? existingDiary.content + '\n\n' : '') + dContent;
            existingDiary.time = UI.nowTime();
            existingDiary.updatedAt = Date.now();
          } else {
            var diId = Store.uid('di');
            d.diary.push({
              id: diId,
              date: today,
              time: UI.nowTime(),
              mood: 0,
              weather: '',
              content: dContent,
              tags: extractTags(dContent),
              photos: [],
              createdAt: Date.now()
            });
            undoOps.push({ op: 'removeDiary', id: diId });
          }
          results.push('📖 日记已记录');
          break;
        }

        case 'task': {
          var tTitle = String(a.title || '').trim();
          if (!tTitle) break;
          var tType = ALLOWED_TASK_TYPES[a.type] ? a.type : 'life';
          var tkId = Store.uid('tk');
          d.tasks.push({
            id: tkId,
            date: today,
            title: tTitle.slice(0, 120),
            type: tType,
            priority: 'normal',
            subjectId: '',
            workId: tType === 'work' ? (d.works[0] ? d.works[0].id : '') : '',
            done: false,
            estMin: 0,
            createdAt: Date.now()
          });
          undoOps.push({ op: 'removeTask', id: tkId });
          results.push('✅ 任务「' + tTitle + '」已添加');
          break;
        }

        case 'note': {
          var nContent = String(a.content || '').trim();
          if (!nContent) break;
          var ntId = Store.uid('nt');
          d.notes.push({
            id: ntId,
            date: today,
            time: UI.nowTime(),
            content: nContent,
            tags: extractTags(nContent),
            createdAt: Date.now()
          });
          undoOps.push({ op: 'removeNote', id: ntId });
          results.push('💡 灵感已记录');
          break;
        }

        case 'water': {
          var cups = parseInt(a.cups, 10);
          if (!isFinite(cups) || cups <= 0 || cups > 30) break;
          var hlog = Store.healthOn(today);
          if (hlog) {
            undoOps.push({ op: 'restoreWater', date: today, prevWater: hlog.water });
            hlog.water = (hlog.water || 0) + cups;
          } else {
            d.health.logs.push({ date: today, water: cups });
            undoOps.push({ op: 'removeHealth', date: today });
          }
          results.push('💧 饮水 +' + cups + ' 杯');
          break;
        }
      }
    });

    if (results.length) {
      _lastUndo = { at: Date.now(), ops: undoOps, count: results.length };
      Store.save();
      if (global.App && App.render) App.render();
    }

    return results;
  }

  /* 一键撤回最近一次智能速记写入的全部条目 */
  function undoLastQuickEntry() {
    if (!_lastUndo || !_lastUndo.ops || !_lastUndo.ops.length) return 0;
    var d = Store.data;
    var ops = _lastUndo.ops;
    var count = _lastUndo.count || ops.length;
    /* 逆序回滚，确保同批次多条改写同一天记录时精确恢复到执行前状态 */
    for (var i = ops.length - 1; i >= 0; i--) {
      var u = ops[i];
      if (u.op === 'removeFinance') {
        d.finance.records = d.finance.records.filter(function (r) { return r.id !== u.id; });
      } else if (u.op === 'removeTask') {
        d.tasks = d.tasks.filter(function (t) { return t.id !== u.id; });
      } else if (u.op === 'removeNote') {
        d.notes = d.notes.filter(function (n) { return n.id !== u.id; });
      } else if (u.op === 'removeDiary') {
        d.diary = d.diary.filter(function (x) { return x.id !== u.id; });
      } else if (u.op === 'restoreDiary') {
        for (var j = 0; j < d.diary.length; j++) {
          if (d.diary[j].id === u.id) {
            d.diary[j].content = u.prevContent;
            d.diary[j].time = u.prevTime;
            if (u.prevUpdatedAt !== undefined) d.diary[j].updatedAt = u.prevUpdatedAt;
            else delete d.diary[j].updatedAt;
            break;
          }
        }
      } else if (u.op === 'removeMood') {
        d.moods = d.moods.filter(function (m) { return m.date !== u.date; });
      } else if (u.op === 'restoreMood') {
        var em = Store.moodOn(u.date);
        if (em) { em.score = u.prevScore; em.note = u.prevNote; }
      } else if (u.op === 'removeHealth') {
        d.health.logs = d.health.logs.filter(function (l) { return l.date !== u.date; });
      } else if (u.op === 'restoreWater') {
        var eh = Store.healthOn(u.date);
        if (eh) eh.water = u.prevWater;
      }
    }
    _lastUndo = null;
    Store.save();
    if (global.App && App.refresh) App.refresh();
    else if (global.App && App.render) App.render();
    return count;
  }

  function extractTags(text) {
    var m = String(text || '').match(/#[^\s#]+/g);
    return m ? m.map(function (t) { return t.slice(1); }) : [];
  }

  /* ---------- 功能二：问过去的自己 ---------- */
  var CHAT_SYSTEM = [
    '你是「日常」应用里用户的 AI 伙伴，名字叫「小日」。',
    '你能看到用户最近的日记、心情、支出、睡眠、学习等所有数据。',
    '你的人格特点：',
    '- 温暖、真诚、像一个老朋友',
    '- 说话简洁不啰嗦，用自然的中文口语',
    '- 会结合用户的真实数据来回答问题',
    '- 发现用户心情不好时会温柔关心，但不会居高临下地说教',
    '- 如果被问到数据里没有的事情，诚实说不知道',
    '- 可以帮用户分析情绪规律、复盘生活、找出改进方向',
    '- 偶尔会用 emoji，但不会滥用',
    '',
    '以下是你能看到的用户数据：'
  ].join('\n');

  var chatHistory = [];

  function loadChatHistory() {
    try {
      var raw = global.localStorage.getItem(CHAT_HISTORY_KEY);
      if (raw) chatHistory = JSON.parse(raw);
    } catch (e) { chatHistory = []; }
    if (!Array.isArray(chatHistory)) chatHistory = [];
    /* 只保留最近 20 轮 */
    if (chatHistory.length > 40) chatHistory = chatHistory.slice(-40);
  }

  function saveChatHistory() {
    try {
      global.localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(chatHistory.slice(-40)));
    } catch (e) {}
  }

  function chat(userMsg) {
    var sysPrompt = CHAT_SYSTEM + '\n\n' + buildContext();
    return callGemini(sysPrompt, userMsg, {
      history: chatHistory,
      temperature: 0.8,
      maxTokens: 1500
    }).then(function (reply) {
      chatHistory.push({ role: 'user', text: userMsg });
      chatHistory.push({ role: 'model', text: reply });
      saveChatHistory();
      return reply;
    });
  }

  function clearChat() {
    chatHistory = [];
    saveChatHistory();
  }

  /* ---------- UI：浮动 AI 面板 ---------- */
  var _panelOpen = false;
  var _mode = 'quick'; /* quick | chat */

  function panelHtml() {
    var hasKey = !!getApiKey();

    var h = '<div class="ai-panel" id="aiPanel" role="dialog" aria-label="AI 助手">';
    h += '<div class="ai-header">';
    h += '<div class="ai-tabs">';
    h += '<button type="button" class="ai-tab' + (_mode === 'quick' ? ' active' : '') + '" data-ai-tab="quick">⚡ 智能速记</button>';
    h += '<button type="button" class="ai-tab' + (_mode === 'chat' ? ' active' : '') + '" data-ai-tab="chat">💬 问过去的自己</button>';
    h += '</div>';
    h += '<div class="row" style="gap:4px">';
    if (hasKey && _mode === 'chat' && chatHistory.length) {
      h += '<button type="button" class="icon-btn" data-ai-clear title="清空对话历史" style="padding:3px 7px;font-size:11.5px">清空</button>';
    }
    h += '<button type="button" class="ai-close" data-ai-close title="关闭" aria-label="关闭 AI 助手">×</button>';
    h += '</div>';
    h += '</div>';

    if (!hasKey) {
      h += '<div class="ai-body" style="padding:20px">';
      h += '<div class="ai-empty">';
      h += '<div style="font-size:32px;margin-bottom:12px">🔑</div>';
      h += '<div>需要 Gemini API Key 才能使用 AI 功能</div>';
      h += '<div class="tiny faint mt8">在 <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Google AI Studio</a> 免费获取</div>';
      h += '<input class="input mt12" id="aiKeyInput" type="password" autocomplete="off" placeholder="粘贴你的 API Key…" style="width:100%" />';
      h += '<div class="tiny faint mt4">仅存在本机浏览器，勿在公共电脑保存</div>';
      h += '<button type="button" class="btn primary mt8" data-ai-save-key>保存</button>';
      h += '</div>';
      h += '</div>';
    } else if (_mode === 'quick') {
      h += '<div class="ai-body" id="aiBody">';
      h += '<div class="ai-hint">';
      h += '<div class="small faint">随便说点什么，AI 会自动帮你分类记录</div>';
      h += '<div class="tiny faint mt4">例如：「中午和同学吃火锅花了68，下午背了两小时单词，今天心情不错」</div>';
      h += '</div>';
      h += '<div id="aiQuickResult" class="ai-results"></div>';
      h += '</div>';
      h += '<div class="ai-input-area">';
      h += '<textarea class="ai-textarea" id="aiQuickInput" placeholder="随手记点什么…" rows="2"></textarea>';
      h += '<button type="button" class="btn primary ai-send" id="aiQuickSend" title="发送">✦ 解析</button>';
      h += '</div>';
    } else {
      h += '<div class="ai-body" id="aiBody">';
      h += '<div id="aiChatMessages" class="ai-messages">';
      if (!chatHistory.length) {
        h += '<div class="ai-welcome">';
        h += '<div style="font-size:32px;margin-bottom:8px">🌿</div>';
        h += '<div>我是小日，你的 AI 伙伴</div>';
        h += '<div class="tiny faint mt4">试试问我：</div>';
        h += '<div class="ai-suggestions">';
        h += '<button type="button" class="ai-suggestion" data-ai-suggest="我最近心情怎么样？">我最近心情怎么样？</button>';
        h += '<button type="button" class="ai-suggestion" data-ai-suggest="帮我总结一下这个月的生活">总结这个月的生活</button>';
        h += '<button type="button" class="ai-suggestion" data-ai-suggest="我最近钱都花在哪了？">最近钱花在哪了？</button>';
        h += '<button type="button" class="ai-suggestion" data-ai-suggest="我上一次特别开心是什么时候？">上次特别开心是什么时候？</button>';
        h += '</div>';
        h += '</div>';
      } else {
        chatHistory.forEach(function (msg) {
          h += '<div class="ai-msg ' + (msg.role === 'user' ? 'ai-msg-user' : 'ai-msg-bot') + '">';
          h += '<div class="ai-msg-content">' + formatReply(msg.text) + '</div>';
          h += '</div>';
        });
      }
      h += '</div>';
      h += '</div>';
      h += '<div class="ai-input-area">';
      h += '<textarea class="ai-textarea" id="aiChatInput" placeholder="问问过去的自己…" rows="2"></textarea>';
      h += '<button type="button" class="btn primary ai-send" id="aiChatSend" title="发送">发送</button>';
      h += '</div>';
    }

    h += '</div>';
    return h;
  }

  function formatReply(text) {
    /* 简单的 markdown → HTML */
    return UI.esc(text)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br>');
  }

  function scrollChatToBottom() {
    var body = document.getElementById('aiBody');
    if (body) body.scrollTop = body.scrollHeight;
  }

  /* 渲染或刷新面板 */
  function renderPanel() {
    var container = document.getElementById('aiContainer');
    if (!container) return;
    container.innerHTML = panelHtml();
    container.classList.toggle('open', _panelOpen);

    if (_panelOpen && _mode === 'chat') {
      scrollChatToBottom();
    }
  }

  function openPanel() {
    _panelOpen = true;
    renderPanel();
    var input = document.getElementById(_mode === 'quick' ? 'aiQuickInput' : 'aiChatInput');
    if (input) setTimeout(function () { input.focus(); }, 100);
  }

  function closePanel() {
    _panelOpen = false;
    if (_activeCtrl) { try { _activeCtrl.abort(); } catch (e) {} _activeCtrl = null; }
    var container = document.getElementById('aiContainer');
    if (container) container.classList.remove('open');
  }

  function togglePanel() {
    if (_panelOpen) closePanel(); else openPanel();
  }

  /* ---------- 速记发送 ---------- */
  function sendQuickEntry() {
    if (_sendingQuick) return;
    var input = document.getElementById('aiQuickInput');
    var resultBox = document.getElementById('aiQuickResult');
    if (!input || !resultBox) return;

    var text = input.value.trim();
    if (!text) return;

    _sendingQuick = true;
    var sendBtn = document.getElementById('aiQuickSend');
    if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = '解析中…'; }

    resultBox.innerHTML = '<div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div></div>';

    parseQuickEntry(text).then(function (actions) {
      var results = executeActions(actions);
      var html;
      if (!results.length) {
        html = '<div class="ai-result-card ai-error">'
          + '<div class="ai-result-title">未识别到可写入的记录</div>'
          + '<div class="ai-result-item">请换个说法（例如明确金额、任务或日记内容）再试一次。</div>'
          + '</div>';
      } else {
        html = '<div class="ai-result-card">';
        html += '<div class="row" style="gap:8px;margin-bottom:6px">'
          + '<div class="ai-result-title" style="margin:0">✅ 已记录（' + results.length + ' 项）</div>'
          + '<span class="spacer"></span>'
          + '<button type="button" class="icon-btn" data-ai-undo style="padding:2px 8px;font-size:11.5px">↩ 撤回本次写入</button>'
          + '</div>';
        results.forEach(function (r) {
          html += '<div class="ai-result-item">' + UI.esc(r) + '</div>';
        });
        html += '</div>';
        input.value = '';
      }
      var curBox = document.getElementById('aiQuickResult');
      if (curBox) curBox.innerHTML = html;
    }).catch(function (err) {
      var curBox = document.getElementById('aiQuickResult');
      if (curBox) {
        curBox.innerHTML = '<div class="ai-result-card ai-error">'
          + '<div class="ai-result-title">❌ 出错了</div>'
          + '<div class="ai-result-item">' + UI.esc(err && err.message ? err.message : String(err)) + '</div>'
          + '</div>';
      }
    }).then(function () {
      _sendingQuick = false;
      var btn = document.getElementById('aiQuickSend');
      if (btn) { btn.disabled = false; btn.textContent = '✦ 解析'; }
    });
  }

  /* ---------- 聊天发送 ---------- */
  function sendChat(overrideText) {
    if (_sendingChat) return;
    var input = document.getElementById('aiChatInput');
    var msgBox = document.getElementById('aiChatMessages');
    if (!msgBox) return;

    var text = overrideText || (input ? input.value.trim() : '');
    if (!text) return;
    if (input) input.value = '';

    var welcomeEl = msgBox.querySelector('.ai-welcome');
    if (welcomeEl) welcomeEl.remove();

    /* 显示用户消息（使用 insertAdjacentHTML 避免整树重建） */
    msgBox.insertAdjacentHTML('beforeend',
      '<div class="ai-msg ai-msg-user"><div class="ai-msg-content">' + UI.esc(text) + '</div></div>');

    /* 加载动画 */
    var loadingId = 'aiLoad' + Date.now();
    msgBox.insertAdjacentHTML('beforeend',
      '<div class="ai-msg ai-msg-bot" id="' + loadingId + '"><div class="ai-msg-content"><div class="ai-loading"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div></div></div></div>');
    scrollChatToBottom();

    _sendingChat = true;
    var sendBtn = document.getElementById('aiChatSend');
    if (sendBtn) { sendBtn.disabled = true; }

    chat(text).then(function (reply) {
      var loading = document.getElementById(loadingId);
      if (loading) {
        loading.querySelector('.ai-msg-content').innerHTML = formatReply(reply);
      }
    }).catch(function (err) {
      var loading = document.getElementById(loadingId);
      if (loading) {
        loading.querySelector('.ai-msg-content').innerHTML = '<span style="color:var(--red)">出错了：' + UI.esc(err && err.message ? err.message : String(err)) + '</span>';
      }
    }).then(function () {
      _sendingChat = false;
      var btn = document.getElementById('aiChatSend');
      if (btn) btn.disabled = false;
      scrollChatToBottom();
    });
  }

  /* ---------- 事件绑定 ---------- */
  function bindEvents() {
    document.addEventListener('click', function (e) {
      /* AI 按钮 */
      if (e.target.closest('#aiFab')) {
        e.preventDefault();
        togglePanel();
        return;
      }
      /* 关闭 */
      if (e.target.closest('[data-ai-close]')) {
        closePanel();
        return;
      }
      /* 清空对话 */
      if (e.target.closest('[data-ai-clear]')) {
        clearChat();
        renderPanel();
        UI.toast('已清空对话历史');
        return;
      }
      /* 标签切换 */
      var tab = e.target.closest('[data-ai-tab]');
      if (tab) {
        _mode = tab.getAttribute('data-ai-tab');
        renderPanel();
        var inp = document.getElementById(_mode === 'quick' ? 'aiQuickInput' : 'aiChatInput');
        if (inp) setTimeout(function () { inp.focus(); }, 100);
        return;
      }
      /* 保存 API Key */
      if (e.target.closest('[data-ai-save-key]')) {
        var keyInput = document.getElementById('aiKeyInput');
        if (keyInput && keyInput.value.trim()) {
          setApiKey(keyInput.value.trim());
          UI.toast('API Key 已保存', 'ok');
          renderPanel();
        }
        return;
      }
      /* 速记撤回 */
      if (e.target.closest('[data-ai-undo]')) {
        var n = undoLastQuickEntry();
        var curBox = document.getElementById('aiQuickResult');
        if (n > 0) {
          if (curBox) {
            curBox.innerHTML = '<div class="ai-result-card"><div class="ai-result-title">↩ 已撤回本次写入（' + n + ' 项）</div></div>';
          }
          UI.toast('已撤回本次 AI 写入', 'ok');
        } else {
          UI.toast('没有可撤回的写入');
        }
        return;
      }
      /* 速记发送 */
      if (e.target.closest('#aiQuickSend')) {
        sendQuickEntry();
        return;
      }
      /* 聊天发送 */
      if (e.target.closest('#aiChatSend')) {
        sendChat();
        return;
      }
      /* 建议问题 */
      var suggest = e.target.closest('[data-ai-suggest]');
      if (suggest) {
        var q = suggest.getAttribute('data-ai-suggest');
        sendChat(q);
        return;
      }
    });

    /* 回车发送（拦截中文输入法组合态，且弹窗打开时不抢 Escape） */
    document.addEventListener('keydown', function (e) {
      if (!_panelOpen) return;
      if (e.isComposing || e.keyCode === 229) return;
      var mr = document.getElementById('modalRoot');
      if (mr && mr.classList.contains('open')) return;
      if (e.key === 'Escape') { closePanel(); return; }
      if (e.key === 'Enter' && !e.shiftKey) {
        var quickInput = document.getElementById('aiQuickInput');
        var chatInput = document.getElementById('aiChatInput');
        if (document.activeElement === quickInput) {
          e.preventDefault();
          sendQuickEntry();
        } else if (document.activeElement === chatInput) {
          e.preventDefault();
          sendChat();
        }
      }
    });

    /* 全局快捷键 Alt+A 打开 AI */
    document.addEventListener('keydown', function (e) {
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        togglePanel();
      }
    });
  }

  /* ---------- 初始化（幂等守卫，防止重复挂监听器） ---------- */
  function init() {
    if (_inited) return;
    _inited = true;
    loadChatHistory();

    /* 注入 FAB 按钮和面板容器 */
    var fab = document.createElement('button');
    fab.type = 'button';
    fab.id = 'aiFab';
    fab.className = 'ai-fab';
    fab.title = 'AI 助手（Alt+A）';
    fab.setAttribute('aria-label', '打开 AI 助手');
    fab.innerHTML = '✦';
    document.body.appendChild(fab);

    var container = document.createElement('div');
    container.id = 'aiContainer';
    container.className = 'ai-container';
    document.body.appendChild(container);

    bindEvents();
  }

  /* ---------- 公开 API ---------- */
  global.AI = {
    init: init,
    DEFAULT_BASE: DEFAULT_BASE,
    DEFAULT_MODEL: DEFAULT_MODEL,
    getApiKey: getApiKey,
    setApiKey: setApiKey,
    getApiBase: getApiBase,
    setApiBase: setApiBase,
    getModel: getModel,
    setModel: setModel,
    openPanel: openPanel,
    closePanel: closePanel,
    togglePanel: togglePanel,
    parseQuickEntry: parseQuickEntry,
    executeActions: executeActions,
    undoLastQuickEntry: undoLastQuickEntry,
    hasPendingUndo: function () { return !!(_lastUndo && _lastUndo.ops && _lastUndo.ops.length); },
    chat: chat,
    clearChat: clearChat
  };
})(window);
