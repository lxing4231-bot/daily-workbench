/* ============================================================
   voice.js — 零依赖原生语音输入与本地语音快记解析（v31）
   基于浏览器原生 Web Speech API（zh-CN），无需任何 API Key / AI 服务
   - 支持任意输入框挂载 [data-voice-for="<inputId>"] 一键语音听写
   - 支持长语音连续口述写日记、语音搜内容、语音添任务、纯本地规则语音记账
   ============================================================ */
(function (global) {
  'use strict';

  var _rec = null;
  var _activeBtn = null;
  var _activeInput = null;
  var _inited = false;

  function SpeechCtor() {
    return global.SpeechRecognition || global.webkitSpeechRecognition || null;
  }

  function supported() {
    return typeof SpeechCtor() === 'function';
  }

  function clearActiveBtn() {
    if (_activeBtn) {
      _activeBtn.classList.remove('recording');
      var orig = _activeBtn.getAttribute('data-orig-html');
      if (orig !== null) _activeBtn.innerHTML = orig;
      _activeBtn.setAttribute('aria-pressed', 'false');
    }
    _activeBtn = null;
    _activeInput = null;
  }

  function stop() {
    if (_rec) {
      try { _rec.onend = null; _rec.onerror = null; _rec.onresult = null; _rec.stop(); } catch (e) {}
      _rec = null;
    }
    clearActiveBtn();
  }

  function fireInput(el) {
    if (!el) return;
    try {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (e) {
      if (typeof el.oninput === 'function') {
        try { el.oninput({ target: el }); } catch (e2) {}
      }
    }
  }

  /* 将中文口语数字（如 十五 / 二十八 / 一百二 / 两百）转为阿拉伯数字 */
  function parseCnNumber(raw) {
    var s = String(raw || '').trim();
    if (!s) return NaN;
    if (/^\d+(?:\.\d+)?$/.test(s)) return parseFloat(s);
    var map = { '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
    /* 简单处理常见口语金额：几块五、十五、二十八、一百二、两百五、一千二 */
    var total = 0, cur = 0, unit = 1;
    var hasDigit = false;
    var lastUnit = 1;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (map[ch] !== undefined) {
        cur = map[ch];
        hasDigit = true;
      } else if (ch === '十') {
        total += (hasDigit ? cur : 1) * 10;
        cur = 0; hasDigit = false; lastUnit = 10;
      } else if (ch === '百') {
        total += (hasDigit ? cur : 1) * 100;
        cur = 0; hasDigit = false; lastUnit = 100;
      } else if (ch === '千') {
        total += (hasDigit ? cur : 1) * 1000;
        cur = 0; hasDigit = false; lastUnit = 1000;
      } else if (ch === '万') {
        total = (total + cur) * 10000;
        cur = 0; hasDigit = false; lastUnit = 10000;
      } else if (ch === '点') {
        var frac = s.slice(i + 1).split('').map(function (c) { return map[c] !== undefined ? map[c] : ''; }).join('');
        if (frac) return total + cur + parseFloat('0.' + frac);
        break;
      } else {
        return NaN;
      }
    }
    /* 口语简写：「一百二」= 120，「两百五」= 250 */
    if (hasDigit && total > 0 && lastUnit >= 100 && s.indexOf('零') < 0) {
      total += cur * (lastUnit / 10);
    } else {
      total += cur;
    }
    return total > 0 ? total : NaN;
  }

  /* 关键词推断记账分类（纯本地规则，零 AI） */
  var CAT_RULES = [
    { cat: '餐饮', kw: ['吃', '饭', '餐', '面', '粉', '火锅', '烧烤', '奶茶', '咖啡', '水果', '零食', '外卖', '食堂', '早饭', '午饭', '晚饭', '夜宵', '饮品', '喝'] },
    { cat: '交通', kw: ['车', '地铁', '公交', '高铁', '火车', '飞机', '油', '停车', '滴滴', '单车', '通勤', '票'] },
    { cat: '学习', kw: ['书', '资料', '打印', '文具', '课', '网课', '报名', '考', '真题', '本子', '笔'] },
    { cat: '娱乐', kw: ['电影', '游戏', '唱歌', '玩', '音乐', '会员', '演出', '旅游', '景点'] },
    { cat: '购物', kw: ['买', '衣服', '鞋', '包', '快递', '日用', '超市', '淘宝', '京东', '拼多多', '数码', '耳机'] },
    { cat: '医疗', kw: ['药', '医院', '看病', '体检', '挂号', '牙'] },
    { cat: '住宿', kw: ['房租', '水电', '电费', '水费', '网费', '话费', '住宿', '酒店'] },
    { cat: '人情', kw: ['礼物', '红包', '请客', '聚餐', '送'] }
  ];

  function guessCategory(text) {
    for (var i = 0; i < CAT_RULES.length; i++) {
      var list = CAT_RULES[i].kw;
      for (var j = 0; j < list.length; j++) {
        if (text.indexOf(list[j]) >= 0) return CAT_RULES[i].cat;
      }
    }
    return '其他';
  }

  /* 本地规则解析一句中文语音 → 记账 / 饮水 / 任务 / 速记 */
  function parseSpeech(raw) {
    var text = String(raw || '').trim().replace(/[。！？，、]+$/, '');
    if (!text) return null;

    /* 1. 饮水检测 */
    var waterM = text.match(/喝(?:了)?([0-9一二两三四五六七八九十]+)杯水/);
    if (waterM) {
      var cups = Math.round(parseCnNumber(waterM[1]));
      if (isFinite(cups) && cups > 0 && cups <= 20) {
        return { kind: 'water', cups: cups, raw: text };
      }
    }

    /* 2. 记账检测（带金额词或消费/收入动词 + 数字） */
    var isIncome = /(收入|赚了?|发工资|工资|兼职|报销|奖学金|收到|进账|返现)/.test(text);
    var hasMoneyCue = isIncome || /(花了?|消费|支出|买|付了?|交了?|块|元|块钱|￥|¥|打车|午饭|晚饭|早饭|食堂|奶茶|咖啡|外卖)/.test(text);
    var amtMatch = text.match(/(?:¥|￥|花了?|支出|消费|收入|赚了?|付了?|交了?)?\s*(\d+(?:\.\d{1,2})?)\s*(?:块钱|块|元|rmb|RMB)?/)
      || text.match(/([一二两三四五六七八九十百千万点]+)\s*(?:块钱|块|元)/);
    if (hasMoneyCue && amtMatch) {
      var amt = parseCnNumber(amtMatch[1]);
      if (isFinite(amt) && amt > 0 && amt < 1000000) {
        amt = Math.round(amt * 100) / 100;
        var cleanNote = text
          .replace(/(?:花了?|消费|支出|付了?|交了?)\s*(\d+(?:\.\d{1,2})?|[一二两三四五六七八九十百千万点]+)\s*(?:块钱|块|元)?/g, '')
          .replace(/(?:¥|￥)\s*\d+(?:\.\d{1,2})?/g, '')
          .replace(/(\d+(?:\.\d{1,2})?|[一二两三四五六七八九十百千万点]+)\s*(?:块钱|块|元)/g, '')
          .replace(/\s+/g, ' ').trim();
        var cat = isIncome ? '收入' : guessCategory(text);
        return {
          kind: 'finance',
          type: isIncome ? 'income' : 'expense',
          amount: amt,
          category: cat,
          note: (cleanNote || cat).slice(0, 60),
          raw: text
        };
      }
    }

    /* 3. 任务检测 */
    if (/^(?:待办|任务|提醒我?|记得|今天要|明天要|计划)/.test(text) || /(刷题|背单词|复习|写作业|交报告|做卷子)/.test(text)) {
      var title = text.replace(/^(?:待办|任务|提醒我?|记得|今天要|明天要|计划)[：:，,\s]*/, '').trim() || text;
      var tType = /(作业|实验|报告|项目|竞赛|课设)/.test(text) ? 'work'
        : /(高数|数学|英语|政治|专业课|自控|真题|单词|复习|刷题|考研|背)/.test(text) ? 'exam' : 'life';
      return { kind: 'task', type: tType, title: title.slice(0, 100), raw: text };
    }

    /* 4. 默认归为灵感速记 */
    return { kind: 'note', content: text, raw: text };
  }

  /* 针对指定输入框启动/停止语音听写 */
  function toggleForInput(inputEl, btnEl, opts) {
    opts = opts || {};
    if (_rec && _activeBtn === btnEl) {
      stop();
      return;
    }
    stop();

    if (!supported()) {
      UI.toast('当前浏览器不支持网页语音识别，可直接点手机输入法自带的麦克风键听写', 'err', 4500);
      return;
    }

    var Ctor = SpeechCtor();
    var rec = new Ctor();
    rec.lang = opts.lang || 'zh-CN';
    rec.interimResults = true;
    rec.continuous = !!opts.continuous;
    rec.maxAlternatives = 1;

    var baseVal = inputEl ? String(inputEl.value || '') : '';
    var sep = (baseVal && opts.mode !== 'replace') ? (opts.sep !== undefined ? opts.sep : (inputEl.tagName === 'TEXTAREA' ? '\n' : ' ')) : '';
    var committed = '';

    _rec = rec;
    _activeBtn = btnEl || null;
    _activeInput = inputEl || null;

    if (btnEl) {
      if (btnEl.getAttribute('data-orig-html') === null) {
        btnEl.setAttribute('data-orig-html', btnEl.innerHTML);
      }
      btnEl.classList.add('recording');
      btnEl.setAttribute('aria-pressed', 'true');
      btnEl.innerHTML = opts.recordingLabel || '⏹ 停';
    }

    rec.onresult = function (ev) {
      var interim = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var tr = ev.results[i][0] ? ev.results[i][0].transcript : '';
        if (ev.results[i].isFinal) committed += tr;
        else interim += tr;
      }
      var spoken = (committed + interim).trim();
      if (inputEl && spoken) {
        inputEl.value = opts.mode === 'replace' ? spoken : (baseVal + sep + spoken);
        fireInput(inputEl);
      }
      if (typeof opts.onInterim === 'function') opts.onInterim(spoken, !!committed);
    };

    rec.onerror = function (ev) {
      var err = ev && ev.error ? ev.error : '';
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        UI.toast('麦克风权限未开启，请在浏览器地址栏允许使用麦克风', 'err', 4500);
      } else if (err === 'no-speech') {
        UI.toast('没有听到声音，请靠近麦克风重试');
      } else if (err === 'network') {
        UI.toast('系统语音识别服务暂不可用（可改用手机输入法语音键）', 'err', 4000);
      } else if (err && err !== 'aborted') {
        UI.toast('语音识别中断：' + err, 'err');
      }
      stop();
    };

    rec.onend = function () {
      var finalText = committed.trim();
      clearActiveBtn();
      _rec = null;
      if (typeof opts.onFinal === 'function' && finalText) {
        opts.onFinal(finalText);
      }
    };

    try {
      rec.start();
      UI.toast(opts.continuous ? '🎤 开始连续语音听写，再点一次停止' : '🎤 请说话…', '', 2000);
    } catch (e) {
      stop();
      UI.toast('无法启动麦克风，请检查浏览器权限', 'err');
    }
  }

  /* 语音记账专用：听写一句后自动填入生活页记账输入框（金额+分类+备注） */
  function startFinanceVoice(btnEl) {
    if (_rec && _activeBtn === btnEl) { stop(); return; }
    toggleForInput(null, btnEl, {
      continuous: false,
      recordingLabel: '⏹ 听记账…',
      onFinal: function (spoken) {
        var parsed = parseSpeech(spoken);
        if (!parsed || parsed.kind !== 'finance') {
          UI.toast('听到了「' + spoken + '」，但没识别出金额（试试说：午饭花了25块）', 'err', 4000);
          var noteEl = document.getElementById('finNote');
          if (noteEl) { noteEl.value = spoken; fireInput(noteEl); }
          return;
        }
        var aEl = document.getElementById('finAmount');
        var cEl = document.getElementById('finCat');
        var nEl = document.getElementById('finNote');
        if (aEl) { aEl.value = String(parsed.amount); fireInput(aEl); }
        if (cEl && parsed.type === 'expense') { cEl.value = parsed.category; }
        if (nEl) { nEl.value = parsed.note; fireInput(nEl); }
        UI.toast('🎤 已填好：' + (parsed.type === 'income' ? '收入' : parsed.category) + ' ¥' + parsed.amount + '（核对后点「记一笔」）', 'ok', 4200);
      }
    });
  }

  /* 语音快记弹窗：说一句话 → 本地规则识别为记账/任务/饮水/速记/日记 → 一键保存 */
  function openQuickModal() {
    var mode = 'auto';
    var body = ''
      + '<div class="row wrap mb12" style="gap:8px;align-items:center">'
      +   '<button type="button" class="btn primary" id="vqMicBtn">🎤 点击开始说话</button>'
      +   '<span class="tiny faint">' + (supported() ? '纯浏览器原生中文语音，零费用零外传' : '当前浏览器不支持网页语音，可点输入框用手机输入法语音键') + '</span>'
      + '</div>'
      + '<textarea class="textarea" id="vqText" rows="3" placeholder="试试说：\n· 午饭吃了食堂花了22块\n· 提醒我明天刷高数660题\n· 喝了2杯水\n· 或随口说一段想法记进速记/日记…"></textarea>'
      + '<div class="row wrap mt12" style="gap:6px">'
      +   '<span class="tiny faint">写入为：</span>'
      +   '<button type="button" class="chip active" data-vq-mode="auto">⚡ 自动判断</button>'
      +   '<button type="button" class="chip" data-vq-mode="finance">💰 记账</button>'
      +   '<button type="button" class="chip" data-vq-mode="task">✅ 任务</button>'
      +   '<button type="button" class="chip" data-vq-mode="note">💡 速记</button>'
      +   '<button type="button" class="chip" data-vq-mode="diary">📖 追加日记</button>'
      + '</div>'
      + '<div class="small faint mt12" id="vqPreview" style="padding:10px 12px;border-radius:10px;background:var(--bg);border:1px solid var(--border-soft)">说话或输入后，这里会实时显示本地识别结果</div>';

    function updatePreview() {
      var ta = document.getElementById('vqText');
      var pv = document.getElementById('vqPreview');
      if (!ta || !pv) return;
      var txt = ta.value.trim();
      if (!txt) { pv.textContent = '说话或输入后，这里会实时显示本地识别结果'; return; }
      var p = parseSpeech(txt);
      var eff = mode === 'auto' ? (p ? p.kind : 'note') : mode;
      if (eff === 'finance') {
        if (p && p.kind === 'finance') {
          pv.innerHTML = '将记账：<b>' + (p.type === 'income' ? '💰 收入' : '💸 支出') + ' ¥' + p.amount
            + '</b> · 分类 <b>' + UI.esc(p.category) + '</b> · 备注：' + UI.esc(p.note);
        } else {
          pv.textContent = '未识别到金额，请包含数字（例如：午饭25块）';
        }
      } else if (eff === 'water' && p && p.kind === 'water') {
        pv.innerHTML = '将记录：<b>💧 今日饮水 +' + p.cups + ' 杯</b>';
      } else if (eff === 'task') {
        var ttl = (p && p.kind === 'task') ? p.title : txt;
        pv.innerHTML = '将添加今日任务：<b>✅ ' + UI.esc(ttl) + '</b>';
      } else if (eff === 'diary') {
        pv.innerHTML = '将追加到今日日记：<b>📖 ' + UI.esc(txt.slice(0, 60)) + (txt.length > 60 ? '…' : '') + '</b>';
      } else {
        pv.innerHTML = '将存入灵感速记：<b>💡 ' + UI.esc(txt.slice(0, 60)) + (txt.length > 60 ? '…' : '') + '</b>';
      }
    }

    UI.modal({
      title: '🎤 语音快记',
      sub: '纯本地规则解析，不调用外部 AI，说一句就能记账、添任务或留灵感',
      wide: true,
      body: body,
      submitText: '确认写入',
      onSubmit: function () {
        stop();
        var ta = document.getElementById('vqText');
        var txt = ta ? ta.value.trim() : '';
        if (!txt) { UI.toast('请先说话或输入内容', 'err'); return false; }
        var p = parseSpeech(txt);
        var eff = mode === 'auto' ? (p ? p.kind : 'note') : mode;
        var d = Store.data;
        var today = Store.dateStr();

        if (eff === 'finance') {
          if (!p || p.kind !== 'finance') {
            UI.toast('未识别出金额，请写明金额如「午饭25块」', 'err');
            return false;
          }
          d.finance.records.push({
            id: Store.uid('fn'), date: today, type: p.type, amount: p.amount,
            category: p.category, note: p.note, createdAt: Date.now()
          });
          Store.save(); App.refresh();
          UI.toast('已语音记账：' + p.category + ' ¥' + p.amount, 'ok');
          return;
        }
        if (eff === 'water' && p && p.kind === 'water') {
          var hl = Store.healthOn(today);
          if (hl) hl.water = (hl.water || 0) + p.cups;
          else d.health.logs.push({ date: today, water: p.cups });
          Store.save(); App.refresh();
          UI.toast('已记录饮水 +' + p.cups + ' 杯', 'ok');
          return;
        }
        if (eff === 'task') {
          var ttl = (p && p.kind === 'task') ? p.title : txt;
          var tp = (p && p.kind === 'task') ? p.type : 'life';
          d.tasks.push({
            id: Store.uid('tk'), title: ttl.slice(0, 120), type: tp, priority: 'normal',
            date: today, subjectId: '', workId: tp === 'work' && d.works[0] ? d.works[0].id : '',
            estMin: 0, done: false, createdAt: Date.now()
          });
          Store.save(); App.refresh();
          UI.toast('已添加今日任务', 'ok');
          return;
        }
        if (eff === 'diary') {
          var cur = null;
          for (var i = 0; i < d.diary.length; i++) if (d.diary[i].date === today) { cur = d.diary[i]; break; }
          if (cur) {
            cur.content = (cur.content ? cur.content + '\n\n' : '') + txt;
            cur.time = UI.nowTime();
            cur.updatedAt = Date.now();
          } else {
            d.diary.push({ id: Store.uid('di'), date: today, time: UI.nowTime(), mood: 0, weather: '', content: txt, tags: [], photos: [], createdAt: Date.now() });
          }
          Store.save(); App.refresh();
          UI.toast('已追加到今日日记', 'ok');
          return;
        }
        d.notes.push({ id: Store.uid('nt'), date: today, time: UI.nowTime(), content: txt, tags: ['语音速记'], createdAt: Date.now() });
        Store.save(); App.refresh();
        UI.toast('已存入灵感速记', 'ok');
      }
    });

    var taEl = document.getElementById('vqText');
    if (taEl) taEl.oninput = updatePreview;

    UI.onModalClick(function (e) {
      var mb = e.target.closest('#vqMicBtn');
      if (mb) {
        toggleForInput(document.getElementById('vqText'), mb, {
          continuous: true,
          recordingLabel: '⏹ 正在听写（点此停止）',
          onInterim: updatePreview,
          onFinal: updatePreview
        });
        return;
      }
      var cm = e.target.closest('[data-vq-mode]');
      if (cm) {
        mode = cm.getAttribute('data-vq-mode') || 'auto';
        var chips = document.querySelectorAll('[data-vq-mode]');
        for (var i = 0; i < chips.length; i++) {
          chips[i].classList.toggle('active', chips[i].getAttribute('data-vq-mode') === mode);
        }
        updatePreview();
      }
    });
  }

  /* 全局声明式监听：点击任何带 [data-voice-for] 或 [data-voice-finance] 的按钮自动语音输入 */
  function init() {
    if (_inited) return;
    _inited = true;
    document.addEventListener('click', function (e) {
      var vf = e.target && e.target.closest ? e.target.closest('[data-voice-finance]') : null;
      if (vf) {
        e.preventDefault();
        startFinanceVoice(vf);
        return;
      }
      var btn = e.target && e.target.closest ? e.target.closest('[data-voice-for]') : null;
      if (!btn) return;
      e.preventDefault();
      var targetId = btn.getAttribute('data-voice-for');
      var el = document.getElementById(targetId);
      if (!el) return;
      var mode = btn.getAttribute('data-voice-mode') || 'append';
      toggleForInput(el, btn, {
        continuous: mode === 'continuous',
        mode: mode === 'replace' ? 'replace' : 'append',
        recordingLabel: btn.getAttribute('data-voice-label') || '⏹ 停'
      });
    });
  }

  global.Voice = {
    init: init,
    supported: supported,
    stop: stop,
    toggleForInput: toggleForInput,
    startFinanceVoice: startFinanceVoice,
    openQuickModal: openQuickModal,
    parseSpeech: parseSpeech,
    parseCnNumber: parseCnNumber
  };
})(window);
