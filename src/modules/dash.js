/* ============================================================
   dash.js — 今日（含时光机：可回看任意一天）
   一屏看到：学习 · 金钱 · 身体 · 心情 · 重要的事
   ============================================================ */
(function (global) {
  'use strict';

  function D() { return Store.data; }

  /* 时光机状态：null = 停留在今天；否则为正在查看的日期 */
  var viewDate = null;

  /* 任务标签：考研任务挂科目，课业任务挂分类，杂事一个灰标。
     v21 起三种类型并存，别再拿「不是 life 就是考研」来套 */
  function taskTag(t) {
    if (t.type === 'life') return '<span class="tag gray">杂事</span>';
    if (t.type === 'work') {
      var w = Store.workById(t.workId);
      return '<span class="tag teal">🧩 ' + UI.esc(w ? w.name : '课业') + '</span>';
    }
    return UI.subjectTag(Store.subjectById(t.subjectId));
  }

  function expenseOn(date) {
    var s = 0;
    D().finance.records.forEach(function (r) {
      if (r && r.date === date && r.type !== 'income') s += (Number(r.amount) || 0);
    });
    return s;
  }

  function hasFinanceOn(date) {
    return (D().finance && D().finance.records || []).some(function (r) { return r && r.date === date; });
  }

  function moodIdx(score) {
    return Math.max(0, Math.min(4, Math.round(Number(score) || 3) - 1));
  }

  function greeting() {
    var h = new Date().getHours();
    if (h < 5) return '夜深了';
    if (h < 9) return '早上好';
    if (h < 12) return '上午好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    if (h < 22) return '晚上好';
    return '夜深了';
  }

  /* 相对今天的说法：今天 / 昨天 / 前天 / 明天 / N 天前 / N 天后 */
  function relLabel(day, today) {
    var diff = Store.dayDiff(day, today);
    if (diff === 0) return '今天';
    if (diff === -1) return '昨天';
    if (diff === -2) return '前天';
    if (diff === 1) return '明天';
    if (diff < 0) return Math.abs(diff) + ' 天前';
    return diff + ' 天后';
  }

  /* ---------------- 每日标语 ----------------
     以前只有 8 条、按「几号 % 8」取 —— 8 天一循环，而且每月同一天永远是同一句，
     用两周就腻了。现在：
       · 8 个主题各 8 条，共 64 条
       · 「第几天」是从固定起点算的**绝对天数**（不是「几号」）——
         不会跨月回到开头，也不会因为换了月份就重播
       · 没状态时在**整池 64 条**里按天顺序推进 → 连续 64 天不重样，相邻两天必不同
       · 那天有明显状态（没睡够 / 心情差 / 花超了 / 专注达标 / 习惯打卡）时，
         池子换成「对应主题 + 当天轮换主题」共 16 条 → 内容跟今天有关，仍逐日推进
       · 「换一句」手动兜底，偏移记在 sessionStorage（当天有效，跨天自动归零）
  */
  var QUOTES = {
    focus: [
      '别追求完美，追求完成。',
      '今天推进一点点，比计划一大堆强。',
      '状态不好就做最简单的那件事，动起来比想清楚更快。',
      '番茄钟不是计时器，是「这段时间只干这一件事」的承诺。',
      '开始那五分钟最难，熬过去就顺了。',
      '你不必今天学会全部，只要今天比昨天多会一点。',
      '计划是用来改的，不是用来供着的。',
      '难题别攒着，攒到最后会变成一整座山。'
    ],
    sleep: [
      '睡够了，效率自己会回来。',
      '熬夜换来的时长，第二天要连本带利还回去。',
      '困了就睡，不是你不够努力，是身体在算账。',
      '早睡这件事比早起难，也比早起值。',
      '一天睡够七小时，比多做两套题划算。',
      '咖啡能顶一小时，顶不了一周。',
      '别用「再看一集」换掉明天的状态。',
      '身体不响的时候你感觉不到它，它一响什么都干不了。'
    ],
    money: [
      '钱花在哪，比花了多少更重要。',
      '记一笔只要五秒，事后回想要半小时。',
      '想买的东西先放三天，三天后还想要，再买。',
      '不是不能花，是要知道花在哪。',
      '外卖一个月能吃掉一张车票，账本会告诉你。',
      '收入决定上限，支出决定底线。',
      '记账不会让你变省钱，但会让你不再糊里糊涂。',
      '大钱小钱都记上，你的习惯藏在里面。'
    ],
    mood: [
      '情绪也是数据，别忽略它。',
      '心情差就是差，不用急着好起来，先记下来。',
      '你不是懒，你只是这段时间有点累。',
      '情绪不用被解决，它需要被看见。',
      '低落的时候别做重大决定，先睡一觉。',
      '允许自己有安静的日子，不是每一天都要积极。',
      '记下难熬的那天，以后回头看，你会知道自己是怎么过来的。',
      '今天不想说话也可以，写下来就行。'
    ],
    record: [
      '记录的意义不是打卡，是让你看见自己在往前走。',
      '没记录的日子不是白过，只是你后来会想不起来。',
      '复盘不是责怪自己，是给下次省点力气。',
      '你不需要记住所有事，只需要能查到。',
      '写下来，脑子就能空出来干别的。',
      '一篇日记，是留给以后自己的线索。',
      '今天有什么值得记的？一句话也算。',
      '数据不会说谎，它只是需要你先记下来。'
    ],
    habit: [
      '连续三天的力量，比三天打鱼大得多。',
      '断了不要紧，明天接上就行 —— 别重开。',
      '习惯不靠意志力，靠的是「顺手」。',
      '把要做的放在看得见的地方，比下决心有用。',
      '坚持不等于每天都做，等于断了还愿意回来。',
      '一次做五分钟，好过计划一小时。',
      '你不需要更自律，你需要更小的门槛。',
      '一天落下的，一天补回来就好，别记仇。'
    ],
    rest: [
      '休息不是偷懒，是补给。',
      '一天什么都不干，也没有对不起谁。',
      '会歇的人才能跑长路。',
      '别把「休息」也变成一项任务。',
      '该停的时候就停，明天的你会谢谢今天的你。',
      '散步二十分钟，比刷手机一小时更能回血。',
      '你在养一盆花，不是在拧一颗螺丝。',
      '弦绷太紧会断，松一点才拉得响。'
    ],
    life: [
      '重要的日子记得记，记着记着就攒成了一年。',
      '天气好就出去走两步，数据不会因为你在外面而变差。',
      '好好吃一顿饭，也是今天做成的一件事。',
      '喝水这种小事，记一次比想十次有用。',
      '你不是在打卡，你是在过日子。',
      '生活不是待办清单，偶尔空着也挺好。',
      '慢一点没关系，方向对就行。',
      '今天做成了一件事，就够本了。'
    ]
  };
  var QUOTE_KEYS = Object.keys(QUOTES);
  /* 固定起点（UTC），用来把日期换成「绝对天数」 */
  var QUOTE_EPOCH = Date.UTC(2026, 0, 1);

  function mod(a, n) { return ((a % n) + n) % n; }

  function dayNumber(day) {
    var t = Date.parse(String(day) + 'T00:00:00Z');
    if (isNaN(t)) return 0;
    return Math.round((t - QUOTE_EPOCH) / 86400000);
  }

  /* 「换一句」的偏移：按天记在 sessionStorage，当天有效，跨天自动归零 */
  var SKIP_KEY = 'aaaai.motto.skip';
  function readSkip(day) {
    try {
      var o = JSON.parse(global.sessionStorage.getItem(SKIP_KEY) || 'null');
      return (o && o.day === day && typeof o.n === 'number') ? (o.n | 0) : 0;
    } catch (e) { return 0; }
  }
  function bumpSkip(day) {
    var n = readSkip(day) + 1;
    try { global.sessionStorage.setItem(SKIP_KEY, JSON.stringify({ day: day, n: n })); } catch (e) {}
    return n;
  }

  /* 当天状态 → 主题。只在信号明确时覆盖，优先级从上到下 */
  function quoteTheme(ctx) {
    if (!ctx) return '';
    if (ctx.sleep && ctx.sleep < 6.5) return 'sleep';
    var ms = ctx.mood && ctx.mood.score;
    if (ms && ms <= 2) return 'mood';
    if (ctx.expense >= 200) return 'money';
    if (ctx.goal > 0 && ctx.minutes >= ctx.goal) return 'rest';
    if (ctx.habits >= 3) return 'habit';
    return '';
  }

  function flatQuotes() {
    var out = [];
    QUOTE_KEYS.forEach(function (k) { out = out.concat(QUOTES[k]); });
    return out;
  }

  function quoteOfDay(day, ctx) {
    var n = dayNumber(day) + readSkip(day);
    var th = quoteTheme(ctx);
    var pool;
    if (th) {
      /* 有状态：今天的主题 + 当天轮换到的主题（同一个就不重复加）→ 池子 16 条 */
      var rk = QUOTE_KEYS[mod(n, QUOTE_KEYS.length)];
      pool = rk === th ? QUOTES[th] : QUOTES[th].concat(QUOTES[rk]);
    } else {
      /* 没状态：整池 64 条顺序推进 —— 一轮 64 天不重样，相邻两天必不同 */
      pool = flatQuotes();
    }
    return pool[mod(n, pool.length)];
  }

  /* 标语总条数 / 那句属于哪个主题（自检用） */
  function quoteCount() { return flatQuotes().length; }
  function quoteThemeOf(text) {
    for (var i = 0; i < QUOTE_KEYS.length; i++) {
      if (QUOTES[QUOTE_KEYS[i]].indexOf(text) >= 0) return QUOTE_KEYS[i];
    }
    return '';
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    var d = D();
    var s = d.settings;
    var today = Store.dateStr();
    var day = viewDate || today;
    var isToday = (day === today);
    var left = Store.daysUntil(s.examDate);

    /* 当天数据（今天或回看的那天） */
    var tasks = Store.tasksOn(day);
    var examTasks = tasks.filter(function (t) { return t.type !== 'life' && t.type !== 'work'; });
    var doneExam = examTasks.filter(function (t) { return t.done; });
    var workTasks = tasks.filter(function (t) { return t.type === 'work'; });
    var doneWork = workTasks.filter(function (t) { return t.done; });
    var lifeTasks = tasks.filter(function (t) { return t.type === 'life'; });
    var doneLife = lifeTasks.filter(function (t) { return t.done; });
    var doneAll = tasks.filter(function (t) { return t.done; });
    /* v20：专注分两本账 —— 考研(goal 只对标它) / 课业。
       minutes 仍是总专注（首页想让人一眼看到「今天总共投入了多少」），
       examMin 才跟 dailyGoalMin 比（那是考研的每日目标） */
    var split = Store.minutesSplitOn(day);
    var minutes = split.total;
    var examMin = split.exam;
    var workMin = split.work;
    var goal = s.dailyGoalMin || 240;
    var mood = Store.moodOn(day);
    var health = Store.healthOn(day) || {};
    var sleep = Store.sleepHours(health);
    var expense = expenseOn(day);
    var diaryEntry = d.diary.filter(function (x) { return x.date === day; })[0] || null;
    var habitDone = d.habits.filter(function (h) { return h.log && h.log[day]; }).length;
    var ups = Store.upcomingDates(3);
    var water = health.water || 0;
    var exercise = health.exerciseMin || 0;

    /* --- 起步引导（仅今天 + 全新状态） --- */
    var guideHtml = '';
    if (isToday && !s.guideDismissed && Store.isFresh()) {
      guideHtml = ''
        + '<div class="card" style="border-color:var(--accent)">'
        +   '<div class="card-head"><h3>🌿 从今天开始记</h3>'
        +     '<span class="spacer"></span>'
        +     '<button type="button" class="icon-btn" data-act="dismissGuide">不再显示</button>'
        +   '</div>'
        +   '<div class="grid g3" style="gap:14px">'
        +     '<div class="card pad-sm">'
        +       '<div class="bold mb8">① 记下今天的心情</div>'
        +       '<div class="small faint mb12">一个动作，几秒钟。攒起来就是你自己的情绪曲线</div>'
        +       '<button type="button" class="btn sm block" data-act="scrollMood">去记一个</button>'
        +     '</div>'
        +     '<div class="card pad-sm">'
        +       '<div class="bold mb8">② 记下第一笔账</div>'
        +       '<div class="small faint mb12">不用很细，知道钱大概花在哪就够了</div>'
        +       '<button type="button" class="btn sm block" data-act="addFinance">去记一笔</button>'
        +     '</div>'
        +     '<div class="card pad-sm">'
        +       '<div class="bold mb8">③ 生成备考周计划</div>'
        +       '<div class="small faint mb12">按基础期节奏铺一周任务，生成后随时可改</div>'
        +       '<button type="button" class="btn sm primary block" data-act="genWeek">一键生成</button>'
        +     '</div>'
        +   '</div>'
        + '</div>';
    }

    /* --- 手机端：装到主屏的提示（可关掉，装过就不再出现） --- */
    var installHint = '';
    if (isToday && global.PWA && global.PWA.shouldHint()) {
      installHint = ''
        + '<div class="card pad-sm" style="border-color:var(--accent-soft)">'
        +   '<div class="row wrap" style="gap:10px;align-items:center">'
        +     '<span class="small">📱 把「日常」装到主屏，点图标就能全屏打开，断网也能记</span>'
        +     '<span class="spacer"></span>'
        +     '<button class="btn sm primary" data-act="installPwa">装到主屏</button>'
        +     '<button class="icon-btn" data-act="dismissInstall">不再提示</button>'
        +   '</div>'
        + '</div>';
    }

    /* --- 备份提醒（仅今天；超过 7 天没备份才出现，关掉后 7 天内不再打扰） --- */
    var backupHint = '';
    if (isToday && Store.shouldRemindBackup && Store.shouldRemindBackup()) {
      var sinceBak = Store.daysSinceBackup();
      var bakText = sinceBak < 0
        ? '你还没备份过数据。换电脑、清浏览器记录都会让记录消失，先导出一份 JSON 吧。'
        : '已经 ' + sinceBak + ' 天没备份了。换电脑、清浏览器记录都会让记录消失，花几秒导出一份吧。';
      backupHint = ''
        + '<div class="card pad-sm" style="border-color:var(--amber,#d9a441)">'
        +   '<div class="row wrap" style="gap:10px;align-items:center">'
        +     '<span class="small">💾 ' + bakText + '</span>'
        +     '<span class="spacer"></span>'
        +     '<button class="btn sm primary" data-act="exportBackup">立即备份</button>'
        +     '<button class="icon-btn" data-act="dismissBackupHint">知道了</button>'
        +   '</div>'
        + '</div>';
    }

    /* --- 日期导航条 --- */
    var isFuture = Store.dayDiff(day, today) > 0;
    var dayNav = ''
      + '<div class="row" style="gap:6px;align-items:center;flex-wrap:wrap">'
      +   '<button type="button" class="icon-btn" data-act="dayPrev" title="上一天" aria-label="上一天">‹</button>'
      +   '<input type="date" class="input" id="dayPick" value="' + UI.esc(day) + '"'
      +     ' style="width:auto;padding:4px 8px;font-size:13px" aria-label="选择日期" />'
      +   '<button type="button" class="icon-btn" data-act="dayNext" title="下一天" aria-label="下一天">›</button>'
      +   (isToday ? '' : '<span class="tag ' + (isFuture ? 'teal' : 'amber') + '">' + (isFuture ? '计划 ' : '回顾 ') + relLabel(day, today) + '</span>')
      +   '<span class="spacer"></span>'
      +   (isToday ? '' : '<button type="button" class="btn sm" data-act="backToday">⏱ 回到今天</button>')
      + '</div>';

    /* --- 问候区 --- */
    var heroTitle, heroSub;
    if (isToday) {
      heroTitle = greeting() + '，' + UI.esc(s.userName || '小宝');
      heroSub = UI.fullDate(today) + ' · ' + UI.weekday(today);
    } else {
      heroTitle = relLabel(day, today) + ' · ' + UI.cnDate(day);
      heroSub = UI.weekday(day) + (diaryEntry ? ' · 这天写过日记' : '');
    }

    var levelPill = '';
    if (global.Awards && global.Awards.computeMetrics) {
      var aw = global.Awards.computeMetrics();
      levelPill = '<button type="button" class="level-pill" data-act="openAwards" title="查看成长等级与成就勋章">'
        + aw.rank.ico + ' Lv.' + aw.rank.lv + ' ' + aw.rank.title + ' · ' + aw.unlockedCount + '/' + aw.badges.length + ' 勋章</button>';
    }
    var dueFc = Store.dueFlashcardsCount ? Store.dueFlashcardsCount() : 0;
    var todayBlocks = Store.timeBlocksOn ? Store.timeBlocksOn(day) : [];
    var quickToolsBar = isToday
      ? '<div class="row wrap mt12" style="gap:7px">'
        + levelPill
        + '<button type="button" class="btn sm primary" data-act="openVoice">🎤 语音快记</button>'
        + '<button type="button" class="btn sm" data-act="openZen">🧘 沉浸专注</button>'
        + (dueFc ? '<button type="button" class="btn sm" data-act="goFlashcards">🃏 刷闪卡（' + dueFc + '）</button>' : '')
        + '</div>'
      : '';

    var hero = ''
      + '<div class="card" style="background:linear-gradient(135deg,var(--accent-soft),transparent 62%);border-color:var(--accent-soft)">'
      +   dayNav
      +   '<div class="row wrap mt12" style="gap:16px;align-items:flex-start">'
      +     '<div style="flex:1;min-width:200px">'
      +       '<div style="font-size:23px;font-weight:700;letter-spacing:-.3px">' + heroTitle + '</div>'
      +       '<div class="small faint mt8">' + heroSub + '</div>'
      +       '<div class="quote mt12 motto">'
      +         '<span class="motto-text">「' + UI.esc(quoteOfDay(day, {
                  sleep: sleep, mood: mood, minutes: examMin, goal: goal,
                  expense: expense, habits: habitDone
                })) + '」</span>'
      +         (isToday ? '<button class="motto-swap" data-act="nextQuote" title="换一句别的">换一句</button>' : '')
      +       '</div>'
      +       quickToolsBar
      +     '</div>'
      +     '<div style="flex:none;text-align:center">'
      +       UI.ring(examMin / Math.max(1, goal), {
              size: 104, stroke: 9,
              color: examMin >= goal ? 'var(--green)' : 'var(--accent)',
              label: UI.pct(examMin / Math.max(1, goal)) + '%', caption: '考研专注'
            })
      +       (workMin
              ? '<div class="tiny faint mt8" style="max-width:112px">课业 ' + UI.fmtMinutes(workMin) + '</div>'
              : '')
      +     '</div>'
      +   '</div>'
      + '</div>';

    /* --- 当天速览宫格 --- */
    function cell(icon, label, value, sub, act, accent) {
      return '<button class="dcell" data-act="' + (act || '') + '">'
        + '<span class="dcell-ico">' + icon + '</span>'
        + '<span class="dcell-label">' + label + '</span>'
        + '<span class="dcell-val" style="color:' + (accent || 'var(--text)') + '">' + value + '</span>'
        + (sub ? '<span class="dcell-sub">' + sub + '</span>' : '')
        + '</button>';
    }

    var grid = ''
      + '<div class="card">'
      +   '<div class="grid g3 stat-grid" style="gap:10px">'
      +     cell('⏱', '专注', UI.fmtMinutes(minutes),
             workMin ? ('考研 ' + UI.fmtMinutes(examMin) + ' · 课业 ' + UI.fmtMinutes(workMin))
                     : ('目标 ' + UI.fmtMinutes(goal)),
             'goExam', examMin >= goal ? 'var(--green)' : 'var(--accent)')
      +     cell('✅', '任务', doneExam.length + '/' + examTasks.length,
             (workTasks.length ? '课业 ' + doneWork.length + '/' + workTasks.length + ' · ' : '')
               + '杂事 ' + doneLife.length + '/' + lifeTasks.length, 'goExam')
      +     cell('🏃', '运动', exercise ? exercise + ' 分' : '—',
             exercise >= 30 ? '达标' : (exercise ? '再动一会儿' : '还没记'), 'goLife',
             exercise >= 30 ? 'var(--green)' : exercise ? 'var(--amber)' : 'var(--text-faint)')
      +     cell('💰', (isToday ? '今日' : '当天') + '支出', '¥' + expense.toFixed(0), '预算 ¥' + (d.finance.monthlyBudget || 0), 'goLife')
      +     cell('🌙', '睡眠', sleep ? sleep.toFixed(1) + 'h' : '—', sleep ? (sleep >= 7 ? '睡够了' : '有点少') : '还没记', 'goLife',
             sleep >= 7 ? 'var(--green)' : sleep ? 'var(--amber)' : 'var(--text-faint)')
      +     cell('💧', '饮水', water ? water + ' 杯' : '—', water >= 8 ? '达标' : (water ? '还差 ' + (8 - water) + ' 杯' : '还没记'), 'goLife',
             water >= 8 ? 'var(--green)' : 'var(--teal)')
      +   '</div>'
      + '</div>';

    /* --- 这一天有没有任何记录（回看时空态判断） --- */
    var hasAny = tasks.length || minutes || expense || hasFinanceOn(day) || mood || diaryEntry
      || (health && (health.water || health.sleepAt || health.exerciseMin || health.weight)) || habitDone;

    /* --- 当日待办（备考 + 课业 + 杂事） --- */
    var todoHtml = '';
    if (isToday) {
      /* 待办只显示 6 条，所以顺序很要紧：**最近加进来的排最前**。 */
      var pending = tasks.filter(function (t) { return !t.done; })
        .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); })
        .slice(0, 6);
      var allTasks = tasks.length;
      todoHtml = ''
        + '<div class="card">'
        +   '<div class="card-head"><h3>📋 今日待办</h3>'
        +     '<span class="tag' + (allTasks && !pending.length ? ' green' : ' gray') + '">'
        +       doneAll.length + '/' + allTasks + '</span>'
        +     '<span class="spacer"></span>'
        +     '<button type="button" class="icon-btn" data-act="goExam">全部 →</button>'
        +   '</div>'
        +   '<div class="row mb12" style="gap:8px">'
        +     '<input class="input" id="quickTask" aria-label="快速添加今日待办" style="flex:1;min-width:0" placeholder="写一句话，回车加进今天（也可以让骰子帮你出一个）" />'
        +     '<button type="button" class="icon-btn voice-btn" data-voice-for="quickTask" data-voice-mode="replace" title="语音输入待办" aria-label="语音输入待办">🎤</button>'
        +     '<button type="button" class="btn" data-act="randomTask" title="按现在的时间，随机生成一个适合你的任务">🎲 随机</button>'
        +   '</div>'
        +   (pending.length
          ? pending.map(function (t) {
              var tid = UI.esc(t.id);
              return '<div class="item">'
                + '<button type="button" class="check" data-act="toggleTask" data-id="' + tid + '" aria-label="标记完成">✓</button>'
                + '<div class="item-body">'
                +   '<div class="item-title">' + UI.esc(t.title) + '</div>'
                +   '<div class="item-sub row" style="gap:6px">'
                +     taskTag(t)
                +     (t.estMin ? '<span class="tiny faint">约 ' + (Number(t.estMin) || 0) + ' 分钟</span>' : '')
                +   '</div>'
                + '</div>'
                + '<div class="item-actions"><button type="button" class="icon-btn" data-act="delTask" data-id="' + tid + '">删</button></div>'
                + '</div>';
            }).join('')
          : '<div class="empty"><span class="ico">🎉</span>' + (allTasks ? '今天的都做完了' : '今天还没有安排，写一句试试') + '</div>')
        + '</div>';
    } else {
      todoHtml = ''
        + '<div class="card">'
        +   '<div class="card-head"><h3>📋 当日任务</h3>'
        +     '<span class="tag' + (tasks.length && doneAll.length === tasks.length ? ' green' : ' gray') + '">'
        +       doneAll.length + '/' + tasks.length + '</span>'
        +     '<span class="spacer"></span>'
        +   '</div>'
        +   (tasks.length
          ? tasks.map(function (t) {
              return '<div class="item' + (t.done ? ' done' : '') + '">'
                + '<span class="check' + (t.done ? ' on' : '') + '" style="pointer-events:none">✓</span>'
                + '<div class="item-body">'
                +   '<div class="item-title">' + UI.esc(t.title) + '</div>'
                +   '<div class="item-sub row" style="gap:6px">'
                +     taskTag(t)
                +     (t.estMin ? '<span class="tiny faint">约 ' + (Number(t.estMin) || 0) + ' 分钟</span>' : '')
                +   '</div>'
                + '</div>'
                + '</div>';
            }).join('')
          : '<div class="empty"><span class="ico">🗒</span>这天没有安排任务</div>')
        + '</div>';
    }

    /* --- 心情 & 日记 & 重要日子 --- */
    var sideHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>🫧 ' + (isToday ? '今天心情' : '当天心情') + '</h3>'
      +     '<span class="spacer"></span>'
      +     (mood ? '<span class="tiny faint">' + Store.MOOD_LABELS[moodIdx(mood.score)] + '</span>'
      +            (mood.note ? ' · ' + UI.esc(mood.note) : '')
      : '')
      +   '</div>'
      +   (isToday
          ? '<div class="row" style="gap:7px;justify-content:space-between">'
          +   Store.MOOD_FACES.map(function (f, i) {
                var score = i + 1;
                var on = mood && mood.score === score;
                return '<button type="button" class="moodbtn' + (on ? ' on' : '') + '" data-act="setMood" data-v="' + score + '"'
                  + ' title="' + Store.MOOD_LABELS[i] + '" aria-label="心情：' + Store.MOOD_LABELS[i] + '" aria-pressed="' + (on ? 'true' : 'false') + '">'
                  + '<span class="moodface">' + f + '</span></button>';
              }).join('')
          + '</div>'
          : (mood
              ? '<div class="row" style="gap:10px;align-items:center">'
              +   '<span style="font-size:34px">' + Store.MOOD_FACES[moodIdx(mood.score)] + '</span>'
              +   '<span class="bold">' + Store.MOOD_LABELS[moodIdx(mood.score)] + '</span>'
              + '</div>'
              : '<div class="small faint">这天没有记心情</div>'))
      + '</div>';

    if (!isToday) {
      var dContent = diaryEntry ? String(diaryEntry.content || '') : '';
      var dPhotos = (diaryEntry && Array.isArray(diaryEntry.photos)) ? diaryEntry.photos.filter(Boolean).length : 0;
      sideHtml += ''
        + '<div class="card">'
        +   '<div class="card-head"><h3>📖 当天日记</h3>'
        +     '<span class="spacer"></span>'
        +     (diaryEntry && diaryEntry.tags && diaryEntry.tags.length
        ? '<span class="tiny faint">' + diaryEntry.tags.map(function (t) { return '#' + UI.esc(t); }).join(' ') + '</span>' : '')
        +   '</div>'
        +   (diaryEntry
              ? (dContent
                  ? '<div class="small" style="white-space:pre-wrap;word-break:break-word;line-height:1.7;max-height:260px;overflow:auto">'
                    + UI.esc(dContent.slice(0, 600))
                    + (dContent.length > 600 ? '\n…（在「记录」页可看全文）' : '')
                    + '</div>'
                  : '')
                + (dPhotos ? '<div class="tiny faint' + (dContent ? ' mt8' : '') + '">📷 含 ' + dPhotos + ' 张照片（在「记录」页可查看大图）</div>' : '')
              : '<div class="small faint">这天没有写日记</div>')
        + '</div>'
        + (habitDone
            ? '<div class="card pad-sm"><div class="row" style="gap:8px">'
            +   '<span class="tag green">习惯</span>'
            +   '<span class="small">这天打卡了 ' + habitDone + ' 项</span>'
            + '</div></div>'
            : '');
    }

    sideHtml += ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>📌 重要的日子</h3>'
      +     '<span class="spacer"></span>'
      +     '<button class="icon-btn" data-act="goLife">管理 →</button>'
      +   '</div>'
      +   (ups.length
          ? ups.map(function (u) {
              var isTodayUp = u.days === 0;
              return '<div class="mt8"><div class="row" style="gap:8px">'
                + '<span class="small bold">' + UI.esc(u.item.name) + '</span>'
                + '<span class="spacer"></span>'
                + '<span class="tag' + (isTodayUp ? ' red' : u.days <= 7 ? ' amber' : ' gray') + '">'
                +   (isTodayUp ? '就是今天' : u.days + ' 天后') + '</span>'
                + '</div></div>';
            }).join('')
          : '<div class="small faint">还没有记录。生日、纪念日都值得记一笔。</div>')
      + '</div>'
      + (isToday
          ? '<div class="card pad-sm">'
          +   '<div class="row wrap" style="gap:8px">'
          +     '<button class="btn sm" data-act="addTask">＋ 任务</button>'
          +     '<button class="btn sm" data-act="addFinance">＋ 记账</button>'
          +     '<button class="btn sm" data-act="editHealth">＋ 身体</button>'
          +     '<button class="btn sm" data-act="goJournal">✍️ 写日记</button>'
          +   '</div>'
          + '</div>'
          : '');

    /* --- 回看且完全无记录 --- */
    var emptyDayHtml = '';
    if (!isToday && !hasAny) {
      emptyDayHtml = '<div class="empty" style="grid-column:1/-1"><span class="ico">🌙</span>'
        + '这一天没有留下记录。可以点上面的 ‹ › 翻看其他日子</div>';
    }

    /* --- 三条趋势线 --- */
    var days14 = UI.lastNDays(14);
    var trendHtml = ''
      + '<div class="grid g3">'
      +   '<div class="card">'
      +     '<div class="card-head"><h3>⏱ 考研专注</h3><span class="spacer"></span>'
      +       '<span class="tiny faint">近 14 天</span></div>'
      /* 只画考研：这里的绿线是**考研**的每日目标，把课业也堆上去等于天天超标 */
      +     UI.bars(days14.map(function (x) {
            return { label: UI.md(x).slice(3), value: Store.minutesOn(x, 'exam'), title: UI.cnDate(x) };
          }), { goal: goal, unit: true })
      +   '</div>'
      +   '<div class="card">'
      +     '<div class="card-head"><h3>💰 支出</h3><span class="spacer"></span>'
      +       '<span class="tiny faint">近 14 天</span></div>'
      +     '<div class="mt8">' + UI.bars(Store.expenseLastNDays(14).map(function (x) {
            return { label: UI.md(x.date).slice(3), value: Math.round(x.value), title: UI.cnDate(x.date) };
          }), { unit: true }) + '</div>'
      +   '</div>'
      +   '<div class="card">'
      +     '<div class="card-head"><h3>🌙 睡眠</h3><span class="spacer"></span>'
      +       '<span class="tiny faint">近 14 天</span></div>'
      +     (function () {
            var sl = Store.sleepLastNDays(14).filter(function (x) { return x.value > 0; });
            return sl.length >= 2
              ? UI.lineChart(sl.map(function (x) {
                  return { label: UI.md(x.date).slice(3), value: x.value };
                }), { color: 'var(--purple)', height: 140, base: 5 })
              : UI.empty('🌙', '记录几晚睡眠就能看到趋势');
          })()
      +   '</div>'
      + '</div>';

    return {
      html: guideHtml + installHint + backupHint + hero + grid + emptyDayHtml
        + '<div class="grid g-2-1">'
        +   todoHtml
        +   '<div class="grid" style="gap:16px;grid-template-columns:1fr">' + sideHtml + '</div>'
        + '</div>'
        + trendHtml,
      sub: (isToday ? '' : '回顾 · ')
        + UI.cnDate(day) + ' ' + UI.weekday(day)
        + ' · 专注 ' + UI.fmtMinutes(minutes)
        + (workMin ? '（考研 ' + UI.fmtMinutes(examMin) + ' / 课业 ' + UI.fmtMinutes(workMin) + '）' : '')
        + ' · 支出 ¥' + expense.toFixed(0)
        + (sleep ? ' · 睡眠 ' + sleep.toFixed(1) + 'h' : '')
        + (isToday && left >= 0 ? ' · 距初试 ' + left + ' 天' : ''),
      topbar: isToday
        ? '<button class="btn sm" data-act="addFinance">＋ 记账</button>'
          + '<button class="btn primary sm" data-act="addTask">＋ 任务</button>'
        : '<button class="btn sm" data-act="dayPrev">‹ 前一天</button>'
          + '<button class="btn primary sm" data-act="backToday">回到今天</button>'
    };
  }

  /* ---------------- 🎲 随机任务 ----------------
     按「他是谁 + 现在是什么时候」出一个具体的小任务：
     大三考研人 —— 数学一 / 英语一 / 政治 / 专业课（自控），
     白天的大头还有课业 —— 课程作业 / 项目训练 / 竞赛。
     不同时段适合干的事不一样：清晨记忆、上午攻坚、饭后轻量、深夜收工。
     半夜生成一道数学大题，他不会做，任务等于白发。 */
  function pickRandom(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function makeRandomTask(now) {
    var d = D();
    now = now || new Date();
    var h = now.getHours() + now.getMinutes() / 60;
    var weekend = (now.getDay() === 0 || now.getDay() === 6);

    /* 按科目名关键词认科目（用户改过名也认得出），认不到给空串 */
    function subKey(kw) {
      for (var i = 0; i < d.subjects.length; i++) {
        if (d.subjects[i].name.indexOf(kw) >= 0) return d.subjects[i].id;
      }
      return '';
    }
    function workKey(kw) {
      for (var i = 0; i < (d.works || []).length; i++) {
        if (d.works[i].name.indexOf(kw) >= 0) return d.works[i].id;
      }
      return (d.works && d.works[0]) ? d.works[0].id : '';
    }
    var SID = { eng: subKey('英语'), math: subKey('数学'), pol: subKey('政治'), pro: subKey('专业') };
    var WID = { hw: workKey('作业'), proj: workKey('项目'), race: workKey('竞赛') };

    /* 候选形状：备考 sk=科目key；课业 wk=分类key；生活两者都无 */
    function ex(sk, title, min) { return { type: 'exam', sk: sk, t: title, m: min }; }
    function job(wk, title, min) { return { type: 'work', wk: wk, t: title, m: min }; }
    function lf(title, min) { return { type: 'life', t: title, m: min }; }

    var pool;
    if (h >= 23.5 || h < 5) {
      /* 深夜：只收工，不派活 */
      pool = [
        lf('洗漱、收拾桌面，手机放到床够不着的地方', 10),
        lf('关灯上床，今天到此为止', 5),
        lf('写一句话记今天，然后睡觉', 10),
        lf('做几个深呼吸放松，准备入睡', 5)
      ];
    } else if (h < 7.5) {
      /* 清晨：记忆 + 起床 */
      pool = [
        ex('eng', '英语：背 50 个新词，再过一遍昨天的词', 25),
        ex('eng', '英语：快速过 100 个单词，眼熟的直接划走', 20),
        ex('eng', '英语：朗读一篇真题短文，找找语感', 20),
        lf('起床先喝一杯温水，拉开窗帘', 5),
        lf('出门前吃顿早饭', 15)
      ];
    } else if (h < 12) {
      /* 上午：攻坚（数学 / 专业课） */
      pool = [
        ex('math', '数学一：听 1 节精讲课，例题自己动手推一遍', 90),
        ex('math', '数学一：限时做 15 道计算题，做完立刻订正', 60),
        ex('math', '数学一：攻克昨天卡住的题型，再找 3 道变式', 50),
        ex('pro', '专业课：看教材 1 节，框图和公式手抄一遍', 60),
        ex('pro', '专业课：做 5 道课后大题，不会的先标出来', 75)
      ];
    } else if (h < 13.5) {
      /* 午间：轻量 */
      pool = [
        ex('eng', '英语：午休前快速过 30 个单词', 15),
        ex('math', '数学一：翻一遍上午的笔记，圈出没懂的点', 15),
        lf('趴桌上午休 20 分钟，定好闹钟', 20),
        lf('饭后站一会儿、走 10 分钟再坐下', 10)
      ];
    } else if (h < 15) {
      /* 午后：英语精读 / 订正 */
      pool = [
        ex('eng', '英语：精读 1 篇真题阅读，逐句口译', 50),
        ex('eng', '英语：拆解 3 个长难句，划清主谓', 35),
        ex('math', '数学一：订正上午的错题，写清错在哪一步', 30),
        ex('pro', '专业课：把上午的内容整理成一页笔记', 35)
      ];
    } else if (h < 18) {
      /* 下午：专业课 / 英语 / 数学 */
      pool = [
        ex('pro', '专业课：整理一章笔记，画一张知识结构图', 60),
        ex('pro', '专业课：做一套章节选择题，错题回教材', 45),
        ex('eng', '英语：做 1 篇阅读并精析每个选项', 40),
        ex('math', '数学一：计时刷 20 道选择填空', 50)
      ];
    } else if (h < 19.5) {
      /* 饭点：休息 */
      pool = [
        lf('去食堂好好吃顿热饭', 30),
        lf('饭后散步 15 分钟，放空一下', 15),
        lf('给家里人打个电话、发条消息', 15)
      ];
    } else if (h < 22) {
      /* 晚上：政治 / 复盘 */
      pool = [
        ex('pol', '政治：看 1 节视频课 + 做对应章节选择题', 50),
        ex('pol', '政治：通读一章教材，划出关键词', 40),
        ex('pro', '专业课：重做本周标记的错题', 45),
        ex('math', '数学一：复盘今天的错题，归类错因', 35),
        ex('eng', '英语：复习今天的单词和长难句', 25)
      ];
    } else {
      /* 22:00–23:30：收束 */
      pool = [
        lf('列出明天的 3 件要事', 15),
        ex('eng', '英语：睡前过 30 个单词，只看眼熟的', 15),
        lf('回顾今天完成的事，记一句话', 10),
        lf('整理书包和桌面，为明天做准备', 10)
      ];
    }

    /* 课业任务：只在学习时段掺入。工作日多加一遍 → 约占 1/3；
       周末只加一遍 → 偶尔出现（周末主要是考研） */
    var studySlot = (h >= 7.5 && h < 22 && !(h >= 12 && h < 13.5) && !(h >= 18 && h < 19.5));
    if (studySlot) {
      var workPool = [
        job('hw', '课程作业：完成本周作业的下一部分', 45),
        job('hw', '课程作业：订正上次作业被圈出的错处', 25),
        job('proj', '项目训练：推进项目清单里的一个小任务', 60),
        job('proj', '项目训练：整理项目文档或代码 30 分钟', 30),
        job('race', '竞赛：和队友同步进度，认领下一项', 30),
        job('race', '竞赛：刷一道往年赛题找手感', 45)
      ];
      pool = pool.concat(workPool);
      if (!weekend) pool = pool.concat(workPool);
    }

    /* 候选必须挂得到真实的科目 / 课业分类。
       科目被改名或删掉后关键词认不出来，硬生成只会得到一条「未分类」悬空任务 ——
       那样的候选直接跳过，换一个挂得上的 */
    function linked(x) {
      if (x.type === 'exam') return !!SID[x.sk];
      if (x.type === 'work') return !!WID[x.wk];
      return true;
    }
    var linkedPool = pool.filter(linked);
    if (!linkedPool.length) linkedPool = pool;

    /* 避开当天已经有过的同款任务（标题完全相同） */
    var today = Store.dateStr(now);
    var have = {};
    d.tasks.forEach(function (t) { if (t.date === today) have[t.title] = true; });
    var fresh = linkedPool.filter(function (x) { return !have[x.t]; });
    var item = pickRandom(fresh.length ? fresh : linkedPool);

    return {
      id: Store.uid('tk'),
      title: item.t,
      type: item.type,
      subjectId: item.type === 'exam' ? (SID[item.sk] || '') : '',
      workId: item.type === 'work' ? (WID[item.wk] || '') : '',
      date: today,
      estMin: item.m || 0,
      priority: 'normal',
      done: false,
      createdAt: Date.now()
    };
  }

  function addRandomTask(now) {
    var t = makeRandomTask(now);
    D().tasks.push(t);
    Store.save();
    return t;
  }

  /* 按基础期节奏生成一周任务 */
  function generateWeekPlan() {
    var d = D();
    if (!d.subjects.length) { UI.toast('先添加科目', 'err'); return 0; }

    function subId(kw) {
      for (var i = 0; i < d.subjects.length; i++) {
        if (d.subjects[i].name.indexOf(kw) >= 0) return d.subjects[i].id;
      }
      return '';
    }
    var S = { eng: subId('英语'), math: subId('数学'), pro: subId('专业课') };
    var today = Store.dateStr();
    var added = 0;

    for (var i = 0; i < 7; i++) {
      var day = Store.addDays(today, i);
      var wd = Store.parseDate(day).getDay();
      var items = [
        { title: '英语：单词 100 个（新词 + 复习）', sid: S.eng, min: 30 },
        { title: '英语：长难句拆解 3 句', sid: S.eng, min: 30 },
        { title: '数学：基础课 2 节 + 配套练习 20 题', sid: S.math, min: 120 }
      ];
      if (wd === 1 || wd === 3 || wd === 5) {
        items.push({ title: '专业课：教材 1 节 + 整理笔记', sid: S.pro, min: 60 });
      }
      if (wd === 0) {
        items.push({ title: '本周复盘（整理这一周的薄弱环节）', sid: '', min: 60 });
      }
      items.forEach(function (it) {
        d.tasks.push({
          id: Store.uid('tk'), title: it.title, subjectId: it.sid || '',
          date: day, type: 'exam', estMin: it.min, priority: 'normal',
          done: false, createdAt: Date.now()
        });
        added += 1;
      });
    }
    Store.save();
    return added;
  }

  /* ---------------- 挂载 ---------------- */
  function mount(root) {
    function onAct(e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      var id = btn.getAttribute('data-id');
      if (!act) return;

      /* 时光机导航 */
      if (act === 'dayPrev') {
        var prev = Store.addDays(viewDate || Store.dateStr(), -1);
        viewDate = (prev === Store.dateStr()) ? null : prev;
        App.refresh(); return;
      }
      if (act === 'dayNext') {
        var next = Store.addDays(viewDate || Store.dateStr(), 1);
        viewDate = (next === Store.dateStr()) ? null : next;
        App.refresh(); return;
      }
      if (act === 'backToday') {
        viewDate = null;
        App.refresh(); return;
      }

      /* 装到主屏 */
      if (act === 'installPwa') {
        var ok = global.PWA ? global.PWA.promptInstall() : false;
        if (!ok) {
          if (global.Settings && global.Settings.__pwa) global.Settings.__pwa();
        } else {
          App.refresh();
        }
        return;
      }
      if (act === 'dismissInstall') {
        if (global.PWA) global.PWA.dismissHint();
        App.refresh();
        return;
      }

      /* 备份提醒：立即备份走和侧边栏同一个导出，成功后提醒自然消失 */
      if (act === 'exportBackup') {
        if (App.exportBackup) App.exportBackup();
        App.refresh();
        return;
      }
      if (act === 'dismissBackupHint') {
        Store.dismissBackupHint();
        App.refresh();
        return;
      }

      if (act === 'toggleTask') {
        var t = D().tasks.filter(function (x) { return x.id === id; })[0];
        if (t) { t.done = !t.done; t.doneAt = t.done ? Date.now() : null; Store.save(); App.refresh(); }
        return;
      }
      if (act === 'delTask') {
        UI.confirm('删除这条待办任务？', function () {
          Store.toTrash('task', D().tasks.filter(function (x) { return x.id === id; })[0]);
          D().tasks = D().tasks.filter(function (x) { return x.id !== id; });
          Store.save(); App.refresh(); UI.toast('已移入回收站');
        }, { title: '删除任务', submitText: '删除' });
        return;
      }
      if (act === 'randomTask') {
        var rt = addRandomTask();
        App.refresh();
        UI.toast('🎲 ' + rt.title + (rt.estMin ? '（约 ' + rt.estMin + ' 分钟）' : ''), 'ok', 4000);
        return;
      }
      if (act === 'setMood' && global.Life) {
        global.Life.setMood(Number(btn.getAttribute('data-v')));
        return;
      }
      if (act === 'dismissGuide') {
        D().settings.guideDismissed = true;
        Store.save(); App.refresh();
        return;
      }
      if (act === 'nextQuote') {
        bumpSkip(Store.dateStr());
        App.refresh();
        return;
      }
      if (act === 'genWeek') {
        UI.confirm('会往未来 7 天铺一套基础期任务（每天单词、长难句、数学，隔天专业课，周日复盘）。生成后随时可改可删。',
          function () {
            var n = generateWeekPlan();
            if (n > 0) {
              App.refresh();
              UI.toast('已生成 ' + n + ' 条任务', 'ok');
            }
          }, { submitText: '生成' });
        return;
      }
      if (act === 'scrollMood') {
        var mb = document.querySelector('.moodbtn');
        if (mb) { mb.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
        return;
      }
      if (act === 'goExam') { App.go('exam'); return; }
      if (act === 'goLife') { App.go('life'); return; }
      if (act === 'goJournal') { App.go('journal'); return; }
      if (act === 'goCalendar') { App.go('calendar'); return; }
      if (act === 'goFlashcards') {
        if (global.Study && Study.__setTab) Study.__setTab('cards');
        App.go('study');
        return;
      }
      if (act === 'openZen') { if (global.Zen) global.Zen.open(); return; }
      if (act === 'openVoice') { if (global.Voice) global.Voice.openQuickModal(); return; }
      if (act === 'openAwards') { if (global.Awards) global.Awards.openAwardsModal(); return; }
      if (act === 'openThemes') { if (global.Settings && Settings.themes) Settings.themes(); return; }
      if (act === 'addFinance') {
        App.go('life');
        if (global.Life && global.Life.__addFinance) global.Life.__addFinance();
        return;
      }
      if (act === 'editHealth') {
        App.go('life');
        if (global.Life && global.Life.__editHealth) global.Life.__editHealth();
        return;
      }
      if (act === 'addTask') {
        App.go('exam');
        if (global.Exam && global.Exam.__addTask) global.Exam.__addTask();
        return;
      }
    }

    root.onclick = onAct;
    var tb = document.getElementById('topbarRight');
    if (tb) tb.onclick = onAct;

    /* 日期选择器 */
    var dp = document.getElementById('dayPick');
    if (dp) {
      dp.onchange = function () {
        if (dp.value) {
          viewDate = dp.value;
          if (viewDate === Store.dateStr()) viewDate = null;
          App.refresh();
        }
      };
    }

    var qt = document.getElementById('quickTask');
    if (qt) {
      qt.onkeydown = function (e) {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter' && qt.value.trim()) {
          D().tasks.push({
            id: Store.uid('tk'), title: qt.value.trim(),
            type: 'life', priority: 'normal', date: Store.dateStr(), subjectId: '',
            estMin: 0, done: false, createdAt: Date.now()
          });
          Store.save();
          qt.value = '';
          UI.toast('已加入今天', 'ok');
          App.refresh();
        }
      };
    }

    /* 本页没有视图级快捷键；旧页注册的处理器已由 App.render 统一清空，
       不需要再手工 document.onkeydown = null */
  }

  global.Dash = {
    render: render,
    mount: mount,
    /* 时光机：查看某一天（null = 今天） */
    setViewDate: function (v) { viewDate = v || null; },
    getViewDate: function () { return viewDate; },
    /* 标语（自检用） */
    quoteOfDay: quoteOfDay,
    quoteCount: quoteCount,
    quoteThemeOf: quoteThemeOf,
    quoteTheme: quoteTheme,
    /* 随机任务（自检用） */
    makeRandomTask: makeRandomTask,
    addRandomTask: addRandomTask
  };
})(window);
