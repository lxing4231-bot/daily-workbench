/* ============================================================
   calendar.js — 交互式全能月历 & 今日时间块规划（Time-Blocking）
   一屏看尽每一天的专注、任务、心情、记账、日记与日程时间块
   ============================================================ */
(function (global) {
  'use strict';

  function D() { return Store.data; }

  var uiState = {
    ym: '',      // 'YYYY-MM'
    selDate: ''  // 'YYYY-MM-DD'
  };

  function ensureInit() {
    var today = Store.dateStr();
    if (!uiState.selDate) uiState.selDate = today;
    if (!uiState.ym) uiState.ym = uiState.selDate.slice(0, 7);
  }

  function shiftYm(ym, delta) {
    var y = Number(ym.slice(0, 4));
    var m = Number(ym.slice(5, 7)) - 1 + delta;
    var dt = new Date(y, m, 1);
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
  }

  function timeBlockModal(date, editTb) {
    var isEdit = !!(editTb && editTb.id);
    var subs = D().subjects.map(function (s) { return { value: s.id, label: (s.icon || '') + ' ' + s.name }; });
    UI.modal({
      title: isEdit ? '编辑时间块' : '添加时间块',
      sub: UI.cnDate(date) + ' · 把想做的事落到具体起止时段里，执行率翻倍',
      wide: true,
      fields: [
        { name: 'start', label: '开始时间', type: 'time', value: isEdit ? (editTb.start || '08:30') : '08:30', required: true },
        { name: 'end', label: '结束时间', type: 'time', value: isEdit ? (editTb.end || '10:30') : '10:30', required: true },
        { name: 'title', label: '计划内容', type: 'text', required: true, full: true,
          value: isEdit ? (editTb.title || '') : '',
          placeholder: '例：高数极限刷 660 题 / 数字电路实验报告' },
        { name: 'kind', label: '归属', type: 'select', value: isEdit ? (editTb.kind || 'exam') : 'exam', options: [
          { value: 'exam', label: '🎯 考研备考' },
          { value: 'work', label: '🧩 课业项目' },
          { value: 'life', label: '🌱 生活安排' }
        ] },
        { name: 'subjectId', label: '考研科目（可选）', type: 'select', options: [{ value: '', label: '不指定' }].concat(subs),
          value: isEdit ? (editTb.subjectId || '') : '' }
      ],
      submitText: isEdit ? '保存修改' : '添加',
      onSubmit: function (v) {
        if (isEdit) {
          editTb.start = v.start || editTb.start;
          editTb.end = v.end || editTb.end;
          editTb.title = v.title;
          editTb.kind = v.kind || 'exam';
          editTb.subjectId = v.kind === 'exam' ? (v.subjectId || '') : '';
          editTb.updatedAt = Date.now();
          Store.save(); App.refresh(); UI.toast('时间块已更新', 'ok');
        } else {
          D().timeBlocks.push({
            id: Store.uid('tb'),
            date: date,
            start: v.start || '08:30',
            end: v.end || '10:30',
            title: v.title,
            kind: v.kind || 'exam',
            subjectId: v.kind === 'exam' ? (v.subjectId || '') : '',
            workId: '',
            done: false,
            createdAt: Date.now()
          });
          Store.save(); App.refresh(); UI.toast('已加入时间块日程', 'ok');
        }
      }
    });
  }

  function applyDayTemplate(date) {
    var exist = Store.timeBlocksOn(date);
    if (exist.length) {
      UI.toast('这一天已有时间块，可手动增改', '');
      return;
    }
    var sub0 = D().subjects[0] ? D().subjects[0].id : '';
    var sub1 = D().subjects[1] ? D().subjects[1].id : '';
    var sub3 = D().subjects[3] ? D().subjects[3].id : sub0;
    var presets = [
      { start: '08:30', end: '11:00', title: '数学核心刷题与复盘', kind: 'exam', subjectId: sub0 },
      { start: '14:00', end: '16:30', title: '专业课章节精读与习题', kind: 'exam', subjectId: sub3 },
      { start: '17:00', end: '18:00', title: '课业作业 / 项目推进', kind: 'work', subjectId: '' },
      { start: '19:30', end: '21:00', title: '英语阅读 + 单词复盘', kind: 'exam', subjectId: sub1 },
      { start: '22:00', end: '22:30', title: '运动拉伸 & 写今日日记', kind: 'life', subjectId: '' }
    ];
    presets.forEach(function (p) {
      D().timeBlocks.push({
        id: Store.uid('tb'),
        date: date,
        start: p.start,
        end: p.end,
        title: p.title,
        kind: p.kind,
        subjectId: p.subjectId,
        workId: '',
        done: false,
        createdAt: Date.now()
      });
    });
    Store.save();
    App.refresh();
    UI.toast('已一键套用「标准考研日」5 个时间块', 'ok');
  }

  function render() {
    ensureInit();
    var d = D();
    var today = Store.dateStr();
    var ym = uiState.ym;
    var sel = uiState.selDate;

    var year = Number(ym.slice(0, 4));
    var month = Number(ym.slice(5, 7));
    var daysInMonth = new Date(year, month, 0).getDate();
    /* 周一作为第一列（0..6） */
    var firstDow = (new Date(year, month - 1, 1).getDay() + 6) % 7;

    /* 预处理本月快速查表 */
    var diarySet = Object.create(null);
    (d.diary || []).forEach(function (x) {
      if (x && String(x.date || '').slice(0, 7) === ym) diarySet[x.date] = true;
    });
    var finByDate = Object.create(null);
    (d.finance && d.finance.records || []).forEach(function (r) {
      if (r && String(r.date || '').slice(0, 7) === ym && r.type !== 'income') {
        finByDate[r.date] = (finByDate[r.date] || 0) + (Number(r.amount) || 0);
      }
    });
    var examSet = Object.create(null);
    (d.exams || []).forEach(function (e) {
      if (e && String(e.date || '').slice(0, 7) === ym) examSet[e.date] = true;
    });
    var dateEventSet = Object.create(null);
    (d.importantDates || []).forEach(function (it) {
      if (!it || !it.date) return;
      if (it.repeat === 'yearly' && it.date.slice(5, 7) === ym.slice(5, 7)) {
        dateEventSet[ym + '-' + it.date.slice(8, 10)] = it.name;
      } else if (it.date.slice(0, 7) === ym) {
        dateEventSet[it.date] = it.name;
      }
    });

    var monthMin = 0, activeDays = 0, monthDiary = Object.keys(diarySet).length;
    var monthFin = Store.financeOfMonth(ym);

    var cellsHtml = '';
    for (var b = 0; b < firstDow; b++) {
      cellsHtml += '<div class="cal-cell blank"></div>';
    }
    for (var day = 1; day <= daysInMonth; day++) {
      var dt = ym + '-' + String(day).padStart(2, '0');
      var sp = Store.minutesSplitOn(dt);
      var tks = Store.tasksOn(dt);
      var md = Store.moodOn(dt);
      var hasDiary = !!diarySet[dt];
      var exp = finByDate[dt] || 0;
      var hasSpecial = !!(examSet[dt] || dateEventSet[dt]);

      monthMin += sp.total;
      if (sp.total > 0 || tks.length || hasDiary || md || exp > 0) activeDays += 1;

      var moodFace = md ? Store.MOOD_FACES[Math.max(0, Math.min(4, (Number(md.score) || 3) - 1))] : '';
      var dots = '';
      if (sp.total > 0) dots += '<span class="cal-dot" style="background:var(--accent)" title="专注 ' + sp.total + ' 分钟"></span>';
      if (tks.length) dots += '<span class="cal-dot" style="background:var(--green)" title="任务 ' + tks.length + ' 项"></span>';
      if (hasDiary) dots += '<span class="cal-dot" style="background:var(--purple)" title="有日记"></span>';
      if (exp > 0) dots += '<span class="cal-dot" style="background:var(--amber)" title="支出 ¥' + exp.toFixed(0) + '"></span>';
      if (hasSpecial) dots += '<span class="cal-dot" style="background:var(--red)" title="' + UI.esc(dateEventSet[dt] || '模考') + '"></span>';

      var cls = 'cal-cell' + (dt === today ? ' today' : '') + (dt === sel ? ' sel' : '');
      cellsHtml += '<button type="button" class="' + cls + '" data-act="calPick" data-date="' + dt + '">'
        + '<div class="cal-num"><span>' + day + '</span><span>' + moodFace + '</span></div>'
        + (sp.total > 0 ? '<div class="cal-mini">' + UI.fmtMinutes(sp.total) + '</div>' : '')
        + (dateEventSet[dt] ? '<div class="cal-mini" style="color:var(--red)">' + UI.esc(dateEventSet[dt]) + '</div>' : '')
        + (dots ? '<div class="cal-dots">' + dots + '</div>' : '')
        + '</button>';
    }

    var calCard = ''
      + '<div class="card">'
      +   '<div class="card-head">'
      +     '<h3>📅 ' + year + ' 年 ' + month + ' 月</h3>'
      +     '<span class="spacer"></span>'
      +     '<button type="button" class="icon-btn" data-act="calPrev" aria-label="上个月">‹ 上月</button>'
      +     '<button type="button" class="icon-btn" data-act="calToday">今天</button>'
      +     '<button type="button" class="icon-btn" data-act="calNext" aria-label="下个月">下月 ›</button>'
      +   '</div>'
      +   '<div class="grid g4 mb12" style="gap:10px">'
      +     '<div class="stat"><div class="stat-val" style="font-size:20px;color:var(--accent)">' + UI.fmtMinutes(monthMin) + '</div><div class="stat-cap">本月总专注</div></div>'
      +     '<div class="stat"><div class="stat-val" style="font-size:20px;color:var(--green)">' + activeDays + '<span class="small faint">天</span></div><div class="stat-cap">活跃记录天数</div></div>'
      +     '<div class="stat"><div class="stat-val" style="font-size:20px;color:var(--amber)">¥' + monthFin.expense.toFixed(0) + '</div><div class="stat-cap">本月支出</div></div>'
      +     '<div class="stat"><div class="stat-val" style="font-size:20px;color:var(--purple)">' + monthDiary + '<span class="small faint">篇</span></div><div class="stat-cap">本月日记</div></div>'
      +   '</div>'
      +   '<div class="cal-weekdays"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>'
      +   '<div class="cal-grid">' + cellsHtml + '</div>'
      +   '<div class="row wrap tiny faint mt12" style="gap:12px">'
      +     '<span><i class="cal-dot" style="display:inline-block;background:var(--accent)"></i> 专注</span>'
      +     '<span><i class="cal-dot" style="display:inline-block;background:var(--green)"></i> 任务</span>'
      +     '<span><i class="cal-dot" style="display:inline-block;background:var(--purple)"></i> 日记</span>'
      +     '<span><i class="cal-dot" style="display:inline-block;background:var(--amber)"></i> 支出</span>'
      +     '<span><i class="cal-dot" style="display:inline-block;background:var(--red)"></i> 模考/纪念日</span>'
      +   '</div>'
      + '</div>';

    /* ---- 右侧：选定日期的全景档案 + 时间块日程 ---- */
    var selSp = Store.minutesSplitOn(sel);
    var selTasks = Store.tasksOn(sel);
    var selBlocks = Store.timeBlocksOn(sel);
    var selMood = Store.moodOn(sel);
    var selHealth = Store.healthOn(sel);
    var selSleep = Store.sleepHours(selHealth);
    var selDiaries = (d.diary || []).filter(function (x) { return x.date === sel; });
    var selFin = (d.finance && d.finance.records || []).filter(function (r) { return r.date === sel; });
    var selExp = selFin.reduce(function (a, r) { return a + (r.type === 'income' ? 0 : (Number(r.amount) || 0)); }, 0);

    var tbHtml = ''
      + '<div class="card">'
      +   '<div class="card-head">'
      +     '<h3>⏰ 时间块日程</h3>'
      +     '<span class="tag gray">' + UI.md(sel) + (sel === today ? ' 今天' : '') + '</span>'
      +     '<span class="spacer"></span>'
      +     (!selBlocks.length ? '<button type="button" class="icon-btn" data-act="tbTemplate">一键套模板</button>' : '')
      +     '<button type="button" class="btn primary sm" data-act="addTb">＋ 时间块</button>'
      +   '</div>'
      +   (selBlocks.length ? selBlocks.map(function (tb) {
            var bid = UI.esc(tb.id);
            var sub = tb.subjectId ? Store.subjectById(tb.subjectId) : null;
            return '<div class="tb-row kind-' + UI.esc(tb.kind || 'exam') + (tb.done ? ' done' : '') + '">'
              + '<button type="button" class="check' + (tb.done ? ' on' : '') + '" data-act="toggleTb" data-id="' + bid + '" aria-label="切换完成">✓</button>'
              + '<span class="tb-time">' + UI.esc(tb.start || '') + '–' + UI.esc(tb.end || '') + '</span>'
              + '<div class="item-body">'
              +   '<div class="item-title">' + UI.esc(tb.title) + '</div>'
              +   (sub ? '<div class="item-sub">' + UI.subjectTag(sub) + '</div>' : '')
              + '</div>'
              + '<div class="item-actions" style="opacity:1">'
              +   '<button type="button" class="icon-btn" data-act="focusTb" data-id="' + bid + '" title="用禅意番茄钟专注此时间块">▶</button>'
              +   '<button type="button" class="icon-btn" data-act="editTb" data-id="' + bid + '">改</button>'
              +   '<button type="button" class="icon-btn" data-act="delTb" data-id="' + bid + '">删</button>'
              + '</div>'
              + '</div>';
          }).join('') : UI.empty('⏰', '这一天还没排时间块。点右上角「一键套模板」或「＋ 时间块」开始规划。'))
      + '</div>';

    var dayCard = ''
      + '<div class="card">'
      +   '<div class="card-head">'
      +     '<h3>🔎 ' + UI.cnDate(sel) + ' · ' + UI.weekday(sel) + '</h3>'
      +     '<span class="spacer"></span>'
      +     '<button type="button" class="icon-btn" data-act="addDayTask">＋ 任务</button>'
      +     '<button type="button" class="icon-btn" data-act="addDayFin">＋ 记账</button>'
      +   '</div>'
      +   '<div class="grid g4 mb12" style="gap:8px">'
      +     '<div class="stat"><div class="stat-val" style="font-size:18px;color:var(--accent)">' + UI.fmtMinutes(selSp.total) + '</div><div class="stat-cap">专注</div></div>'
      +     '<div class="stat"><div class="stat-val" style="font-size:18px">' + (selSleep ? selSleep.toFixed(1) + 'h' : '—') + '</div><div class="stat-cap">睡眠</div></div>'
      +     '<div class="stat"><div class="stat-val" style="font-size:18px">' + (selMood ? Store.MOOD_FACES[Math.max(0, Math.min(4, selMood.score - 1))] : '—') + '</div><div class="stat-cap">心情</div></div>'
      +     '<div class="stat"><div class="stat-val" style="font-size:18px;color:var(--amber)">¥' + selExp.toFixed(0) + '</div><div class="stat-cap">支出</div></div>'
      +   '</div>'
      +   (selTasks.length
            ? '<div class="mt12"><div class="tiny faint mb8">当日任务（' + selTasks.filter(function (t) { return t.done; }).length + '/' + selTasks.length + '）</div>'
              + selTasks.map(function (t) {
                  return '<div class="item' + (t.done ? ' done' : '') + '" style="padding:7px 10px">'
                    + '<button type="button" class="check' + (t.done ? ' on' : '') + '" data-act="calToggleTask" data-id="' + UI.esc(t.id) + '">✓</button>'
                    + '<div class="item-body"><div class="item-title" style="font-size:13px">' + UI.esc(t.title) + '</div></div>'
                    + '</div>';
                }).join('') + '</div>'
            : '<div class="tiny faint mt8">当日暂无任务</div>')
      +   (selDiaries.length
            ? '<div class="mt12" style="border-top:1px solid var(--border-soft);padding-top:10px">'
              + '<div class="tiny faint mb8">当日日记（' + selDiaries.length + ' 篇）</div>'
              + selDiaries.map(function (x) {
                  return '<div class="quote" style="white-space:pre-wrap;font-size:13px">' + UI.esc(String(x.content || '').slice(0, 260))
                    + (String(x.content || '').length > 260 ? '…' : '') + '</div>';
                }).join('')
              + '</div>'
            : '')
      +   (selFin.length
            ? '<div class="mt12" style="border-top:1px solid var(--border-soft);padding-top:10px">'
              + '<div class="tiny faint mb8">当日账单（' + selFin.length + ' 笔）</div>'
              + selFin.map(function (r) {
                  var inc = r.type === 'income';
                  return '<div class="row tiny" style="padding:3px 0">'
                    + '<span>' + UI.esc(r.note || r.category) + '</span>'
                    + '<span class="spacer"></span>'
                    + '<span class="bold" style="color:' + (inc ? 'var(--green)' : 'var(--text)') + '">'
                    + (inc ? '+' : '−') + '¥' + (Number(r.amount) || 0).toFixed(2) + '</span>'
                    + '</div>';
                }).join('')
              + '</div>'
            : '')
      + '</div>';

    return {
      html: '<div class="grid g-2-1">'
        + '<div>' + calCard + '</div>'
        + '<div class="grid" style="gap:16px;align-content:start">' + tbHtml + dayCard + '</div>'
        + '</div>',
      sub: year + '年' + month + '月 · 活跃 ' + activeDays + ' 天 · 累计专注 ' + UI.fmtMinutes(monthMin),
      topbar: '<button type="button" class="btn sm" data-act="calToday">回到今天</button>'
        + '<button type="button" class="btn primary sm" data-act="addTb">＋ 排时间块</button>'
    };
  }

  function mount(root) {
    function onAct(e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      var id = btn.getAttribute('data-id');

      if (act === 'calPrev') { uiState.ym = shiftYm(uiState.ym, -1); App.refresh(); return; }
      if (act === 'calNext') { uiState.ym = shiftYm(uiState.ym, 1); App.refresh(); return; }
      if (act === 'calToday') {
        var t = Store.dateStr();
        uiState.selDate = t;
        uiState.ym = t.slice(0, 7);
        App.refresh();
        return;
      }
      if (act === 'calPick') {
        uiState.selDate = btn.getAttribute('data-date') || Store.dateStr();
        App.refresh();
        return;
      }
      if (act === 'addTb') { timeBlockModal(uiState.selDate); return; }
      if (act === 'tbTemplate') { applyDayTemplate(uiState.selDate); return; }
      if (act === 'toggleTb') {
        var tb = (D().timeBlocks || []).filter(function (x) { return x.id === id; })[0];
        if (tb) { tb.done = !tb.done; tb.updatedAt = Date.now(); Store.save(); App.refresh(); }
        return;
      }
      if (act === 'editTb') {
        var etb = (D().timeBlocks || []).filter(function (x) { return x.id === id; })[0];
        if (etb) timeBlockModal(etb.date, etb);
        return;
      }
      if (act === 'delTb') {
        var dtb = (D().timeBlocks || []).filter(function (x) { return x.id === id; })[0];
        if (!dtb) return;
        UI.confirm('删除这个时间块？', function () {
          Store.toTrash('timeBlock', dtb);
          D().timeBlocks = D().timeBlocks.filter(function (x) { return x.id !== id; });
          Store.save(); App.refresh(); UI.toast('已移入回收站');
        });
        return;
      }
      if (act === 'focusTb') {
        var ftb = (D().timeBlocks || []).filter(function (x) { return x.id === id; })[0];
        var target = '';
        if (ftb) {
          if (ftb.kind === 'work') target = 'work:' + ((D().works[0] && D().works[0].id) || '');
          else if (ftb.subjectId) target = 'exam:' + ftb.subjectId;
        }
        if (global.Zen) global.Zen.open({ target: target, autoStart: true });
        return;
      }
      if (act === 'calToggleTask') {
        var tk = (D().tasks || []).filter(function (x) { return x.id === id; })[0];
        if (tk) { tk.done = !tk.done; tk.doneAt = tk.done ? Date.now() : null; Store.save(); App.refresh(); }
        return;
      }
      if (act === 'addDayTask') {
        if (global.Exam && Exam.__addTask) Exam.__addTask({ date: uiState.selDate });
        return;
      }
      if (act === 'addDayFin') {
        if (global.Life && Life.__addFinance) Life.__addFinance({ date: uiState.selDate });
        return;
      }
    }

    root.onclick = onAct;
    var tb = document.getElementById('topbarRight');
    if (tb) tb.onclick = onAct;
  }

  global.Calendar = {
    render: render,
    mount: mount,
    __timeBlockModal: timeBlockModal
  };
})(window);
