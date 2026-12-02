/* ============================================================
   work.js — 课业（课程作业 / 项目训练 / 竞赛）
   ------------------------------------------------------------
   他一天里真正给考研的只是一小部分，大头在学校课程、项目、竞赛上。
   这一页把那部分单独装起来：番茄钟、待办、统计自成一套，
   跟备考页彻底分开 —— 混在一起，「各科占比」「达标天数」就再也说明不了问题。

   数据：
     番茄  pomodoros 里 kind = 'work'（workId 指分类）
     任务  tasks 里 type = 'work'（workId 指分类）
     分类  Store.data.works（可在本页或「设置 → 数据管理 → 课业分类」里改）
     目标  settings.workGoalMin（课业每日目标，独立于考研的 dailyGoalMin）
   ============================================================ */
(function (global) {
  'use strict';

  function D() { return Store.data; }
  function Pom() { return global.Pomodoro; }

  /* 模块内 UI 状态（不持久化） */
  var uiState = { scope: 'all' };   /* all | <workId> */

  var ALL_TASKS_SHOWN = 30;         /* 「全部课业任务」最多列多少个日期组 */

  /* ---------------- 任务 ---------------- */
  function addTask(vals) {
    D().tasks.push({
      id: Store.uid('tk'),
      title: vals.title,
      workId: vals.workId || '',
      subjectId: '',
      date: vals.date || Store.dateStr(),
      type: 'work',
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
    var t = D().tasks.filter(function (x) { return x.id === id; })[0];
    Store.toTrash('task', t);
    D().tasks = D().tasks.filter(function (x) { return x.id !== id; });
    Store.save();
  }

  function workOptions() {
    return (D().works || []).map(function (w) {
      return { value: w.id, label: (w.icon ? w.icon + ' ' : '') + w.name };
    });
  }

  function taskModal(prefill, editTask) {
    if (prefill && prefill.id && !editTask) { editTask = prefill; prefill = null; }
    prefill = prefill || {};
    var isEdit = !!editTask;
    UI.modal({
      title: isEdit ? '编辑课业任务' : '添加课业任务',
      sub: isEdit ? '修改任务内容、分类或日期' : '课程作业 / 项目 / 竞赛都记在这儿，跟考研任务分开，互不打扰',
      fields: [
        { name: 'title', label: '任务内容', type: 'text', required: true, full: true,
          value: isEdit ? (editTask.title || '') : '',
          placeholder: '例：数字电路实验报告 明天交' },
        { name: 'workId', label: '分类', type: 'select', options: workOptions(),
          value: isEdit ? (editTask.workId || '') : (prefill.workId || (uiState.scope !== 'all' ? uiState.scope : '')) },
        { name: 'date', label: '日期', type: 'date', value: isEdit ? (editTask.date || Store.dateStr()) : (prefill.date || Store.dateStr()) },
        { name: 'priority', label: '优先级', type: 'select', value: isEdit ? (editTask.priority || 'normal') : 'normal', options: [
          { value: 'normal', label: '普通' }, { value: 'high', label: '急' }
        ] },
        { name: 'estMin', label: '预估时长（分钟）', type: 'number', value: isEdit ? (editTask.estMin || 0) : 60, min: 0, step: 5 }
      ],
      submitText: isEdit ? '保存修改' : '确定',
      onSubmit: function (v) {
        if (isEdit) {
          editTask.title = v.title;
          editTask.workId = v.workId || '';
          editTask.date = v.date || editTask.date;
          editTask.priority = v.priority || 'normal';
          editTask.estMin = Number(v.estMin) || 0;
          editTask.updatedAt = Date.now();
          Store.save();
          UI.toast('课业任务已更新', 'ok');
        } else {
          addTask(v);
          UI.toast('课业任务已添加', 'ok');
        }
        App.refresh();
      }
    });
  }

  /* ---------------- 补录（只列课业分类） ---------------- */
  function logTimeModal() {
    UI.modal({
      title: '补录课业时长',
      sub: '没开番茄钟的时间也算数 —— 上课、写作业、调板子都算',
      fields: [
        { name: 'date', label: '日期', type: 'date', value: Store.dateStr() },
        { name: 'workId', label: '分类', type: 'select', options: workOptions() },
        { name: 'minutes', label: '时长（分钟）', type: 'number', required: true, value: 60, min: 1, step: 5 },
        { name: 'note', label: '备注', type: 'text', full: true, placeholder: '可选，例：数字电路实验' }
      ],
      onSubmit: function (v) {
        var mins = Math.round(Number(v.minutes) || 0);
        if (mins <= 0) { UI.toast('时长必须大于 0 分钟', 'err'); return false; }
        D().pomodoros.push({
          id: Store.uid('pm'), date: v.date || Store.dateStr(),
          minutes: mins,
          kind: 'work',
          subjectId: '',
          workId: v.workId || '',
          manual: true, note: v.note || '', at: Date.now()
        });
        Store.save(); App.refresh(); UI.toast('已补录', 'ok');
      }
    });
  }

  /* ---------------- 课业每日目标 ---------------- */
  function goalModal() {
    var s = D().settings;
    UI.modal({
      title: '课业每日目标',
      sub: '课业页的「达标天数」按这个算。跟考研的每日目标各管各的，互不影响。',
      fields: [
        { name: 'workGoalMin', label: '每天课业专注（分钟）', type: 'number', full: true,
          value: s.workGoalMin || 60, min: 10, max: 960, step: 15 }
      ],
      onSubmit: function (v) {
        s.workGoalMin = Math.max(10, Math.min(960, Number(v.workGoalMin) || 60));
        Store.save(); App.refresh(); UI.toast('已更新', 'ok');
      }
    });
  }

  /* ---------------- 全部课业任务（看历史） ---------------- */
  function allTasksModal() {
    var list = Store.allWorkTasks();
    var groups = [];
    list.forEach(function (t) {
      var g = groups[groups.length - 1];
      if (!g || g.date !== t.date) { g = { date: t.date, items: [] }; groups.push(g); }
      g.items.push(t);
    });

    var today = Store.dateStr();
    var shown = groups.slice(0, ALL_TASKS_SHOWN);
    var body = '';
    if (!list.length) {
      body = UI.empty('🧩', '还没有课业任务');
    } else {
      body = '<div class="row small faint mb12" style="gap:10px">'
        + '<span>共 <b>' + list.length + '</b> 条</span>'
        + '<span>未完成 <b>' + list.filter(function (t) { return !t.done; }).length + '</b> 条</span>'
        + '<span class="spacer"></span>'
        + '<span>' + groups.length + ' 天有记录</span>'
        + '</div>';
      shown.forEach(function (g) {
        body += '<div class="small faint mt12 mb8">' + UI.cnDate(g.date) + ' · ' + UI.weekday(g.date)
          + (g.date === today ? '（今天）' : '') + '</div>';
        body += g.items.map(function (t) {
          var w = Store.workById(t.workId);
          var tid = UI.esc(t.id);
          return '<div class="item' + (t.done ? ' done' : '') + '">'
            + '<button type="button" class="check' + (t.done ? ' on' : '') + '" data-x-toggle="' + tid + '" aria-label="切换完成状态">✓</button>'
            + '<div class="item-body"><div class="item-title">' + UI.esc(t.title) + '</div>'
            + '<div class="item-sub row wrap" style="gap:6px">'
            +   '<span class="tag teal">' + UI.esc((w && w.icon ? w.icon + ' ' : '🧩 ') + (w ? w.name : '未分类')) + '</span>'
            +   (t.estMin ? '<span class="tiny faint">约 ' + (Number(t.estMin) || 0) + ' 分钟</span>' : '')
            +   (t.priority === 'high' ? '<span class="tag red">急</span>' : '')
            + '</div></div>'
            + '<button type="button" class="icon-btn" data-x-del="' + tid + '">删</button></div>';
        }).join('');
      });
      if (groups.length > ALL_TASKS_SHOWN) {
        body += '<div class="small faint mt12 center">还有 ' + (groups.length - ALL_TASKS_SHOWN)
          + ' 天更早的记录未显示（数据都在，没删）</div>';
      }
    }

    UI.modal({
      title: '全部课业任务',
      sub: '按日期从新到旧排列',
      wide: true,
      body: body,
      submitText: '关闭',
      cancelText: null,
      onSubmit: function () {}
    });

    UI.onModalClick(function (e) {
      var tg = e.target.closest('[data-x-toggle]');
      if (tg) {
        toggleTask(tg.getAttribute('data-x-toggle'));
        App.refresh();
        UI.closeModal(); setTimeout(allTasksModal, 60);
        return;
      }
      var del = e.target.closest('[data-x-del]');
      if (del) {
        var did = del.getAttribute('data-x-del');
        UI.confirm('删除这条课业任务？', function () {
          removeTask(did);
          App.refresh();
          setTimeout(allTasksModal, 60);
        }, { title: '删除任务', submitText: '删除' });
      }
    });
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    var d = D();
    var s = d.settings;
    var today = Store.dateStr();

    /* 空闲的计时器归位到课业口径；正在跑的不动 */
    Pom().syncRemain();
    Pom().focusScope('work');

    var goal = s.workGoalMin || 60;
    var todayWork = Store.minutesOn(today, 'work');
    var weekDays = UI.lastNDays(7);
    var weekWork = weekDays.reduce(function (a, x) { return a + Store.minutesOn(x, 'work'); }, 0);

    /* 任务：若当前选中的分类已被删掉，自动回退到「全部」避免界面锁死为空 */
    if (uiState.scope !== 'all' && !Store.workById(uiState.scope)) {
      uiState.scope = 'all';
    }
    var tasks = Store.workTasksOn(today);
    var done = tasks.filter(function (t) { return t.done; });
    var scope = uiState.scope;
    var visible = scope === 'all' ? tasks : tasks.filter(function (t) { return t.workId === scope; });
    var pendingLeft = tasks.length - done.length;

    /* 近 14 天 */
    var days = UI.lastNDays(14);
    var daily = days.map(function (day) {
      return {
        label: UI.md(day).slice(3),
        value: Store.minutesOn(day, 'work'),
        title: UI.cnDate(day)
      };
    });
    var totalMin = daily.reduce(function (a, b) { return a + b.value; }, 0);
    var avg = totalMin / 14;
    var hitDays = daily.filter(function (x) { return x.value >= goal; }).length;
    var activeDays = daily.filter(function (x) { return x.value > 0; }).length;

    var totals = Store.workTotals(days);
    var taskStats = Store.workTaskStats(days);
    var grand = Object.keys(totals).reduce(function (a, k) { return a + totals[k]; }, 0) || 1;

    /* --- 概览卡 --- */
    var overviewHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>⏱ 今日课业</h3>'
      +     '<span class="tag teal">目标 ' + UI.fmtMinutes(goal) + '</span>'
      +     '<span class="spacer"></span>'
      +     '<button class="icon-btn" data-act="workGoal">改目标</button>'
      +   '</div>'
      +   '<div class="row" style="align-items:center;gap:20px">'
      +     UI.ring(todayWork / Math.max(1, goal), {
              size: 132, stroke: 10, color: 'var(--teal)',
              label: UI.fmtMinutes(todayWork), caption: '课业专注'
            })
      +     '<div style="flex:1;min-width:0">'
      +       '<div class="bold" style="font-size:15px">本周 '
      +         UI.fmtMinutes(weekWork) + '</div>'
      +       '<div class="small muted mt8">近 14 天 共 ' + UI.fmtMinutes(totalMin)
      +         ' · 日均 ' + UI.fmtMinutes(avg) + '</div>'
      +       '<div class="small faint mt8">达标 ' + hitDays + '/14 天 · 有记录 ' + activeDays + ' 天</div>'
      +       '<div class="small faint mt8">今日待办 ' + done.length + '/' + tasks.length
      +         (!tasks.length ? '（暂无待办）' : (pendingLeft ? '（还剩 ' + pendingLeft + ' 项）' : '（都做完了）')) + '</div>'
      +     '</div>'
      +   '</div>'
      +   '<div class="mt16">' + UI.bar(todayWork / Math.max(1, goal), 'var(--teal)', 'thick') + '</div>'
      +   '<div class="small faint mt8">' + (todayWork >= goal
              ? '课业目标达成 ✅'
              : '还差 ' + UI.fmtMinutes(goal - todayWork) + ' 到今天的课业目标') + '</div>'
      +   '<div class="tiny faint mt8">这里的每一分钟都单独记账，不会进考研的科目占比与达标天数</div>'
      + '</div>';

    /* --- 课业待办卡 --- */
    var chips = '<button type="button" class="chip' + (scope === 'all' ? ' active' : '') + '" data-act="workScope" data-v="all">'
      + '全部（' + tasks.length + '）</button>';
    chips += (d.works || []).map(function (w) {
      var n = tasks.filter(function (t) { return t.workId === w.id; }).length;
      if (!n && scope !== w.id) return '';
      return '<button type="button" class="chip' + (scope === w.id ? ' active' : '') + '" data-act="workScope" data-v="' + UI.esc(w.id) + '">'
        + UI.esc((w.icon || '') + ' ' + w.name) + '（' + n + '）</button>';
    }).join('');

    var taskHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>🧩 课业待办</h3>'
      +     '<span class="tag' + (tasks.length && !pendingLeft ? ' green' : '') + '">'
      +       done.length + '/' + tasks.length + '</span>'
      +     '<span class="spacer"></span>'
      +     '<button type="button" class="icon-btn" data-act="workAllTasks">全部任务</button>'
      +     '<button type="button" class="btn primary sm" data-act="workAddTask">＋ 添加</button>'
      +   '</div>'
      +   '<div class="row mb12" style="gap:8px">'
      +     '<input class="input" id="quickWorkTask" aria-label="快速添加课业任务" placeholder="快速添加：写一句话，回车即可（默认今天）" />'
      +     '<button type="button" class="icon-btn voice-btn" data-voice-for="quickWorkTask" data-voice-mode="replace" title="语音输入课业任务" aria-label="语音输入课业任务">🎤</button>'
      +   '</div>'
      +   '<div class="chips mb12">' + chips + '</div>';

    if (!visible.length) {
      taskHtml += UI.empty('🧩', tasks.length
        ? '这个分类今天没有任务，换个分类看看'
        : '今天还没有课业任务。作业、项目、竞赛都记这儿。');
    } else {
      taskHtml += visible.map(function (t) {
        var w = Store.workById(t.workId);
        var tid = UI.esc(t.id);
        return '<div class="item' + (t.done ? ' done' : '') + '" data-item-id="' + tid + '">'
          + '<button type="button" class="check' + (t.done ? ' on' : '') + '" data-act="workToggleTask" data-id="' + tid + '" aria-label="切换完成状态">✓</button>'
          + '<div class="item-body">'
          +   '<div class="item-title">' + UI.esc(t.title) + '</div>'
          +   '<div class="item-sub row wrap" style="gap:6px">'
          +     '<span class="tag teal">' + UI.esc((w && w.icon ? w.icon + ' ' : '🧩 ') + (w ? w.name : '未分类')) + '</span>'
          +     (t.estMin ? '<span class="tiny faint">约 ' + (Number(t.estMin) || 0) + ' 分钟</span>' : '')
          +     (t.priority === 'high' ? '<span class="tag red">急</span>' : '')
          +   '</div>'
          + '</div>'
          + '<div class="item-actions">'
          +   '<button type="button" class="icon-btn" data-act="workEditTask" data-id="' + tid + '" title="编辑">改</button>'
          +   '<button type="button" class="icon-btn" data-act="workDelTask" data-id="' + tid + '" title="删除">删</button>'
          + '</div>'
          + '</div>';
      }).join('');
    }

    taskHtml += '<div class="mt12 row small faint"><span>完成率</span>'
      + '<div style="flex:1">' + UI.bar(tasks.length ? done.length / tasks.length : 0, '', 'thin') + '</div>'
      + '<span>' + (tasks.length ? Math.round(done.length / tasks.length * 100) : 0) + '%</span></div>';
    taskHtml += '</div>';

    /* --- 番茄钟卡（结构在 src/pomodoro.js，这里只给「课业」口径的参数） --- */
    var weekChips = '';
    var weekTotals = Store.workTotals(weekDays);
    (d.works || []).forEach(function (w) {
      var v = weekTotals[w.id] || 0;
      weekChips += '<span class="tag ' + (v ? 'teal' : 'gray') + '">' + UI.esc(w.icon || '') + ' '
        + UI.esc(w.name) + ' ' + UI.fmtMinutes(v) + '</span> ';
    });

    var pomoHtml = Pom().cardHtml({
      scopes: ['work'],
      headNote: '今日课业 ' + UI.fmtMinutes(todayWork),
      hint: '这里只计课业番茄；考研（各科目）在「🎯 备考」页开钟，两边各算各的',
      footer: '<div class="row wrap mt12" style="gap:6px">'
        + '<span class="tiny faint" style="flex:none">本周课业</span>' + weekChips + '</div>'
    });

    /* --- 课业投入卡 --- */
    var investHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>📊 课业投入</h3>'
      +     '<span class="tag gray">近 14 天</span>'
      +     '<span class="spacer"></span>'
      +     '<button class="icon-btn" data-act="workCategories">管理分类</button>'
      +   '</div>'
      +   '<div class="grid g3 mb12" style="gap:12px">'
      +     '<div class="stat"><div class="stat-val">' + UI.fmtMinutes(totalMin) + '</div><div class="stat-cap">总计</div></div>'
      +     '<div class="stat"><div class="stat-val">' + UI.fmtMinutes(avg) + '</div><div class="stat-cap">日均</div></div>'
      +     '<div class="stat"><div class="stat-val">' + hitDays + '<span class="small faint">/14</span></div>'
      +       '<div class="stat-cap">达标天数</div></div>'
      +   '</div>'
      +   UI.bars(daily, { goal: goal, unit: true })
      +   '<div class="small faint mt8 center">绿色 = 达成课业每日目标（' + UI.fmtMinutes(goal) + '）· 考研时间不在内</div>'
      +   '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:14px">'
      +     '<div class="small faint mb8">各分类占比（近 14 天）</div>'
      +     (function () {
            var knownIds = {};
            var rowsHtml = (d.works || []).map(function (w) {
              knownIds[w.id] = true;
              var v = totals[w.id] || 0;
              var p = v / grand;
              var tk = taskStats[w.id] || { total: 0, done: 0 };
              var col = UI.safeColor(w.color, 'var(--accent)');
              return '<div class="mt8"><div class="row small wrap" style="gap:6px">'
                + '<span style="color:' + col + '">'
                + UI.esc((w.icon || '') + ' ' + w.name) + '</span>'
                + '<span class="spacer"></span>'
                + '<span class="faint">' + UI.fmtMinutes(v) + ' · ' + Math.round(p * 100) + '%</span>'
                + (tk.total ? '<span class="tiny faint">任务 ' + tk.done + '/' + tk.total + '</span>' : '')
                + '</div>'
                + '<div class="mt8">' + UI.bar(p, col, 'thin') + '</div></div>';
            }).join('');
            /* 归拢未分类或已删除分类的历史时长，使占比和完整自洽 */
            var otherMin = 0;
            Object.keys(totals).forEach(function (k) { if (!knownIds[k]) otherMin += totals[k]; });
            if (otherMin > 0) {
              var op = otherMin / grand;
              rowsHtml += '<div class="mt8"><div class="row small wrap" style="gap:6px">'
                + '<span class="faint">🧩 其他 / 已删分类</span><span class="spacer"></span>'
                + '<span class="faint">' + UI.fmtMinutes(otherMin) + ' · ' + Math.round(op * 100) + '%</span>'
                + '</div><div class="mt8">' + UI.bar(op, 'var(--text-faint)', 'thin') + '</div></div>';
            }
            return rowsHtml;
          })()
      +   '</div>'
      + '</div>';

    var html = ''
      + '<div class="grid g-1-2">'
      +   '<div>' + overviewHtml + '</div>'
      +   '<div class="grid" style="gap:16px;grid-template-columns:1fr">' + taskHtml + '</div>'
      + '</div>'
      + '<div class="grid g2">' + pomoHtml + investHtml + '</div>';

    return {
      html: html,
      sub: '今日课业 ' + UI.fmtMinutes(todayWork) + ' · 本周 ' + UI.fmtMinutes(weekWork)
        + ' · 待办 ' + pendingLeft + ' 项 · 共 ' + (d.works || []).length + ' 个分类',
      topbar: '<span class="tag teal">🧩 课业</span>'
        + '<button class="btn sm" data-act="workLogTime">＋ 补录时长</button>'
        + '<button class="btn primary sm" data-act="workAddTask">＋ 添加任务</button>'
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
        case 'workAddTask': taskModal(); break;
        case 'workAllTasks': allTasksModal(); break;
        case 'workLogTime': logTimeModal(); break;
        case 'workGoal': goalModal(); break;
        case 'workCategories':
          if (global.Settings && global.Settings.__works) global.Settings.__works();
          else UI.toast('设置模块未加载', 'err');
          break;
        case 'workScope':
          uiState.scope = btn.getAttribute('data-v') || 'all';
          App.refresh();
          break;
        case 'workToggleTask': toggleTask(id); App.refresh(); break;
        case 'workEditTask': {
          var wt = D().tasks.filter(function (x) { return x.id === id; })[0];
          if (wt) taskModal(null, wt);
          break;
        }
        case 'workDelTask':
          UI.confirm('删除这条课业任务？', function () { removeTask(id); App.refresh(); });
          break;
      }
    }

    root.onclick = onAct;
    var tb = document.getElementById('topbarRight');
    if (tb) tb.onclick = onAct;

    /* 快速添加：默认落到当前选中的分类 */
    var qi = document.getElementById('quickWorkTask');
    if (qi) {
      qi.onkeydown = function (e) {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter' && qi.value.trim()) {
          addTask({
            title: qi.value.trim(),
            date: Store.dateStr(),
            workId: uiState.scope !== 'all' ? uiState.scope : Pom().state.workId
          });
          qi.value = '';
          UI.toast('已加入今日课业', 'ok');
          App.refresh();
        }
      };
    }

    Pom().bindSelect();
    Pom().bindKeyboard();
  }

  global.Work = {
    render: render,
    mount: mount,
    __addTask: taskModal,
    __editTask: taskModal,
    __allTasks: allTasksModal,
    __logTime: logTimeModal,
    __goal: goalModal,
    __scope: function (v) { uiState.scope = v || 'all'; }
  };
})(window);
