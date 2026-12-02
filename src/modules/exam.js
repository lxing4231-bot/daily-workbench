/* ============================================================
   exam.js — 考研作战台
   倒计时 · 每日任务 · 番茄钟 · 时间统计 · 模考记录
   （v23：错题本整体下线 —— 录入靠平板更方便。历史数据保留在本地，不迁移不清理）
   ============================================================ */
(function (global) {
  'use strict';

  function D() { return Store.data; }

  /* 模块内 UI 状态（不持久化） */
  var uiState = { examSubject: 'all', examLimit: 5 };

  /* 番茄钟：v21 起抽成全局模块（src/pomodoro.js）——
     备考页与课业页各有一张番茄钟卡，但共用同一个计时器。
     这里包一层短名，免得全篇 Pomodoro.xxx */
  function Pom() { return global.Pomodoro; }

  /* ---------------- 数据操作 ---------------- */
  function addTask(vals) {
    D().tasks.push({
      id: Store.uid('tk'),
      title: vals.title,
      subjectId: vals.subjectId || '',
      date: vals.date || Store.dateStr(),
      type: vals.type || 'exam',
      estMin: Number(vals.estMin) || 0,
      priority: vals.priority || 'normal',
      done: false,
      createdAt: Date.now()
    });
    Store.save();
  }

  function toggleTask(id) {
    var t = D().tasks.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    t.done = !t.done;
    t.doneAt = t.done ? Date.now() : null;
    Store.save();
  }

  function removeTask(id) {
    Store.toTrash('task', D().tasks.filter(function (x) { return x.id === id; })[0]);
        D().tasks = D().tasks.filter(function (x) { return x.id !== id; });
    Store.save();
  }

  function taskModal(prefill, editTask) {
    if (prefill && prefill.id && !editTask) { editTask = prefill; prefill = null; }
    var isEdit = !!editTask;
    var subs = D().subjects.map(function (s) { return { value: s.id, label: s.name }; });
    UI.modal({
      title: isEdit ? '编辑任务' : '添加任务',
      sub: isEdit ? '修改任务内容、科目或日期' : '把大目标拆成今天能做完的一小步，越具体越好',
      fields: [
        { name: 'title', label: '任务内容', type: 'text', required: true, full: true,
          value: isEdit ? (editTask.title || '') : '',
          placeholder: '例：高数 极限 660 题 第 1-30 题' },
        { name: 'subjectId', label: '科目', type: 'select', options: subs,
          value: isEdit ? (editTask.subjectId || '') : ((prefill && prefill.subjectId) || '') },
        { name: 'date', label: '日期', type: 'date',
          value: isEdit ? (editTask.date || Store.dateStr()) : ((prefill && prefill.date) || Store.dateStr()) },
        { name: 'type', label: '类型', type: 'select', value: isEdit ? (editTask.type || 'exam') : 'exam', options: [
          { value: 'exam', label: '备考任务' }, { value: 'life', label: '生活杂事' }
        ] },
        { name: 'priority', label: '优先级', type: 'select', value: isEdit ? (editTask.priority || 'normal') : 'normal', options: [
          { value: 'normal', label: '普通' }, { value: 'high', label: '重点' }
        ] },
        { name: 'estMin', label: '预估时长（分钟）', type: 'number', value: isEdit ? (editTask.estMin || 0) : 60, min: 0, step: 5 },
      ],
      submitText: isEdit ? '保存修改' : '确定',
      onSubmit: function (v) {
        if (isEdit) {
          editTask.title = v.title;
          editTask.subjectId = v.subjectId || '';
          editTask.date = v.date || editTask.date;
          editTask.type = v.type || 'exam';
          editTask.priority = v.priority || 'normal';
          editTask.estMin = Number(v.estMin) || 0;
          editTask.updatedAt = Date.now();
          Store.save();
          UI.toast('任务已更新', 'ok');
        } else {
          addTask(v);
          UI.toast('任务已添加', 'ok');
        }
        App.refresh();
      }
    });
  }

  /* ---------------- 模考记录 ---------------- */
  function examRecordModal(prefillSubject, editEx) {
    if (prefillSubject && typeof prefillSubject === 'object') {
      editEx = prefillSubject;
      prefillSubject = '';
    }
    var isEdit = !!editEx;
    var subs = D().subjects.map(function (s) { return { value: s.id, label: s.name }; });
    UI.modal({
      title: isEdit ? '编辑模考记录' : '记录一次模考',
      sub: isEdit ? '修改日期、分数或复盘备注' : '分数只是坐标，趋势才是方向。记完看一眼曲线，比纠结某一次分数有用。',
      wide: true,
      fields: [
        { name: 'date', label: '日期', type: 'date', value: isEdit ? (editEx.date || Store.dateStr()) : Store.dateStr() },
        { name: 'subjectId', label: '科目', type: 'select', options: subs,
          value: isEdit ? (editEx.subjectId || '') : (prefillSubject || '') },
        { name: 'name', label: '卷子名称', type: 'text', full: true,
          value: isEdit ? (editEx.name || '') : '',
          placeholder: '例：张宇八套卷 第一套 / 自控真题 2019' },
        { name: 'score', label: '得分', type: 'number', required: true, min: 0, step: 1,
          value: isEdit ? editEx.score : '' },
        { name: 'fullScore', label: '满分', type: 'number', value: isEdit ? (editEx.fullScore || 150) : 150, min: 1, step: 10 },
        { name: 'minutes', label: '用时（分钟）', type: 'number', value: isEdit ? (editEx.minutes || 0) : 180, min: 0, step: 5 },
        { name: 'note', label: '复盘备注', type: 'textarea', full: true, rows: 2,
          value: isEdit ? (editEx.note || '') : '',
          placeholder: '丢分主要在哪？时间够不够？下次改什么？' }
      ],
      submitText: isEdit ? '保存修改' : '确定',
      onSubmit: function (v) {
        var sc = Math.max(0, Number(v.score) || 0);
        var full = Math.max(1, Number(v.fullScore) || 150);
        if (isEdit) {
          editEx.date = v.date || editEx.date;
          editEx.subjectId = v.subjectId || '';
          editEx.name = v.name || '模考';
          editEx.score = sc;
          editEx.fullScore = full;
          editEx.minutes = Math.max(0, Number(v.minutes) || 0);
          editEx.note = v.note || '';
          editEx.updatedAt = Date.now();
          Store.save(); App.refresh(); UI.toast('模考记录已更新', 'ok');
        } else {
          D().exams.push({
            id: Store.uid('ex'), date: v.date || Store.dateStr(),
            subjectId: v.subjectId || '', name: v.name || '模考',
            score: sc, fullScore: full,
            minutes: Math.max(0, Number(v.minutes) || 0), note: v.note || '', createdAt: Date.now()
          });
          Store.save(); App.refresh(); UI.toast('已记录，曲线会说话', 'ok');
        }
      }
    });
  }

  function scoreColor(p) {
    if (p >= 0.8) return 'var(--green)';
    if (p >= 0.6) return 'var(--amber)';
    return 'var(--red)';
  }

  /* 某科目（或全部）的模考序列，取最近 8 次 */
  function examSeries(subjectId) {
    var all = D().exams.filter(function (e) {
      return !subjectId || subjectId === 'all' || e.subjectId === subjectId;
    });
    if (!all.length) return [];

    if (!subjectId || subjectId === 'all') {
      var byDate = {};
      all.forEach(function (e) {
        if (!byDate[e.date]) byDate[e.date] = { score: 0, full: 0 };
        byDate[e.date].score += e.score;
        byDate[e.date].full += e.fullScore;
      });
      return Object.keys(byDate).sort().slice(-8).map(function (d) {
        return { label: UI.md(d), value: Math.round(byDate[d].score), full: byDate[d].full, date: d };
      });
    }
    return all.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).slice(-8)
      .map(function (e) {
        return { label: UI.md(e.date), value: Math.round(e.score), full: e.fullScore, date: e.date };
      });
  }

  /* ---------------- 手动补录时长 ---------------- */
  /* v21：备考页只管考研 —— 课业补录搬到课业页了，两本账各补各的 */
  function logTimeModal() {
    var subs = D().subjects.map(function (s) {
      return { value: s.id, label: (s.icon ? s.icon + ' ' : '') + s.name };
    });
    UI.modal({
      title: '补录考研时长',
      sub: '没开番茄钟的时间也算数，别让记录漏掉',
      fields: [
        { name: 'date', label: '日期', type: 'date', value: Store.dateStr() },
        { name: 'subjectId', label: '科目', type: 'select', options: subs,
          value: Pom().targetValue().indexOf('exam:') === 0 ? Pom().targetValue().slice(5) : '' },
        { name: 'minutes', label: '时长（分钟）', type: 'number', required: true, value: 60, min: 1, step: 5 },
        { name: 'note', label: '备注', type: 'text', full: true, placeholder: '可选，例：图书馆刷题' }
      ],
      onSubmit: function (v) {
        var mins = Math.round(Number(v.minutes) || 0);
        if (mins <= 0) { UI.toast('时长必须大于 0 分钟', 'err'); return false; }
        D().pomodoros.push({
          id: Store.uid('pm'), date: v.date || Store.dateStr(),
          minutes: mins,
          kind: 'exam',
          subjectId: v.subjectId || '',
          workId: '',
          manual: true, note: v.note || '', at: Date.now()
        });
        Store.save(); App.refresh(); UI.toast('已补录', 'ok');
      }
    });
  }

  function prefillSubjectFromState() {
    return (uiState.examSubject && uiState.examSubject !== 'all') ? uiState.examSubject : '';
  }

  function examGuideModal() {
    UI.modal({
      title: '模考记录怎么用',
      wide: true,
      body: '<div class="quote">'
        + '<p class="mb12"><b>1. 什么时候记</b><br>完整做一整套卷子（严格计时、不查资料）之后记一笔。单科专项练习不用记。</p>'
        + '<p class="mb12"><b>2. 看什么</b><br>别看单次分数，看曲线斜率。三次以上的趋势才有意义 —— 上升说明方法对，走平说明该换策略了。</p>'
        + '<p class="mb12"><b>3. 得分率才是真指标</b><br>不同卷子难度不同，绝对分没法横向比。这里按「得分率」算平均，跨卷可比。</p>'
        + '<p><b>4. 记完就回头看</b><br>模考暴露的问题优先级最高 —— 当天就把错的题整理进你自己的错题工具（平板 / 笔记），别等。</p>'
        + '</div>',
      submitText: '知道了', cancelText: null,
      onSubmit: function () {}
    });
  }

  /* ---------------- 计算 ---------------- */
  /* 备考周期进度：从起点走到今天的比例 */
  function examProgress() {
    var s = D().settings;
    var start = s.startDate || '2026-09-16';
    var total = Store.dayDiff(s.examDate, start);
    if (total <= 0) return 0;
    var gone = Store.dayDiff(Store.dateStr(), start);
    return Math.max(0, Math.min(1, gone / total));
  }

  /* 只统计**考研**番茄（课业单独一套，混进来「各科占比」会多出一个未分科大块） */
  function subjectTotals(days) {
    var set = {};
    days.forEach(function (d) { set[d] = true; });
    var totals = {};
    D().pomodoros.forEach(function (p) {
      if (p.kind === 'work') return;
      if (!set[p.date]) return;
      var sid = p.subjectId || '_none';
      totals[sid] = (totals[sid] || 0) + (Number(p.minutes) || 0);
    });
    return totals;
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    var d = D();
    var s = d.settings;
    var today = Store.dateStr();

    /* 设置里改了番茄/休息时长时，未开始的计时器要跟着变；
       切到备考页时，空闲的计时器归位到「考研」口径（跑着的绝不动） */
    Pom().syncRemain();
    Pom().focusScope('exam');
    var left = Store.daysUntil(s.examDate);

    /* 备考页只管考研：课业任务（type='work'）归课业页，别混进这里的待办与完成率 */
    var todayTasks = Store.tasksOn(today).filter(function (t) {
      return t.type !== 'life' && t.type !== 'work';
    });
    var doneTasks = todayTasks.filter(function (t) { return t.done; });
    /* 备考页所有「投入」类指标都只看**考研**（课业另有一页） */
    var minutes = Store.minutesOn(today, 'exam');
    var goal = s.dailyGoalMin || 240;

    /* --- 倒计时卡 --- */
    var msLeft = Math.max(0, left);

    var countdownHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>⏳ 倒计时</h3>'
      +     '<span class="spacer"></span>'
      +     '<button class="icon-btn" data-act="setExam">改动</button>'
      +   '</div>'
      +   '<div class="row" style="align-items:center;gap:20px">'
      +     UI.ring(examProgress(), {
              size: 132, stroke: 10, color: 'var(--amber)',
              label: msLeft, caption: '天后初试'
            })
      +     '<div style="flex:1;min-width:0">'
      +       '<div class="bold" style="font-size:15px">' + UI.esc(s.examName) + '</div>'
      +       '<div class="small muted mt8">' + UI.fullDate(s.examDate) + ' · ' + UI.weekday(s.examDate) + '</div>'
      +       '<div class="small faint mt8">目标院校/专业：'
      +         '<span class="mono">' + UI.esc(s.target || '待定 —— 越早定越好') + '</span>'
      +         ' <button class="icon-btn" data-act="setTarget" style="padding:2px 8px">改</button></div>'
      +       '<div class="small faint mt8">当前阶段：<span class="bold">' + UI.esc(s.phase || '基础期') + '</span>'
      +         ' <button class="icon-btn" data-act="setPhase" style="padding:2px 8px">改</button></div>'
      +     '</div>'
      +   '</div>'
      +   '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:14px">'
      +     '<div class="row small faint mb8">里程碑<span class="spacer"></span>'
      +       '<button class="icon-btn" data-act="addMs" style="padding:1px 8px">＋ 添加</button></div>'
      +     '<div class="tl">'
      +       d.milestones.map(function (m) {
              var diff = Store.dayDiff(m.date, today);
              var cls = m.done ? 'done' : (diff < 0 ? 'past' : (diff === 0 ? 'now' : ''));
              var mid = UI.esc(m.id);
              return '<div class="tl-item ' + cls + '" data-item-id="' + mid + '">'
                + '<div class="row" style="gap:6px"><span class="small bold">' + UI.esc(m.name) + '</span>'
                + '<span class="spacer"></span>'
                + '<span class="tiny faint">' + UI.md(m.date)
                + (diff > 0 ? ' · ' + diff + '天' : (diff === 0 ? ' · 今天' : '')) + '</span>'
                + '<button type="button" class="icon-btn" data-act="editMs" data-id="' + mid + '" style="padding:1px 6px;font-size:11px" title="编辑里程碑">改</button>'
                + '<button type="button" class="icon-btn" data-act="delMs" data-id="' + mid + '" style="padding:1px 6px;font-size:11px" title="删除里程碑">删</button>'
                + '<button type="button" class="check' + (m.done ? ' on' : '') + '" data-act="toggleMs" data-id="' + mid + '" aria-label="切换里程碑完成状态">✓</button>'
                + '</div></div>';
            }).join('')
      +     '</div>'
      +   '</div>'
      + '</div>';

    /* --- 今日任务卡 --- */
    var tasksLeft = todayTasks.length - doneTasks.length;
    var taskHtml = ''
      + '<div class="card">'
      +   '<div class="card-head">'
      +     '<h3>📋 今日任务</h3>'
      +     '<span class="tag' + (tasksLeft === 0 && todayTasks.length ? ' green' : '') + '">'
      +       doneTasks.length + '/' + todayTasks.length + '</span>'
      +     '<span class="spacer"></span>'
      +     '<button class="icon-btn" data-act="allTasks">全部任务</button>'
      +     '<button class="btn primary sm" data-act="addTask">＋ 添加</button>'
      +   '</div>'
      +   '<div class="row mb12" style="gap:8px">'
      +     '<input class="input" id="quickTaskInput" placeholder="快速添加：写一句话，回车即可（默认今天）" />'
      +     '<button type="button" class="icon-btn voice-btn" data-voice-for="quickTaskInput" data-voice-mode="replace" title="语音输入任务" aria-label="语音输入任务">🎤</button>'
      +   '</div>';

    /* 一键复用最近用过的任务（只看考研/杂事，别把课业任务捞进来） */
    var recents = Store.recentTaskTitles(5, 'exam');
    if (recents.length) {
      taskHtml += '<div class="chips mb12">'
        + recents.map(function (r, i) {
            var label = r.title.length > 16 ? r.title.slice(0, 16) + '…' : r.title;
            return '<button class="chip" data-act="reuseTask" data-i="' + i + '" title="加到今天的任务">'
              + '＋ ' + UI.esc(label) + '</button>';
          }).join('')
        + '</div>';
    }

    if (!todayTasks.length) {
      taskHtml += UI.empty('🌱', '今天还没有任务。先写下第一件，别让它空着。');
    } else {
      taskHtml += todayTasks.map(function (t) {
        var sub = Store.subjectById(t.subjectId);
        var tid = UI.esc(t.id);
        return '<div class="item' + (t.done ? ' done' : '') + '" data-item-id="' + tid + '">'
          + '<button type="button" class="check' + (t.done ? ' on' : '') + '" data-act="toggleTask" data-id="' + tid + '" aria-label="切换完成状态">✓</button>'
          + '<div class="item-body">'
          +   '<div class="item-title">' + UI.esc(t.title) + '</div>'
          +   '<div class="item-sub row" style="gap:6px">'
          +     UI.subjectTag(sub)
          +     (t.estMin ? '<span class="tiny faint">约 ' + (Number(t.estMin) || 0) + ' 分钟</span>' : '')
          +     (t.priority === 'high' ? '<span class="tag red">重点</span>' : '')
          +   '</div>'
          + '</div>'
          + '<div class="item-actions">'
          +   '<button type="button" class="icon-btn" data-act="editTask" data-id="' + tid + '" title="编辑">改</button>'
          +   '<button type="button" class="icon-btn" data-act="delTask" data-id="' + tid + '" title="删除">删</button>'
          + '</div>'
          + '</div>';
      }).join('');
    }

    taskHtml += '<div class="mt12 row small faint"><span>完成率</span>'
      + '<div style="flex:1">' + UI.bar(todayTasks.length ? doneTasks.length / todayTasks.length : 0, '', 'thin') + '</div>'
      + '<span>' + (todayTasks.length ? Math.round(doneTasks.length / todayTasks.length * 100) : 0) + '%</span></div>';
    taskHtml += '</div>';

    /* --- 番茄钟（结构在 src/pomodoro.js，这里只给「考研」口径的参数） --- */
    var pomoHtml = Pom().cardHtml({
      scopes: ['exam'],
      headNote: '今日考研 ' + UI.fmtMinutes(minutes),
      hint: '这里只计考研番茄；课业（作业 / 项目 / 竞赛）在「🧩 课业」页单独开钟'
    });

    /* --- 时间投入（只看考研；课业在课业页单独看） --- */
    var days = UI.lastNDays(14);
    var daily = days.map(function (day) {
      return {
        label: UI.md(day).slice(3),
        value: Store.minutesOn(day, 'exam'),
        title: UI.cnDate(day)
      };
    });
    var totalMin = daily.reduce(function (a, b) { return a + b.value; }, 0);
    var avg = totalMin / 14;
    var hitDays = daily.filter(function (x) { return x.value >= goal; }).length;

    var totals = subjectTotals(days);
    var grand = Object.keys(totals).reduce(function (a, k) { return a + totals[k]; }, 0) || 1;

    var investHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>📊 时间投入</h3>'
      +     '<span class="tag gray">考研</span>'
      +     '<span class="spacer"></span><span class="tiny faint">近 14 天</span>'
      +   '</div>'
      +   '<div class="grid g3 mb12" style="gap:12px">'
      +     '<div class="stat"><div class="stat-val">' + UI.fmtMinutes(totalMin) + '</div><div class="stat-cap">总计</div></div>'
      +     '<div class="stat"><div class="stat-val">' + UI.fmtMinutes(avg) + '</div><div class="stat-cap">日均</div></div>'
      +     '<div class="stat"><div class="stat-val">' + hitDays + '<span class="small faint">/14</span></div><div class="stat-cap">达标天数</div></div>'
      +   '</div>'
      +   UI.bars(daily, { goal: goal, unit: true })
      +   '<div class="small faint mt8 center">绿色 = 达成每日目标（' + UI.fmtMinutes(goal) + '）· 课业时间不在内</div>'
      +   '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:14px">'
      +     '<div class="small faint mb8">各科占比</div>'
      +     d.subjects.map(function (sub) {
            var v = totals[sub.id] || 0;
            var p = v / grand;
            var col = UI.safeColor(sub.color, '#5b8dff');
            return '<div class="mt8"><div class="row small"><span style="color:' + col + '">'
              + UI.esc(sub.icon || '') + ' ' + UI.esc(sub.name) + '</span>'
              + '<span class="spacer"></span><span class="faint">' + UI.fmtMinutes(v)
              + ' · ' + Math.round(p * 100) + '%</span></div>'
              + '<div class="mt8">' + UI.bar(p, col, 'thin') + '</div></div>';
          }).join('')
      +   '</div>'
      + '</div>';

    /* --- 模考记录 --- */
    var exSub = uiState.examSubject || 'all';
    var exAll = D().exams.filter(function (e) {
      return exSub === 'all' || e.subjectId === exSub;
    });
    var exSorted = exAll.slice().sort(function (a, b) {
      var cmp = String(a.date || '').localeCompare(String(b.date || ''));
      return cmp !== 0 ? cmp : ((a.createdAt || 0) - (b.createdAt || 0));
    });
    var exLast = exSorted[exSorted.length - 1];
    var exBest = null;
    exAll.forEach(function (e) {
      var p = (Number(e.score) || 0) / Math.max(1, Number(e.fullScore) || 0);
      if (!exBest || p > exBest.p) exBest = { p: p, e: e };
    });
    var exAvg = exAll.length
      ? exAll.reduce(function (a, e) { return a + (Number(e.score) || 0) / Math.max(1, Number(e.fullScore) || 0); }, 0) / exAll.length
      : 0;

    var examHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>📝 模考记录</h3>'
      +     '<span class="tag gray">' + exAll.length + ' 次</span>'
      +     '<span class="spacer"></span>'
      +     '<button type="button" class="icon-btn" data-act="examGuide">怎么用</button>'
      +     '<button type="button" class="btn primary sm" data-act="addExam">＋ 记一次</button>'
      +   '</div>'
      +   '<div class="chips mb12">'
      +     '<button type="button" class="chip' + (exSub === 'all' ? ' active' : '') + '" data-act="exSub" data-v="all">全部（总分）</button>'
      +     D().subjects.map(function (s) {
            return '<button type="button" class="chip' + (exSub === s.id ? ' active' : '') + '" data-act="exSub" data-v="' + UI.esc(s.id) + '">'
              + UI.esc(s.name) + '</button>';
          }).join('')
      +   '</div>';

    if (!exAll.length) {
      examHtml += UI.empty('📝', '还没记录模考。做完整套卷子后记一笔 —— 几周后这条曲线会告诉你进步了多少。');
    } else {
      examHtml += UI.lineChart(examSeries(exSub), { color: 'var(--amber)', height: 178 });
      examHtml += '<div class="grid g3 mt12" style="gap:12px">'
        +   '<div class="stat"><div class="stat-val" style="color:'
        +     (exLast ? scoreColor((Number(exLast.score) || 0) / Math.max(1, Number(exLast.fullScore) || 0)) : 'var(--text)') + '">'
        +     (exLast ? Math.round(Number(exLast.score) || 0) : '—') + '</div><div class="stat-cap">最近单卷</div></div>'
        +   '<div class="stat"><div class="stat-val" style="color:var(--green)">'
        +     (exBest ? (exSub === 'all' ? UI.pct(exBest.p) + '%' : Math.round(Number(exBest.e.score) || 0)) : '—')
        +     '</div><div class="stat-cap">' + (exSub === 'all' ? '最高得分率' : '最高分') + '</div></div>'
        +   '<div class="stat"><div class="stat-val">' + UI.pct(exAvg) + '%</div><div class="stat-cap">平均得分率</div></div>'
        + '</div>';
      var exRev = exSorted.slice().reverse();
      var exShown = exRev.slice(0, uiState.examLimit);
      examHtml += '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:13px">'
        + exShown.map(function (e) {
            var sub = Store.subjectById(e.subjectId);
            var p = (Number(e.score) || 0) / Math.max(1, Number(e.fullScore) || 0);
            var eid = UI.esc(e.id);
            return '<div class="item" data-item-id="' + eid + '" style="margin-bottom:7px">'
              + '<div class="item-body">'
              +   '<div class="row" style="gap:8px">'
              +     '<span class="item-title">' + UI.esc(e.name) + '</span>'
              +     '<span class="spacer"></span>'
              +     '<span class="bold" style="color:' + scoreColor(p) + '">' + (Number(e.score) || 0) + '</span>'
              +     '<span class="tiny faint">/ ' + (Number(e.fullScore) || 0) + '</span>'
              +   '</div>'
              +   '<div class="item-sub row wrap" style="gap:6px">' + UI.subjectTag(sub)
              +     '<span class="tiny faint">' + UI.cnDate(e.date) + '</span>'
              +     (e.minutes ? '<span class="tiny faint">用时 ' + (Number(e.minutes) || 0) + ' 分钟</span>' : '')
              +   '</div>'
              +   (e.note ? '<div class="tiny faint mt8">' + UI.esc(e.note) + '</div>' : '')
              + '</div>'
              + '<div class="item-actions">'
              +   '<button type="button" class="icon-btn" data-act="editExam" data-id="' + eid + '">改</button>'
              +   '<button type="button" class="icon-btn" data-act="delExam" data-id="' + eid + '">删</button>'
              + '</div>'
              + '</div>';
          }).join('')
        + (exRev.length > uiState.examLimit
            ? '<div class="row center mt8" style="justify-content:center;gap:8px">'
              + '<button type="button" class="btn sm ghost" data-act="examMore">展开更多（剩余 ' + (exRev.length - uiState.examLimit) + ' 次）</button>'
              + '<button type="button" class="btn sm ghost" data-act="examAll">全部显示</button></div>'
            : '')
        + '</div>';
    }
    examHtml += '</div>';

    /* --- 组装 --- */
    var todayPomoExam = d.pomodoros.filter(function (p) {
      return p.date === today && p.kind !== 'work';
    }).length;

    var html = ''
      + '<div class="grid g-1-2">'
      +   '<div>' + countdownHtml + '</div>'
      +   '<div class="grid" style="gap:16px;grid-template-columns:1fr">' + taskHtml + '</div>'
      + '</div>'
      + '<div class="grid g2">' + pomoHtml + investHtml + '</div>'
      + '<div class="grid g2">' + examHtml
      +   '<div class="grid" style="gap:16px;grid-template-columns:1fr">'
      +     '<div class="card"><div class="card-head"><h3>📈 今日概览</h3>'
      +       '<span class="tag gray">考研</span></div>'
      +       '<div class="grid g2" style="gap:14px">'
      +         '<div class="stat"><div class="stat-val" style="color:var(--accent)">'
      +           UI.fmtMinutes(minutes) + '</div><div class="stat-cap">考研专注 / 目标 ' + UI.fmtMinutes(goal) + '</div></div>'
      +         '<div class="stat"><div class="stat-val" style="color:var(--green)">'
      +           doneTasks.length + '<span class="small faint">/' + todayTasks.length + '</span></div>'
      +           '<div class="stat-cap">任务完成</div></div>'
      +         '<div class="stat"><div class="stat-val" style="color:var(--purple)">'
      +           todayPomoExam
      +           '</div><div class="stat-cap">考研番茄数</div></div>'
      +       '</div>'
      +       '<div class="mt16">' + UI.bar(minutes / Math.max(1, goal), '', 'thick') + '</div>'
      +       '<div class="small faint mt8">' + (minutes >= goal
                ? '考研目标达成 ✅ 保持这个节奏'
                : '还差 ' + UI.fmtMinutes(goal - minutes) + '，再加把劲') + '</div>'
      +     '</div>'
      +   '</div>'
      + '</div>';

    var examSubTxt = left >= 0
      ? ('距离 ' + UI.fullDate(s.examDate) + ' 还有 ' + left + ' 天')
      : ('初试已过 ' + Math.abs(left) + ' 天');
    var examBadge = left >= 0 ? ('D-' + left) : ('D+' + Math.abs(left));

    return {
      html: html,
      sub: examSubTxt + ' · 今日已完成 ' + doneTasks.length + ' 项任务',
      topbar: '<span class="tag amber">' + examBadge + '</span>'
        + '<button type="button" class="btn sm" data-act="logTime">＋ 补录时长</button>'
        + '<button type="button" class="btn sm" data-act="addExam">＋ 模考</button>'
        + '<button type="button" class="btn primary sm" data-act="addTask">＋ 添加任务</button>'
    };
  }

  /* ---------------- 挂载事件 ---------------- */
  function mount(root) {
    Pom().init();

    function onAct(e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      var id = btn.getAttribute('data-id');

      /* 番茄钟的按钮归全局模块管（备考页与课业页共用同一个计时器） */
      if (Pom().handleAct(act)) return;

      switch (act) {
        case 'addTask': taskModal(); break;
        case 'editTask': {
          var tk = D().tasks.filter(function (x) { return x.id === id; })[0];
          if (tk) taskModal(null, tk);
          break;
        }
        case 'toggleTask': toggleTask(id); App.refresh(); break;
        case 'delTask':
          UI.confirm('删除这条任务？', function () { removeTask(id); App.refresh(); });
          break;
        case 'toggleMs': {
          var m = D().milestones.filter(function (x) { return x.id === id; })[0];
          if (m) { m.done = !m.done; m.updatedAt = Date.now(); Store.save(); App.refresh(); }
          break;
        }
        case 'editMs': {
          var msEdit = D().milestones.filter(function (x) { return x.id === id; })[0];
          if (msEdit) milestoneModal(msEdit);
          break;
        }
        case 'delMs':
          UI.confirm('删除这个里程碑？', function () {
            var msDel = D().milestones.filter(function (x) { return x.id === id; })[0];
            Store.toTrash('milestone', msDel);
            D().milestones = D().milestones.filter(function (x) { return x.id !== id; });
            Store.save(); App.refresh(); UI.toast('已移入回收站');
          }, { title: '删除里程碑', submitText: '删除' });
          break;
        case 'setExam': settingsModal('exam'); break;
        case 'addMs': milestoneModal(); break;
        case 'setTarget': settingsModal('target'); break;
        case 'setPhase': settingsModal('phase'); break;
        case 'allTasks': allTasksModal(); break;
        case 'addExam': examRecordModal(prefillSubjectFromState()); break;
        case 'editExam': {
          var exEdit = D().exams.filter(function (x) { return x.id === id; })[0];
          if (exEdit) examRecordModal('', exEdit);
          break;
        }
        case 'examMore': uiState.examLimit += 10; App.refresh(); break;
        case 'examAll': uiState.examLimit = 9999; App.refresh(); break;
        case 'delExam':
          UI.confirm('删除这条模考记录？', function () {
            Store.toTrash('exam', D().exams.filter(function (x) { return x.id === id; })[0]);
            D().exams = D().exams.filter(function (x) { return x.id !== id; });
            Store.save(); App.refresh(); UI.toast('已移入回收站');
          }, { title: '删除模考', submitText: '删除' });
          break;
        case 'exSub':
          uiState.examSubject = btn.getAttribute('data-v');
          uiState.examLimit = 5;
          App.refresh();
          break;
        case 'logTime': logTimeModal(); break;
        case 'examGuide': examGuideModal(); break;
        case 'reuseTask':
          /* 索引必须跟渲染 chip 时用的是同一个列表（并保留原类型，避免杂事被改成考研任务） */
          var rec = Store.recentTaskTitles(5, 'exam')[Number(btn.getAttribute('data-i'))];
          if (rec) {
            addTask({
              title: rec.title, subjectId: rec.subjectId, estMin: rec.estMin,
              date: Store.dateStr(), type: rec.type || 'exam'
            });
            UI.toast('已加到今天', 'ok');
            App.refresh();
          }
          break;
      }
    }

    root.onclick = onAct;
    var tb = document.getElementById('topbarRight');
    if (tb) tb.onclick = onAct;

    /* 快速添加（默认算给当前选中的考研科目） */
    var qi = document.getElementById('quickTaskInput');
    if (qi) {
      qi.onkeydown = function (e) {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter' && qi.value.trim()) {
          addTask({
            title: qi.value.trim(), date: Store.dateStr(),
            subjectId: Pom().isExam() ? Pom().state.subjectId : '', type: 'exam'
          });
          qi.value = '';
          UI.toast('已加入今日任务', 'ok');
          App.refresh();
        }
      };
    }

    Pom().bindSelect();
    Pom().bindKeyboard();
  }

  /* ---------------- 设置与列表弹窗 ---------------- */
  function settingsModal(which) {
    var s = D().settings;
    if (which === 'exam') {
      UI.modal({
        title: '修改初试日期',
        fields: [
          { name: 'examName', label: '名称', type: 'text', value: s.examName, full: true },
          { name: 'examDate', label: '初试日期', type: 'date', value: s.examDate, required: true, full: true },
          { name: 'dailyGoalMin', label: '每日专注目标（分钟）', type: 'number', value: s.dailyGoalMin, min: 30, max: 960, step: 15, full: true }
        ],
        onSubmit: function (v) {
          if (v.examName) s.examName = v.examName;
          if (v.examDate) s.examDate = v.examDate;
          s.dailyGoalMin = Math.max(30, Math.min(960, Number(v.dailyGoalMin) || 240));
          Store.save(); App.refresh(); UI.toast('已更新', 'ok');
        }
      });
      return;
    }
    if (which === 'target') {
      UI.modal({
        title: '目标院校 / 专业',
        sub: '哪怕还没定，也先写一个候选，让复习有个锚',
        fields: [{ name: 'target', label: '目标', type: 'text', value: s.target || '', full: true,
          placeholder: '例：东南大学 · 控制科学与工程（学硕）' }],
        onSubmit: function (v) { s.target = v.target; Store.save(); App.refresh(); }
      });
      return;
    }
    if (which === 'phase') {
      UI.modal({
        title: '当前阶段',
        fields: [{ name: 'phase', label: '阶段名', type: 'text', value: s.phase || '基础期', full: true,
          hint: '例：基础期 / 强化期 / 真题期 / 冲刺期' }],
        onSubmit: function (v) { s.phase = v.phase; Store.save(); App.refresh(); }
      });
    }
  }

  function allTasksModal() {
    var d = D();
    var today = Store.dateStr();
    /* 课业任务（type='work'）归课业页的「全部任务」，别在两处重复出现 */
    var mine = d.tasks.filter(function (t) { return t.type !== 'work'; });
    var groups = {};
    mine.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (t) {
      if (!groups[t.date]) groups[t.date] = [];
      groups[t.date].push(t);
    });
    var body = '';
    var dates = Object.keys(groups);
    if (!dates.length) body = UI.empty('📋', '还没有任何任务');
    var shown = dates.slice(-14);
    shown.forEach(function (dt) {
      body += '<div class="small faint mt12 mb8">' + UI.cnDate(dt) + ' · ' + UI.weekday(dt)
        + (dt === today ? '（今天）' : '') + '</div>';
      body += groups[dt].map(function (t) {
        return '<div class="item' + (t.done ? ' done' : '') + '">'
          + '<span class="check' + (t.done ? ' on' : '') + '" style="pointer-events:none">✓</span>'
          + '<div class="item-body"><div class="item-title">' + UI.esc(t.title) + '</div>'
          + '<div class="item-sub">' + (t.type === 'life' ? '生活杂事' : '备考任务') + '</div></div>'
          + '<button type="button" class="icon-btn" data-x-del="' + UI.esc(t.id) + '">删</button></div>';
      }).join('');
    });
    if (dates.length > shown.length) {
      body += '<div class="small faint mt12 center">还有 ' + (dates.length - shown.length)
        + ' 天更早的记录未显示（数据都在，没删）</div>';
    }

    UI.modal({
      title: '全部任务',
      sub: '共 ' + mine.length + ' 条'
        + (dates.length > shown.length ? '（下面显示最近 ' + shown.length + ' 天）' : ''),
      wide: true,
      body: body,
      submitText: '关闭',
      cancelText: null,
      onSubmit: function () {}
    });

    UI.onModalClick(function (e) {
      var b = e.target.closest('[data-x-del]');
      if (!b) return;
      var did = b.getAttribute('data-x-del');
      UI.confirm('删除这条任务？', function () {
        removeTask(did);
        App.refresh();
        setTimeout(allTasksModal, 60);
      }, { title: '删除任务', submitText: '删除' });
    });
  }

  function milestoneModal(editMs) {
    var isEdit = !!editMs;
    UI.modal({
      title: isEdit ? '编辑里程碑' : '添加里程碑',
      sub: isEdit ? '修改里程碑名称或目标日期' : '把「什么时候该到哪一步」写清楚，才不会一路靠感觉',
      fields: [
        { name: 'name', label: '名称', type: 'text', required: true, full: true,
          value: isEdit ? (editMs.name || '') : '',
          placeholder: '例：数学第一轮复习结束' },
        { name: 'date', label: '日期', type: 'date', value: isEdit ? (editMs.date || Store.dateStr()) : Store.dateStr() }
      ],
      submitText: isEdit ? '保存修改' : '确定',
      onSubmit: function (v) {
        if (isEdit) {
          editMs.name = v.name;
          editMs.date = v.date || editMs.date;
          editMs.updatedAt = Date.now();
        } else {
          D().milestones.push({ id: Store.uid('ms'), name: v.name, date: v.date, done: false, createdAt: Date.now() });
        }
        D().milestones.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
        Store.save(); App.refresh(); UI.toast(isEdit ? '里程碑已更新' : '已添加', 'ok');
      }
    });
  }

  global.Exam = {
    render: render,
    mount: mount,
    __addTask: taskModal,
    __editTask: taskModal,
    __editExam: examRecordModal,
    __editMs: milestoneModal,
    __examSeries: examSeries
  };
})(window);
