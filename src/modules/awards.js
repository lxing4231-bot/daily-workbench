/* ============================================================
   awards.js — 成长等级 · 成就勋章馆 · 月度深度复盘报告
   全部基于真实行为数据实时计算，零虚构数据，激励持续记录与专注
   ============================================================ */
(function (global) {
  'use strict';

  function D() { return Store.data; }

  var RANKS = [
    { lv: 1, xp: 0,    title: '启程学徒',   ico: '🌱' },
    { lv: 2, xp: 120,  title: '自律萌芽',   ico: '🌿' },
    { lv: 3, xp: 320,  title: '稳定行者',   ico: '🔥' },
    { lv: 4, xp: 700,  title: '深度专注者', ico: '⚡' },
    { lv: 5, xp: 1400, title: '节奏掌控师', ico: '🧭' },
    { lv: 6, xp: 2600, title: '知行合一者', ico: '💎' },
    { lv: 7, xp: 4500, title: '全能掌舵者', ico: '🌟' }
  ];

  function computeMetrics() {
    var d = D();
    var totalMin = 0;
    (d.pomodoros || []).forEach(function (p) { totalMin += (Number(p.minutes) || 0); });
    var doneTasks = (d.tasks || []).filter(function (t) { return t.done; }).length;
    var diaries = (d.diary || []).length;
    var notes = (d.notes || []).length;
    var finCount = (d.finance && d.finance.records ? d.finance.records.length : 0);
    var moods = (d.moods || []).length;
    var sleepGood = (d.health && d.health.logs ? d.health.logs : []).filter(function (l) {
      return Store.sleepHours(l) >= 7;
    }).length;
    var booksDone = (d.books || []).filter(function (b) { return b.status === 'done'; }).length;
    var goalsDone = (d.goals || []).filter(function (g) { return g.done; }).length;
    var exams = (d.exams || []).length;
    var flashcardsMastered = (d.flashcards || []).filter(function (c) { return (c.reps || 0) >= 2; }).length;
    var maxHabitStreak = 0;
    (d.habits || []).forEach(function (h) {
      var st = Store.streakOf(h);
      if (st > maxHabitStreak) maxHabitStreak = st;
    });
    var savingsDone = (d.savings || []).filter(function (s) { return s.saved >= s.target; }).length;
    var blocksDone = (d.timeBlocks || []).filter(function (b) { return b.done; }).length;

    /* 经验值公式：每 10 分钟专注 +5 XP，完成任务 +8，写日记 +15，记账 +3，模考 +30，看完书 +40，掌握闪卡 +10 */
    var xp = Math.floor(totalMin / 10) * 5
      + doneTasks * 8
      + diaries * 15
      + notes * 4
      + finCount * 3
      + moods * 5
      + sleepGood * 6
      + booksDone * 40
      + goalsDone * 50
      + exams * 30
      + flashcardsMastered * 10
      + blocksDone * 10
      + savingsDone * 60;

    var curRank = RANKS[0], nextRank = RANKS[1] || null;
    for (var i = 0; i < RANKS.length; i++) {
      if (xp >= RANKS[i].xp) {
        curRank = RANKS[i];
        nextRank = RANKS[i + 1] || null;
      }
    }
    var pct = nextRank
      ? Math.max(0, Math.min(1, (xp - curRank.xp) / Math.max(1, nextRank.xp - curRank.xp)))
      : 1;

    var badges = [
      { id: 'b_pomo1',   ico: '🍅', name: '第一颗番茄',   desc: '累计专注满 25 分钟',      cur: totalMin,   target: 25,   unit: '分' },
      { id: 'b_pomo10h', ico: '⏱️', name: '十小时深潜',   desc: '累计专注满 10 小时',      cur: Math.round(totalMin / 60), target: 10, unit: 'h' },
      { id: 'b_pomo100', ico: '🔥', name: '百小时淬炼',   desc: '累计专注满 100 小时',     cur: Math.round(totalMin / 60), target: 100, unit: 'h' },
      { id: 'b_task10',  ico: '✅', name: '清单收割者',   desc: '累计完成 10 项任务',      cur: doneTasks,  target: 10,   unit: '项' },
      { id: 'b_task100', ico: '🏆', name: '百事落地',     desc: '累计完成 100 项任务',     cur: doneTasks,  target: 100,  unit: '项' },
      { id: 'b_diary7',  ico: '📖', name: '时光记录者',   desc: '累计写下 7 篇日记',       cur: diaries,    target: 7,    unit: '篇' },
      { id: 'b_diary30', ico: '✍️', name: '月度编年史',   desc: '累计写下 30 篇日记',      cur: diaries,    target: 30,   unit: '篇' },
      { id: 'b_fin20',   ico: '💰', name: '明明白白花钱', desc: '累计记账 20 笔',          cur: finCount,   target: 20,   unit: '笔' },
      { id: 'b_sleep7',  ico: '🌙', name: '七小时守护',   desc: '累计 7 天睡眠满 7 小时',  cur: sleepGood,  target: 7,    unit: '天' },
      { id: 'b_mood14',  ico: '🌤️', name: '情绪观察家',   desc: '累计记录 14 天心情',      cur: moods,      target: 14,   unit: '天' },
      { id: 'b_habit7',  ico: '⚡', name: '七日连胜',     desc: '任意习惯连续打卡 7 天',   cur: maxHabitStreak, target: 7, unit: '天' },
      { id: 'b_book3',   ico: '📚', name: '精神食粮',     desc: '看完 3 本书或影音',       cur: booksDone,  target: 3,    unit: '部' },
      { id: 'b_exam3',   ico: '📝', name: '实战老兵',     desc: '完整记录 3 次模考',       cur: exams,      target: 3,    unit: '次' },
      { id: 'b_card10',  ico: '🃏', name: '记忆大师',     desc: '10 张闪卡通过 2 轮复习',  cur: flashcardsMastered, target: 10, unit: '张' },
      { id: 'b_tb5',     ico: '⏰', name: '时间建筑师',   desc: '完成 5 个时间块日程',     cur: blocksDone, target: 5,    unit: '块' },
      { id: 'b_sav1',    ico: '🐷', name: '梦想储蓄家',   desc: '达成 1 个攒钱罐目标',     cur: savingsDone, target: 1,   unit: '个' }
    ].map(function (b) {
      b.unlocked = b.cur >= b.target;
      b.pct = Math.max(0, Math.min(1, b.cur / Math.max(1, b.target)));
      return b;
    });

    var unlockedCount = badges.filter(function (b) { return b.unlocked; }).length;
    return {
      xp: xp,
      rank: curRank,
      nextRank: nextRank,
      pct: pct,
      badges: badges,
      unlockedCount: unlockedCount
    };
  }

  function renderCard() {
    var m = computeMetrics();
    return ''
      + '<div class="card">'
      +   '<div class="card-head">'
      +     '<h3>🏆 成长等级与成就勋章馆</h3>'
      +     '<span class="tag purple">Lv.' + m.rank.lv + ' ' + m.rank.ico + ' ' + m.rank.title + '</span>'
      +     '<span class="spacer"></span>'
      +     '<span class="tiny faint">已解锁 ' + m.unlockedCount + ' / ' + m.badges.length + ' 枚 · ' + m.xp + ' XP</span>'
      +   '</div>'
      +   '<div class="row small mb8">'
      +     '<span>' + (m.nextRank ? ('距下一级「' + m.nextRank.ico + ' ' + m.nextRank.title + '」还差 ' + (m.nextRank.xp - m.xp) + ' XP') : '已达最高称号，继续保持节奏！') + '</span>'
      +     '<span class="spacer"></span>'
      +     '<span class="faint">' + Math.round(m.pct * 100) + '%</span>'
      +   '</div>'
      +   '<div class="mb12">' + UI.bar(m.pct, 'var(--purple)', 'thick') + '</div>'
      +   '<div class="badge-grid">'
      +     m.badges.map(function (b) {
              return '<div class="badge-card' + (b.unlocked ? '' : ' locked') + '">'
                + '<div class="row"><span class="badge-ico">' + b.ico + '</span><span class="spacer"></span>'
                +   '<span class="tiny ' + (b.unlocked ? 'bold' : 'faint') + '" style="color:' + (b.unlocked ? 'var(--amber)' : '') + '">'
                +   (b.unlocked ? '已解锁' : (Math.min(b.cur, b.target) + '/' + b.target + b.unit)) + '</span></div>'
                + '<div class="badge-name">' + UI.esc(b.name) + '</div>'
                + '<div class="badge-desc">' + UI.esc(b.desc) + '</div>'
                + '<div class="mt4">' + UI.bar(b.pct, b.unlocked ? 'var(--amber)' : 'var(--accent)', 'thin') + '</div>'
                + '</div>';
            }).join('')
      +   '</div>'
      + '</div>';
  }

  function openAwardsModal() {
    UI.modal({
      title: '🏆 成长成就馆',
      sub: '每一次专注、打卡、记账与写日记都会沉淀成你的成长轨迹',
      wide: true,
      body: renderCard(),
      submitText: '继续加油',
      cancelText: null,
      onSubmit: function () {}
    });
  }

  /* ---------------- 月度深度复盘报告 ---------------- */
  function buildMonthlyMarkdown(ym) {
    var d = D();
    ym = ym || Store.dateStr().slice(0, 7);
    var inMonth = function (dt) { return String(dt || '').slice(0, 7) === ym; };

    var pomos = (d.pomodoros || []).filter(function (p) { return inMonth(p.date); });
    var examMin = 0, workMin = 0;
    var activeDaysSet = {};
    pomos.forEach(function (p) {
      activeDaysSet[p.date] = true;
      if (p.kind === 'work') workMin += (Number(p.minutes) || 0);
      else examMin += (Number(p.minutes) || 0);
    });
    var totalMin = examMin + workMin;

    var tasks = (d.tasks || []).filter(function (t) { return inMonth(t.date); });
    var doneTasks = tasks.filter(function (t) { return t.done; });

    var fin = Store.financeOfMonth(ym);
    var topCats = Object.keys(fin.byCategory || {}).map(function (k) {
      return { k: k, v: fin.byCategory[k] };
    }).sort(function (a, b) { return b.v - a.v; }).slice(0, 5);

    var healthLogs = (d.health && d.health.logs || []).filter(function (l) { return inMonth(l.date); });
    var sleeps = healthLogs.map(function (l) { return Store.sleepHours(l); }).filter(function (v) { return v > 0; });
    var avgSleep = sleeps.length ? (sleeps.reduce(function (a, b) { return a + b; }, 0) / sleeps.length) : 0;
    var exerciseTotal = healthLogs.reduce(function (a, l) { return a + (Number(l.exerciseMin) || 0); }, 0);

    var moods = (d.moods || []).filter(function (m) { return inMonth(m.date); });
    var avgMood = moods.length ? (moods.reduce(function (a, m) { return a + (Number(m.score) || 0); }, 0) / moods.length) : 0;

    var diaries = (d.diary || []).filter(function (x) { return inMonth(x.date); });
    var diaryChars = diaries.reduce(function (a, x) { return a + String(x.content || '').length; }, 0);
    var exams = (d.exams || []).filter(function (e) { return inMonth(e.date); });
    var books = (d.books || []).filter(function (b) { return b.finishedAt && inMonth(b.finishedAt); });
    var m = computeMetrics();

    var lines = [
      '# ' + ym + ' 月度深度复盘报告',
      '',
      '> 导出自「日常 · 小宝工作台」 · 当前成长等级：Lv.' + m.rank.lv + ' ' + m.rank.ico + ' ' + m.rank.title + '（' + m.xp + ' XP）',
      '',
      '## 1. 学习与专注',
      '- 本月总专注：**' + UI.fmtMinutes(totalMin) + '**（考研 ' + UI.fmtMinutes(examMin) + ' · 课业 ' + UI.fmtMinutes(workMin) + '）',
      '- 有专注记录天数：' + Object.keys(activeDaysSet).length + ' 天',
      '- 任务完成：' + doneTasks.length + ' / ' + tasks.length + (tasks.length ? '（完成率 ' + Math.round(doneTasks.length / tasks.length * 100) + '%）' : ''),
      exams.length
        ? '- 模考记录：' + exams.map(function (e) { return e.name + ' ' + e.score + '/' + e.fullScore; }).join('；')
        : '- 模考记录：本月暂无',
      '',
      '## 2. 财务收支',
      '- 本月支出：**¥' + fin.expense.toFixed(2) + '** · 收入：¥' + fin.income.toFixed(2) + ' · 结余：¥' + (fin.income - fin.expense).toFixed(2),
      topCats.length
        ? '- 支出分类 Top ' + topCats.length + '：' + topCats.map(function (c) { return c.k + ' ¥' + c.v.toFixed(0); }).join(' · ')
        : '- 支出分类：本月暂无支出',
      '',
      '## 3. 身体、心情与沉淀',
      '- 平均睡眠：' + (avgSleep ? avgSleep.toFixed(1) + ' 小时（记了 ' + sleeps.length + ' 天）' : '暂无记录'),
      '- 累计运动：' + exerciseTotal + ' 分钟',
      '- 平均心情：' + (avgMood ? avgMood.toFixed(1) + ' / 5（记了 ' + moods.length + ' 天）' : '暂无记录'),
      '- 写日记：' + diaries.length + ' 篇（共 ' + diaryChars + ' 字）',
      books.length ? '- 看完书影音：' + books.map(function (b) { return '《' + b.title + '》'; }).join('、') : '- 看完书影音：本月暂无',
      '',
      '## 4. 下月一句话寄语',
      '- 把最重要的那件事排进每天第一个时间块，其余顺其自然。'
    ];
    return lines.join('\n');
  }

  function openMonthlyReportModal(ym) {
    ym = ym || Store.dateStr().slice(0, 7);
    var md = buildMonthlyMarkdown(ym);
    UI.modal({
      title: '📑 月度深度复盘 · ' + ym,
      sub: '汇总学习专注、财务收支、作息心情与阅读日记',
      wide: true,
      body: '<div class="row mb8"><span class="spacer"></span>'
        + '<button type="button" class="btn sm" data-mrep="copy">📋 复制全文</button></div>'
        + '<pre class="mono small" style="white-space:pre-wrap;line-height:1.8;margin:0">' + UI.esc(md) + '</pre>',
      submitText: '导出 Markdown',
      cancelText: '关闭',
      onSubmit: function () {
        UI.download('月报_' + ym + '.md', md);
        UI.toast('月度报告已导出', 'ok');
      }
    });
    UI.onModalClick(function (e) {
      if (e.target.closest('[data-mrep="copy"]')) {
        var ok = UI.copy(md);
        UI.toast(ok ? '已复制月报到剪贴板' : '复制失败', ok ? 'ok' : 'err');
      }
    });
  }

  global.Awards = {
    computeMetrics: computeMetrics,
    renderCard: renderCard,
    openAwardsModal: openAwardsModal,
    buildMonthlyMarkdown: buildMonthlyMarkdown,
    openMonthlyReportModal: openMonthlyReportModal
  };
})(window);
