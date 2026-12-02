/* ============================================================
   pomodoro.js — 番茄钟（全局唯一一份状态）
   ------------------------------------------------------------
   v21 把番茄钟从 exam.js 里抽出来做成全局模块：
   备考页与课业页各挂一张「番茄钟卡」，但**共用同一个计时器** ——
   否则切页会把跑了一半的计时丢掉，或者两个页面各跑一个。
   卡片长相只有一份（cardHtml），页面之间靠 opts 区分放哪些分组。

   kind = exam(考研科目) | work(课业分类)：两本账彻底分开，
   课业时间不进考研的科目占比与达标天数。
   ============================================================ */
(function (global) {
  'use strict';

  function D() { return Store.data; }

  var state = {
    running: false,
    mode: 'work',        // work | break
    endAt: 0,
    remain: 0,
    kind: 'exam',        // exam | work
    subjectId: '',       // kind = exam 时有效
    workId: '',          // kind = work 时有效
    timer: null,
    ready: false,
    touched: false,      // 用户是否已经动过（用于同步设置里的时长变更）
    hasSession: false,   // 本轮专注是否已启动（区分「全新开始」与「暂停后继续」）
    startedAt: 0,        // 本轮专注的开始时刻（时段热力图按开始小时归属）
    startDate: ''        // 本轮专注的开始日（23:50→00:15 的番茄记到开始那天）
  };

  var NOTIFY_KEY = 'aaaai.pomoNotify';
  var BASE_TITLE = '日常 · 小宝';

  function notifyEnabled() {
    try { return global.localStorage.getItem(NOTIFY_KEY) === '1'; } catch (e) { return false; }
  }
  function setNotifyEnabled(on) {
    try { global.localStorage.setItem(NOTIFY_KEY, on ? '1' : '0'); } catch (e) {}
  }

  /* 同步浏览器标签页标题，后台切标签也能一眼看到剩余时间 */
  function syncTitle() {
    try {
      if (!global.document) return;
      if (state.running) {
        var prefix = state.mode === 'work' ? '🍅 ' : '☕ ';
        var lbl = String(targetLabel() || '').trim();
        document.title = prefix + UI.hhmm(state.remain) + (lbl ? ' · ' + lbl : '') + ' — ' + BASE_TITLE;
      } else if (document.title !== BASE_TITLE) {
        document.title = BASE_TITLE;
      }
    } catch (e) {}
  }

  function sendNotification(title, body) {
    if (!notifyEnabled()) return;
    try {
      if (typeof global.Notification === 'undefined') return;
      if (global.Notification.permission !== 'granted') return;
      new global.Notification(title, { body: body || '', tag: 'aaaai-pomo' });
    } catch (e) {}
  }

  function init() {
    if (state.ready) return;
    try {
      if (global.document && document.title && document.title.indexOf('🍅') !== 0 && document.title.indexOf('☕') !== 0) {
        BASE_TITLE = document.title;
      }
    } catch (e) {}
    state.remain = (D().settings.pomodoroMin || 25) * 60;
    state.subjectId = (D().subjects && D().subjects.length) ? D().subjects[0].id : '';
    state.workId = (D().works && D().works.length) ? D().works[0].id : '';
    state.ready = true;
  }

  /* 设置里改了番茄/休息时长时，还没开始过的计时器要跟着变 */
  function syncRemain() {
    init();
    if (!state.running && !state.touched) state.remain = totalSec();
  }

  /* 切到某个页面时，把「还没开始」的计时器指到该页的默认目标上。
     正在跑或已暂停的本轮会话一律不动 —— 否则从备考页暂停切去课业页看一眼，
     回来继续后刚才专注的考研时间会被记到课业头上。 */
  function focusScope(scope) {
    if (state.running || state.hasSession) return;
    init();
    if (scope === 'work') {
      if (state.kind !== 'work') {
        var ws = D().works;
        setTarget('work:' + ((ws && ws.length) ? ws[0].id : ''));
      }
    } else if (state.kind !== 'exam') {
      var ss = D().subjects;
      setTarget('exam:' + ((ss && ss.length) ? ss[0].id : ''));
    }
  }

  /* 「本次专注」下拉用 "kind:id" 作为值，一个控件装下两组选项 */
  function targetValue() {
    return state.kind === 'work' ? ('work:' + (state.workId || '')) : ('exam:' + (state.subjectId || ''));
  }

  function setTarget(v) {
    v = String(v || '');
    var i = v.indexOf(':');
    var kind = i < 0 ? 'exam' : v.slice(0, i);
    var id = i < 0 ? v : v.slice(i + 1);
    if (kind === 'work') { state.kind = 'work'; state.workId = id; }
    else { state.kind = 'exam'; state.subjectId = id; }
  }

  function targetLabel() {
    if (state.kind === 'work') {
      var w = Store.workById(state.workId);
      return w ? ((w.icon || '') + ' ' + w.name) : '课业';
    }
    var s = Store.subjectById(state.subjectId);
    return s ? ((s.icon || '') + ' ' + s.name) : '考研';
  }

  /* 写进番茄记录的两个字段（互相排斥，避免汇总时串味） */
  function recordFields() {
    return {
      kind: state.kind,
      subjectId: state.kind === 'exam' ? (state.subjectId || '') : '',
      workId: state.kind === 'work' ? (state.workId || '') : ''
    };
  }

  function totalSec() {
    var s = D().settings;
    var min = state.mode === 'work' ? s.pomodoroMin : s.breakMin;
    return (min || 5) * 60;
  }

  function isExam() { return state.kind !== 'work'; }

  /* ---------------- 提示音 ---------------- */
  function beep() {
    try {
      var Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return;
      var ctx = new Ctx();
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = state.mode === 'work' ? 880 : 620;
      o.connect(g); g.connect(ctx.destination);
      var t0 = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.0);
      o.start(t0); o.stop(t0 + 1.05);
      setTimeout(function () { try { ctx.close(); } catch (e) {} }, 1600);
    } catch (e) { /* 静默失败 */ }
  }

  /* ---------------- 白噪音（Web Audio 合成粉红噪音，无需音频文件） ---------------- */
  var noise = { ctx: null, src: null, gain: null, on: false };

  function noiseStart() {
    if (!noise.on) return;
    try {
      var Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return;
      if (!noise.ctx) noise.ctx = new Ctx();
      var ctx = noise.ctx;
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      if (noise.src) return;

      var size = 2 * ctx.sampleRate;
      var buf = ctx.createBuffer(1, size, ctx.sampleRate);
      var ch = buf.getChannelData(0);
      var last = 0;
      for (var i = 0; i < size; i++) {
        var white = Math.random() * 2 - 1;
        ch[i] = (last + 0.02 * white) / 1.02;
        last = ch[i];
        ch[i] *= 3.5;
      }
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      var g = ctx.createGain();
      g.gain.value = 0.10;
      src.connect(g);
      g.connect(ctx.destination);
      src.start();
      noise.src = src;
      noise.gain = g;
    } catch (e) { /* 静默失败 */ }
  }

  function noiseStop() {
    try {
      if (noise.src) { noise.src.stop(); noise.src.disconnect(); noise.src = null; }
      if (noise.gain) { noise.gain.disconnect(); noise.gain = null; }
      if (noise.ctx && noise.ctx.state === 'running' && noise.ctx.suspend) {
        noise.ctx.suspend().catch(function () {});
      }
    } catch (e) {}
  }

  /* ---------------- 计时 ---------------- */
  function start() {
    init();
    if (state.running) return;
    noiseStart();
    /* 只在全新一轮开始时打点；暂停后继续不能重置，
       否则「跑了 10 分钟→暂停→继续」的开始时刻/归属日会被抹掉 */
    if (!state.hasSession) {
      state.hasSession = true;
      state.startedAt = Date.now();
      state.startDate = Store.dateStr();
    }
    state.running = true;
    state.touched = true;
    state.endAt = Date.now() + state.remain * 1000;
    state.timer = setInterval(tick, 250);
    syncTitle();
    tick();
  }

  function pause() {
    if (!state.running) return;
    noiseStop();
    state.running = false;
    clearInterval(state.timer);
    state.timer = null;
    state.remain = Math.max(0, Math.round((state.endAt - Date.now()) / 1000));
    syncTitle();
    paint();
  }

  function reset(keepMode) {
    noiseStop();
    clearInterval(state.timer);
    state.timer = null;
    state.running = false;
    if (!keepMode) state.mode = 'work';
    state.touched = false;
    state.hasSession = false;
    state.startedAt = 0;
    state.startDate = '';
    state.remain = totalSec();
    syncTitle();
    paint();
  }

  var _lastPaintKey = '';

  function tick() {
    var nextRemain = Math.max(0, Math.round((state.endAt - Date.now()) / 1000));
    if (nextRemain !== state.remain) {
      state.remain = nextRemain;
      syncTitle();
      paint();
    }
    if (state.remain <= 0) finish();
  }

  /* 只更新番茄钟局部 DOM，且仅在秒数或模式变化时才重绘，避免每秒 4 次全量重建 SVG */
  function paint(force) {
    var host = document.querySelector('[data-pomo-host]');
    if (!host) return;
    var key = state.mode + ':' + state.remain + ':' + totalSec();
    if (!force && key === _lastPaintKey && host.children.length) return;
    _lastPaintKey = key;
    host.innerHTML = inner();
  }

  function finish() {
    clearInterval(state.timer);
    state.timer = null;
    state.running = false;
    syncTitle();
    noiseStop();
    beep();

    if (state.mode === 'work') {
      /* 记**实际**专注时长，不能写死 settings.pomodoroMin：
         点「跳过」或任何提前结束以前都记满整段（25 分钟），
         首页环形图、达标天数、时段热力图、学习节奏全会被灌水。
         自然结束时 elapsed ≈ 整段，行为与老版本一致。 */
      var elapsedSec = Math.max(0, totalSec() - state.remain);
      /* 门槛按秒判：Math.round(30/60) 会进位成 1，不足 1 分钟（<60 秒）不写记录 */
      var counted = elapsedSec >= 60;
      var mins = Math.round(elapsedSec / 60);
      var f = recordFields();
      if (counted) {
        var rec = {
          id: Store.uid('pm'),
          date: state.startDate || Store.dateStr(),   /* 跨午夜的番茄归到开始那天 */
          minutes: mins,
          at: state.startedAt || Date.now()
        };
        rec.kind = f.kind;
        rec.subjectId = f.subjectId;
        rec.workId = f.workId;
        D().pomodoros.push(rec);
        Store.save();
      }
      state.hasSession = false;
      state.startedAt = 0;
      state.startDate = '';
      state.mode = 'break';
      var doneMsg = !counted
        ? '专注不足 1 分钟，未计入统计'
        : (state.kind === 'work'
            ? '🍅 ' + targetLabel() + ' +' + mins + ' 分钟，休息一下'
            : '🍅 完成一个番茄，+' + mins + ' 分钟，休息一下');
      UI.toast(doneMsg, counted ? 'ok' : '');
      if (counted) sendNotification('🍅 专注完成', targetLabel() + ' +' + mins + ' 分钟，起来活动一下吧');
    } else {
      state.mode = 'work';
      UI.toast('休息结束，继续战斗', 'ok');
      sendNotification('☕ 休息结束', '准备好开始下一轮专注了');
    }
    state.touched = false;
    state.remain = totalSec();
    App.refresh();
  }

  /* ---------------- 卡片 ---------------- */
  function inner() {
    init();
    var pctv = 1 - (state.remain / Math.max(1, totalSec()));
    var color = state.mode === 'work' ? 'var(--accent)' : 'var(--teal)';
    return UI.bigRing(pctv, UI.hhmm(state.remain), state.mode === 'work' ? '专注中' : '休息中', color);
  }

  function optionGroup(label, list, prefix) {
    if (!list || !list.length) return '';
    return '<optgroup label="' + UI.esc(label) + '">'
      + list.map(function (x) {
          var v = prefix + ':' + x.id;
          return '<option value="' + UI.esc(v) + '"' + (v === targetValue() ? ' selected' : '') + '>'
            + UI.esc((x.icon ? x.icon + ' ' : '') + x.name) + '</option>';
        }).join('')
      + '</optgroup>';
  }

  /* 两个页面共用同一份卡片结构，差异全靠 opts：
       scopes     放哪些下拉分组 ['exam'] / ['work'] / ['exam','work']
       headNote   右上角小字（今日时长之类的口径说明）
       hint       下拉下面的说明
       footer     卡片底部附加 HTML
       targetName 下拉的 label 文案 */
  function cardHtml(o) {
    o = o || {};
    init();
    var scopes = o.scopes || ['exam'];
    var groups = '';
    if (scopes.indexOf('exam') >= 0) groups += optionGroup('🎯 考研科目', D().subjects, 'exam');
    if (scopes.indexOf('work') >= 0) groups += optionGroup('🧩 课业与项目', D().works, 'work');
    if (!groups) groups = '<optgroup label="（还没有可选项）"><option value="exam:">未设置</option></optgroup>';

    return ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>🍅 番茄钟</h3>'
      +     '<span class="tag ' + (state.kind === 'work' ? 'teal' : 'amber') + '" data-pomo-tag>'
      +       UI.esc(targetLabel()) + '</span>'
      +     '<span class="spacer"></span>'
      +     '<span class="tiny faint">' + (o.headNote || '') + '</span>'
      +   '</div>'
      +   '<div class="pomo" data-pomo-host>' + inner() + '</div>'
      +   '<div class="row center mt12" style="justify-content:center;gap:8px">'
      +     (state.running
              ? '<button type="button" class="btn" data-act="pomoPause">暂停</button>'
              : '<button type="button" class="btn primary" data-act="pomoStart">' + (state.remain < totalSec() ? '继续' : '开始专注') + '</button>')
      +     '<button type="button" class="btn ghost" data-act="pomoReset">重置</button>'
      +     '<button type="button" class="btn ghost" data-act="pomoSkip">跳过</button>'
      +   '</div>'
      +   '<div class="field mt16"><label for="pomoTarget">' + UI.esc(o.targetName || '本次专注') + '</label>'
      +     '<select class="select" id="pomoTarget"' + (state.running ? ' disabled' : '') + '>'
      +       groups
      +     '</select>'
      +   '</div>'
      +   (o.hint ? '<div class="mt8 tiny faint">' + o.hint
              + (state.running ? ' · 计时中不能切换，先暂停' : '') + '</div>' : '')
      +   (o.footer || '')
      +   '<div class="row wrap mt12" style="gap:8px">'
      +     '<button type="button" class="btn sm' + (noise.on ? ' primary' : '') + '" data-act="toggleNoise">'
      +       (noise.on ? '🔊 白噪音 · 开' : '🔇 白噪音 · 关') + '</button>'
      +     '<button type="button" class="btn sm' + (notifyEnabled() ? ' primary' : '') + '" data-act="toggleNotify">'
      +       (notifyEnabled() ? '🔔 结束通知 · 开' : '🔕 结束通知 · 关') + '</button>'
      +     '<button type="button" class="btn sm" data-act="openZen" title="进入全屏禅意沉浸模式与四通道环境音">⛶ 沉浸模式</button>'
      +   '</div>'
      +   '<div class="mt12 small faint">快捷：<kbd>空格</kbd> 开始/暂停 · <kbd>R</kbd> 重置（输入框内不生效）</div>'
      + '</div>';
  }

  /* ---------------- 页面事件接线（两个页面都调这两个） ---------------- */
  /* 返回 true 表示这个 data-act 归番茄钟管 */
  function handleAct(act) {
    switch (act) {
      case 'pomoStart': {
        var pt = document.getElementById('pomoTarget');
        if (pt && pt.value) setTarget(pt.value);
        start(); App.refresh();
        return true;
      }
      case 'pomoPause': pause(); App.refresh(); return true;
      case 'pomoReset': reset(false); App.refresh(); return true;
      case 'pomoSkip': finish(); return true;
      case 'openZen':
        if (global.Zen) global.Zen.open();
        else UI.toast('沉浸模式未加载', 'err');
        return true;
      case 'toggleNoise':
        noise.on = !noise.on;
        if (noise.on && state.running) noiseStart();
        if (!noise.on) noiseStop();
        UI.toast(noise.on ? '白噪音已开启' : '白噪音已关闭');
        App.refresh();
        return true;
      case 'toggleNotify': {
        if (notifyEnabled()) {
          setNotifyEnabled(false);
          UI.toast('桌面通知已关闭');
          App.refresh();
          return true;
        }
        if (typeof global.Notification === 'undefined') {
          UI.toast('当前浏览器不支持桌面通知', 'err');
          return true;
        }
        if (global.Notification.permission === 'granted') {
          setNotifyEnabled(true);
          UI.toast('桌面通知已开启', 'ok');
          App.refresh();
          return true;
        }
        if (global.Notification.permission === 'denied') {
          UI.toast('通知权限已被浏览器拦截，请在地址栏权限设置里开启', 'err');
          return true;
        }
        global.Notification.requestPermission().then(function (perm) {
          if (perm === 'granted') {
            setNotifyEnabled(true);
            UI.toast('桌面通知已开启', 'ok');
          } else {
            setNotifyEnabled(false);
            UI.toast('未授予通知权限');
          }
          App.refresh();
        }, function () {
          UI.toast('请求通知权限失败', 'err');
        });
        return true;
      }
    }
    return false;
  }

  /* 下拉开关时记住选择（值形如 "exam:s_math" / "work:w_hw"），并即时同步右上角标签 */
  function bindSelect() {
    var ps = document.getElementById('pomoTarget');
    if (ps) {
      ps.onchange = function () {
        setTarget(ps.value);
        var tag = document.querySelector('[data-pomo-tag]');
        if (tag) {
          tag.textContent = targetLabel();
          tag.className = 'tag ' + (state.kind === 'work' ? 'teal' : 'amber');
        }
      };
    }
  }

  /* 备考/课业页 mount 时注册；统一经 App 的键盘分发，
     不再直接盖掉 document.onkeydown（切页时 App.render 会自动撤销） */
  function onKey(e) {
    if (e.isComposing || e.keyCode === 229) return;
    var el = e.target;
    var tag = (el && el.tagName ? el.tagName : '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (el && el.isContentEditable)) return;
    if (e.code === 'Space' || e.key === ' ') {
      if (tag === 'button' || tag === 'a') return;
      e.preventDefault();
      if (state.running) { pause(); } else { start(); }
      App.refresh();
    }
    if (e.key === 'r' || e.key === 'R') {
      if (!e.ctrlKey && !e.metaKey && !e.altKey) { reset(false); App.refresh(); }
    }
  }

  function bindKeyboard() {
    if (global.App && global.App.setKeyHandler) global.App.setKeyHandler(onKey);
  }

  global.Pomodoro = {
    state: state,
    init: init,
    syncRemain: syncRemain,
    focusScope: focusScope,
    start: start,
    pause: pause,
    reset: reset,
    finish: finish,
    inner: inner,
    paint: paint,
    totalSec: totalSec,
    isExam: isExam,
    targetValue: targetValue,
    setTarget: setTarget,
    targetLabel: targetLabel,
    cardHtml: cardHtml,
    handleAct: handleAct,
    bindSelect: bindSelect,
    bindKeyboard: bindKeyboard,
    isRunning: function () { return state.running; },
    noiseOn: function () { return noise.on; },
    notifyEnabled: notifyEnabled,
    syncTitle: syncTitle
  };
})(window);
