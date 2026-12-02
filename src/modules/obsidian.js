/* ============================================================
   obsidian.js — 一键导出 Obsidian 库
   把全部数据打包成一个 ZIP：日记/错题是独立笔记（带 YAML frontmatter，
   Dataview 可直接查询），其余分类汇总。解压进 Obsidian 仓库即用。
   ZIP 用 store（不压缩）方式手写，零依赖、老内核可用。

   v23 注记：错题本已从应用内下线（界面/搜索/周报全无入口），
   但这里**故意保留**错题笔记的导出 —— 老数据还在本地，
   这是把它们搬去平板/其他错题工具的唯一出口，别顺手删掉。
   ============================================================ */
(function (global) {
  'use strict';

  function D() { return Store.data; }

  /* ---------------- 工具 ---------------- */

  /* 文件名里的这些字符 Obsidian 不允许（会破坏 wikilink） */
  function safeName(s) {
    return String(s || '')
      .replace(/[\\/:*?"<>|#^[\]]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
  }

  /* YAML 值：含特殊字符就整体加引号 */
  function y(v) {
    var s = String(v === undefined || v === null ? '' : v);
    if (s === '') return "''";
    if (/[:#\[\]{}'"&,|>%@`]/.test(s) || /^\s|\s$/.test(s) || s === 'true' || s === 'false') {
      return "'" + s.replace(/'/g, "''") + "'";
    }
    return s;
  }

  function subName(id) {
    var s = Store.subjectById(id);
    return s ? s.name : '未分类';
  }

  /* 课业分类名（v21）：课业任务挂在 works 上，不挂 subjects */
  function workName(id) {
    var w = Store.workById ? Store.workById(id) : null;
    return w ? w.name : '课业';
  }

  /* ---------------- 字节 / ZIP ---------------- */

  var _utf8Enc = typeof TextEncoder === 'function' ? new TextEncoder() : null;

  /* UTF-8 字符串 → Uint8Array（优先 TextEncoder，免疫孤立 UTF-16 代理崩溃） */
  function utf8Bytes(str) {
    var raw = String(str === undefined || str === null ? '' : str);
    if (_utf8Enc) return _utf8Enc.encode(raw);
    try {
      var s = unescape(encodeURIComponent(raw));
      var u8 = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i) & 0xFF;
      return u8;
    } catch (e) {
      /* 替掉孤立代理码点后重试 */
      var safe = raw.replace(/[\uD800-\uDFFF]/g, '\uFFFD');
      var s2 = unescape(encodeURIComponent(safe));
      var u82 = new Uint8Array(s2.length);
      for (var j = 0; j < s2.length; j++) u82[j] = s2.charCodeAt(j) & 0xFF;
      return u82;
    }
  }

  /* 内容 → 字节。字符串按 UTF-8；类型化数组/DataView 按原始字节精确拷贝。 */
  function asBytes(content) {
    if (typeof content === 'string') return utf8Bytes(content);
    if (!content) return new Uint8Array(0);
    if (content instanceof Uint8Array) return content;   /* 本 realm，直接用 */
    if (typeof ArrayBuffer.isView === 'function' && ArrayBuffer.isView(content)) {
      /* 别的 realm 的类型化数组或 DataView：按 byteOffset + byteLength 精准切片 */
      var src = new Uint8Array(content.buffer, content.byteOffset, content.byteLength);
      var out = new Uint8Array(src.length);
      out.set(src);
      return out;
    }
    return utf8Bytes(content);
  }

  var CRC_TABLE = (function () {
    var t = [], c, n, k;
    for (n = 0; n < 256; n++) {
      c = n;
      for (k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(u8) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function dosDateTime(dt) {
    return {
      time: ((dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1)) & 0xFFFF,
      date: (((dt.getFullYear() - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate()) & 0xFFFF
    };
  }

  /* files: [{ name, content }]（content 为字符串或字节）→ Uint8Array（合法 ZIP） */
  function buildZipBytes(files) {
    var now = dosDateTime(new Date());
    var parts = [];       /* 每个元素：Uint8Array */
    var central = [];     /* 中央目录字节 */
    var offset = 0;
    var i, nameU8, dataU8, crc, sz;

    function pushU8(u8) { parts.push(u8); offset += u8.length; }
    function num(v, bytes) {
      var a = [];
      for (var b = 0; b < bytes; b++) { a.push(v & 0xFF); v = v >>> 8; }
      return new Uint8Array(a);
    }
    function sig(s) { return new Uint8Array([s.charCodeAt(0), s.charCodeAt(1), s.charCodeAt(2), s.charCodeAt(3)]); }

    for (i = 0; i < files.length; i++) {
      nameU8 = utf8Bytes(files[i].name);
      /* 内容可以是字符串（md），也可以是字节数组（照片等二进制） */
      dataU8 = asBytes(files[i].content);
      crc = crc32(dataU8);
      sz = dataU8.length;

      /* 本地文件头 */
      var localOffset = offset;
      pushU8(sig('PK\x03\x04'));
      pushU8(num(20, 2));            /* version needed */
      pushU8(num(0x0800, 2));        /* UTF-8 文件名标记 */
      pushU8(num(0, 2));             /* method 0 = store */
      pushU8(num(now.time, 2)); pushU8(num(now.date, 2));
      pushU8(num(crc, 4)); pushU8(num(sz, 4)); pushU8(num(sz, 4));
      pushU8(num(nameU8.length, 2)); pushU8(num(0, 2));
      pushU8(nameU8);
      pushU8(dataU8);

      /* 中央目录条目 */
      var ce = [];
      function cpush(u8) { for (var q = 0; q < u8.length; q++) ce.push(u8[q]); }
      cpush(sig('PK\x01\x02'));
      cpush(num(20, 2));             /* version made by */
      cpush(num(20, 2));             /* version needed */
      cpush(num(0x0800, 2));
      cpush(num(0, 2));
      cpush(num(now.time, 2)); cpush(num(now.date, 2));
      cpush(num(crc, 4)); cpush(num(sz, 4)); cpush(num(sz, 4));
      cpush(num(nameU8.length, 2)); cpush(num(0, 2)); cpush(num(0, 2));  /* extra / comment */
      cpush(num(0, 2));              /* disk start */
      cpush(num(0, 2));              /* internal attrs（2 字节！） */
      cpush(num(0, 4));              /* external attrs（4 字节） */
      cpush(num(localOffset, 4));
      cpush(nameU8);
      var ceU8 = new Uint8Array(ce);
      central.push(ceU8);
    }

    var cdOffset = offset;
    var cdSize = 0;
    for (i = 0; i < central.length; i++) { pushU8(central[i]); cdSize += central[i].length; }

    /* EOCD */
    var ep = [];
    function epush(u8) { for (var q = 0; q < u8.length; q++) ep.push(u8[q]); }
    epush(sig('PK\x05\x06'));
    epush(num(0, 2)); epush(num(0, 2));
    epush(num(files.length, 2)); epush(num(files.length, 2));
    epush(num(cdSize, 4)); epush(num(cdOffset, 4));
    epush(num(0, 2));
    pushU8(new Uint8Array(ep));

    /* 拼接 */
    var total = 0;
    for (i = 0; i < parts.length; i++) total += parts[i].length;
    var out = new Uint8Array(total);
    var p = 0;
    for (i = 0; i < parts.length; i++) { out.set(parts[i], p); p += parts[i].length; }
    return out;
  }

  /* ---------------- 笔记内容 ---------------- */

  function mdCell(s) {
    return String(s === undefined || s === null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  }

  function expenseOn(date) {
    var s = 0;
    D().finance.records.forEach(function (r) {
      if (r && r.date === date && r.type !== 'income') s += (Number(r.amount) || 0);
    });
    return s;
  }

  /* 有任何记录的日期全集 */
  function allDates() {
    var seen = {};
    var d = D();
    function mark(x) { if (x) seen[x] = true; }
    d.diary.forEach(function (x) { mark(x.date); });
    d.moods.forEach(function (x) { mark(x.date); });
    d.tasks.forEach(function (x) { mark(x.date); });
    d.pomodoros.forEach(function (x) { mark(x.date); });
    d.finance.records.forEach(function (x) { mark(x.date); });
    d.health.logs.forEach(function (x) { mark(x.date); });
    d.reviews.forEach(function (x) { mark(x.date); });
    return Object.keys(seen).sort();
  }

  /* 一天的日记笔记 */
  /* 照片文件名：日期 + 该日所有日记合并后的序号 */
  function photoName(date, i) {
    return safeName(date) + '-' + (i + 1) + '.jpg';
  }

  /* 每篇日记要带哪几张照片（合并同日所有日记照片，避免多篇日记丢图） */
  function diaryPhotoPlan() {
    var byDate = {}, order = [];
    D().diary.forEach(function (x) {
      if (!x || !x.date || !Array.isArray(x.photos) || !x.photos.length) return;
      if (!byDate[x.date]) { byDate[x.date] = []; order.push(x.date); }
      x.photos.forEach(function (id) { if (id) byDate[x.date].push(id); });
    });
    var plan = [];
    order.forEach(function (date) {
      byDate[date].forEach(function (id, i) {
        plan.push({ id: id, date: date, name: '日常/附件/' + photoName(date, i) });
      });
    });
    return plan;
  }

  function dayNote(date) {
    var d = D();
    var tasks = Store.tasksOn(date);
    var minutes = Store.minutesOn(date);
    var mood = Store.moodOn(date);
    var health = Store.healthOn(date) || {};
    var sleep = Store.sleepHours(health);
    var diaries = d.diary.filter(function (x) { return x && x.date === date; });
    var reviews = d.reviews.filter(function (x) { return x && x.date === date; });
    var expense = expenseOn(date);
    var habits = d.habits.filter(function (h) { return h.log && h.log[date]; });
    var done = tasks.filter(function (t) { return t.done; }).length;

    var allTags = [], tagSeen = {};
    var allPhotos = [];
    diaries.forEach(function (x) {
      (x.tags || []).forEach(function (t) {
        if (t && !tagSeen[t]) { tagSeen[t] = true; allTags.push(t); }
      });
      (x.photos || []).forEach(function (id) { if (id) allPhotos.push(id); });
    });

    var fm = '---\n'
      + 'date: ' + date + '\n'
      + 'type: 日记\n'
      + (mood ? 'mood: ' + mood.score + '\n' : '')
      + (sleep ? 'sleep: ' + sleep.toFixed(1) + '\n' : '')
      + (health.water ? 'water: ' + health.water + '\n' : '')
      + (minutes ? 'focus_min: ' + minutes + '\n' : '')
      + (expense ? 'expense: ' + expense.toFixed(2) + '\n' : '')
      + (tasks.length ? 'tasks_done: ' + done + '\ntasks_total: ' + tasks.length + '\n' : '')
      + (allTags.length
          ? 'tags:\n' + allTags.map(function (t) { return '  - ' + y(t); }).join('\n') + '\n'
          : '')
      + '---\n\n';

    var body = '# ' + date + ' ' + (global.UI ? global.UI.weekday(date) : '') + '\n\n';

    var diaryText = diaries.map(function (x) { return x.content || ''; }).filter(Boolean).join('\n\n---\n\n');
    if (diaryText) body += diaryText + '\n\n';
    if (mood && mood.note) body += '> 心情备注：' + mood.note + '\n\n';

    /* 照片：用 Obsidian 的 wikilink 嵌进来（附件放在同名 zip 的 日常/附件/ 下） */
    if (allPhotos.length) {
      body += allPhotos.map(function (id, i) {
        return '![[' + photoName(date, i) + ']]';
      }).join('\n') + '\n\n';
    }

    if (tasks.length) {
      body += '## 任务\n';
      tasks.forEach(function (t) {
        body += '- [' + (t.done ? 'x' : ' ') + '] ' + t.title
          + (t.type === 'exam' ? '（' + subName(t.subjectId) + '）'
            : t.type === 'work' ? '（🧩 ' + workName(t.workId) + '）' : '') + '\n';
      });
      body += '\n';
    }

    if (habits.length) {
      body += '## 习惯\n' + habits.map(function (h) { return '- ✅ ' + h.name; }).join('\n') + '\n\n';
    }

    if (reviews.length) {
      body += '## 复盘\n';
      reviews.forEach(function (review) {
        if (review.did) body += '- 📝 ' + review.did + '\n';
        if (review.good) body += '- 👍 ' + review.good + '\n';
        if (review.bad) body += '- 👎 ' + review.bad + '\n';
        if (review.tomorrow) body += '- ⏭ 明天：' + review.tomorrow + '\n';
      });
      body += '\n';
    }

    var stats = [];
    if (minutes) stats.push('专注 ' + Math.round(minutes / 60 * 10) / 10 + ' 小时');
    if (expense) stats.push('支出 ¥' + expense.toFixed(1));
    if (sleep) stats.push('睡眠 ' + sleep.toFixed(1) + 'h');
    if (stats.length) body += '## 数据\n' + stats.join(' · ') + '\n';

    return fm + body;
  }

  /* 一道错题的笔记 */
  function mistakeNote(m) {
    var fm = '---\n'
      + 'type: 错题\n'
      + 'subject: ' + y(subName(m.subjectId)) + '\n'
      + 'chapter: ' + y(m.chapter || '') + '\n'
      + 'reason: ' + y(m.reason || '') + '\n'
      + 'stage: ' + (m.stage || 0) + '\n'
      + 'mastered: ' + (m.mastered ? 'true' : 'false') + '\n'
      + 'next_review: ' + y(m.nextReview || '') + '\n'
      + 'created: ' + y(m.createdAt || '') + '\n'
      + 'review_count: ' + ((m.history && m.history.length) || 0) + '\n'
      + 'tags:\n'
      + '  - 错题\n'
      + '  - ' + y('错题/' + subName(m.subjectId)) + '\n'
      + (m.tag ? '  - ' + y(m.tag) + '\n' : '')
      + '---\n\n';

    var body = '## 题目\n' + (m.stem || '') + '\n\n';
    if (m.myAnswer) body += '## 我错在哪\n' + m.myAnswer + '\n\n';
    if (m.rightAnswer) body += '## 正确解法\n' + m.rightAnswer + '\n\n';
    if (m.reason) body += '## 错因\n' + m.reason + '\n';
    if (m.history && m.history.length) {
      body += '\n> 复习记录：' + m.history.join('、') + '\n';
    }
    return fm + body;
  }

  function mistakeFileName(m, usedNames) {
    var base = (safeName(subName(m.subjectId)) || '错题')
      + '-' + (safeName(m.createdAt || '') || '0')
      + '-' + (safeName(m.stem) || '未命名');
    var name = base + '.md';
    if (usedNames) {
      var n = 2;
      while (usedNames[name]) { name = base + '-' + (n++) + '.md'; }
      usedNames[name] = true;
    }
    return name;
  }

  /* ---------------- 汇总笔记 ---------------- */

  function notesMd() {
    var d = D();
    if (!d.notes.length) return '';
    var out = '---\ntype: 速记\n---\n\n# 速记\n\n';
    d.notes.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); })
      .forEach(function (n) {
        out += '- **' + (n.date || '') + (n.time ? ' ' + n.time : '') + '** ' + (n.content || '')
          + (n.tags && n.tags.length ? ' #' + n.tags.join(' #') : '') + '\n';
      });
    return out;
  }

  function booksMd() {
    var d = D();
    if (!d.books.length) return '';
    var statusText = { want: '想看', reading: '在看', done: '看完' };
    var out = '---\ntype: 书影音\n---\n\n# 书影音\n\n';
    d.books.forEach(function (b) {
      out += '## ' + b.title + (b.author ? ' — ' + b.author : '') + '\n'
        + '- 状态：' + (statusText[b.status] || b.status)
        + ' · 进度 ' + (b.progress || 0) + '%\n';
      if (b.rating) out += '- 评分：' + b.rating + '/5\n';
      if (b.note) out += '- 备注：' + b.note + '\n';
      out += '\n';
    });
    return out;
  }

  function goalsMd() {
    var d = D();
    if (!d.goals.length) return '';
    var out = '---\ntype: 目标\n---\n\n# 目标与愿望\n\n';
    d.goals.forEach(function (g) {
      out += '- ' + (g.done ? '✅ ' : '⬜ ') + '**' + g.title + '**（' + g.category + '）'
        + ' ' + (g.current || 0) + '/' + (g.target || 0) + ' ' + (g.unit || '')
        + (g.deadline ? ' · 截止 ' + g.deadline : '')
        + (g.done ? ' · 已完成' : ' · ' + Math.round((g.current || 0) / Math.max(1, g.target || 1) * 100) + '%')
        + '\n';
    });
    return out;
  }

  function examsMd() {
    var d = D();
    if (!d.exams.length) return '';
    var out = '---\ntype: 模考\n---\n\n# 模考记录\n\n| 日期 | 科目 | 名称 | 得分 | 得分率 |\n| --- | --- | --- | --- | --- |\n';
    d.exams.slice().sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')); })
      .forEach(function (e) {
        var full = Number(e.fullScore) || 0;
        var sc = Number(e.score) || 0;
        var pct = full > 0 ? Math.round(sc / full * 100) : 0;
        out += '| ' + mdCell(e.date) + ' | ' + mdCell(subName(e.subjectId)) + ' | ' + mdCell(e.name || '')
          + ' | ' + sc + '/' + full + ' | ' + pct + '% |\n';
      });
    return out;
  }

  function financeMd() {
    var d = D();
    if (!d.finance.records.length) return '';
    var out = '---\ntype: 记账\n---\n\n# 记账明细\n\n| 日期 | 类型 | 分类 | 金额 | 备注 |\n| --- | --- | --- | --- | --- |\n';
    d.finance.records.slice().sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')); })
      .forEach(function (r) {
        var amt = Number(r.amount) || 0;
        out += '| ' + mdCell(r.date) + ' | ' + (r.type === 'income' ? '收入' : '支出') + ' | ' + mdCell(r.category || '')
          + ' | ' + (r.type === 'income' ? '+' : '-') + amt.toFixed(2) + ' | ' + mdCell(r.note || '') + ' |\n';
      });
    return out;
  }

  function datesMd() {
    var d = D();
    if (!d.importantDates.length) return '';
    var out = '---\ntype: 重要日子\n---\n\n# 重要的日子\n\n';
    d.importantDates.forEach(function (it) {
      out += '- 📅 **' + it.name + '** ' + it.date
        + (it.repeat === 'yearly' ? '（每年）' : '')
        + (it.note ? ' · ' + it.note : '') + '\n';
    });
    return out;
  }

  function dataviewMd() {
    return '---\ntype: 说明\n---\n\n'
      + '# Dataview 查询示例\n\n'
      + '本文件夹由「日常」导出。装了 Dataview 插件后，新建笔记粘贴下面的代码即可统计。\n\n'
      + '## 近 30 天专注时长\n\n'
      + '```dataview\nTABLE focus_min AS "专注(分)", sleep AS "睡眠(h)", mood AS "心情", expense AS "支出"\n'
      + 'FROM "日常/日记"\nWHERE focus_min\nSORT date DESC\nLIMIT 30\n```\n\n'
      + '## 待复习的错题（按下次复习日排序）\n\n'
      + '```dataview\nTABLE subject AS "科目", reason AS "错因", next_review AS "下次复习"\n'
      + 'FROM "日常/错题本"\nWHERE type = "错题" AND mastered = false\nSORT next_review ASC\n```\n\n'
      + '## 各科错因分布\n\n'
      + '```dataview\nTABLE length(rows) AS "数量"\n'
      + 'FROM "日常/错题本"\nWHERE type = "错题"\nGROUP BY reason\n```\n';
  }

  /* ---------------- 组装 ---------------- */

  /* 全部文件（测试用）：[{ name, content }] */
  function buildFiles() {
    var d = D();
    var files = [];

    allDates().forEach(function (date) {
      var fn = safeName(date);
      if (!fn) return;
      files.push({ name: '日常/日记/' + fn + '.md', content: dayNote(date) });
    });

    var usedMistakeNames = {};
    d.mistakes.forEach(function (m) {
      files.push({ name: '日常/错题本/' + mistakeFileName(m, usedMistakeNames), content: mistakeNote(m) });
    });

    var lists = [
      ['日常/速记.md', notesMd()],
      ['日常/书影音.md', booksMd()],
      ['日常/目标.md', goalsMd()],
      ['日常/模考记录.md', examsMd()],
      ['日常/记账.md', financeMd()],
      ['日常/重要日子.md', datesMd()],
      ['日常/Dataview查询示例.md', dataviewMd()]
    ];
    lists.forEach(function (it) {
      if (it[1]) files.push({ name: it[0], content: it[1] });
    });

    return files;
  }

  /* 把照片从 IndexedDB 取出来，转成 ZIP 里的二进制条目。
     单张读取失败只跳过该张，绝不连累整批照片丢失 */
  function buildPhotoFiles() {
    var plan = diaryPhotoPlan();
    if (!plan.length || !global.Photos || !Photos.supported()) {
      return Promise.resolve({ files: [], want: plan.length, got: 0 });
    }
    return Photos.getMany(plan.map(function (p) { return p.id; })).then(function (map) {
      return plan.reduce(function (chain, p) {
        return chain.then(function (acc) {
          var rec = map[p.id];
          if (!rec || !rec.big) return acc;
          return blobToBytes(rec.big).then(function (u8) {
            acc.push({ name: p.name, content: u8 });
            return acc;
          }, function () {
            return acc;
          });
        });
      }, Promise.resolve([])).then(function (list) {
        return { files: list, want: plan.length, got: list.length };
      });
    }).catch(function () {
      return { files: [], want: plan.length, got: 0 };
    });
  }

  function blobToBytes(blob) {
    return new Promise(function (res, rej) {
      if (global.FileReader) {
        var fr = new FileReader();
        fr.onload = function () {
          res(new Uint8Array(fr.result));
        };
        fr.onerror = function () { rej(new Error('读取照片失败')); };
        fr.readAsArrayBuffer(blob);
        return;
      }
      if (blob.arrayBuffer) {
        blob.arrayBuffer().then(function (buf) { res(new Uint8Array(buf)); }, rej);
        return;
      }
      rej(new Error('这个浏览器读不出照片'));
    });
  }

  var _exporting = false;

  function exportVault() {
    if (_exporting) { UI.toast('正在打包中，请稍候…'); return Promise.resolve(); }
    var files = buildFiles();
    if (!files.length) { UI.toast('还没有数据可导出', 'err'); return Promise.resolve(); }

    _exporting = true;
    UI.toast('正在打包（照片可能要等几秒）…', 'ok');
    return buildPhotoFiles().then(function (ph) {
      var all = files.concat(ph.files);
      try {
        var u8 = buildZipBytes(all);
        var blob = new Blob([u8], { type: 'application/zip' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = '日常-Obsidian-' + Store.dateStr() + '.zip';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 2000);

        var tail = ph.want
          ? ('，含照片 ' + ph.got + '/' + ph.want + ' 张')
          : '';
        UI.toast('已导出 ' + files.length + ' 个笔记' + tail + '，解压到 Obsidian 仓库即可', 'ok');
        if (ph.want && ph.got < ph.want) {
          UI.toast('有 ' + (ph.want - ph.got) + ' 张照片不在这台设备上（照片不参与云同步）', 'err');
        }
      } catch (e) {
        UI.toast('导出失败：' + e.message, 'err');
      }
      _exporting = false;
    }, function (e) {
      _exporting = false;
      UI.toast('导出失败：' + (e && e.message ? e.message : '未知错误'), 'err');
    });
  }

  global.ObsidianExport = {
    buildFiles: buildFiles,
    buildZipBytes: buildZipBytes,
    exportVault: exportVault,
    diaryPhotoPlan: diaryPhotoPlan,
    buildPhotoFiles: buildPhotoFiles,
    blobToBytes: blobToBytes,
    photoName: photoName
  };
})(window);
