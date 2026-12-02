/* ============================================================
   settings.js — 设置与工具（不占导航，作为全局弹窗）
   基本设置 · 备考设置 · 科目管理 · 周报 · 数据管理
   ============================================================ */
(function (global) {
  'use strict';

  var APP_VER = 'v30';   // 版本标记：与 index.html / sw.js 保持一致

  function D() { return Store.data; }

  function findByAttr(root, attr, val) {
    if (!root) return null;
    var nodes = root.querySelectorAll('[' + attr + ']');
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute(attr) === val) return nodes[i];
    }
    return null;
  }

  /* ---------------- 设置 ---------------- */
  function open(tab) {
    var s = D().settings;
    UI.modal({
      title: '设置',
      sub: tab === 'exam' ? '备考相关的参数' : '改完立刻生效',
      wide: true,
      fields: [
        { name: 'userName', label: '称呼', type: 'text', value: s.userName },
        { name: 'phase', label: '当前阶段', type: 'text', value: s.phase || '基础期',
          hint: '基础期 / 强化期 / 真题期 / 冲刺期 / 考后' },
        { name: 'examName', label: '考试名称', type: 'text', value: s.examName },
        { name: 'examDate', label: '初试日期', type: 'date', value: s.examDate, required: true },
        { name: 'startDate', label: '备考起点', type: 'date', value: s.startDate || '2026-09-16',
          hint: '进度环从这里开始算' },
        { name: 'target', label: '目标院校 / 专业', type: 'text', value: s.target || '', full: true,
          placeholder: '例：东南大学 · 控制科学与工程（学硕）' },
        { name: 'dailyGoalMin', label: '每日专注目标（分钟）', type: 'number', value: s.dailyGoalMin, min: 30, max: 960, step: 15 },
        { name: 'pomodoroMin', label: '番茄时长（分钟）', type: 'number', value: s.pomodoroMin, min: 5, max: 180, step: 5 },
        { name: 'breakMin', label: '休息时长（分钟）', type: 'number', value: s.breakMin, min: 1, max: 60, step: 1 },
        { name: 'monthlyBudget', label: '每月预算（元）', type: 'number', value: D().finance.monthlyBudget || 0,
          min: 0, step: 100, full: true, hint: '填 0 表示不设预算' },
        { name: 'geminiKey', label: 'Gemini API Key（AI 助手）', type: 'password',
          value: global.AI ? global.AI.getApiKey() : '',
          placeholder: 'AIzaSy...', full: true, hint: '仅存在本机浏览器（勿在公共电脑保存）。用于右下角 ✦ 智能速记与「问过去的自己」（Alt+A）' },
        { name: 'geminiBase', label: 'Gemini API 地址（可选代理）', type: 'text',
          value: (global.AI && global.AI.getApiBase && global.AI.getApiBase() !== global.AI.DEFAULT_BASE) ? global.AI.getApiBase() : '',
          placeholder: global.AI ? global.AI.DEFAULT_BASE : 'https://generativelanguage.googleapis.com/v1beta',
          hint: '留空使用官方地址；国内网络可填自建反代地址（需 https:// 开头）' },
        { name: 'geminiModel', label: 'Gemini 模型名（可选）', type: 'text',
          value: (global.AI && global.AI.getModel && global.AI.getModel() !== global.AI.DEFAULT_MODEL) ? global.AI.getModel() : '',
          placeholder: global.AI ? global.AI.DEFAULT_MODEL : 'gemini-3.8-flash',
          hint: '留空使用默认模型，可按需要切换如 gemini-2.5-flash 等' }
      ],
      onSubmit: function (v) {
        s.userName = v.userName || s.userName;
        s.phase = v.phase || s.phase;
        s.examName = v.examName || s.examName;
        if (v.examDate) s.examDate = v.examDate;
        if (v.startDate) s.startDate = v.startDate;
        s.target = v.target;
        s.dailyGoalMin = Math.max(30, Math.min(960, Number(v.dailyGoalMin) || 240));
        s.pomodoroMin = Math.max(5, Math.min(180, Number(v.pomodoroMin) || 25));
        s.breakMin = Math.max(1, Math.min(60, Number(v.breakMin) || 5));
        D().finance.monthlyBudget = Math.max(0, Number(v.monthlyBudget) || 0);
        if (global.AI) {
          if (v.geminiKey !== undefined) global.AI.setApiKey(v.geminiKey);
          if (v.geminiBase !== undefined && global.AI.setApiBase) global.AI.setApiBase(v.geminiBase);
          if (v.geminiModel !== undefined && global.AI.setModel) global.AI.setModel(v.geminiModel);
        }
        if (global.Pomodoro && Pomodoro.syncRemain) Pomodoro.syncRemain();
        Store.save();
        App.refresh();
        UI.toast('设置已保存', 'ok');
      }
    });
  }

  /* ---------------- 科目管理 ---------------- */
  function subjects() {
    var d = D();
    if (!d.subjects.length) {
      d.subjects = [{ id: Store.uid('s_'), name: '新科目', color: '#5b8dff', icon: '•', chapters: [] }];
    }

    var rows = d.subjects.map(function (s) {
      var sid = UI.esc(s.id);
      return '<div class="row" style="gap:8px;margin-bottom:9px">'
        + '<input type="color" value="' + UI.esc(UI.safeColor(s.color, '#5b8dff')) + '" data-sub-color="' + sid + '" aria-label="科目颜色"'
        +   ' style="width:36px;height:33px;flex:none;border:1px solid var(--border);border-radius:8px;'
        +   'background:transparent;padding:2px;cursor:pointer" />'
        + '<input class="input" value="' + UI.esc(s.name) + '" data-sub-name="' + sid + '" aria-label="科目名称" />'
        + '<span class="tiny faint" style="flex:none">' + s.chapters.length + ' 知识点</span>'
        + '<button type="button" class="icon-btn" data-sub-del="' + sid + '" style="flex:none">删</button>'
        + '</div>';
    }).join('');

    UI.modal({
      title: '科目管理',
      sub: '改名、换色、增删。删掉的科目其任务记录仍保留，只是失去关联。',
      wide: true,
      body: rows + '<button type="button" class="btn sm mt12" data-sub-add>＋ 添加科目</button>',
      submitText: '保存',
      onSubmit: function () {
        var root = document.getElementById('modalRoot');
        d.subjects.forEach(function (s) {
          var n = findByAttr(root, 'data-sub-name', s.id);
          var c = findByAttr(root, 'data-sub-color', s.id);
          if (n && n.value.trim()) s.name = n.value.trim();
          if (c && c.value) s.color = UI.safeColor(c.value, '#5b8dff');
        });
        Store.save(); App.refresh(); UI.toast('已保存', 'ok');
      }
    });

    UI.onModalClick(function (e) {
      var root = document.getElementById('modalRoot');
      var del = e.target.closest('[data-sub-del]');
      if (del) {
        var id = del.getAttribute('data-sub-del');
        if (d.subjects.length <= 1) { UI.toast('至少保留一个科目', 'err'); return; }
        d.subjects = d.subjects.filter(function (x) { return x.id !== id; });
        Store.save(); App.refresh();
        UI.closeModal(); setTimeout(subjects, 50);
        UI.toast('已删除');
        return;
      }
      if (e.target.closest('[data-sub-add]')) {
        d.subjects.forEach(function (s) {
          var n = findByAttr(root, 'data-sub-name', s.id);
          var c = findByAttr(root, 'data-sub-color', s.id);
          if (n && n.value.trim()) s.name = n.value.trim();
          if (c && c.value) s.color = UI.safeColor(c.value, '#5b8dff');
        });
        d.subjects.push({
          id: Store.uid('s_'), name: '科目 ' + (d.subjects.length + 1),
          color: '#2dd4bf', icon: '•', chapters: []
        });
        Store.save(); App.refresh();
        UI.closeModal(); setTimeout(subjects, 50);
      }
    });
  }

  /* ---------------- 课业分类管理（v20） ----------------
     跟「科目」分开：科目挂着考研的掌握度/正确率，课业只是专注方向 */
  function works() {
    var d = D();
    if (!Array.isArray(d.works) || !d.works.length) {
      d.works = [{ id: Store.uid('w_'), name: '新分类', icon: '🧩', color: '#5b8dff' }];
    }

    var week = UI.lastNDays(7);
    var weekTotals = Store.workTotals(week);

    var rows = d.works.map(function (w) {
      var v = weekTotals[w.id] || 0;
      var wid = UI.esc(w.id);
      return '<div style="margin-bottom:12px">'
        + '<div class="row" style="gap:8px">'
        +   '<input type="color" value="' + UI.esc(UI.safeColor(w.color, '#5b8dff')) + '" data-wk-color="' + wid + '" aria-label="分类颜色"'
        +     ' style="width:36px;height:33px;flex:none;border:1px solid var(--border);border-radius:8px;'
        +     'background:transparent;padding:2px;cursor:pointer" />'
        +   '<input class="input" value="' + UI.esc(w.icon || '') + '" data-wk-icon="' + wid + '" aria-label="分类图标"'
        +     ' style="width:56px;flex:none;text-align:center" maxlength="2" title="图标（一个 emoji）" />'
        +   '<input class="input" value="' + UI.esc(w.name) + '" data-wk-name="' + wid + '" aria-label="分类名称" style="min-width:0" />'
        +   '<button type="button" class="icon-btn" data-wk-del="' + wid + '" style="flex:none">删</button>'
        + '</div>'
        + '<div class="tiny faint" style="margin-left:44px">本周 ' + (v ? UI.fmtMinutes(v) : '还没计时') + '</div>'
        + '</div>';
    }).join('');

    UI.modal({
      title: '课业分类管理',
      sub: '课程作业 / 项目训练 / 竞赛这类「非考研」的专注方向。'
        + '番茄钟里选它们计时，时间单独统计，不算进考研的科目占比与达标天数。',
      wide: true,
      body: rows + '<button type="button" class="btn sm mt12" data-wk-add>＋ 添加分类</button>',
      submitText: '保存',
      onSubmit: function () {
        var root = document.getElementById('modalRoot');
        collect(root);
        Store.save(); App.refresh(); UI.toast('已保存', 'ok');
      }
    });

    function collect(root) {
      d.works.forEach(function (w) {
        var n = findByAttr(root, 'data-wk-name', w.id);
        var ic = findByAttr(root, 'data-wk-icon', w.id);
        var c = findByAttr(root, 'data-wk-color', w.id);
        if (n && n.value.trim()) w.name = n.value.trim();
        if (ic) w.icon = ic.value.trim() || '•';
        if (c && c.value) w.color = UI.safeColor(c.value, '#5b8dff');
      });
    }

    UI.onModalClick(function (e) {
      var root = document.getElementById('modalRoot');
      var del = e.target.closest('[data-wk-del]');
      if (del) {
        var id = del.getAttribute('data-wk-del');
        if (d.works.length <= 1) { UI.toast('至少保留一个分类', 'err'); return; }
        d.works = d.works.filter(function (x) { return x.id !== id; });
        Store.save(); App.refresh();
        UI.closeModal(); setTimeout(works, 50);
        UI.toast('已删除');
        return;
      }
      if (e.target.closest('[data-wk-add]')) {
        collect(root);
        d.works.push({
          id: Store.uid('w_'), name: '分类 ' + (d.works.length + 1), icon: '🧩', color: '#2dd4bf'
        });
        Store.save(); App.refresh();
        UI.closeModal(); setTimeout(works, 50);
      }
    });
  }

  /* ---------------- 周报（覆盖学习 + 生活） ---------------- */
  function weeklyReport() {
    var d = D();
    var days = UI.lastNDays(7);
    var inWeek = function (x) { return days.indexOf(x) >= 0; };

    var totalMin = days.reduce(function (a, x) { return a + Store.minutesOn(x); }, 0);
    var weekExamMin = days.reduce(function (a, x) { return a + Store.minutesOn(x, 'exam'); }, 0);
    var weekWorkMin = days.reduce(function (a, x) { return a + Store.minutesOn(x, 'work'); }, 0);
    var wkTotals = Store.workTotals(days);
    var weekWorkChips = (d.works || []).map(function (w) {
      var v = wkTotals[w.id] || 0;
      return v ? ((w.icon || '') + w.name + ' ' + UI.fmtMinutes(v)) : '';
    }).filter(Boolean).join(' · ');
    var tasks = d.tasks.filter(function (t) { return inWeek(t.date); });
    var doneT = tasks.filter(function (t) { return t.done; });
    var examsWk = d.exams.filter(function (e) { return inWeek(e.date); });
    var habitLines = d.habits.map(function (h) {
      return '- ' + h.name + '：' + days.filter(function (x) { return h.log && h.log[x]; }).length + '/7';
    });
    var reviewLines = d.reviews.filter(function (r) { return inWeek(r.date); });

    /* 生活维度 */
    var expDays = days.map(function (x) {
      var s = 0;
      d.finance.records.forEach(function (r) {
        if (r.date === x && r.type !== 'income') s += r.amount;
      });
      return s;
    });
    var weekExpense = expDays.reduce(function (a, b) { return a + b; }, 0);
    var sleepList = days.map(function (x) { return Store.sleepHours(Store.healthOn(x)); }).filter(function (v) { return v > 0; });
    var avgSleep = sleepList.length ? sleepList.reduce(function (a, b) { return a + b; }, 0) / sleepList.length : 0;
    var moodsWk = days.map(function (x) { return Store.moodOn(x); }).filter(Boolean);
    var avgMood = moodsWk.length ? moodsWk.reduce(function (a, b) { return a + b.score; }, 0) / moodsWk.length : 0;
    var exerciseMin = days.reduce(function (a, x) {
      var l = Store.healthOn(x);
      return a + (l ? (l.exerciseMin || 0) : 0);
    }, 0);
    var booksWk = d.books.filter(function (b) { return b.finishedAt && inWeek(b.finishedAt); });
    var diaryWk = d.diary.filter(function (x) { return inWeek(x.date); });

    var md = '# 本周回顾 · ' + days[0] + ' ~ ' + days[6] + '\n\n'

      + '## 学习\n'
      + '- 专注时长：' + UI.fmtMinutes(totalMin) + '（日均 ' + UI.fmtMinutes(totalMin / 7) + '）\n'
      + (weekWorkMin
          ? '- 其中：考研 ' + UI.fmtMinutes(weekExamMin) + ' · 课业 ' + UI.fmtMinutes(weekWorkMin) + '\n'
            + (weekWorkChips ? '- 课业分布：' + weekWorkChips + '\n' : '')
          : '')
      + '- 完成任务：' + doneT.length + ' / ' + tasks.length + '\n'
      + (examsWk.length
          ? '- 模考：' + examsWk.map(function (e) { return e.name + ' ' + e.score + '/' + e.fullScore; }).join('；') + '\n'
          : '')
      + '\n'

      + '## 每日专注\n'
      + days.map(function (x) {
          var sp = Store.minutesSplitOn(x);
          return '- ' + x + ' ' + UI.weekday(x) + '：' + UI.fmtMinutes(sp.total)
            + (sp.work ? '（考研 ' + UI.fmtMinutes(sp.exam) + ' / 课业 ' + UI.fmtMinutes(sp.work) + '）' : '');
        }).join('\n') + '\n\n'

      + '## 生活\n'
      + '- 支出：¥' + weekExpense.toFixed(0) + '（日均 ¥' + (weekExpense / 7).toFixed(0) + '）\n'
      + (avgSleep ? '- 平均睡眠：' + avgSleep.toFixed(1) + ' 小时\n' : '')
      + (exerciseMin ? '- 运动：' + exerciseMin + ' 分钟\n' : '')
      + (avgMood ? '- 平均心情：' + avgMood.toFixed(1) + ' / 5\n' : '')
      + (booksWk.length ? '- 看完：' + booksWk.map(function (b) { return b.title; }).join('、') + '\n' : '')
      + '- 日记：' + diaryWk.length + ' 篇\n\n'

      + '## 习惯\n'
      + (habitLines.length ? habitLines.join('\n') + '\n\n' : '（还没有习惯）\n\n')

      + '## 复盘\n'
      + (reviewLines.length
          ? reviewLines.map(function (r) {
              var segs = [];
              if (r.did) segs.push(r.did);
              if (r.good) segs.push('👍 ' + r.good);
              if (r.bad) segs.push('👎 ' + r.bad);
              if (r.tomorrow) segs.push('⏭ 明天：' + r.tomorrow);
              return '### ' + r.date + '\n' + (segs.join('\n') || '（无内容）') + '\n';
            }).join('\n')
          : '（本周没有复盘记录）\n');

    UI.modal({
      title: '本周回顾',
      sub: days[0] + ' ~ ' + days[6],
      wide: true,
      body: '<div class="row mb8"><span class="spacer"></span>'
        + '<button type="button" class="btn sm" data-report-copy>📋 复制全文</button></div>'
        + '<pre class="mono small" style="white-space:pre-wrap;line-height:1.8;margin:0">'
        + UI.esc(md) + '</pre>',
      submitText: '导出为 MD',
      cancelText: '关闭',
      onSubmit: function () {
        UI.download('周报_' + Store.dateStr() + '.md', md);
        UI.toast('已导出', 'ok');
      }
    });

    UI.onModalClick(function (e) {
      if (e.target.closest('[data-report-copy]')) {
        var ok = UI.copy(md);
        UI.toast(ok ? '已复制到剪贴板' : '复制失败，请手动选择', ok ? 'ok' : 'err');
      }
    });
  }

  /* ---------------- 记账导出 CSV（Excel 可直接打开，防公式注入） ---------------- */
  function exportFinanceCSV() {
    var d = D();
    if (!d.finance.records.length) { UI.toast('还没有记账数据', 'err'); return; }
    var rows = [['日期', '类型', '金额', '分类', '备注']];
    d.finance.records.slice().sort(function (a, b) {
      return String(a.date || '').localeCompare(String(b.date || ''));
    }).forEach(function (r) {
      rows.push([r.date, r.type === 'income' ? '收入' : '支出', Number(r.amount) || 0, r.category || '', r.note || '']);
    });
    var csv = rows.map(function (row) {
      return row.map(function (c) {
        var s = String(c === null || c === undefined ? '' : c);
        /* 防 Excel/WPS CSV 公式注入 */
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
        return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
    UI.download('记账明细_' + Store.dateStr() + '.csv', '\ufeff' + csv);
    UI.toast('已导出 CSV，可用 Excel 打开', 'ok');
  }

  /* ---------------- 装到手机主屏（PWA） ---------------- */
  function pwaPanel() {
    var st = global.PWA ? global.PWA.status() : null;
    var body = '';

    /* 当前状态 */
    var stateRows = [];
    if (!st) {
      stateRows.push(['PWA 模块', '未加载', 'var(--red)']);
    } else {
      if (st.standalone) stateRows.push(['运行方式', '已装到主屏（独立窗口）', 'var(--green)']);
      else stateRows.push(['运行方式', st.http ? '浏览器标签页' : '本地文件（file://）', '']);
      if (!st.http) stateRows.push(['Service Worker', '本地文件下不可用（浏览器限制）', 'var(--amber)']);
      else if (st.sw === 'ready') stateRows.push(['Service Worker', '已注册，离线可用', 'var(--green)']);
      else if (st.sw === 'failed') stateRows.push(['Service Worker', '注册失败', 'var(--red)']);
      else stateRows.push(['Service Worker', '注册中…', '']);
      if (st.canPrompt) stateRows.push(['安装方式', '可以直接一键安装', 'var(--green)']);
    }
    body += '<div class="grid" style="gap:8px">'
      + stateRows.map(function (r) {
          return '<div class="row" style="gap:10px"><span class="small faint" style="min-width:120px">' + r[0] + '</span>'
            + '<span class="small" style="color:' + (r[2] || 'var(--text)') + '">' + r[1] + '</span></div>';
        }).join('')
      + '</div>';

    /* 一步安装 */
    if (st && st.canPrompt && !st.standalone) {
      body += '<button class="btn primary block mt16" data-pwa="install">📱 一键装到主屏</button>';
    }

    /* 手动步骤 */
    var isIos = st && st.ios;
    body += '<div class="card pad-sm mt16" style="border-color:var(--border)">'
      +   '<div class="bold mb8">手动添加的方法</div>'
      +   '<div class="small faint" style="line-height:1.9">'
      +   (isIos
          ? '① 用 <b>Safari</b> 打开这个页面（iOS 只有 Safari 能装）<br>'
            + '② 点底部的「分享」按钮<br>'
            + '③ 选「添加到主屏幕」'
          : '① 用 <b>Chrome / Edge</b> 打开这个页面（华为/小米自带浏览器可能不支持）<br>'
            + '② 右上角菜单（⋮）<br>'
            + '③ 选「添加到主屏幕」或「安装应用」')
      +   '</div>'
      + '</div>';

    body += '<div class="small faint mt16">装到主屏之后：点图标直接全屏打开，不再需要输网址；'
      + '页面会被缓存到本机，<b>断网也能记录</b>，联网后自动同步。</div>';

    /* file:// 下浏览器不允许用 Service Worker —— 别只说「不可用」，要给出下一步 */
    if (st && !st.http) {
      body += '<div class="card pad-sm mt16" style="border-color:var(--border)">'
        +   '<div class="bold mb8">那本地文件怎么才能装到主屏？</div>'
        +   '<div class="small faint" style="line-height:1.9">'
        +   '装到主屏 + 离线缓存都要用 <b>http(s) 地址</b>打开，这是浏览器定的规矩，'
        +   '双击 <code>index.html</code>（<code>file://</code>）用不了。<br>'
        +   '想用的话把整个文件夹部署到任意静态托管（GitHub Pages / Vercel / 任意服务器）拿一个网址即可；'
        +   '<b>只在这台电脑上用的话，双击打开就够，不需要部署。</b>'
        +   '</div>'
        + '</div>';
    }

    UI.modal({
      title: '📱 装到手机主屏',
      sub: '装完之后点图标就能用，断网也能记',
      body: body,
      wide: true,
      submitText: '知道了',
      cancelText: null,
      onSubmit: function () {}
    });

    UI.onModalClick(function (e) {
      var b = e.target.closest('[data-pwa]');
      if (!b) return;
      if (b.getAttribute('data-pwa') === 'install') {
        var ok = global.PWA ? global.PWA.promptInstall() : false;
        if (!ok) { UI.toast('这个浏览器不给自动装，按下面步骤手动添加', 'err'); return; }
        UI.closeModal();
      }
    });
  }

  /* ---------------- 数据管理 ---------------- */
  /* 存储占用：接近上限要变红，因为写不进去 = 静默丢数据 */
  function storageRowHtml(size) {
    var si = Store.storageInfo ? Store.storageInfo() : null;
    if (!si) return (size / 1024).toFixed(1) + ' KB';
    var color = si.pct > 0.85 ? 'var(--red)' : (si.pct > 0.6 ? 'var(--amber)' : '');
    var txt = Store.formatBytes(si.bytes) + ' / 约 ' + Store.formatBytes(si.quota)
            + '（' + Math.round(si.pct * 100) + '%）';
    return '<span' + (color ? ' style="color:' + color + '"' : '') + '>' + txt + '</span>';
  }

  /* 云端覆盖本机之前留的那份底，有就提示可以捞回来 */
  function conflictBlockHtml() {
    var c = Store.getConflict ? Store.getConflict() : null;
    if (!c) return '';
    return '<div class="mt16" style="border:1px solid var(--amber);border-radius:10px;padding:11px 13px">'
      + '<div class="small bold">有一份「被云端覆盖前」的本机备份</div>'
      + '<div class="tiny faint" style="margin:4px 0 9px">'
      +   relTime(c.at) + ' 的本机数据。如果那次同步覆盖丢了你想要的内容，可以从这里捞回来。</div>'
      + '<div class="row wrap" style="gap:9px">'
      +   '<button class="btn sm" data-tool="unconflict">恢复这份本机数据</button>'
      +   '<button class="btn sm ghost" data-tool="dropconflict">丢弃</button>'
      + '</div></div>';
  }

  /* ---------------- 自动快照（轮转 3 份） ---------------- */
  function snapPanel() {
    var list = (Store.listSnapshots ? Store.listSnapshots() : []);
    var body;
    if (!list.length) {
      body = '<div class="small faint">还没有自动快照。系统每 10 分钟自动存一份，'
        + '也可以点下面「立刻存一份」马上留底。</div>';
    } else {
      body = '<div class="small faint" style="margin-bottom:8px">系统每 10 分钟自动存一份，'
        + '轮转保留 3 份。恢复会用所选快照覆盖当前数据（当前状态会先自动留底）。</div>';
      body += list.map(function (sn, i) {
        var tasks = (sn.data && sn.data.tasks) ? sn.data.tasks.length : 0;
        var notes = (sn.data && sn.data.notes) ? sn.data.notes.length : 0;
        return '<div class="row" style="gap:10px;padding:8px 0;border-bottom:1px solid var(--border-soft)">'
          + '<span>' + (i === 0 ? '🕒' : '·') + '</span>'
          + '<span class="small">' + relTime(sn.at) + (i === 0 ? ' <span class="tiny faint">最新</span>' : '') + '</span>'
          + '<span class="spacer"></span>'
          + '<span class="tiny faint">' + tasks + ' 任务 · ' + notes + ' 笔记</span>'
          + '<button class="btn sm" data-snap="' + UI.esc(sn.slot) + '">恢复</button>'
          + '</div>';
      }).join('');
    }

    UI.modal({
      title: '自动快照',
      sub: '数据被写坏时的退路',
      body: body,
      fields: [],
      submitText: '立刻存一份',
      cancelText: '关闭',
      onSubmit: function () {
        var ok = Store.writeSnapshot && Store.writeSnapshot(Date.now());
        UI.toast(ok ? '已存一份快照' : '存储空间不足，快照失败', ok ? 'ok' : 'err');
        UI.closeModal();
        setTimeout(snapPanel, 60);
        return false;
      }
    });

    UI.onModalClick(function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-snap]') : null;
      if (!b) return;
      var slot = b.getAttribute('data-snap');
      UI.confirm('用这份快照覆盖当前数据？', function () {
        if (Store.writeSnapshot) Store.writeSnapshot(Date.now());   /* 先把现状留底 */
        var ok = Store.restoreSnapshot(slot);
        UI.toast(ok ? '已从快照恢复' : '恢复失败', ok ? 'ok' : 'err');
        UI.closeModal();
        App.refresh();
      }, { submitText: '恢复' });
    });
  }

  /* 清理没有被任何日记引用的照片。
     删日记时照片是故意留着的（回收站还原后图还在），所以需要一个显式的清理入口。 */
  function cleanPhotos() {
    if (!global.Photos || !Photos.supported()) { UI.toast('这台设备没有照片库', 'err'); return; }
    Photos.listOrphans(Photos.usedIds()).then(function (o) {
      if (!o.ids.length) { UI.toast('没有需要清理的照片', 'ok'); return; }
      UI.confirm('清理未使用的照片？有 ' + o.ids.length + ' 张照片没有被任何日记引用，占用 '
        + Store.formatBytes(o.bytes) + '。删除后无法恢复。'
        + '（回收站日记与编辑器草稿里的照片会自动保留）',
        function () {
          Photos.cleanOrphans(Photos.usedIds()).then(function (r) {
            UI.toast('已清理 ' + r.removed + ' 张，释放 ' + Store.formatBytes(r.bytes), 'ok');
            UI.closeModal();
            setTimeout(dataTools, 80);
          }).catch(function () { UI.toast('清理照片失败', 'err'); });
        }, { submitText: '清理' });
    }).catch(function () { UI.toast('读取照片库失败', 'err'); });
  }

  function dataTools() {
    var d = D();
    var size = 0;
    try { size = (localStorage.getItem(Store.KEY) || '').length; } catch (e) {}

    function row(label, value) {
      return '<div class="row" style="padding:7px 0;border-bottom:1px solid var(--border-soft)">'
        + '<span class="small">' + label + '</span>'
        + '<span class="spacer"></span>'
        + '<span class="small bold">' + value + '</span></div>';
    }

    var body = ''
      + '<div class="grid g2" style="gap:16px">'
      +   '<div>'
      +     row('任务', d.tasks.length + ' 条')
      +     row('番茄记录', d.pomodoros.length + ' 条')
      +     row('错题（已下线，数据保留）', d.mistakes.length + ' 题')
      +     row('模考', d.exams.length + ' 次')
      +     row('笔记 · 日记', d.notes.length + ' / ' + d.diary.length)
      +   '</div>'
      +   '<div>'
      +     row('记账明细', d.finance.records.length + ' 笔')
      +     row('健康记录', d.health.logs.length + ' 天')
      +     row('心情记录', d.moods.length + ' 天')
      +     row('书影音 · 目标', d.books.length + ' / ' + d.goals.length)
      +     row('占用空间', storageRowHtml(size))
      +     ((global.Photos && Photos.supported())
              ? row('照片', '<span id="phStat">统计中…</span>')
              : row('照片', '<span class="faint">这台设备不可用</span>'))
      +   '</div>'
      + '</div>'
      + conflictBlockHtml()
      + '<div class="row wrap mt16" style="gap:9px">'
      +   '<button class="btn sm primary" data-tool="sync">☁ 云同步</button>'
      +   '<button class="btn sm" data-tool="trash">🗑 回收站'
      +     ((D().trash || []).length ? '（' + D().trash.length + '）' : '') + '</button>'
      +   '<button class="btn sm" data-tool="export">导出全部数据</button>'
      +   '<button class="btn sm" data-tool="import">导入备份</button>'
      +   '<button class="btn sm" data-tool="subjects">科目管理</button>'
      +   '<button class="btn sm" data-tool="works">课业分类</button>'
      +   '<button class="btn sm" data-tool="csv">📊 导出记账 CSV</button>'
      +   '<button class="btn sm" data-tool="obsidian">📝 导出 Obsidian 库</button>'
      +   '<button class="btn sm" data-tool="pwa">📱 装到手机主屏</button>'
      +   ((global.Photos && Photos.supported())
            ? '<button class="btn sm" data-tool="cleanphotos">🧹 清理未使用的照片</button>' : '')
      +   '<button type="button" class="btn sm" data-tool="snap">⏱ 从快照恢复</button>'
      +   '<button type="button" class="btn sm" data-tool="clearcache">🔄 刷新离线缓存</button>'
      +   '<button type="button" class="btn sm" data-tool="gov28">↩ 一键返回 v28 经典版</button>'
      +   '<button type="button" class="btn sm danger" data-tool="reset">清空所有数据</button>'
      + '</div>'
      + '<div class="mt12 small faint">'
      +   (function () {
            var s = Store.getSnapshot && Store.getSnapshot();
            return s ? '系统每 10 分钟自动存一份快照、轮转保留 3 份（最近 ' + relTime(s.at) + '），出问题可以回滚。'
                     : '数据只存在这台电脑的浏览器里，不上传任何服务器。';
          })()
      +   ' 换电脑或清理浏览器数据前，记得先导出备份。'
      +   (Store.daysSinceBackup() === -1
            ? '<span style="color:var(--amber)">你还没做过备份。</span>'
            : '上次备份：' + Store.daysSinceBackup() + ' 天前。')
      + '</div>'
      + ((global.Photos && Photos.supported())
            ? '<div class="mt8 tiny faint">照片存在浏览器的 IndexedDB 里，不占上面那 5MB，'
              + '<b>但也不参与云同步</b> —— 换设备只能看到「不在这台设备上」的占位。'
              + '想把照片带走或备份，请用「📝 导出 Obsidian 库」（会把图片一起打包进 zip）。</div>'
              + '<div class="mt4 tiny faint" id="phPersist"></div>'
            : '');

    UI.modal({
      title: '数据管理',
      body: body,
      wide: true,
      submitText: '关闭',
      cancelText: null,
      onSubmit: function () {}
    });

    /* 照片统计是异步的（要扫 IndexedDB 游标），先渲染再回填 */
    if (global.Photos && Photos.supported()) {
      Photos.stats().then(function (s) {
        var el = document.getElementById('phStat');
        if (!el) return;
        el.textContent = s.count ? (s.count + ' 张 · ' + Store.formatBytes(s.bytes)) : '还没有';
        var note = document.getElementById('phPersist');
        if (note) {
          if (s.persisted === true) { note.textContent = '已申请持久化，不会被自动清理'; }
          else if (s.persisted === false) { note.textContent = '存储是「尽力而为」的：磁盘紧张时浏览器可能清掉照片，重要照片记得留原件'; }
          else { note.textContent = ''; }
        }
      }).catch(function () {
        var el = document.getElementById('phStat');
        if (el) el.textContent = '读取失败';
      });
    }

    UI.onModalClick(function (e) {
      var b = e.target.closest('[data-tool]');
      if (!b) return;
      var t = b.getAttribute('data-tool');
      if (t === 'export') document.getElementById('exportBtn').click();
      if (t === 'import') document.getElementById('importBtn').click();
      if (t === 'subjects') { UI.closeModal(); setTimeout(subjects, 60); }
      if (t === 'works') { UI.closeModal(); setTimeout(works, 60); }
      if (t === 'sync') { UI.closeModal(); setTimeout(syncPanel, 60); }
      if (t === 'trash') { UI.closeModal(); setTimeout(trashPanel, 60); }
      if (t === 'csv') { exportFinanceCSV(); return; }
      if (t === 'cleanphotos') { cleanPhotos(); return; }
      if (t === 'obsidian') {
        if (global.ObsidianExport) { global.ObsidianExport.exportVault(); }
        return;
      }
      if (t === 'pwa') { UI.closeModal(); setTimeout(pwaPanel, 60); return; }
      if (t === 'snap') { UI.closeModal(); setTimeout(snapPanel, 60); return; }
      if (t === 'unconflict') {
        UI.confirm('用那份「被云端覆盖前」的本机备份覆盖当前数据？当前状态会先自动留一份快照。', function () {
          if (Store.writeSnapshot) Store.writeSnapshot(Date.now());
          var ok = Store.restoreConflict();
          UI.toast(ok ? '已恢复覆盖前的本机数据' : '恢复失败', ok ? 'ok' : 'err');
          UI.closeModal();
          App.refresh();
        }, { submitText: '恢复' });
        return;
      }
      if (t === 'dropconflict') {
        Store.clearConflict();
        UI.toast('已丢弃那份备份');
        UI.closeModal(); setTimeout(dataTools, 60);
        return;
      }
      if (t === 'clearcache') {
        UI.confirm('清除本机离线缓存并重新加载页面？（不会删除你的日记、任务等个人数据）', function () {
          var reload = function () { location.reload(); };
          if (global.PWA && PWA.clearCache) PWA.clearCache().then(reload, reload);
          else reload();
        }, { title: '刷新离线缓存', submitText: '立即刷新' });
        return;
      }
      if (t === 'gov28') { UI.closeModal(); setTimeout(goV28, 60); return; }
      if (t === 'reset') {
        var hasPh = global.Photos && Photos.supported();
        UI.confirm('这会彻底清空本机所有数据（任务、记账、日记、健康记录、快照、云同步 Token 与 AI Key）'
            + (hasPh ? '，以及全部照片' : '') + '，且无法撤销（云端 Gist 不受影响，但本机将自动断开同步以免数据复活）。建议先导出备份，确定继续？',
          function () {
            if (Store.clearAllStorage) Store.clearAllStorage(false);
            else { try { localStorage.removeItem(Store.KEY); } catch (err) {} }
            /* 照片在 IndexedDB 里，清 localStorage 带不走它，得单独清 */
            var go = function () { location.reload(); };
            if (hasPh) Photos.clear().then(go, go);
            else go();
          }, { title: '清空所有数据', submitText: '确定清空' });
      }
    });
  }

  /* ---------------- 云同步 ---------------- */
  function relTime(ts) {
    if (!ts) return '从未';
    var diff = Math.floor((Date.now() - ts) / 1000);
    if (diff < 60) return '刚刚';
    if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
    if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
    return Math.floor(diff / 86400) + ' 天前';
  }

  function syncGuide() {
    return '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:13px">'
      + '<div class="small faint mb8">怎么拿到 token（3 步，约 1 分钟）</div>'
      + '<ol class="small faint" style="margin:0;padding-left:18px;line-height:1.9">'
      +   '<li>打开 <span class="mono">github.com/settings/tokens</span>（需登录 GitHub）</li>'
      +   '<li>点 <b>Generate new token (classic)</b>，只勾 <b>gist</b> 一项，生成</li>'
      +   '<li>复制那串 <span class="mono">ghp_...</span> 粘贴到上面，点「连接」</li>'
      + '</ol>'
      + '<div class="tiny faint mt8">token 只存在你本机浏览器里，且只有 gist 权限，随时可在 GitHub 上撤销。</div>'
      + '</div>';
  }

  /* ---------------- 回收站 ---------------- */
  function trashPanel() {
    var list = D().trash || [];
    var body = '';

    if (!list.length) {
      body = UI.empty('🗑', '回收站是空的。删错东西时会先存到这里。');
    } else {
      body = '<div class="row mb12"><span class="small faint">共 ' + list.length
        + ' 项 · 恢复后会回到原来的位置</span>'
        + '<span class="spacer"></span>'
        + '<button class="btn sm danger" data-trash="empty">清空回收站</button></div>';

      body += list.slice(0, 60).map(function (t) {
        var label = Store.TRASH_LABEL[t.type] || t.type;
        var it = t.item || {};
        var title = it.title || it.name || it.stem || it.content || it.note || '';
        title = String(title).replace(/\s+/g, ' ').slice(0, 50) || '(无标题)';
        return '<div class="item" style="margin-bottom:6px">'
          + '<div class="item-body">'
          +   '<div class="row" style="gap:8px">'
          +     '<span class="tag gray">' + UI.esc(label) + '</span>'
          +     '<span class="item-title">' + UI.esc(title) + '</span>'
          +   '</div>'
          +   '<div class="item-sub">删于 ' + relTime(t.at) + '</div>'
          + '</div>'
          + '<div class="item-actions" style="opacity:1">'
          +   '<button type="button" class="btn sm" data-trash="restore" data-id="' + UI.esc(t.id) + '">恢复</button>'
          +   '<button type="button" class="icon-btn" data-trash="purge" data-id="' + UI.esc(t.id) + '">彻底删</button>'
          + '</div></div>';
      }).join('');

      if (list.length > 60) {
        body += '<div class="small faint center mt8">…还有 ' + (list.length - 60) + ' 项</div>';
      }
    }

    UI.modal({
      title: '🗑 回收站',
      sub: '误删的东西可以在这里恢复',
      body: body,
      wide: true,
      submitText: '关闭',
      cancelText: null,
      onSubmit: function () {}
    });

    UI.onModalClick(function (e) {
      var b = e.target.closest('[data-trash]');
      if (!b) return;
      var act = b.getAttribute('data-trash');

      if (act === 'empty') {
        UI.confirm('清空回收站？清空后无法恢复。', function () {
          Store.emptyTrash();
          UI.closeModal(); setTimeout(trashPanel, 60);
          App.refresh();
        }, { submitText: '清空' });
        return;
      }
      if (act === 'restore') {
        var ok = Store.restoreTrash(b.getAttribute('data-id'));
        UI.toast(ok ? '已恢复' : '恢复失败', ok ? 'ok' : 'err');
        UI.closeModal(); setTimeout(trashPanel, 60);
        App.refresh();
        return;
      }
      if (act === 'purge') {
        Store.purgeTrash(b.getAttribute('data-id'));
        UI.closeModal(); setTimeout(trashPanel, 60);
        App.refresh();
        return;
      }
    });
  }

  /* 同步历史（最近 8 条），用来回答「到底同步了没」 */
  function syncLogHtml() {
    var logs = (global.Sync && global.Sync.getLogs) ? global.Sync.getLogs() : [];
    if (!logs.length) {
      return '<div class="row" style="gap:8px"><span class="small faint">同步历史</span>'
        + '<span class="spacer"></span><span class="tiny faint">还没有记录</span></div>';
    }
    var NAMES = {
      auto: '自动同步', push: '本机 → 云端', pull: '云端 → 本机',
      merge: '双端智能合并',
      'push-forced': '强制上传', 'pull-forced': '强制拉取', 'push-first': '首次上传',
      same: '内容一致', 'pull-conflict': '冲突 · 采用云端', busy: '跳过（忙）',
      unconfigured: '未配置'
    };
    return '<div class="row"><span class="small faint">同步历史</span>'
      + '<span class="spacer"></span>'
      + '<button class="icon-btn" data-sync-act="clearlog" style="padding:1px 8px">清空</button></div>'
      + '<div class="mt8">' + logs.slice(0, 8).map(function (l) {
          return '<div class="row tiny" style="gap:8px;padding:3px 0">'
            + '<span>' + (l.ok ? '✅' : '❌') + '</span>'
            + '<span class="faint" style="min-width:56px">' + relTime(l.t) + '</span>'
            + '<span>' + UI.esc(NAMES[l.d] || l.d) + '</span>'
            + '<span class="spacer"></span>'
            + (l.ok ? '' : '<span style="color:var(--red)">' + UI.esc(String(l.msg).slice(0, 30)) + '</span>')
            + '</div>';
        }).join('') + '</div>';
  }

  /* 云端已有仓库列表（null = 还没查过；由「查看云端已有的数据仓库」按钮填充） */
  var _gistCandidates = null;

  function findGistsHtml(curId) {
    if (!_gistCandidates) return '';
    if (!_gistCandidates.length) {
      return '<div class="small faint mt12">云端没有找到已有的数据仓库 —— 下次同步会自动新建一个。</div>';
    }
    var h = '<div class="card pad-sm mt12" style="border-color:var(--border)">'
      + '<div class="bold mb8">云端已有 ' + _gistCandidates.length + ' 个数据仓库</div>';
    _gistCandidates.forEach(function (g) {
      var cur = g.id === curId;
      var at = Date.parse(g.updatedAt) || 0;
      h += '<div class="row wrap" style="gap:9px;padding:5px 0">'
        + '<span class="small' + (cur ? ' bold' : ' faint') + '">' + relTime(at) + '</span>'
        + '<span class="small faint mono">' + UI.esc(String(g.id).slice(0, 8)) + '…</span>'
        + '<span class="small faint">' + (g.hasData ? Math.max(1, Math.round(g.size / 1024)) + ' KB' : '空仓库') + '</span>'
        + '<span class="spacer"></span>'
        + (cur ? '<span class="tag green">正在用</span>'
               : '<button class="btn sm" data-sync-act="usegist" data-id="' + UI.esc(g.id) + '">用这个</button>')
        + '</div>';
    });
    h += '<div class="tiny faint mt8">不确定用哪个？看<b>更新时间</b>和<b>大小</b>——时间最近、体积大的通常数据最全。'
      + '切换后会按时间戳自动对齐两边数据，覆盖前的本机数据会留底（可在「🗄 数据」里恢复）。</div>'
      + '</div>';
    return h;
  }

  function syncPanel() {
    var S = global.Sync;
    if (!S) { UI.toast('同步模块未加载', 'err'); return; }
    var st = S.getState();
    var c = S.getCfg();
    var connected = !!(c.token && c.gistId);
    var gistUrl = UI.safeUrl(S.gistUrl ? S.gistUrl() : '', 'https://gist.github.com/');

    /* idle 时别再说「未配置」—— 已经连着 token 却显示未配置，自相矛盾 */
    var statusText = { idle: connected ? '待同步' : '未配置', connecting: '连接中…', ok: '已同步', error: '出错' }[st.status] || st.status;

    var body = '';
    if (connected) {
      body += '<div class="row" style="gap:8px;padding:10px 13px;border:1px solid var(--border);border-radius:10px;background:var(--green-soft);margin-bottom:14px">'
        + '<span>✅ 已连接 GitHub</span>'
        + '<span class="spacer"></span>'
        + '<span class="small faint">' + UI.esc(statusText) + ' · '
        +   (st.lastSyncAt ? relTime(st.lastSyncAt) : '尚未同步') + '</span>'
        + '</div>'
        + '<div class="small mt12">数据仓库：'
        +   (gistUrl
              ? '<a href="' + UI.esc(gistUrl) + '" target="_blank" rel="noopener noreferrer">' + UI.esc(gistUrl) + '</a>'
                + ' <button type="button" class="icon-btn" data-sync-act="copygist">复制</button>'
              : '<span class="faint">还没建立</span>')
        + '</div>'
        + '<div class="row wrap mt12" style="gap:9px">'
        +   '<button type="button" class="btn sm" data-sync-act="findgists">🔍 查看云端已有的数据仓库</button>'
        + '</div>'
        + findGistsHtml(c.gistId)
        + '<div class="row wrap" style="gap:9px">'
        +   '<button type="button" class="btn primary sm" data-sync-act="now">立即同步</button>'
        +   '<button type="button" class="btn sm" data-sync-act="toggle">'
        +     (c.enabled ? '关闭自动同步' : '开启自动同步') + '</button>'
        +   '<button type="button" class="btn danger sm" data-sync-act="disconnect">断开</button>'
        + '</div>'
        + '<div class="small faint mt12">'
        +   (c.enabled
              ? '自动同步已开启：改动约 2.5 秒后自动推送，打开页面时自动拉取。'
              : '自动同步已关闭：点「立即同步」手动同步。') + '</div>'
        + '<div class="tiny faint mt8">「断开」只清除本机的 token，<b>会记住这个数据仓库</b>，'
        +   '下次粘 token 重连还是回到同一个，不会另建新的。</div>'
        + '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:13px">'
        +   '<div class="small faint mb8">两台设备数据不一致时，用它强制对齐</div>'
        +   '<div class="row wrap" style="gap:9px">'
        +     '<button type="button" class="btn sm" data-sync-act="pull">⬇ 用云端覆盖本机</button>'
        +     '<button type="button" class="btn sm" data-sync-act="push">⬆ 用本机覆盖云端</button>'
        +   '</div>'
        +   '<div class="tiny faint mt8">换新设备、或一端数据乱掉时用。'
        +     '「云端覆盖本机」会丢弃本机未同步的改动，请谨慎。</div>'
        + '</div>'
        + '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:13px">'
        +   syncLogHtml()
        + '</div>';
    } else {
      body += '<div class="field mb12"><label for="syncToken">GitHub Token</label>'
        + '<input class="input" id="syncToken" type="password" autocomplete="off" placeholder="ghp_... 或 github_pat_..." /></div>'
        + '<button type="button" class="btn primary block" data-sync-act="connect">连接并同步</button>';
      if (c.gistId) {
        body += '<div class="small faint mt12">本机已记住上次的数据仓库'
          + (gistUrl ? '（<a href="' + UI.esc(gistUrl) + '" target="_blank" rel="noopener noreferrer">' + UI.esc(gistUrl) + '</a>）' : '')
          + '。粘上 token 重连会直接回到它，<b>不会另建新的</b>，也不用担心数据跑到别处。</div>';
      }
      body += syncGuide();
    }
    if (st.status === 'error' && st.error) {
      body += '<div class="small mt12" style="color:var(--red)">⚠ ' + UI.esc(st.error) + '</div>';
    }

    UI.modal({
      title: '☁ 云同步',
      sub: '数据同步到你的 GitHub 私有 gist · 当前页面版本 ' + APP_VER,
      body: body,
      wide: true,
      submitText: '关闭',
      cancelText: null,
      onSubmit: function () {}
    });

    UI.onModalClick(function (e) {
      var b = e.target.closest('[data-sync-act]');
      if (!b) return;
      var act = b.getAttribute('data-sync-act');

      if (act === 'connect') {
        var tok = document.getElementById('syncToken');
        var v = tok ? tok.value.trim() : '';
        if (!v) { UI.toast('先粘贴 token', 'err'); return; }
        _gistCandidates = null;          /* 换了 token，旧列表作废 */
        UI.toast('正在连接…', 'ok');
        S.connect(v).then(function (res) {
          var dir = res && res.syncResult ? res.syncResult.direction : '';
          var msg = res && res.created
            ? '连接成功，已新建数据仓库并上传本机数据'
            : (dir === 'pull' || dir === 'pull-conflict')
              ? '连接成功，已认领云端仓库并拉取最新数据'
              : '连接成功，已认领云端已有的数据仓库并完成对齐';
          UI.toast(msg, 'ok');
          _gistCandidates = (res && res.candidates && res.candidates.length > 1) ? res.candidates : null;
          UI.closeModal(); setTimeout(syncPanel, 60);
          App.refresh();
        }).catch(function (err) {
          UI.toast('连接失败：' + (err && err.message), 'err');
        });
        return;
      }

      if (act === 'copygist') {
        var u = S.gistUrl ? S.gistUrl() : '';
        if (!u) { UI.toast('还没有数据仓库', 'err'); return; }
        var copied = UI.copy ? UI.copy(u) : false;
        UI.toast(copied ? '已复制数据仓库地址' : '复制失败，请点开链接手动复制', copied ? 'ok' : 'err');
        return;
      }

      if (act === 'findgists') {
        if (!S.listCandidates) { UI.toast('同步模块版本过旧，刷新页面再试', 'err'); return; }
        UI.toast('正在查询云端…', 'ok');
        S.listCandidates().then(function (list) {
          _gistCandidates = list;
          UI.closeModal(); setTimeout(syncPanel, 60);
        }).catch(function (err) {
          UI.toast('查询失败：' + (err && err.message), 'err');
        });
        return;
      }

      if (act === 'usegist') {
        var gid = b.getAttribute('data-id');
        if (!gid) return;
        UI.toast('正在切换并对齐数据…', 'ok');
        S.switchGist(gid).then(function (r) {
          var t = (r && (r.direction === 'pull' || r.direction === 'pull-forced')) ? '已切到该仓库，并采用云端数据'
                : (r && r.direction === 'same') ? '已切到该仓库，两边内容一致'
                : '已切到该仓库，并把本机数据推了上去';
          UI.toast(t, 'ok');
          UI.closeModal(); setTimeout(syncPanel, 60);
          App.refresh();
        }).catch(function (err) {
          UI.toast('切换失败：' + (err && err.message), 'err');
        });
        return;
      }

      function report(r) {
        var busy = r.direction === 'busy';
        var pulled = (r.direction === 'pull' || r.direction === 'pull-forced');
        var tail = r.stashed ? '（覆盖前的本机数据已留底，可在「🗄 数据」里恢复）' : '';
        var msg = r.direction === 'merge'
                  ? ('已完成双端智能合并'
                    + (r.stats ? '（合入云端 ' + r.stats.fromRemote + ' 条 · 保留本机 ' + r.stats.fromLocal + ' 条）' : '')
                    + tail)
                : pulled ? '已从云端拉取最新数据，本机已更新' + tail
                : r.direction === 'pull-conflict' ? '发现冲突，已采用云端数据' + tail
                : r.direction === 'push' || r.direction === 'push-forced' || r.direction === 'push-first'
                    ? '已用本机数据覆盖云端'
                : r.direction === 'same' ? '两边内容已一致'
                : busy ? '后台正在同步，稍等 2 秒再点一次'
                : r.direction === 'unconfigured' ? '还没配置同步'
                : '同步完成';
        UI.toast(msg, busy ? 'err' : 'ok');
        App.refresh();
        if (!busy) { UI.closeModal(); setTimeout(syncPanel, 60); }
      }
      function fail(err) {
        UI.toast('同步失败：' + (err && err.message), 'err');
      }

      if (act === 'now') { S.syncNow().then(report).catch(fail); return; }
      if (act === 'pull') {
        UI.confirm('确定用云端数据覆盖本机？覆盖前会自动留一份本机冲突备份（可在「🗄 数据」找回）。', function () {
          S.forcePull().then(report).catch(fail);
        }, { title: '强制拉取云端数据', submitText: '确认覆盖本机' });
        return;
      }
      if (act === 'push') {
        UI.confirm('确定用本机数据强行覆盖云端仓库？云端较新的改动将被替换。', function () {
          S.forcePush().then(report).catch(fail);
        }, { title: '强制推送到云端', submitText: '确认覆盖云端' });
        return;
      }

      if (act === 'toggle') {
        var nowEnabled = !S.getCfg().enabled;
        S.setCfg({ enabled: nowEnabled });
        UI.toast('自动同步已' + (nowEnabled ? '开启' : '关闭'));
        UI.closeModal(); setTimeout(syncPanel, 60);
        return;
      }
      if (act === 'clearlog') {
        try { localStorage.removeItem('aaaai.sync.log'); } catch (e) {}
        UI.closeModal(); setTimeout(syncPanel, 60);
        return;
      }
      if (act === 'disconnect') {
        S.disconnect();
        UI.toast('已断开（本机数据仍在）', 'ok');
        UI.closeModal(); setTimeout(syncPanel, 60);
        return;
      }
    });
  }

  /* ---------------- 主题与字号工坊（v30） ---------------- */
  var SWATCH_COLORS = {
    dark:   ['#0b0e14', '#151c29', '#5b8dff'],
    light:  ['#f4f6fb', '#ffffff', '#2f6bff'],
    forest: ['#0e1614', '#182521', '#34d399'],
    paper:  ['#f7f2e8', '#fffdf8', '#c26425'],
    sakura: ['#fbf5f8', '#ffffff', '#d9468f'],
    ocean:  ['#09111f', '#12223b', '#38bdf8']
  };

  function themeStudio() {
    var cur = Store.getTheme();
    var font = Store.getFontScale ? Store.getFontScale() : 'normal';
    var themes = Store.THEMES || [];

    var body = '<div class="small faint mb8">选择配色主题（实时预览生效）</div>'
      + '<div class="theme-grid mb12">'
      + themes.map(function (t) {
          var sw = SWATCH_COLORS[t.id] || ['#0b0e14', '#151c29', '#5b8dff'];
          return '<button type="button" class="theme-card' + (cur === t.id ? ' active' : '') + '" data-th-pick="' + t.id + '">'
            + '<div class="theme-swatch"><span style="background:' + sw[0] + '"></span><span style="background:' + sw[1] + '"></span><span style="background:' + sw[2] + '"></span></div>'
            + '<div class="small bold">' + t.icon + ' ' + UI.esc(t.name) + '</div>'
            + '<div class="tiny faint">' + UI.esc(t.desc) + '</div>'
            + '</button>';
        }).join('')
      + '</div>'
      + '<div class="small faint mb8 mt12">界面字号</div>'
      + '<div class="seg">'
      +   '<button type="button" class="' + (font === 'compact' ? 'active' : '') + '" data-fs-pick="compact">紧凑（信息更多）</button>'
      +   '<button type="button" class="' + (font === 'normal' ? 'active' : '') + '" data-fs-pick="normal">标准</button>'
      +   '<button type="button" class="' + (font === 'large' ? 'active' : '') + '" data-fs-pick="large">舒适大字</button>'
      + '</div>';

    UI.modal({
      title: '🎨 主题与外观工坊',
      sub: '6 套护眼主题 + 3 档字号，仅保存在本机',
      wide: true,
      body: body,
      submitText: '完成',
      cancelText: null,
      onSubmit: function () {}
    });

    UI.onModalClick(function (e) {
      var tp = e.target.closest('[data-th-pick]');
      if (tp) {
        var tid = tp.getAttribute('data-th-pick');
        Store.setTheme(tid);
        var cards = document.querySelectorAll('[data-th-pick]');
        for (var i = 0; i < cards.length; i++) {
          cards[i].classList.toggle('active', cards[i].getAttribute('data-th-pick') === tid);
        }
        App.refresh();
        return;
      }
      var fp = e.target.closest('[data-fs-pick]');
      if (fp && Store.setFontScale) {
        var fsc = fp.getAttribute('data-fs-pick');
        Store.setFontScale(fsc);
        var btns = document.querySelectorAll('[data-fs-pick]');
        for (var j = 0; j < btns.length; j++) {
          btns[j].classList.toggle('active', btns[j].getAttribute('data-fs-pick') === fsc);
        }
        UI.toast('字号已切换', 'ok');
      }
    });
  }

  /* ---------------- 快捷键与功能指南 ---------------- */
  function helpModal() {
    var rows = [
      ['Ctrl + K', '打开全局搜索 & 快捷指令面板（输入 > 可执行快捷命令）'],
      ['Alt + 1 ~ 8', '快速切换 8 个主页面（今日/生活/备考/课业/知识库/记录/日历/分析）'],
      ['Alt + A', '打开 / 收起右下角 AI 助手面板'],
      ['?', '随时弹出本快捷键与功能速查表'],
      ['空格 / R', '在备考页、课业页或禅意沉浸模式中开始/暂停/重置番茄钟'],
      ['空格 / 1~4', '在知识库「🃏 闪卡记忆」中翻面并以 SM-2 四档极速评分'],
      ['Ctrl + Enter', '在日记或灵感速记框中快速保存'],
      ['Esc', '关闭当前弹窗、搜索面板、AI 面板或退出禅意沉浸模式']
    ];
    var body = '<div class="grid" style="gap:8px">'
      + rows.map(function (r) {
          return '<div class="row" style="gap:12px;padding:6px 0;border-bottom:1px solid var(--border-soft)">'
            + '<kbd style="min-width:96px;text-align:center">' + r[0] + '</kbd>'
            + '<span class="small">' + r[1] + '</span>'
            + '</div>';
        }).join('')
      + '</div>'
      + '<div class="mt12 small faint">当前版本：<b>' + APP_VER + '</b> · 如需切换回经典精简界面，可随时点侧边栏或数据管理里的「↩ 返回 v28」，数据完全共享不丢失。</div>';

    UI.modal({
      title: '⌨️ 快捷键与玩法速查',
      sub: '熟悉几个快捷键，记录速度翻倍',
      wide: true,
      body: body,
      submitText: '知道了',
      cancelText: null,
      onSubmit: function () {}
    });
  }

  /* ---------------- 一键返回经典 v28 版本 ---------------- */
  function goV28() {
    UI.confirm('立即切换到「经典 v28 版本」？你的所有本地记录（日记、记账、任务、习惯、同步设置）与最新版 100% 共享不丢失，进入 v28 后随时可点顶部按钮「🚀 回到最新增强版」。', function () {
      try { Store.persistNow(); } catch (e) {}
      global.location.href = './v28/index.html';
    }, { title: '↩ 返回经典 v28 版本', submitText: '立即切换 v28' });
  }

  global.Settings = {
    open: open,
    subjects: subjects,
    works: works,
    report: weeklyReport,
    data: dataTools,
    sync: syncPanel,
    themes: themeStudio,
    help: helpModal,
    goV28: goV28,
    __settings: open,
    __subjects: subjects,
    __works: works,
    __report: weeklyReport,
    __sync: syncPanel,
    __snap: snapPanel,
    __trash: trashPanel,
    __pwa: pwaPanel
  };
})(window);
