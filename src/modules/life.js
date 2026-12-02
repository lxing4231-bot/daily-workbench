/* ============================================================
   life.js — 生活
   记账 · 健康（睡眠/运动/体重/饮水）· 心情 · 重要的日子
   ============================================================ */
(function (global) {
  'use strict';

  function D() { return Store.data; }

  var uiState = { finType: 'expense', finDraftAmt: '', finDraftNote: '', finScope: 'month', finLimit: 10 };

  function thisMonth() { return Store.dateStr().slice(0, 7); }

  function prevMonth(ym) {
    var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) - 1;
    if (m <= 0) { y -= 1; m = 12; }
    return y + '-' + (m < 10 ? '0' + m : '' + m);
  }

  /* ---------------- 财务 ---------------- */
  function addFinance(vals) {
    var amount = Number(vals.amount);
    if (!isFinite(amount) || amount <= 0) { UI.toast('请填一个大于 0 的金额', 'err'); return false; }
    D().finance.records.push({
      id: Store.uid('fn'),
      date: vals.date || Store.dateStr(),
      type: vals.type || 'expense',
      amount: Math.round(amount * 100) / 100,
      category: vals.category || '其他',
      note: vals.note || '',
      createdAt: Date.now()
    });
    Store.save();
    return true;
  }

  function financeModal(editRec) {
    var isEdit = !!(editRec && editRec.id);
    var cats = D().finance.categories.map(function (c) { return { value: c, label: c }; });
    UI.modal({
      title: isEdit ? '编辑记账' : '记一笔',
      sub: isEdit ? '修改金额、分类或备注后自动重算统计' : '钱花在哪，比花了多少更重要',
      fields: [
        { name: 'type', label: '类型', type: 'select', value: (editRec && editRec.type) || 'expense', options: [
          { value: 'expense', label: '支出' }, { value: 'income', label: '收入' }
        ] },
        { name: 'amount', label: '金额（元）', type: 'number', required: true, value: editRec ? editRec.amount : '', min: 0.01, step: 0.01 },
        { name: 'category', label: '分类', type: 'select', value: (editRec && editRec.category) || cats[0].value, options: cats },
        { name: 'date', label: '日期', type: 'date', value: (editRec && editRec.date) || Store.dateStr() },
        { name: 'note', label: '备注', type: 'text', full: true, value: (editRec && editRec.note) || '', placeholder: '例：和室友吃火锅' }
      ],
      submitText: isEdit ? '保存修改' : '保存',
      onSubmit: function (v) {
        var amount = Number(v.amount);
        if (!isFinite(amount) || amount <= 0) { UI.toast('请填一个大于 0 的金额', 'err'); return false; }
        if (isEdit) {
          editRec.type = v.type || 'expense';
          editRec.amount = Math.round(amount * 100) / 100;
          editRec.category = v.category || '其他';
          editRec.date = v.date || editRec.date;
          editRec.note = v.note || '';
          editRec.updatedAt = Date.now();
          Store.save(); UI.toast('记账已更新', 'ok'); App.refresh();
          return;
        }
        if (addFinance(v)) { UI.toast('已记下', 'ok'); App.refresh(); }
        else return false;
      }
    });
  }

  /* ---------------- 健康 ---------------- */
  function ensureHealth(date) {
    var log = Store.healthOn(date);
    if (!log) {
      log = { date: date, sleepAt: '', wakeAt: '', exerciseType: '', exerciseMin: 0, weight: 0, water: 0 };
      D().health.logs.push(log);
    }
    return log;
  }

  function healthModal() {
    var today = Store.dateStr();
    var log = Store.healthOn(today) || {};
    UI.modal({
      title: '今日健康',
      sub: '睡眠、运动、体重，随便填几项都行',
      fields: [
        { name: 'sleepAt', label: '入睡时间', type: 'time', value: log.sleepAt || '', hint: '例：23:30' },
        { name: 'wakeAt', label: '起床时间', type: 'time', value: log.wakeAt || '' },
        { name: 'exerciseType', label: '运动项目', type: 'text', value: log.exerciseType || '', placeholder: '跑步 / 健身 / 篮球' },
        { name: 'exerciseMin', label: '运动时长（分钟）', type: 'number', value: log.exerciseMin || 0, min: 0, step: 5 },
        { name: 'weight', label: '体重（kg）', type: 'number', value: log.weight || '', min: 0, step: 0.1, allowEmpty: true, full: true, hint: '留空可清除体重记录' }
      ],
      onSubmit: function (v) {
        var l = ensureHealth(today);
        l.sleepAt = v.sleepAt || '';
        l.wakeAt = v.wakeAt || '';
        l.exerciseType = v.exerciseType || '';
        l.exerciseMin = Math.max(0, Number(v.exerciseMin) || 0);
        if (v.weight === '' || v.weight === 0) {
          l.weight = 0;
        } else {
          var w = parseFloat(v.weight);
          if (isFinite(w) && w > 0) l.weight = Math.round(w * 10) / 10;   // 避免浮点长尾
        }
        Store.save(); App.refresh(); UI.toast('已更新', 'ok');
      }
    });
  }

  function bumpWater(date, delta) {
    var existing = Store.healthOn(date);
    if (delta < 0 && (!existing || !(existing.water > 0))) return;
    var l = ensureHealth(date);
    l.water = Math.max(0, (l.water || 0) + delta);
    Store.save();
    App.refresh();
  }

  function setMood(score) {
    var today = Store.dateStr();
    var m = Store.moodOn(today);
    if (m) {
      if (m.score === score) {
        D().moods = D().moods.filter(function (x) { return x.date !== today; });
      } else {
        m.score = score;
        m.at = Date.now();
      }
    } else {
      D().moods.push({ date: today, score: score, note: '', at: Date.now() });
    }
    Store.save();
    App.refresh();
  }

  /* ---------------- 重要的日子 ---------------- */
  function importantModal(editItem) {
    var isEdit = !!(editItem && editItem.id);
    UI.modal({
      title: isEdit ? '编辑重要的日子' : '添加重要的日子',
      sub: '生日、纪念日、约定的日期 —— 别等到忘了才想起',
      fields: [
        { name: 'name', label: '名称', type: 'text', required: true, full: true, value: (editItem && editItem.name) || '', placeholder: '例：妈妈生日' },
        { name: 'date', label: '日期', type: 'date', required: true, value: (editItem && editItem.date) || Store.dateStr() },
        { name: 'repeat', label: '重复', type: 'select', value: (editItem && editItem.repeat) || 'yearly', options: [
          { value: 'yearly', label: '每年重复' }, { value: 'once', label: '仅一次' }
        ] },
        { name: 'note', label: '备注', type: 'text', full: true, value: (editItem && editItem.note) || '', placeholder: '可选' }
      ],
      submitText: isEdit ? '保存修改' : '保存',
      onSubmit: function (v) {
        if (isEdit) {
          editItem.name = v.name;
          editItem.date = v.date;
          editItem.repeat = v.repeat || 'yearly';
          editItem.note = v.note || '';
          editItem.updatedAt = Date.now();
          Store.save(); App.refresh(); UI.toast('已更新', 'ok');
          return;
        }
        D().importantDates.push({
          id: Store.uid('dt'), name: v.name, date: v.date,
          repeat: v.repeat || 'yearly', note: v.note || '', createdAt: Date.now()
        });
        Store.save(); App.refresh(); UI.toast('已添加，会一直帮你数着', 'ok');
      }
    });
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    var d = D();
    var today = Store.dateStr();

    /* ---- 心情 ---- */
    var mood = Store.moodOn(today);
    var moodSeries = Store.moodsLastNDays(14).filter(function (x) { return x.value > 0; });

    var moodHtml = ''
      + '<div class="card" id="lifeMoodCard">'
      +   '<div class="card-head"><h3>🫧 今天心情</h3>'
      +     '<span class="spacer"></span>'
      +     '<span class="tiny faint">近 14 天</span>'
      +   '</div>'
      +   '<div class="row" style="gap:8px;justify-content:space-between">'
      +     Store.MOOD_FACES.map(function (f, i) {
            var score = i + 1;
            var on = mood && mood.score === score;
            return '<button class="moodbtn' + (on ? ' on' : '') + '" data-act="setMood" data-v="' + score + '"'
              + ' title="' + Store.MOOD_LABELS[i] + '">'
              + '<span class="moodface">' + f + '</span>'
              + '<span class="moodlbl">' + Store.MOOD_LABELS[i] + '</span></button>';
          }).join('')
      +   '</div>'
      +   '<div class="mt16">' + (moodSeries.length >= 2
            ? UI.lineChart(moodSeries.map(function (x) {
                return { label: UI.md(x.date).slice(3), value: x.value };
              }), { color: 'var(--teal)', height: 132 })
            : UI.empty('🫧', mood ? '今天记过了。多记几天就能看到心情的起伏。' : '选一个，先记下今天。'))
      +   '</div>'
      + '</div>';

    /* ---- 健康打卡 ---- */
    var log = Store.healthOn(today) || {};
    var sleep = Store.sleepHours(log);
    var water = log.water || 0;
    var waterGoal = 8;
    var recentSleep = Store.sleepLastNDays(14).filter(function (x) { return x.value > 0; });
    var weights = d.health.logs.filter(function (l) { return l.weight > 0; })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; }).slice(-20);
    var latestWeight = weights.length ? weights[weights.length - 1].weight : 0;

    var healthHtml = ''
      + '<div class="card" id="lifeHealthCard">'
      +   '<div class="card-head"><h3>🌱 身体状态</h3>'
      +     '<span class="spacer"></span>'
      +     '<button class="btn sm" data-act="editHealth">'
      +       (log.sleepAt || log.exerciseMin || log.weight ? '修改' : '＋ 记录') + '</button>'
      +   '</div>'
      +   '<div class="grid g3" style="gap:12px">'
      +     '<div class="stat"><div class="stat-val" style="color:'
      +       (sleep >= 7 ? 'var(--green)' : sleep > 0 ? 'var(--amber)' : 'var(--text-faint)') + '">'
      +       (sleep ? sleep.toFixed(1) + '<span class="small faint">h</span>' : '—')
      +       '</div><div class="stat-cap">昨晚睡眠</div></div>'
      +     '<div class="stat"><div class="stat-val" style="color:'
      +       ((log.exerciseMin || 0) > 0 ? 'var(--accent)' : 'var(--text-faint)') + '">'
      +       (log.exerciseMin || '—') + '</div><div class="stat-cap">运动分钟</div></div>'
      +     '<div class="stat"><div class="stat-val">'
      +       (latestWeight ? Number(latestWeight).toFixed(1) : '—') + '</div><div class="stat-cap">体重 kg</div></div>'
      +   '</div>'
      +   '<div class="row mt16" style="gap:10px">'
      +     '<span class="small">💧 饮水</span>'
      +     '<button class="icon-btn" data-act="waterMinus">−</button>'
      +     '<span class="bold">' + water + ' / ' + waterGoal + ' 杯</span>'
      +     '<button class="icon-btn" data-act="waterPlus">＋</button>'
      +     '<span class="spacer"></span>'
      +   '</div>'
      +   '<div class="mt8">' + UI.bar(water / waterGoal, 'var(--teal)', 'thin') + '</div>';

    if (recentSleep.length >= 2) {
      healthHtml += '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:13px">'
        + '<div class="small faint mb8">睡眠趋势（小时）</div>'
        + UI.lineChart(recentSleep.map(function (x) {
            return { label: UI.md(x.date).slice(3), value: x.value };
          }), { color: 'var(--accent)', height: 128, base: 5 })
        + '</div>';
    }

    /* 作息：入睡/起床「时刻」。时长只说睡够了没有，时刻才说作息稳不稳 ——
       sleepAt / wakeAt 从 v1 就一直在存，却从没露过面（v24 接通）。 */
    var rhythm = Store.sleepRhythm(14);
    if (rhythm.n >= 2) {
      var avgLine = rhythm.n >= 5
        ? '平均 <span class="bold">' + rhythm.avgSleepAt + '</span> 入睡 · '
          + rhythm.avgWakeAt + ' 起床 · 波动 <span class="bold">±' + rhythm.driftMin + ' 分钟</span>'
        : '只有 ' + rhythm.n + ' 天有入睡/起床时刻 —— 多记几天才看得出作息稳不稳';

      healthHtml += '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:13px">'
        + '<div class="row"><span class="small faint">作息（入睡 → 起床）</span>'
        +   '<span class="spacer"></span>'
        +   '<span class="small faint">近 14 天 · ' + rhythm.n + '/14 天有记录</span></div>'
        + '<div class="small faint mt4 mb8">' + avgLine + '</div>'
        + UI.rangeChart(rhythm.rows.map(function (r) {
            return { label: UI.md(r.date), ok: r.ok, from: r.from, to: r.to, hours: r.hours };
          }), {
            avgFrom: rhythm.n >= 5 ? rhythm.avgFrom : null,
            avgLabel: rhythm.avgSleepAt
          });

      if (rhythm.recentDrift !== null) {
        var driftTxt = rhythm.recentDrift === 0
          ? '最近 7 天和之前差不多，作息挺稳'
          : '最近 7 天比之前' + (rhythm.recentDrift > 0 ? '晚睡' : '早睡')
            + '了 <span class="bold">' + Math.abs(rhythm.recentDrift) + ' 分钟</span>';
        healthHtml += '<div class="small faint mt8">' + driftTxt + '</div>';
      }
      healthHtml += '</div>';
    }

    /* 体重趋势：weight 也一直在记，从没上过图（v24 接通） */
    if (weights.length >= 2) {
      var wLast = Number(latestWeight).toFixed(1);
      var wPrev = Number(weights[weights.length - 2].weight);
      var wDelta = Math.round((latestWeight - wPrev) * 10) / 10;
      var wVals = weights.map(function (x) { return Number(x.weight); });
      var wBase = Math.max(0, Math.floor((Math.min.apply(null, wVals) - 0.6) * 2) / 2);

      healthHtml += '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:13px">'
        + '<div class="row"><span class="small faint">体重趋势（kg）</span>'
        +   '<span class="spacer"></span>'
        +   '<span class="small">' + wLast
        +     (wDelta === 0
              ? ' <span class="faint">与上次持平</span>'
              : ' <span style="color:' + (wDelta > 0 ? 'var(--amber)' : 'var(--green)') + '">'
                + (wDelta > 0 ? '↑' : '↓') + ' ' + Math.abs(wDelta) + '</span>')
        +   '</span></div>'
        + UI.lineChart(weights.map(function (x) {
            return { label: UI.md(x.date), value: Number(x.weight) };
          }), { color: 'var(--purple)', height: 128, base: wBase })
        + '</div>';
    }
    healthHtml += '</div>';

    /* ---- 记账 ---- */
    var ym = thisMonth();
    var fin = Store.financeOfMonth(ym);
    var budget = d.finance.monthlyBudget || 0;
    var balance = fin.income - fin.expense;
    var daysInMonth = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
    var dayOfMonth = Math.min(Number(today.slice(8, 10)), daysInMonth);
    var dailyAvg = dayOfMonth ? fin.expense / dayOfMonth : 0;
    var monthLeft = daysInMonth - dayOfMonth;
    var canSpend = budget > 0 ? Math.max(0, budget - fin.expense) : 0;

    var catList = Object.keys(fin.byCategory).map(function (k) {
      return { label: k, value: fin.byCategory[k] };
    }).sort(function (a, b) { return b.value - a.value; });
    var catTotal = catList.reduce(function (a, b) { return a + b.value; }, 0) || 1;

    var days14 = Store.expenseLastNDays(14);
    var prevYm = prevMonth(ym);
    var allFinSorted = d.finance.records.slice().sort(function (a, b) {
      var cmp = String(b.date || '').localeCompare(String(a.date || ''));
      return cmp !== 0 ? cmp : ((b.createdAt || 0) - (a.createdAt || 0));
    });
    var scopedFin = allFinSorted.filter(function (r) {
      if (uiState.finScope === 'month') return String(r.date || '').slice(0, 7) === ym;
      if (uiState.finScope === 'prev') return String(r.date || '').slice(0, 7) === prevYm;
      return true;
    });
    var recent = scopedFin.slice(0, uiState.finLimit);

    var financeHtml = ''
      + '<div class="card" id="lifeFinanceCard">'
      +   '<div class="card-head"><h3>💰 记账</h3>'
      +     '<span class="tag gray">' + ym + '</span>'
      +     '<span class="spacer"></span>'
      +     '<button class="icon-btn" data-act="setBudget">预算</button>'
      +     '<button class="btn primary sm" data-act="addFinance">＋ 记一笔</button>'
      +   '</div>'

      +   '<div class="grid g4" style="gap:13px">'
      +     '<div class="stat"><div class="stat-val" style="color:var(--red)">¥' + fin.expense.toFixed(0)
      +       '</div><div class="stat-cap">本月支出</div></div>'
      +     '<div class="stat"><div class="stat-val" style="color:var(--green)">¥' + fin.income.toFixed(0)
      +       '</div><div class="stat-cap">本月收入</div></div>'
      +     '<div class="stat"><div class="stat-val" style="color:'
      +       (balance >= 0 ? 'var(--green)' : 'var(--red)') + '">'
      +       (balance >= 0 ? '+' : '−') + '¥' + Math.abs(balance).toFixed(0)
      +       '</div><div class="stat-cap">结余</div></div>'
      +     '<div class="stat"><div class="stat-val">¥' + dailyAvg.toFixed(0)
      +       '</div><div class="stat-cap">日均支出</div></div>'
      +   '</div>';

    if (budget > 0) {
      var used = fin.expense / budget;
      financeHtml += '<div class="mt16">'
        + '<div class="row small"><span>预算使用</span><span class="spacer"></span>'
        +   '<span class="faint">¥' + fin.expense.toFixed(0) + ' / ¥' + budget + '（' + UI.pct(used) + '%）</span></div>'
        + '<div class="mt8">' + UI.bar(used, used > 1 ? 'var(--red)' : used > 0.8 ? 'var(--amber)' : 'var(--green)', 'thick') + '</div>'
        + '<div class="tiny faint mt8">' + (used > 1
            ? '已经超支 ¥' + (fin.expense - budget).toFixed(0) + '，后面几天收一收。'
            : (monthLeft === 0
                ? '今天是本月最后一天，还能花 ¥' + canSpend.toFixed(0)
                : '本月还剩 ' + monthLeft + ' 天，还能花 ¥' + canSpend.toFixed(0)
                  + '（约每天 ¥' + (canSpend / monthLeft).toFixed(0) + '）'))
        + '</div></div>';
    }

    /* 快速常记模板（一键 1 秒记一笔） */
    var qfins = d.quickFin || [];
    financeHtml += '<div class="row wrap mt12" style="gap:6px;border-top:1px solid var(--border-soft);padding-top:12px">'
      + '<span class="tiny faint" style="flex:none">⚡ 一键常记</span>'
      + qfins.map(function (q) {
          return '<button type="button" class="qfin-chip" data-act="qFinUse" data-id="' + UI.esc(q.id) + '" title="点击立刻记入今天">'
            + UI.esc(q.label) + ' ¥' + (Number(q.amount) || 0) + '</button>';
        }).join('')
      + '<button type="button" class="icon-btn" data-act="qFinManage" style="padding:2px 8px;font-size:11px">＋ 管常记</button>'
      + '</div>';

    /* 快速记一笔 */
    financeHtml += '<div class="row wrap mt12" style="gap:8px">'
      + '<div class="seg">'
      +   '<button type="button" class="' + (uiState.finType === 'expense' ? 'active' : '') + '" data-act="finType" data-v="expense">支出</button>'
      +   '<button type="button" class="' + (uiState.finType === 'income' ? 'active' : '') + '" data-act="finType" data-v="income">收入</button>'
      + '</div>'
      + '<input class="input" id="finAmount" type="number" step="0.01" min="0" aria-label="金额" placeholder="金额" value="' + UI.esc(uiState.finDraftAmt) + '" style="max-width:110px" />'
      + (uiState.finType === 'expense'
          ? '<select class="select" id="finCat" aria-label="支出分类" style="max-width:120px">'
            + d.finance.categories.map(function (c) {
                return '<option value="' + UI.esc(c) + '">' + UI.esc(c) + '</option>';
              }).join('')
            + '</select>'
          : '')
      + '<input class="input" id="finNote" aria-label="备注" placeholder="备注（可选）" value="' + UI.esc(uiState.finDraftNote) + '" style="flex:1;min-width:120px" />'
      + '<button type="button" class="icon-btn voice-btn" data-voice-finance title="语音说金额和用途（例：午饭花了25块）">🎤 语音记账</button>'
      + '<button type="button" class="btn primary" data-act="finQuick">记一笔</button>'
      + '</div>';

    /* 近 14 天 */
    financeHtml += '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:14px">'
      + '<div class="small faint mb8">近 14 天支出</div>'
      + UI.bars(days14.map(function (x) {
          return { label: UI.md(x.date).slice(3), value: Math.round(x.value), title: UI.cnDate(x.date) };
        }), { unit: true })
      + '</div>';

    /* 分类占比 */
    if (catList.length) {
      financeHtml += '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:14px">'
        + '<div class="small faint mb12">分类占比</div>'
        + catList.map(function (c) {
            var p = c.value / catTotal;
            return '<div class="mt8"><div class="row small"><span>' + UI.esc(c.label) + '</span>'
              + '<span class="spacer"></span><span class="faint">¥' + c.value.toFixed(0)
              + ' · ' + UI.pct(p) + '%</span></div>'
              + '<div class="mt8">' + UI.bar(p, 'var(--amber)', 'thin') + '</div></div>';
          }).join('')
        + '</div>';
    }

    /* 明细（支持本月/上月/全部切换 + 原地编辑 + 展开更多） */
    if (d.finance.records.length) {
      financeHtml += '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:13px">'
        + '<div class="row wrap mb8" style="gap:8px">'
        +   '<span class="small faint">记账明细（' + scopedFin.length + ' 笔）</span>'
        +   '<span class="spacer"></span>'
        +   '<div class="chips">'
        +     '<button type="button" class="chip' + (uiState.finScope === 'month' ? ' active' : '') + '" data-act="finScope" data-v="month">本月</button>'
        +     '<button type="button" class="chip' + (uiState.finScope === 'prev' ? ' active' : '') + '" data-act="finScope" data-v="prev">上月</button>'
        +     '<button type="button" class="chip' + (uiState.finScope === 'all' ? ' active' : '') + '" data-act="finScope" data-v="all">全部 ' + d.finance.records.length + '</button>'
        +   '</div>'
        + '</div>'
        + (recent.length ? recent.map(function (r) {
            var isIn = r.type === 'income';
            var rid = UI.esc(r.id);
            return '<div class="item" style="margin-bottom:6px" data-item-id="' + rid + '">'
              + '<div class="item-body">'
              +   '<div class="row" style="gap:8px">'
              +     '<span class="small">' + UI.esc(r.note || r.category || (isIn ? '收入' : '支出')) + '</span>'
              +     '<span class="spacer"></span>'
              +     '<span class="bold" style="color:' + (isIn ? 'var(--green)' : 'var(--text)') + '">'
              +       (isIn ? '+' : '−') + '¥' + Number(r.amount).toFixed(2) + '</span>'
              +   '</div>'
              +   '<div class="item-sub">' + UI.cnDate(r.date) + ' · ' + UI.esc(r.category || '') + '</div>'
              + '</div>'
              + '<div class="item-actions">'
              +   '<button type="button" class="icon-btn" data-act="editFinance" data-id="' + rid + '">改</button>'
              +   '<button type="button" class="icon-btn" data-act="delFinance" data-id="' + rid + '">删</button>'
              + '</div>'
              + '</div>';
          }).join('') : '<div class="tiny faint center" style="padding:12px 0">这个范围没有记账记录</div>')
        + (scopedFin.length > recent.length
            ? '<div class="row center mt8" style="justify-content:center;gap:8px">'
              + '<button type="button" class="btn sm ghost" data-act="finMore">展开更多（还有 ' + (scopedFin.length - recent.length) + ' 笔）</button>'
              + '<button type="button" class="btn sm ghost" data-act="finAll">全部显示</button>'
              + '</div>'
            : '')
        + '</div>';
    }

    financeHtml += '</div>';

    /* ---- 日常习惯 ---- */
    var habits = d.habits;
    var habitDone = habits.filter(function (h) { return h.log && h.log[today]; }).length;

    var habitsHtml = ''
      + '<div class="card" id="lifeHabitCard">'
      +   '<div class="card-head"><h3>🔥 日常习惯</h3>'
      +     '<span class="tag' + (habits.length && habitDone === habits.length ? ' green' : ' gray') + '">'
      +       habitDone + '/' + habits.length + '</span>'
      +     '<span class="spacer"></span>'
      +     '<button class="icon-btn" data-act="addHabit">＋ 新习惯</button>'
      +   '</div>';

    if (!habits.length) {
      habitsHtml += UI.empty('🔥', '加几个每天都要做的动作，坚持下去会复利。');
    } else {
      habitsHtml += habits.map(function (h) {
        var checked = !!(h.log && h.log[today]);
        var streak = Store.streakOf(h);
        var hid = UI.esc(h.id);
        return '<div class="mt12">'
          + '<div class="row" style="gap:10px">'
          +   '<button type="button" class="check' + (checked ? ' on' : '') + '" data-act="toggleHabit" data-id="' + hid + '" aria-label="打卡 ' + UI.esc(h.name) + '">✓</button>'
          +   '<span style="font-size:15px">' + UI.esc(h.icon || '•') + '</span>'
          +   '<span class="bold" style="flex:1;font-size:13.5px">' + UI.esc(h.name) + '</span>'
          +   '<span class="tag' + (streak >= 7 ? ' amber' : streak > 0 ? '' : ' gray') + '">'
          +     (streak > 0 ? '连续 ' + streak + ' 天' : '未开始') + '</span>'
          +   '<button type="button" class="icon-btn" data-act="editHabit" data-id="' + hid + '" style="padding:2px 8px">改</button>'
          +   '<button type="button" class="icon-btn" data-act="delHabit" data-id="' + hid + '" style="padding:2px 8px">删</button>'
          + '</div>'
          + '<div class="mt8">' + UI.heatmap(h.log || {}, 4, {
              level2: 1, level3: 1, level4: 1,
              format: function (v) { return v ? '已打卡' : '未打卡'; }
            }) + '</div>'
          + '</div>';
      }).join('');
    }
    habitsHtml += '</div>';

    /* ---- 重要的日子 ---- */
    var ups = Store.upcomingDates(12);
    var dateHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>📌 重要的日子</h3>'
      +     '<span class="spacer"></span>'
      +     '<button class="btn sm" data-act="addDate">＋ 添加</button>'
      +   '</div>';

    if (!ups.length) {
      dateHtml += UI.empty('📌', '生日、纪念日、想见的人 —— 写进来，它替你数着。');
    } else {
      dateHtml += ups.map(function (u) {
        var isToday = u.days === 0;
        var soon = u.days <= 7;
        return '<div class="item">'
          + '<div class="item-body">'
          +   '<div class="row" style="gap:8px">'
          +     '<span class="item-title">' + UI.esc(u.item.name) + '</span>'
          +     (u.item.repeat === 'yearly' && u.years > 0
                ? '<span class="tiny faint">第 ' + u.years + ' 年</span>' : '')
          +     '<span class="spacer"></span>'
          +     '<span class="tag' + (isToday ? ' red' : soon ? ' amber' : ' gray') + '">'
          +       (isToday ? '就是今天' : u.days + ' 天后') + '</span>'
          +   '</div>'
          +   '<div class="item-sub">' + UI.fullDate(u.next) + ' · ' + UI.weekday(u.next)
          +     (u.item.note ? ' · ' + UI.esc(u.item.note) : '') + '</div>'
          + '</div>'
          + '<div class="item-actions">'
          +   '<button type="button" class="icon-btn" data-act="editDate" data-id="' + UI.esc(u.item.id) + '">改</button>'
          +   '<button type="button" class="icon-btn" data-act="delDate" data-id="' + UI.esc(u.item.id) + '">删</button>'
          + '</div>'
          + '</div>';
      }).join('');
    }
    dateHtml += '</div>';

    /* ---- 储蓄攒钱罐（v30） ---- */
    var savings = d.savings || [];
    var savingsTotal = savings.reduce(function (a, s) { return a + (Number(s.saved) || 0); }, 0);
    var savingsHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>🐷 储蓄攒钱罐</h3>'
      +     (savings.length ? '<span class="tag green">已攒 ¥' + savingsTotal.toFixed(0) + '</span>' : '')
      +     '<span class="spacer"></span>'
      +     '<button type="button" class="btn sm" data-act="addSaving">＋ 新目标</button>'
      +   '</div>'
      +   (savings.length
            ? '<div class="grid" style="gap:10px">' + savings.map(function (sv) {
                var svid = UI.esc(sv.id);
                var pct = Math.min(1, (Number(sv.saved) || 0) / Math.max(1, Number(sv.target) || 1));
                var done = sv.saved >= sv.target;
                return '<div class="saving-card">'
                  + '<div class="row" style="gap:8px">'
                  +   '<span style="font-size:17px">' + UI.esc(sv.icon || '🐷') + '</span>'
                  +   '<span class="bold small">' + UI.esc(sv.name) + '</span>'
                  +   (done ? '<span class="tag green">已达成 🎉</span>' : '')
                  +   '<span class="spacer"></span>'
                  +   '<span class="small bold" style="color:' + (done ? 'var(--green)' : 'var(--accent)') + '">¥' + (Number(sv.saved) || 0).toFixed(0) + '</span>'
                  +   '<span class="tiny faint">/ ¥' + (Number(sv.target) || 0).toFixed(0) + '</span>'
                  + '</div>'
                  + UI.bar(pct, done ? 'var(--green)' : 'var(--teal)', 'thin')
                  + '<div class="row tiny faint" style="gap:6px">'
                  +   '<span>' + Math.round(pct * 100) + '%' + (done ? '' : ' · 还差 ¥' + Math.max(0, sv.target - sv.saved).toFixed(0)) + '</span>'
                  +   (sv.deadline ? '<span>· 截止 ' + UI.esc(sv.deadline) + '</span>' : '')
                  +   '<span class="spacer"></span>'
                  +   '<button type="button" class="btn sm" data-act="depositSaving" data-id="' + svid + '" style="padding:2px 8px;font-size:11px">＋ 存一笔</button>'
                  +   '<button type="button" class="icon-btn" data-act="editSaving" data-id="' + svid + '" style="padding:2px 6px;font-size:11px">改</button>'
                  +   '<button type="button" class="icon-btn" data-act="delSaving" data-id="' + svid + '" style="padding:2px 6px;font-size:11px">删</button>'
                  + '</div>'
                  + '</div>';
              }).join('') + '</div>'
            : UI.empty('🐷', '定一个想买的东西或旅行心愿，每次省下一杯奶茶就往里存一笔。'))
      + '</div>';

    /* ---- 组装 ---- */
    var pending = Store.tasksOn(today).filter(function (t) { return !t.done; }).length;

    return {
      html: '<div class="grid g2">' + moodHtml + healthHtml + '</div>'
        + '<div class="grid g-2-1">' + financeHtml
        +   '<div class="grid" style="gap:16px;grid-template-columns:1fr">' + habitsHtml + savingsHtml + dateHtml + '</div>'
        + '</div>',
      sub: '本月支出 ¥' + fin.expense.toFixed(0) + ' · 待办 ' + pending + ' 项 · '
        + (ups.length ? ('最近的日子：' + ups[0].item.name + ' ' + (ups[0].days === 0 ? '就是今天' : ups[0].days + ' 天后')) : '还没有记录重要的日子'),
      topbar: '<button class="btn sm" data-act="addFinance">＋ 记一笔</button>'
        + '<button class="btn sm" data-act="editHealth">＋ 记录身体状态</button>'
    };
  }

  /* ---------------- 挂载 ---------------- */
  function mount(root) {
    function onAct(e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      var id = btn.getAttribute('data-id');

      if (act === 'setMood') {
        setMood(Number(btn.getAttribute('data-v')));
        return;
      }
      if (act === 'waterPlus') { bumpWater(Store.dateStr(), 1); return; }
      if (act === 'waterMinus') { bumpWater(Store.dateStr(), -1); return; }

      if (act === 'editHealth') { healthModal(); return; }
      if (act === 'addFinance') { financeModal(); return; }
      if (act === 'qFinUse') {
        var qf = (D().quickFin || []).filter(function (x) { return x.id === id; })[0];
        if (qf) {
          addFinance({ amount: qf.amount, type: qf.type || 'expense', category: qf.category || '其他', note: qf.note || qf.label, date: Store.dateStr() });
          UI.toast('已秒记：' + qf.label + ' ¥' + qf.amount, 'ok');
          App.refresh();
        }
        return;
      }
      if (act === 'qFinManage') { quickFinModal(); return; }
      if (act === 'addSaving') { savingModal(); return; }
      if (act === 'editSaving') {
        var esv = (D().savings || []).filter(function (x) { return x.id === id; })[0];
        if (esv) savingModal(esv);
        return;
      }
      if (act === 'depositSaving') {
        var dsv = (D().savings || []).filter(function (x) { return x.id === id; })[0];
        if (dsv) depositSavingModal(dsv);
        return;
      }
      if (act === 'delSaving') {
        var rsv = (D().savings || []).filter(function (x) { return x.id === id; })[0];
        if (!rsv) return;
        UI.confirm('删除攒钱目标「' + rsv.name + '」？', function () {
          Store.toTrash('saving', rsv);
          D().savings = D().savings.filter(function (x) { return x.id !== id; });
          Store.save(); App.refresh(); UI.toast('已移入回收站');
        });
        return;
      }
      if (act === 'editHabit') {
        var ehb = D().habits.filter(function (x) { return x.id === id; })[0];
        if (ehb) habitModal(ehb);
        return;
      }

      if (act === 'finType') {
        var aEl = document.getElementById('finAmount');
        var nEl = document.getElementById('finNote');
        if (aEl) uiState.finDraftAmt = aEl.value;
        if (nEl) uiState.finDraftNote = nEl.value;
        uiState.finType = btn.getAttribute('data-v');
        App.refresh();
        return;
      }
      if (act === 'finQuick') {
        var amt = document.getElementById('finAmount');
        var note = document.getElementById('finNote');
        var cat = document.getElementById('finCat');
        var ok = addFinance({
          amount: amt ? amt.value : '',
          type: uiState.finType,
          category: cat ? cat.value : '其他',
          note: note ? note.value.trim() : '',
          date: Store.dateStr()
        });
        if (ok) {
          uiState.finDraftAmt = '';
          uiState.finDraftNote = '';
          UI.toast('已记下', 'ok');
          App.refresh();
        }
        return;
      }
      if (act === 'editFinance') {
        var recF = D().finance.records.filter(function (x) { return x.id === id; })[0];
        if (recF) financeModal(recF);
        return;
      }
      if (act === 'finScope') {
        uiState.finScope = btn.getAttribute('data-v') || 'month';
        uiState.finLimit = 10;
        App.refresh();
        return;
      }
      if (act === 'finMore') { uiState.finLimit += 20; App.refresh(); return; }
      if (act === 'finAll') { uiState.finLimit = D().finance.records.length + 10; App.refresh(); return; }
      if (act === 'delFinance') {
        UI.confirm('删除这笔记账记录？', function () {
          Store.toTrash('finance', D().finance.records.filter(function (x) { return x.id === id; })[0]);
          D().finance.records = D().finance.records.filter(function (x) { return x.id !== id; });
          Store.save(); App.refresh(); UI.toast('已移入回收站');
        }, { title: '删除记账', submitText: '删除' });
        return;
      }
      if (act === 'setBudget') { budgetModal(); return; }

      if (act === 'addDate') { importantModal(); return; }
      if (act === 'editDate') {
        var dtIt = D().importantDates.filter(function (x) { return x.id === id; })[0];
        if (dtIt) importantModal(dtIt);
        return;
      }

      if (act === 'toggleHabit') {
        var hb = D().habits.filter(function (x) { return x.id === id; })[0];
        if (hb) {
          hb.log = hb.log || {};
          var t = Store.dateStr();
          if (hb.log[t]) delete hb.log[t]; else hb.log[t] = true;
          Store.save(); App.refresh();
        }
        return;
      }
      if (act === 'delHabit') {
        UI.confirm('删除这个习惯？打卡记录会一并消失。', function () {
          Store.toTrash('habit', D().habits.filter(function (x) { return x.id === id; })[0]);
          D().habits = D().habits.filter(function (x) { return x.id !== id; });
          Store.save(); App.refresh(); UI.toast('已移入回收站');
        });
        return;
      }
      if (act === 'addHabit') { habitModal(); return; }
      if (act === 'delDate') {
        UI.confirm('删除这个重要的日子？', function () {
          Store.toTrash('date', D().importantDates.filter(function (x) { return x.id === id; })[0]);
          D().importantDates = D().importantDates.filter(function (x) { return x.id !== id; });
          Store.save(); App.refresh(); UI.toast('已移入回收站');
        }, { title: '删除重要日子', submitText: '删除' });
        return;
      }
    }

    root.onclick = onAct;
    var tb = document.getElementById('topbarRight');
    if (tb) tb.onclick = onAct;

    /* 金额框回车直接记（过滤中文输入法组合态） */
    var amt = document.getElementById('finAmount');
    var note = document.getElementById('finNote');
    function quickSubmit(ev) {
      if (ev.isComposing || ev.keyCode === 229) return;
      if (ev.key !== 'Enter') return;
      var b = document.querySelector('[data-act="finQuick"]');
      if (b) b.click();
    }
    if (amt) amt.onkeydown = quickSubmit;
    if (note) note.onkeydown = quickSubmit;

    /* 视图级键盘处理器由 App.render 统一清空，不再手工置 null */
  }

  function budgetModal() {
    var s = D().finance;
    UI.modal({
      title: '月度预算',
      sub: '设一个数，超了会提醒你',
      fields: [
        { name: 'monthlyBudget', label: '每月预算（元）', type: 'number',
          value: s.monthlyBudget || 0, min: 0, step: 100, full: true, hint: '填 0 表示不设预算' }
      ],
      onSubmit: function (v) {
        s.monthlyBudget = Math.max(0, Number(v.monthlyBudget) || 0);
        Store.save(); App.refresh(); UI.toast('已保存', 'ok');
      }
    });
  }

  function habitModal(editHb) {
    var isEdit = !!(editHb && editHb.id);
    UI.modal({
      title: isEdit ? '编辑习惯' : '新建习惯',
      sub: isEdit ? '修改名称或图标，历史打卡记录完整保留' : '小到不可能失败的那种，才坚持得下去',
      fields: [
        { name: 'name', label: '习惯名称', type: 'text', required: true, full: true,
          value: isEdit ? (editHb.name || '') : '',
          placeholder: '例：每天背 80 个单词 / 睡前不看手机' },
        { name: 'icon', label: '图标（一个字符）', type: 'text', value: isEdit ? (editHb.icon || '🔥') : '🔥', maxlength: 2 }
      ],
      submitText: isEdit ? '保存修改' : '确定',
      onSubmit: function (v) {
        if (isEdit) {
          editHb.name = v.name;
          editHb.icon = v.icon || '🔥';
          editHb.updatedAt = Date.now();
          Store.save(); App.refresh(); UI.toast('习惯已更新', 'ok');
        } else {
          D().habits.push({ id: Store.uid('hb'), name: v.name, icon: v.icon || '🔥', log: {}, createdAt: Date.now() });
          Store.save(); App.refresh(); UI.toast('习惯已建立', 'ok');
        }
      }
    });
  }

  function savingModal(editSv) {
    var isEdit = !!(editSv && editSv.id);
    UI.modal({
      title: isEdit ? '编辑攒钱目标' : '新建攒钱目标',
      sub: '把心愿拆成看得见的进度条',
      fields: [
        { name: 'name', label: '目标名称', type: 'text', required: true, full: true,
          value: isEdit ? (editSv.name || '') : '', placeholder: '例：换新 iPad / 毕业旅行基金' },
        { name: 'icon', label: '图标', type: 'text', value: isEdit ? (editSv.icon || '🐷') : '🐷', maxlength: 2 },
        { name: 'target', label: '目标金额（元）', type: 'number', required: true, min: 1, step: 50,
          value: isEdit ? editSv.target : 1000 },
        { name: 'saved', label: '当前已攒（元）', type: 'number', min: 0, step: 10,
          value: isEdit ? editSv.saved : 0 },
        { name: 'deadline', label: '预计日期（可选）', type: 'date', value: isEdit ? (editSv.deadline || '') : '' }
      ],
      submitText: isEdit ? '保存修改' : '建立目标',
      onSubmit: function (v) {
        var tgt = Math.max(1, Number(v.target) || 1000);
        var svd = Math.max(0, Number(v.saved) || 0);
        if (isEdit) {
          editSv.name = v.name; editSv.icon = v.icon || '🐷'; editSv.target = tgt; editSv.saved = svd;
          editSv.deadline = v.deadline || ''; editSv.updatedAt = Date.now();
          Store.save(); App.refresh(); UI.toast('攒钱目标已更新', 'ok');
        } else {
          D().savings.push({
            id: Store.uid('sv'), name: v.name, icon: v.icon || '🐷', target: tgt, saved: svd,
            deadline: v.deadline || '', note: '', logs: [], createdAt: Date.now()
          });
          Store.save(); App.refresh(); UI.toast('攒钱目标已建立', 'ok');
        }
      }
    });
  }

  function depositSavingModal(sv) {
    UI.modal({
      title: '🐷 往「' + sv.name + '」存一笔',
      sub: '当前 ¥' + sv.saved.toFixed(0) + ' / ¥' + sv.target.toFixed(0),
      fields: [
        { name: 'amount', label: '本次存入（元，填负数可取出）', type: 'number', required: true, value: 50, step: 10, full: true },
        { name: 'note', label: '备注（可选）', type: 'text', full: true, placeholder: '例：少喝一杯奶茶 / 兼职收入' }
      ],
      submitText: '存入',
      onSubmit: function (v) {
        var amt = Number(v.amount) || 0;
        if (!amt) return false;
        sv.saved = Math.max(0, Math.round((sv.saved + amt) * 100) / 100);
        sv.logs = sv.logs || [];
        sv.logs.push({ date: Store.dateStr(), amount: amt, note: v.note || '' });
        sv.updatedAt = Date.now();
        Store.save(); App.refresh();
        UI.toast(sv.saved >= sv.target ? '🎉 恭喜！攒钱目标已达成！' : '已存入 ¥' + amt, 'ok');
      }
    });
  }

  function quickFinModal() {
    var list = D().quickFin || [];
    var rows = list.length
      ? list.map(function (q) {
          return '<div class="row" style="gap:8px;padding:6px 0;border-bottom:1px solid var(--border-soft)">'
            + '<span class="small bold">' + UI.esc(q.label) + '</span>'
            + '<span class="tiny faint">' + UI.esc(q.category) + ' · ¥' + q.amount + '</span>'
            + '<span class="spacer"></span>'
            + '<button type="button" class="icon-btn" data-qf-del="' + UI.esc(q.id) + '" style="padding:2px 8px">删</button>'
            + '</div>';
        }).join('')
      : '<div class="small faint">还没有常记模板</div>';

    UI.modal({
      title: '⚡ 管理一键常记模板',
      sub: '高频花销一键 1 秒入账，不用每次敲数字',
      wide: true,
      body: rows + '<div class="mt12"><button type="button" class="btn sm primary" data-qf-add>＋ 新增一个常记模板</button></div>',
      submitText: '关闭',
      cancelText: null,
      onSubmit: function () {}
    });

    UI.onModalClick(function (e) {
      var del = e.target.closest('[data-qf-del]');
      if (del) {
        var did = del.getAttribute('data-qf-del');
        D().quickFin = (D().quickFin || []).filter(function (x) { return x.id !== did; });
        Store.save(); App.refresh();
        UI.closeModal(); setTimeout(quickFinModal, 50);
        return;
      }
      if (e.target.closest('[data-qf-add]')) {
        UI.closeModal();
        setTimeout(function () {
          var cats = (D().finance.categories || []).map(function (c) { return { value: c, label: c }; });
          UI.modal({
            title: '新增常记模板',
            fields: [
              { name: 'label', label: '按钮显示名', type: 'text', required: true, placeholder: '例：🍜 食堂晚饭' },
              { name: 'amount', label: '默认金额（元）', type: 'number', required: true, min: 0.01, step: 1, value: 15 },
              { name: 'category', label: '分类', type: 'select', options: cats, value: cats[0] ? cats[0].value : '餐饮' },
              { name: 'note', label: '备注', type: 'text', placeholder: '例：晚饭' }
            ],
            onSubmit: function (v) {
              D().quickFin = D().quickFin || [];
              D().quickFin.push({
                id: Store.uid('qf'), label: v.label, type: 'expense',
                amount: Math.max(0.01, Number(v.amount) || 1), category: v.category || '其他', note: v.note || v.label
              });
              Store.save(); App.refresh(); UI.toast('已添加常记模板', 'ok');
            }
          });
        }, 60);
      }
    });
  }

  global.Life = {
    render: render,
    mount: mount,
    addFinance: addFinance,
    setMood: setMood,
    ensureHealth: ensureHealth,
    __addFinance: financeModal,
    __editFinance: financeModal,
    __editDate: importantModal,
    __editHealth: healthModal
  };
})(window);
