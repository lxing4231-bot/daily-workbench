/* ============================================================
   analytics.js — 学习分析
   时段效率 · 投入产出 · 掌握度雷达 · 学习节奏
   ============================================================ */
(function (global) {
  'use strict';

  function D() { return Store.data; }

  var WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  /* ---------------- 计算 ---------------- */

  /* 7(周几) × 24(小时) 的分钟矩阵 */
  function hourMatrix() {
    var m = [];
    for (var d = 0; d < 7; d++) {
      var row = [];
      for (var h = 0; h < 24; h++) row.push(0);
      m.push(row);
    }
    D().pomodoros.forEach(function (p) {
      if (!p || !p.at) return;
      var dt = new Date(p.at);
      if (isNaN(dt.getTime())) return;
      m[dt.getDay()][dt.getHours()] += (Number(p.minutes) || 0);
    });
    return m;
  }

  /* 各科累计分钟（只看考研）。
     课业番茄没有科目，混进来会变成一大块「未分科」，把各科投入占比整体压扁 */
  function minutesBySubject() {
    var out = {};
    D().pomodoros.forEach(function (p) {
      if (!p || p.kind === 'work') return;
      var k = p.subjectId || '_none';
      out[k] = (out[k] || 0) + (Number(p.minutes) || 0);
    });
    return out;
  }

  /* 课业累计分钟，按分类（供单测与总览口径复用） */
  function minutesByWork() {
    var out = {};
    D().pomodoros.forEach(function (p) {
      if (!p || p.kind !== 'work') return;
      var k = p.workId || '_none';
      out[k] = (out[k] || 0) + (Number(p.minutes) || 0);
    });
    return out;
  }

  /* 各科模考平均得分率 */
  function examRateBySubject() {
    var sum = {}, cnt = {};
    D().exams.forEach(function (e) {
      if (!e) return;
      var full = Math.max(1, Number(e.fullScore) || 0);
      var sc = Number(e.score) || 0;
      var k = e.subjectId || '_none';
      sum[k] = (sum[k] || 0) + sc / full;
      cnt[k] = (cnt[k] || 0) + 1;
    });
    var out = {};
    Object.keys(sum).forEach(function (k) { out[k] = sum[k] / cnt[k]; });
    return out;
  }

  /* 学习节奏 */
  function rhythm() {
    var days = {};
    D().pomodoros.forEach(function (p) { days[p.date] = true; });
    var keys = Object.keys(days).sort();
    if (!keys.length) return { total: 0, current: 0, longest: 0, avg: 0, activeDays: 0 };

    var totalMin = 0;
    D().pomodoros.forEach(function (p) { totalMin += p.minutes; });

    /* 最长连续 */
    var longest = 0, run = 0, prev = null;
    keys.forEach(function (k) {
      if (prev && Store.dayDiff(k, prev) === 1) run += 1; else run = 1;
      if (run > longest) longest = run;
      prev = k;
    });

    /* 当前连续（含今天或昨天） */
    var today = Store.dateStr();
    var cursor = days[today] ? today : Store.addDays(today, -1);
    var cur = 0;
    while (days[cursor]) { cur += 1; cursor = Store.addDays(cursor, -1); if (cur > 3000) break; }

    return {
      total: totalMin,
      current: cur,
      longest: longest,
      activeDays: keys.length,
      avg: totalMin / keys.length
    };
  }

  /* 掌握度雷达图（给外圈标签留足边距，避免中文科目名被 viewBox 裁切） */
  function radar(items, o) {
    o = o || {};
    var size = o.size || 270;
    var cx = size / 2, cy = size / 2 + 4;
    var R = size * 0.27;
    var n = items.length;
    if (n < 3) return UI.empty('◈', '至少需要 3 个科目才能画雷达图');

    function pt(i, ratio) {
      var a = -Math.PI / 2 + i * 2 * Math.PI / n;
      return [cx + Math.cos(a) * R * ratio, cy + Math.sin(a) * R * ratio];
    }

    var h = '<svg viewBox="0 0 ' + size + ' ' + size + '" style="width:100%;max-width:' + size + 'px;height:auto;display:block;margin:0 auto">';

    /* 网格圈 */
    [0.25, 0.5, 0.75, 1].forEach(function (lv) {
      var pts = [];
      for (var i = 0; i < n; i++) {
        var p = pt(i, lv);
        pts.push(p[0].toFixed(1) + ',' + p[1].toFixed(1));
      }
      h += '<polygon points="' + pts.join(' ') + '" fill="none" stroke="var(--border)" stroke-width="1"></polygon>';
    });

    /* 轴线 + 标签 */
    for (var i = 0; i < n; i++) {
      var e = pt(i, 1);
      h += '<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0].toFixed(1) + '" y2="' + e[1].toFixed(1)
         + '" stroke="var(--border)" stroke-width="1"></line>';
      var lp = pt(i, 1.24);
      var anchor = Math.abs(lp[0] - cx) < 6 ? 'middle' : (lp[0] > cx ? 'start' : 'end');
      h += '<text x="' + lp[0].toFixed(1) + '" y="' + (lp[1] + 4).toFixed(1) + '" text-anchor="' + anchor
         + '" font-size="11" fill="var(--text-dim)">' + UI.esc(items[i].label) + '</text>';
    }

    /* 数据面（最低 0.1，否则掌握度低时图形缩成一个点看不清） */
    function clamp(v) { return Math.max(0.1, Math.min(1, v)); }

    var dpts = [];
    for (var j = 0; j < n; j++) {
      var q = pt(j, clamp(items[j].value));
      dpts.push(q[0].toFixed(1) + ',' + q[1].toFixed(1));
    }
    h += '<polygon points="' + dpts.join(' ') + '" fill="var(--accent)" opacity="0.18"></polygon>';
    h += '<polygon points="' + dpts.join(' ') + '" fill="none" stroke="var(--accent)" stroke-width="2"></polygon>';

    for (var k = 0; k < n; k++) {
      var s = pt(k, clamp(items[k].value));
      h += '<circle cx="' + s[0].toFixed(1) + '" cy="' + s[1].toFixed(1) + '" r="3.6" fill="var(--accent)"></circle>';
    }

    h += '</svg>';
    return h;
  }

  /* ============================================================
     生活仪表盘（v22）
     ------------------------------------------------------------
     口径全在 store.js，这里只负责画。三条硬约束：
       ① 缺记 = null，绝不画成 0（否则「没记」会变成「心情极差」）
       ② 桶均值旁边永远跟着天数 n
       ③ 样本不到门槛就不给结论句 —— 宁可说「还差几天」
     ============================================================ */

  var LIFE_DAYS = 30;

  function n1(v) { return Math.round(v * 10) / 10; }
  function dayLbl(date) { return UI.cnDate(date) + ' ' + UI.weekday(date); }

  function moodIdx(score) {
    return Math.max(0, Math.min(4, Math.round(Number(score) || 3) - 1));
  }

  /* ---- 摘要：4 个数字 + 覆盖率 ---- */
  function lifeSummaryCard(L) {
    function cell(act, to, val, unit, cap, color) {
      return '<button type="button" class="stat-btn" data-act="jumpLife" data-to="' + to + '">'
        + '<span class="stat-val"' + (color ? ' style="color:' + color + '"' : '') + '>'
        +   val + (unit ? '<span class="tiny">' + unit + '</span>' : '') + '</span>'
        + '<span class="stat-cap">' + cap + '</span></button>';
    }
    var moodVal  = L.mood.avg === null ? '—' : n1(L.mood.avg).toFixed(1);
    var sleepVal = L.sleep.avg === null ? '—' : n1(L.sleep.avg).toFixed(1);
    var habitVal = L.habit.rate === null ? '—' : Math.round(L.habit.rate * 100);

    return ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>🌿 近 ' + L.days + ' 天生活</h3>'
      +     '<span class="spacer"></span>'
      +     '<span class="tiny faint">心情 ' + L.mood.n + '/' + L.days + ' 天 · 身体 '
      +       L.sleep.n + '/' + L.days + ' 天</span>'
      +   '</div>'
      +   '<div class="grid g4" style="gap:12px">'
      +     cell('mood',    'lifeMoodCard',    moodVal, '',  '心情均分 · ' + L.mood.n + ' 天', 'var(--teal)')
      +     cell('sleep',   'lifeHealthCard',  sleepVal, 'h', '平均睡眠 · ' + L.sleep.ok + ' 天够 7h')
      +     cell('finance', 'lifeFinanceCard', Math.round(L.expense.total), '¥',
             '支出 · ' + L.expense.n + ' 天有记录')
      +     cell('habit',   'lifeHabitCard',   habitVal, '%', '习惯坚持 · ' + L.habit.done + '/' + L.habit.total)
      +   '</div>'
      + '<div class="tiny faint mt12">四个数字都能点，跳到对应记录处 · 不做加权总分（权重是编的）</div>'
      + '</div>';
  }

  /* ---- 关联卡外壳：统一处理样本门槛和结论句 ---- */
  function assocCard(o) {
    var html = '<div class="card">'
      + '<div class="card-head"><h3>' + o.title + '</h3>'
      +   '<span class="spacer"></span>'
      +   '<span class="tiny faint">' + o.total + ' 天可比</span>'
      + '</div>';

    if (o.total < Store.SAMPLE_MIN) {
      return html + UI.empty('⋯', '还差 ' + (Store.SAMPLE_MIN - o.total) + ' 天才能算。' + o.lack) + '</div>';
    }

    html += UI.bars(o.buckets.map(function (b) {
      return {
        label: b.label,
        value: b.avg === null ? null : Math.round(b.avg),
        sub: b.n + ' 天',
        dim: b.n < Store.SAMPLE_MIN
      };
    }), { cls: 'short' });

    /* 灰柱的含义必须写出来，否则读者不知道它不参与结论 */
    var hasDim = o.buckets.some(function (b) { return b.n > 0 && b.n < Store.SAMPLE_MIN; });
    if (hasDim) {
      html += '<div class="tiny faint mt8">灰柱 = 样本不足（不到 ' + Store.SAMPLE_MIN
            + ' 天），不参与下面的结论。</div>';
    }

    html += '<div class="mt12" style="border-top:1px solid var(--border-soft);padding-top:11px">';

    if (o.total >= Store.SAMPLE_ENOUGH) {
      var s = Store.bucketSentence(o.buckets, o.unit, LIFE_DAYS);
      html += s
        ? '<div class="small">' + UI.esc(s) + '</div>'
        : '<div class="tiny faint">各档样本都太少，还凑不出一句能信的话。</div>';
    } else {
      html += '<div class="tiny faint">样本还少（' + o.total + ' 天），先记满 '
            + Store.SAMPLE_ENOUGH + ' 天再看结论。图先摆着，别急着信。</div>';
    }

    if (o.note) html += '<div class="tiny faint mt8">' + UI.esc(o.note) + '</div>';
    return html + '</div></div>';
  }

  function sleepFocusCard() {
    var samples = Store.sleepToNextFocus(LIFE_DAYS);
    var total = samples.filter(function (s) { return s.x !== null && s.y !== null; }).length;
    return assocCard({
      title: '🌙 睡眠 → 次日专注',
      total: total,
      buckets: Store.bucketStats(samples, Store.SLEEP_BUCKETS),
      unit: ' 分钟',
      lack: '等有睡眠记录和次日专注记录的日子凑齐了，这里会告诉你「睡不够的第二天是不是真的学不动」。',
      note: '只看「当天确实有记录」的日子 —— 没打开应用的那天不算「没专注」。'
    });
  }

  function moodFocusCard() {
    var samples = Store.moodToFocus(LIFE_DAYS);
    var total = samples.filter(function (s) { return s.x !== null && s.y !== null; }).length;
    return assocCard({
      title: '🫧 心情 → 当日专注',
      total: total,
      buckets: Store.bucketStats(samples, Store.moodTerciles(LIFE_DAYS)),
      unit: ' 分钟',
      lack: '每天点一下心情，两周后这里就能看出心情和专注的关系。',
      note: '按你自己的心情分布切成三档（不是固定的 1-2/3/4-5 分），这样每档都有足够的天数。'
    });
  }

  /* ---- 心情月历：按星期对齐，没记录用虚线格（不占色阶） ---- */
  function moodCalendarCard() {
    var ser = Store.moodSeries(LIFE_DAYS);
    var st = Store.moodStats(LIFE_DAYS);

    var html = '<div class="card">'
      + '<div class="card-head"><h3>🫧 心情月历</h3>'
      +   '<span class="spacer"></span>'
      +   '<span class="tiny faint">近 ' + LIFE_DAYS + ' 天</span>'
      + '</div>';

    if (!st.n) {
      return html + UI.empty('🫧', '这 30 天一次心情都没记。去「生活」页点一下今天，月历就有了。') + '</div>';
    }

    var lead = (Store.parseDate(ser[0].date).getDay() + 6) % 7;   /* 周一排第一 */
    var today = Store.dateStr();
    var cells = '';
    for (var i = 0; i < lead; i++) cells += '<span class="moodcal-cell blank"></span>';

    ser.forEach(function (s) {
      var cls = 'moodcal-cell';
      var lab = dayLbl(s.date) + ' · ';
      if (s.value === null) { cls += ' off'; lab += '没记'; }
      else { var mi = moodIdx(s.value); cls += ' l' + (mi + 1); lab += Store.MOOD_LABELS[mi]; }
      if (s.date === today) cls += ' today';
      cells += '<button type="button" class="' + cls + '" title="' + UI.esc(lab) + '" aria-label="' + UI.esc(lab) + '"'
             + ' data-act="moodDay" data-date="' + UI.esc(s.date) + '" style="padding:0"></button>';
    });

    html += '<div class="moodcal">'
      +   '<div class="moodcal-head">'
      +     ['一', '二', '三', '四', '五', '六', '日'].map(function (w) { return '<span>' + w + '</span>'; }).join('')
      +   '</div>'
      +   '<div class="moodcal-grid">' + cells + '</div>'
      + '</div>'
      + '<div class="moodcal-legend mt8"><span>差</span>'
      +   '<span class="moodcal-cell l1"></span><span class="moodcal-cell l2"></span>'
      +   '<span class="moodcal-cell l3"></span><span class="moodcal-cell l4"></span>'
      +   '<span class="moodcal-cell l5"></span><span>好</span>'
      +   '<span class="moodcal-cell off"></span><span>没记（不是 0 分）</span>'
      + '</div>'
      + '<div class="row wrap mt12" style="gap:7px">'
      +   '<span class="tag teal">均分 ' + n1(st.avg).toFixed(1) + '</span>'
      +   '<span class="tag gray">波动 ' + n1(st.sd).toFixed(1) + '</span>'
      +   '<span class="tag gray">记了 ' + st.n + '/' + LIFE_DAYS + ' 天</span>'
      + '</div>';

    if (st.n >= 6) {
      var fmt = function (list) {
        return list.map(function (s) {
          return s.date.slice(5) + ' ' + Store.MOOD_FACES[moodIdx(s.value)];
        }).join('、');
      };
      html += '<div class="mt12 small faint">最好：' + fmt(st.best)
            + '<br>最差：' + fmt(st.worst) + '</div>';
    }
    if (st.n < LIFE_DAYS * 0.5) {
      html += '<div class="tiny faint mt8">只记了 ' + st.n + '/' + LIFE_DAYS
            + ' 天，均分和波动都只代表记过的那几天，别当成整月。</div>';
    }

    return html + '</div>';
  }

  /* ---- 进度：目标 + 书影音 ---- */
  function progressCard() {
    var goals = D().goals.filter(function (g) { return !g.done; })
      .sort(function (a, b) { return Store.goalProgress(b) - Store.goalProgress(a); })
      .slice(0, 3);

    var bs = Store.bookStats();
    var bookTotal = bs.want + bs.reading + bs.done;

    if (!goals.length && !bookTotal) {
      return '<div class="card">'
        + '<div class="card-head"><h3>🎯 进度</h3></div>'
        + UI.empty('🎯', '没设目标，也没记书影音。这两样是「有终点的事」，放上来才看得出推进。')
        + '</div>';
    }

    var goalHtml = '<div class="small faint" style="margin-bottom:9px">目标 · 进行中</div>';
    if (goals.length) {
      goalHtml += '<div class="prow">' + goals.map(function (g) {
        var p = Store.goalProgress(g);
        return '<div>'
          + '<div class="plabel"><span>' + UI.esc(g.title) + '</span>'
          +   '<span class="spacer"></span>'
          +   '<span class="pnum">' + UI.pct(p) + '% · ' + (g.current || 0) + '/' + g.target
          +     (g.unit ? ' ' + UI.esc(g.unit) : '') + '</span></div>'
          + '<div class="pbar" style="margin-top:5px"><div class="pfill" style="width:'
          + Math.round(p * 100) + '%"></div></div>'
          + '</div>';
      }).join('') + '</div>';
    } else {
      goalHtml += '<div class="tiny faint">还没有进行中的目标。</div>';
    }

    var bookHtml = '<div class="small faint" style="margin-bottom:9px">书影音</div>';
    if (bookTotal) {
      bookHtml += '<div class="prow">'
        + '<div class="plabel"><span>读完</span><span class="spacer"></span>'
        +   '<span class="pnum">' + bs.done + ' / ' + bookTotal + '</span></div>'
        + '<div class="pbar" style="margin-top:5px"><div class="pfill" style="width:'
        +   Math.round(bs.done / bookTotal * 100) + '%"></div></div></div>'
        + '<div class="row wrap mt12" style="gap:7px">'
        +   '<span class="tag gray">在读 ' + bs.reading + '</span>'
        +   '<span class="tag gray">想读 ' + bs.want + '</span>'
        +   '<span class="tag gray">读完 ' + bs.done + '</span>'
        + '</div>';
    } else {
      bookHtml += '<div class="tiny faint">书影音还是空的。</div>';
    }

    return '<div class="card">'
      + '<div class="card-head"><h3>🎯 进度</h3></div>'
      + '<div class="grid g2" style="gap:20px">'
      +   '<div>' + goalHtml + '</div>'
      +   '<div>' + bookHtml + '</div>'
      + '</div></div>';
  }

  function lifeDivider() {
    return '<div class="row wrap" style="gap:10px;padding:4px 2px 0">'
      + '<span class="tag teal">关联</span>'
      + '<span class="tag gray">生活</span>'
      + '<span class="tiny faint">下面这些和上面的学习数据是两套口径 —— 一个看「学了多少」，一个看「过得怎么样」</span>'
      + '</div>';
  }

  function moodDayModal(date) {
    var m = Store.moodOn(date);
    var mins = Store.minutesOn(date);
    var log = Store.healthOn(date);
    var sleep = Store.sleepHours(log);

    var body = m
      ? '<div class="row" style="gap:12px">'
        +   '<span class="moodface" style="font-size:34px">' + Store.MOOD_FACES[moodIdx(m.score)] + '</span>'
        +   '<div><div class="bold">' + Store.MOOD_LABELS[moodIdx(m.score)] + '</div>'
        +     '<div class="tiny faint">' + dayLbl(date) + '</div></div>'
        + '</div>'
      : UI.empty('🫧', UI.cnDate(date) + ' 没记心情。');

    body += '<div class="row wrap mt16" style="gap:7px">'
      + '<span class="tag gray">专注 ' + (mins > 0 ? UI.fmtMinutes(mins) : '没专注') + '</span>'
      + '<span class="tag gray">睡眠 ' + (sleep > 0 ? sleep + ' 小时' : '没记') + '</span>'
      + '</div>';

    UI.modal({ title: '当天心情', body: body, footer: false });
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    var d = D();
    /* v23：错题本已下线，判据里不再算 mistakes；老数据里只剩错题的那天会落进「生活那半屏也没有」的分支 */
    var hasStudy = d.pomodoros.length > 0 || d.exams.length > 0;
    /* v22：生活数据也算数据。只记心情和记账的人，以前打开这页只会看到「还没有足够的数据」。
       注意 habits 不能只看数组长度 —— 默认就带 4 个习惯，一次没打卡不算「有数据」 */
    var habitUsed = d.habits.some(function (h) {
      return h.log && Object.keys(h.log).length > 0;
    });
    var hasLife = d.moods.length > 0 || d.health.logs.length > 0
               || d.finance.records.length > 0 || d.diary.length > 0
               || d.books.length > 0 || d.goals.length > 0 || habitUsed;

    if (!hasStudy && !hasLife) {
      return {
        html: '<div class="card">'
          + '<div class="card-head"><h3>📈 分析</h3></div>'
          + UI.empty('📈', '还没有数据。跑一个番茄钟、记一次模考，或者先记下今天的心情 —— 这里会自动长出东西来。')
          + '</div>',
        sub: '数据会随使用自动积累',
        topbar: ''
      };
    }

    /* --- 学习节奏 --- */
    /* 这里的「累计」是考研 + 课业的总专注。
       v21 起两本账分开记，所以下面必须把「其中」标出来 —— 不标的话，
       他会以为这一屏的数字全是给考研的 */
    var rh = rhythm();
    var examTotal = 0, workTotal = 0;
    d.pomodoros.forEach(function (p) {
      if (p.kind === 'work') workTotal += p.minutes; else examTotal += p.minutes;
    });
    var rhythmHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>⏱ 学习节奏</h3>'
      +     '<span class="spacer"></span>'
      +     '<span class="tiny faint">累计 ' + UI.fmtMinutes(rh.total) + '</span>'
      +   '</div>'
      +   '<div class="grid g4" style="gap:14px">'
      +     '<div class="stat"><div class="stat-val" style="color:var(--accent)">' + rh.current
      +       '</div><div class="stat-cap">当前连续天数</div></div>'
      +     '<div class="stat"><div class="stat-val" style="color:var(--purple)">' + rh.longest
      +       '</div><div class="stat-cap">最长连续天数</div></div>'
      +     '<div class="stat"><div class="stat-val">' + rh.activeDays
      +       '</div><div class="stat-cap">有记录的天数</div></div>'
      +     '<div class="stat"><div class="stat-val">' + UI.fmtMinutes(rh.avg)
      +       '</div><div class="stat-cap">日均（按活跃日）</div></div>'
      +   '</div>'
      + '<div class="small faint mt12">其中 考研 ' + UI.fmtMinutes(examTotal)
      +   ' · 课业 ' + UI.fmtMinutes(workTotal) + '（两本账分开记）</div>'
      + '<div class="quote mt16">' + (
          rh.current >= 14 ? '连续 ' + rh.current + ' 天了 —— 这个阶段最该防的不是中断，是疲劳。注意休息。'
          : rh.current >= 5 ? '连续 ' + rh.current + ' 天，节奏不错。稳住比冲猛更重要。'
          : rh.current >= 1 ? '刚开始连起来，前 7 天是最难的，熬过去就成习惯了。'
          : '中断了没关系，今天重新开始就算数。'
        ) + '</div>'
      + '</div>';

    /* --- 时段效率 --- */
    var grid = hourMatrix();
    var maxV = 1;
    grid.forEach(function (row) {
      row.forEach(function (v) { if (v > maxV) maxV = v; });
    });
    var hasHour = d.pomodoros.some(function (p) { return p.at; });

    var hourHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>🕐 时段效率</h3>'
      +     '<span class="spacer"></span>'
      +     '<span class="tiny faint">颜色越深 = 越专注</span>'
      +   '</div>';

    if (!hasHour) {
      hourHtml += UI.empty('🕐', '番茄钟记录里还没有时间戳。用番茄钟计时（而不是手动补录）才能分析时段。');
    } else {
      hourHtml += '<div class="hourgrid">';
      hourHtml += '<div class="hourgrid-row"><span class="hourgrid-label"></span>';
      for (var h = 0; h < 24; h++) {
        hourHtml += '<span class="hourgrid-head">' + (h % 3 === 0 ? h : '') + '</span>';
      }
      hourHtml += '</div>';

      WD.forEach(function (name, wd) {
        hourHtml += '<div class="hourgrid-row"><span class="hourgrid-label">' + name + '</span>';
        for (var hh = 0; hh < 24; hh++) {
          var v = grid[wd][hh];
          var lv = v === 0 ? 0 : Math.max(1, Math.min(4, Math.ceil(v / maxV * 4)));
          hourHtml += '<span class="hourgrid-cell' + (lv ? ' l' + lv : '') + '" title="'
            + name + ' ' + hh + ':00 — ' + v + ' 分钟"></span>';
        }
        hourHtml += '</div>';
      });
      hourHtml += '</div>';

      /* 找出最高效的时段 */
      var best = { v: 0, wd: 0, h: 0 };
      for (var a = 0; a < 7; a++) {
        for (var b = 0; b < 24; b++) {
          if (grid[a][b] > best.v) best = { v: grid[a][b], wd: a, h: b };
        }
      }
      if (best.v > 0) {
        hourHtml += '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:13px">'
          + '<div class="small">你的高效时段：<span class="bold" style="color:var(--accent)">'
          + WD[best.wd] + ' ' + best.h + ':00 前后</span>'
          + '<span class="faint">（累计 ' + UI.fmtMinutes(best.v) + '）</span></div>'
          + '<div class="tiny faint mt8">把最难的科目安排在这个时段，机械性的任务放低谷期。</div>'
          + '</div>';
      }
    }
    hourHtml += '</div>';

    /* --- 投入产出 --- */
    var minsBySub = minutesBySubject();
    var examRate = examRateBySubject();
    var totalAll = 0;
    Object.keys(minsBySub).forEach(function (k) { totalAll += minsBySub[k]; });

    var rows = d.subjects.map(function (s) {
      var mins = minsBySub[s.id] || 0;
      var prog = Store.subjectProgress(s);
      var er = examRate[s.id];
      return { sub: s, mins: mins, prog: prog, exam: er };
    }).filter(function (r) { return r.mins > 0 || r.prog > 0; })
      .sort(function (a, b) { return b.mins - a.mins; });

    var roiHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>⚖️ 投入 vs 产出</h3>'
      +     '<span class="spacer"></span>'
      +     '<span class="tiny faint">时间投入 / 掌握度 / 模考得分率</span>'
      +   '</div>';

    if (!rows.length) {
      roiHtml += UI.empty('⚖️', '还没有各科投入数据。用番茄钟时选上科目，这里才能对比。');
    } else {
      roiHtml += rows.map(function (r) {
        var share = totalAll ? r.mins / totalAll : 0;
        var col = UI.safeColor(r.sub.color, 'var(--accent)');
        return '<div class="mt12" style="padding-bottom:12px;border-bottom:1px solid var(--border-soft)">'
          + '<div class="row" style="gap:9px">'
          +   '<span style="color:' + col + ';font-weight:600">'
          +     UI.esc(r.sub.icon || '') + ' ' + UI.esc(r.sub.name) + '</span>'
          +   '<span class="spacer"></span>'
          +   '<span class="small faint">' + UI.fmtMinutes(r.mins)
          +     ' · 占 ' + UI.pct(share) + '%</span>'
          + '</div>'
          + '<div class="grid g2 mt8" style="gap:12px">'
          +   '<div><div class="tiny faint mb8">掌握度 ' + UI.pct(r.prog) + '%</div>'
          +     UI.bar(r.prog, col, 'thin') + '</div>'
          +   '<div><div class="tiny faint mb8">模考得分率 '
          +     (r.exam === undefined ? '—' : UI.pct(r.exam) + '%') + '</div>'
          +     (r.exam === undefined ? '<div class="bar thin"></div>' : UI.bar(r.exam, 'var(--amber)', 'thin'))
          +   '</div>'
          + '</div>'
          + '</div>';
      }).join('');

      /* 找出投入多但掌握度仍偏低（<75%）的科目，已高掌握度的科目不误报 */
      var worst = null;
      rows.forEach(function (r) {
        if (r.mins < 120 || r.prog >= 0.75) return;
        var eff = r.prog / (r.mins / 60);
        if (!worst || eff < worst.eff) worst = { r: r, eff: eff };
      });
      if (worst) {
        roiHtml += '<div class="mt16 quote">'
          + '<span class="bold">' + UI.esc(worst.r.sub.name) + '</span> 投入了 '
          + UI.fmtMinutes(worst.r.mins) + '，掌握度只有 ' + UI.pct(worst.r.prog) + '%。'
          + '如果这个比例持续偏低，多半不是时间不够，是方法要换 —— 比如从「被动看课」改成「先做题再回看」。'
          + '</div>';
      }
    }
    roiHtml += '</div>';

    /* --- 掌握度雷达 --- */
    var radarItems = d.subjects.map(function (s) {
      return { label: s.name, value: Store.subjectProgress(s) };
    }).filter(function (x) { return x.label; });

    var radarHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>◈ 掌握度分布</h3>'
      +     '<span class="spacer"></span>'
      +     '<span class="tiny faint">整体 ' + UI.pct(Store.overallProgress()) + '%</span>'
      +   '</div>'
      + radar(radarItems, { size: 270 })
      + '<div class="row wrap mt12" style="gap:7px;justify-content:center">'
      +   radarItems.map(function (r) {
            return '<span class="tag gray">' + UI.esc(r.label) + ' ' + UI.pct(r.value) + '%</span>';
          }).join('')
      + '</div>'
      + '<div class="mt12 small faint center">形状越接近正多边形，说明各科越均衡；某个角塌下去就是短板</div>'
      + '</div>';

    /* ---- 拼接：学习 / 生活 各自成段，缺一段就不摆那一段 ---- */
    var L = Store.lifeSummary(LIFE_DAYS);

    var studyHtml = rhythmHtml
      + '<div class="grid">' + hourHtml + '</div>'
      + '<div class="grid g-2-1">' + roiHtml + radarHtml + '</div>';

    var studyHint = '<div class="card">'
      + '<div class="card-head"><h3>⏱ 学习</h3></div>'
      + UI.empty('⏱', '还没有学习记录。跑一个番茄钟或记一次模考，学习这一半就会长出来。')
      + '</div>';

    var lifeDetail = lifeDivider()
      + '<div class="grid g2">' + sleepFocusCard() + moodFocusCard() + '</div>'
      + moodCalendarCard()
      + progressCard();

    var lifeHint = '<div class="card">'
      + '<div class="card-head"><h3>🌿 生活</h3></div>'
      + UI.empty('🌿', '还没有生活数据。记一次心情、一笔支出或一晚睡眠，这里就会有月历和关联。')
      + '</div>';

    var body;
    if (hasLife && hasStudy) {
      body = lifeSummaryCard(L) + studyHtml + lifeDetail;
    } else if (hasLife) {
      /* 只记生活的人：别让「还没有学习记录」卡在生活摘要和月历中间 */
      body = lifeSummaryCard(L) + lifeDetail + studyHint;
    } else {
      body = lifeHint + studyHtml;
    }

    if (global.Awards && global.Awards.renderCard) {
      body += global.Awards.renderCard();
    }

    var subTxt = [];
    if (hasStudy) {
      subTxt.push('累计 ' + UI.fmtMinutes(rh.total));
      subTxt.push('模考 ' + d.exams.length + ' 次');
    }
    if (L.mood.avg !== null) subTxt.push('心情均 ' + n1(L.mood.avg).toFixed(1));
    if (L.sleep.avg !== null) subTxt.push('睡眠均 ' + n1(L.sleep.avg).toFixed(1) + 'h');

    return {
      html: '<div class="grid" style="gap:16px">' + body + '</div>',
      sub: subTxt.join(' · ') || '数据会随使用自动积累',
      topbar: '<button type="button" class="btn sm" data-act="monthReport">📑 月度复盘</button>'
        + '<button type="button" class="btn sm" data-act="anaReport">导出分析报告</button>'
    };
  }

  /* ---------------- 报告导出 ---------------- */
  function bucketMd(title, buckets, n, unit) {
    if (n < Store.SAMPLE_MIN) {
      return '### ' + title + '\n\n（可比天数只有 ' + n + ' 天，还不够算）\n\n';
    }
    var out = '### ' + title + '\n\n'
      + buckets.map(function (b) {
          return '- ' + b.label + '：' + (b.avg === null ? '—' : Math.round(b.avg) + ' ' + unit)
               + '（' + b.n + ' 天）';
        }).join('\n') + '\n\n';
    if (n >= Store.SAMPLE_ENOUGH) {
      var s = Store.bucketSentence(buckets, ' ' + unit, LIFE_DAYS);
      if (s) out += '> ' + s + '\n\n';
    } else {
      out += '> 样本还少（' + n + ' 天），先不下结论。\n\n';
    }
    return out;
  }

  function lifeReportMd() {
    var L = Store.lifeSummary(LIFE_DAYS);
    var st = Store.moodStats(LIFE_DAYS);
    var s2f = Store.sleepToNextFocus(LIFE_DAYS);
    var m2f = Store.moodToFocus(LIFE_DAYS);
    var s2fN = s2f.filter(function (s) { return s.x !== null && s.y !== null; }).length;
    var m2fN = m2f.filter(function (s) { return s.x !== null && s.y !== null; }).length;
    var bs = Store.bookStats();

    var out = '## 生活（近 ' + LIFE_DAYS + ' 天）\n\n'
      + '- 心情均分：' + (L.mood.avg === null
          ? '没记录' : n1(L.mood.avg).toFixed(1) + '（' + L.mood.n + ' 天）') + '\n'
      + '- 平均睡眠：' + (L.sleep.avg === null
          ? '没记录' : n1(L.sleep.avg).toFixed(1) + ' 小时（' + L.sleep.n + ' 天，其中 '
            + L.sleep.ok + ' 天满 7 小时）') + '\n'
      + '- 支出：¥' + Math.round(L.expense.total) + '（' + L.expense.n + ' 天有记录）\n'
      + '- 习惯坚持率：' + (L.habit.rate === null
          ? '还没设习惯' : Math.round(L.habit.rate * 100) + '%（' + L.habit.done + '/' + L.habit.total + '）') + '\n'
      + '- 书影音：读完 ' + bs.done + ' · 在读 ' + bs.reading + ' · 想读 ' + bs.want + '\n\n';

    if (st.n >= 6) {
      var fmt = function (list) {
        return list.map(function (s) { return s.date.slice(5) + ' ' + Store.MOOD_LABELS[moodIdx(s.value)]; }).join('、');
      };
      out += '- 最好的三天：' + fmt(st.best) + '\n- 最差的三天：' + fmt(st.worst) + '\n\n';
    }

    out += bucketMd('睡眠 → 次日专注', Store.bucketStats(s2f, Store.SLEEP_BUCKETS), s2fN, '分钟');
    out += bucketMd('心情 → 当日专注', Store.bucketStats(m2f, Store.moodTerciles(LIFE_DAYS)), m2fN, '分钟');
    return out;
  }

  function exportReport() {
    var d = D();
    var rh = rhythm();
    var rhExam = 0, rhWork = 0;
    d.pomodoros.forEach(function (p) {
      if (p.kind === 'work') rhWork += p.minutes; else rhExam += p.minutes;
    });
    var minsBySub = minutesBySubject();
    var examRate = examRateBySubject();
    var grid = hourMatrix();

    var best = { v: 0, wd: 0, h: 0 };
    for (var a = 0; a < 7; a++) {
      for (var b = 0; b < 24; b++) {
        if (grid[a][b] > best.v) best = { v: grid[a][b], wd: a, h: b };
      }
    }

    var md = '# 分析报告\n\n> 导出自「日常」 · ' + Store.dateStr() + '\n\n'
      + '## 学习节奏\n\n'
      + '- 累计专注：' + UI.fmtMinutes(rh.total) + '\n'
      + '- 其中：考研 ' + UI.fmtMinutes(rhExam) + ' · 课业 ' + UI.fmtMinutes(rhWork) + '\n'
      + '- 当前连续：' + rh.current + ' 天\n'
      + '- 最长连续：' + rh.longest + ' 天\n'
      + '- 有记录的天数：' + rh.activeDays + ' 天\n'
      + '- 活跃日日均：' + UI.fmtMinutes(rh.avg) + '\n\n'
      + '## 时段效率\n\n'
      + (best.v ? '- 高效时段：' + WD[best.wd] + ' ' + best.h + ':00 前后（累计 ' + UI.fmtMinutes(best.v) + '）\n\n' : '（缺少时间戳数据）\n\n')
      + '## 各科投入与掌握\n\n'
      + '| 科目 | 投入时长 | 掌握度 | 模考得分率 |\n| --- | --- | --- | --- |\n'
      + d.subjects.map(function (s) {
          var m = minsBySub[s.id] || 0;
          var e = examRate[s.id];
          return '| ' + s.name + ' | ' + UI.fmtMinutes(m) + ' | '
            + UI.pct(Store.subjectProgress(s)) + '% | '
            + (e === undefined ? '—' : UI.pct(e) + '%') + ' |';
        }).join('\n') + '\n\n'
      + '## 模考趋势\n\n'
      + (d.exams.length
          ? d.exams.slice().sort(function (x, y) { return String(x.date || '').localeCompare(String(y.date || '')); })
              .map(function (e) {
                return '- ' + e.date + ' ' + e.name + '：' + e.score + ' / ' + e.fullScore;
              }).join('\n') + '\n\n'
          : '（暂无模考记录）\n\n')
      + lifeReportMd();

    UI.download('分析报告_' + Store.dateStr() + '.md', md);
    UI.toast('报告已导出', 'ok');
  }

  /* ---------------- 挂载 ---------------- */
  function mount(root) {
    function onAct(e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.getAttribute('data-act');

      if (act === 'anaReport') { exportReport(); return; }
      if (act === 'monthReport') {
        if (global.Awards && global.Awards.openMonthlyReportModal) global.Awards.openMonthlyReportModal();
        return;
      }

      /* 摘要里的四个数字：跳到生活页，并滚到对应的那张卡 */
      if (act === 'jumpLife') {
        var to = btn.getAttribute('data-to');
        if (global.App && global.App.go) global.App.go('life');
        var el = to ? document.getElementById(to) : null;
        if (el && el.scrollIntoView) {
          setTimeout(function () {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        }
        return;
      }

      if (act === 'moodDay') { moodDayModal(btn.getAttribute('data-date')); }
    }
    root.onclick = onAct;
    var tb = document.getElementById('topbarRight');
    if (tb) tb.onclick = onAct;
    /* 视图级键盘处理器由 App.render 统一清空，不再手工置 null */
  }

  global.Analytics = {
    render: render,
    mount: mount,
    exportReport: exportReport,
    LIFE_DAYS: LIFE_DAYS,
    __hourMatrix: hourMatrix,
    __minutesBySubject: minutesBySubject,
    __minutesByWork: minutesByWork,
    __rhythm: rhythm,
    /* 生活仪表盘（v22）：给 verify.js 单测用 */
    __lifeSummaryCard: lifeSummaryCard,
    __sleepFocusCard: sleepFocusCard,
    __moodFocusCard: moodFocusCard,
    __moodCalendarCard: moodCalendarCard,
    __progressCard: progressCard,
    __lifeReportMd: lifeReportMd,
    __moodDayModal: moodDayModal
  };
})(window);
