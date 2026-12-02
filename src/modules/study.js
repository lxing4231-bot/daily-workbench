/* ============================================================
   study.js — 专业学习库
   知识图谱(掌握度) · 公式速查 · 考点卡片
   ============================================================ */
(function (global) {
  'use strict';

  function D() { return Store.data; }

  var MASTERY_LABEL = ['未开始', '了解', '理解', '会做题', '熟练'];
  var state = { tab: 'map', formulaQuery: '', formulaSubject: '全部', cardSubject: '全部' };

  /* 自定义公式 = 内置 + 个人添加 */
  function allFormulas() {
    return Store.BUILTIN_FORMULAS.concat(D().formulas || []);
  }

  function formulaSubjects() {
    var set = {};
    allFormulas().forEach(function (f) { set[f.subject] = true; });
    return ['全部'].concat(Object.keys(set));
  }

  function filterFormulas() {
    var q = state.formulaQuery.trim().toLowerCase();
    return allFormulas().filter(function (f) {
      if (state.formulaSubject !== '全部' && f.subject !== state.formulaSubject) return false;
      if (!q) return true;
      return (f.name + ' ' + f.expr + ' ' + (f.note || '') + ' ' + f.subject).toLowerCase().indexOf(q) >= 0;
    });
  }

  function setMastery(subId, chId, lv) {
    var sub = Store.subjectById(subId);
    if (!sub) return;
    var ch = sub.chapters.filter(function (c) { return c.id === chId; })[0];
    if (!ch) return;
    ch.mastery = (ch.mastery === lv) ? Math.max(0, lv - 1) : lv;
    Store.save();
    App.refresh();
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    var d = D();
    var overall = Store.overallProgress();

    /* --- 总进度 --- */
    var totalCh = 0, doneCh = 0, solidCh = 0;
    d.subjects.forEach(function (s) {
      totalCh += s.chapters.length;
      s.chapters.forEach(function (c) {
        if (c.mastery > 0) doneCh += 1;
        if (c.mastery >= 3) solidCh += 1;
      });
    });

    var overview = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>📚 知识图谱总览</h3>'
      +     '<span class="spacer"></span>'
      +     '<span class="tiny faint">点击圆点记录掌握度</span>'
      +   '</div>'
      +   '<div class="row" style="gap:26px;flex-wrap:wrap">'
      +     UI.ring(overall, { size: 130, stroke: 10, caption: '整体掌握度' })
      +     '<div class="grid g3" style="flex:1;min-width:260px;gap:14px">'
      +       '<div class="stat"><div class="stat-val">' + totalCh + '</div><div class="stat-cap">知识点总数</div></div>'
      +       '<div class="stat"><div class="stat-val" style="color:var(--accent)">' + doneCh + '</div><div class="stat-cap">已接触</div></div>'
      +       '<div class="stat"><div class="stat-val" style="color:var(--green)">' + solidCh + '</div><div class="stat-cap">已能做题</div></div>'
      +     '</div>'
      +   '</div>'
      +   '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:14px">'
      +     d.subjects.map(function (s) {
            var p = Store.subjectProgress(s);
            var col = UI.safeColor(s.color, '#5b8dff');
            return '<div class="mt8"><div class="row small">'
              + '<span style="color:' + col + ';font-weight:600">' + UI.esc(s.icon || '') + ' ' + UI.esc(s.name) + '</span>'
              + '<span class="spacer"></span><span class="faint">' + UI.pct(p) + '% · '
              + s.chapters.filter(function (c) { return c.mastery >= 3; }).length + '/' + s.chapters.length + ' 能做题</span>'
              + '</div><div class="mt8">' + UI.bar(p, col, 'thin') + '</div></div>';
          }).join('')
      +   '</div>'
      +   '<div class="mt12 small faint">掌握度：'
      +     MASTERY_LABEL.map(function (l, i) {
            return '<span class="dot' + (i > 0 ? ' on lv' + i : '') + '" style="display:inline-block;vertical-align:middle;width:12px;height:12px"></span> ' + l;
          }).join(' &nbsp; ')
      +   '</div>'
      + '</div>';

    /* --- 各科章节 --- */
    var chaptersHtml = d.subjects.map(function (s) {
      var sid = UI.esc(s.id);
      var col = UI.safeColor(s.color, '#5b8dff');
      var tagBg = /^#[0-9a-fA-F]{6}$/.test(col) ? (col + '22') : 'var(--accent-soft)';
      var sp = Store.subjectProgress(s);
      var rows = s.chapters.map(function (c) {
        var cid = UI.esc(c.id);
        var lv = Math.max(0, Math.min(4, Math.round(Number(c.mastery) || 0)));
        var dots = '';
        for (var i = 1; i <= 4; i++) {
          dots += '<button type="button" class="dot' + (lv >= i ? ' on lv' + lv : '')
            + '" data-act="setMastery" data-sub="' + sid + '" data-ch="' + cid + '" data-lv="' + i
            + '" title="' + MASTERY_LABEL[i] + '" aria-label="' + UI.esc(c.name) + '：' + MASTERY_LABEL[i]
            + '" aria-pressed="' + (lv >= i ? 'true' : 'false') + '"></button>';
        }
        return '<div class="chap" data-item-id="' + cid + '">'
          + '<span class="chap-name">' + UI.esc(c.name) + '</span>'
          + '<span class="tiny faint" style="min-width:44px;text-align:right">' + MASTERY_LABEL[lv] + '</span>'
          + '<span class="dots">' + dots + '</span>'
          + '<span class="chap-actions">'
          +   '<button type="button" class="icon-btn" data-act="editChapter" data-sub="' + sid + '" data-ch="' + cid + '" style="padding:1px 6px;font-size:11px" title="重命名知识点">改</button>'
          +   '<button type="button" class="icon-btn" data-act="delChapter" data-sub="' + sid + '" data-ch="' + cid + '" style="padding:1px 6px;font-size:11px" title="删除知识点">删</button>'
          + '</span>'
          + '</div>';
      }).join('');

      return '<div class="card">'
        + '<div class="card-head">'
        +   '<h3 style="color:' + col + '">' + UI.esc(s.icon || '') + ' ' + UI.esc(s.name) + '</h3>'
        +   '<span class="tag" style="background:' + tagBg + ';color:' + col + '">'
        +     UI.pct(sp) + '%</span>'
        +   '<span class="spacer"></span>'
        +   '<button type="button" class="icon-btn" data-act="addChapter" data-sub="' + sid + '">＋ 章节</button>'
        + '</div>'
        + rows
        + '<div class="mt12">' + UI.bar(sp, col, 'thin') + '</div>'
        + '</div>';
    }).join('');

    /* --- 公式速查 --- */
    var subs = formulaSubjects();
    var list = filterFormulas();

    var formulaHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>∑ 公式速查</h3>'
      +     '<span class="tag" id="formulaCount">' + list.length + ' 条</span>'
      +     '<span class="spacer"></span>'
      +     '<button type="button" class="btn sm" data-act="addFormula">＋ 自定义</button>'
      +   '</div>'
      +   '<input class="input mb12" id="fSearch" aria-label="搜索公式" placeholder="搜索公式名 / 表达式 / 备注…" value="'
      +     UI.esc(state.formulaQuery) + '" />'
      +   '<div class="chips mb12">'
      +     subs.map(function (x) {
            return '<button type="button" class="chip' + (x === state.formulaSubject ? ' active' : '') + '" data-act="fSub" data-v="'
              + UI.esc(x) + '">' + UI.esc(x) + '</button>';
          }).join('')
      +   '</div>'
      +   '<div id="formulaList">' + formulaListHtml(list) + '</div>'
      + '</div>';

    /* --- 考点卡片 --- */
    var cards = Store.BUILTIN_CARDS.concat(D().cards || []);
    var cardSubs = ['全部'].concat(Object.keys(cards.reduce(function (a, c) { a[c.subject] = 1; return a; }, {})));
    var shown = cards.filter(function (c) {
      return state.cardSubject === '全部' || c.subject === state.cardSubject;
    });

    var cardsHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>💡 考点卡片</h3>'
      +     '<span class="spacer"></span>'
      +     '<button type="button" class="icon-btn" data-act="addCard">＋ 卡片</button>'
      +     '<button type="button" class="icon-btn" data-act="randomCard">🎲 抽一张</button>'
      +   '</div>'
      +   '<div class="chips mb12">'
      +     cardSubs.map(function (x) {
            return '<button type="button" class="chip' + (x === state.cardSubject ? ' active' : '') + '" data-act="cSub" data-v="'
              + UI.esc(x) + '">' + UI.esc(x) + '</button>';
          }).join('')
      +   '</div>'
      +   (shown.length ? shown.map(function (c) {
            var isCustomCard = c.id && String(c.id).indexOf('cc_') === 0;
            var cid = UI.esc(c.id || c.title);
            return '<div class="item" data-item-id="' + cid + '" style="margin-bottom:9px">'
              + '<div class="item-body">'
              +   '<div class="row" style="gap:7px"><span class="item-title">' + UI.esc(c.title) + '</span>'
              +     '<span class="tag gray">' + UI.esc(c.tag || c.subject) + '</span>'
              +     '<span class="spacer"></span>'
              +     (isCustomCard
                      ? '<button type="button" class="icon-btn" data-act="editCard" data-id="' + cid + '" style="padding:1px 6px;font-size:11px">改</button>'
                        + '<button type="button" class="icon-btn" data-act="delCard" data-id="' + cid + '" style="padding:1px 6px;font-size:11px">删</button>'
                      : '')
              +   '</div>'
              +   '<div class="quote mt8">' + UI.esc(c.body) + '</div>'
              + '</div></div>';
          }).join('') : UI.empty('💡', '没有匹配的卡片'))
      + '</div>';

    var dueCnt = Store.dueFlashcardsCount ? Store.dueFlashcardsCount() : 0;
    var tabBar = '<div class="row wrap" style="gap:8px">'
      + '<div class="seg">'
      +   '<button type="button" class="' + (state.tab === 'map' ? 'active' : '') + '" data-act="sTab" data-v="map">📚 知识图谱与公式</button>'
      +   '<button type="button" class="' + (state.tab === 'cards' ? 'active' : '') + '" data-act="sTab" data-v="cards">🃏 闪卡记忆' + (dueCnt ? '（' + dueCnt + '）' : '') + '</button>'
      +   '<button type="button" class="' + (state.tab === 'tools' ? 'active' : '') + '" data-act="sTab" data-v="tools">🧮 工科与备考工具</button>'
      + '</div>'
      + '</div>';

    var bodyHtml = '';
    if (state.tab === 'cards' && global.Cards) {
      bodyHtml = global.Cards.render();
    } else if (state.tab === 'tools' && global.Tools) {
      bodyHtml = '<div class="grid g2">' + global.Tools.render() + '</div>';
    } else {
      bodyHtml = overview
        + '<div class="grid g2">' + chaptersHtml + '</div>'
        + '<div class="grid g-2-1">' + formulaHtml + cardsHtml + '</div>'
        + (global.Tools ? '<div class="grid g2">' + global.Tools.render() + '</div>' : '');
    }

    return {
      html: '<div class="grid" style="gap:16px">' + tabBar + bodyHtml + '</div>',
      sub: totalCh + ' 个知识点 · 已能做题 ' + solidCh + ' 个 · 整体掌握度 ' + UI.pct(overall) + '%'
        + (dueCnt ? ' · 待复习闪卡 ' + dueCnt + ' 张' : ''),
      topbar: '<button type="button" class="btn sm" data-act="sTab" data-v="cards">🃏 闪卡' + (dueCnt ? ' ' + dueCnt : '') + '</button>'
        + '<button type="button" class="btn sm" data-act="addFormula">＋ 自定义公式</button>'
    };
  }

  function formulaListHtml(list) {
    if (!list.length) return UI.empty('∑', '没找到匹配的公式，换个关键词试试');
    return '<div class="grid g2" style="gap:10px">' + list.map(function (f) {
      var isCustom = f.id && f.id.indexOf('cf_') === 0;
      var fid = UI.esc(f.id || f.name);
      return '<div class="formula" data-item-id="' + fid + '">'
        + '<div class="row" style="gap:5px"><span class="fname">' + UI.esc(f.name) + '</span>'
        + '<span class="spacer"></span><span class="tiny faint">' + UI.esc(f.subject) + '</span>'
        + '<button type="button" class="icon-btn" data-act="copyFormula" data-id="' + fid + '" style="padding:1px 6px;font-size:11px" title="复制公式表达式">复制</button>'
        + '<button type="button" class="icon-btn" data-act="toFlashcard" data-id="' + fid + '" style="padding:1px 6px;font-size:11px" title="一键转为 SM-2 记忆闪卡">转卡</button>'
        + (isCustom ? '<button type="button" class="icon-btn" data-act="editFormula" data-id="' + fid
                      + '" style="padding:1px 7px;font-size:11px">改</button>'
                    + '<button type="button" class="icon-btn" data-act="delFormula" data-id="' + fid
                      + '" style="padding:1px 7px;font-size:11px">删</button>' : '')
        + '</div>'
        + '<div class="fexpr">' + UI.esc(f.expr) + '</div>'
        + (f.note ? '<div class="fnote">' + UI.esc(f.note) + '</div>' : '')
        + '</div>';
    }).join('') + '</div>';
  }

  function openRandomCardModal(prevId) {
    var cards = Store.BUILTIN_CARDS.concat(D().cards || []);
    if (!cards.length) return;
    var pool = cards.length > 1 ? cards.filter(function (x) { return x.id !== prevId; }) : cards;
    var c = pool[Math.floor(Math.random() * pool.length)];
    UI.modal({
      title: '🎲 ' + c.title,
      sub: c.subject + ' · ' + (c.tag || ''),
      body: '<div class="quote">' + UI.esc(c.body) + '</div>'
        + (cards.length > 1 ? '<div class="mt16"><button type="button" class="btn sm" data-card-next>🎲 再来一张</button></div>' : ''),
      submitText: '知道了',
      cancelText: null,
      onSubmit: function () {}
    });
    UI.onModalClick(function (e) {
      if (e.target.closest('[data-card-next]')) {
        openRandomCardModal(c.id);
      }
    });
  }

  /* ---------------- 挂载 ---------------- */
  function mount(root) {
    function onAct(e) {
      if (state.tab === 'cards' && global.Cards && global.Cards.handleClick(e)) return;
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.getAttribute('data-act');

      if (act === 'sTab') { state.tab = btn.getAttribute('data-v') || 'map'; App.refresh(); return; }
      if (act === 'setMastery') {
        setMastery(btn.getAttribute('data-sub'), btn.getAttribute('data-ch'),
                   Number(btn.getAttribute('data-lv')));
        return;
      }
      if (act === 'fSub') { state.formulaSubject = btn.getAttribute('data-v'); App.refresh(); return; }
      if (act === 'cSub') { state.cardSubject = btn.getAttribute('data-v'); App.refresh(); return; }

      if (act === 'copyFormula') {
        var cfid = btn.getAttribute('data-id');
        var fHit = allFormulas().filter(function (x) { return (x.id || x.name) === cfid; })[0];
        if (fHit) {
          var ok = UI.copy(fHit.name + '：' + fHit.expr);
          UI.toast(ok ? '公式已复制' : '复制失败', ok ? 'ok' : 'err');
        }
        return;
      }
      if (act === 'toFlashcard') {
        var tfid = btn.getAttribute('data-id');
        var fObj = allFormulas().filter(function (x) { return (x.id || x.name) === tfid; })[0];
        if (fObj && global.Cards) global.Cards.addFromFormula(fObj);
        return;
      }
      if (act === 'addCard') { studyCardModal(); return; }
      if (act === 'editCard') {
        var ecid = btn.getAttribute('data-id');
        var cEdit = (D().cards || []).filter(function (x) { return x.id === ecid; })[0];
        if (cEdit) studyCardModal(cEdit);
        return;
      }
      if (act === 'delCard') {
        var dcid = btn.getAttribute('data-id');
        UI.confirm('删除这张自定义考点卡片？', function () {
          Store.toTrash('card', (D().cards || []).filter(function (x) { return x.id === dcid; })[0]);
          D().cards = (D().cards || []).filter(function (x) { return x.id !== dcid; });
          Store.save(); App.refresh(); UI.toast('已移入回收站');
        });
        return;
      }

      if (act === 'addFormula') { formulaModal(); return; }
      if (act === 'editFormula') {
        var efid = btn.getAttribute('data-id');
        var fEdit = (D().formulas || []).filter(function (x) { return x.id === efid; })[0];
        if (fEdit) formulaModal(fEdit);
        return;
      }
      if (act === 'delFormula') {
        var fid = btn.getAttribute('data-id');
        UI.confirm('删除这条自定义公式？', function () {
          Store.toTrash('formula', D().formulas.filter(function (x) { return x.id === fid; })[0]);
          D().formulas = D().formulas.filter(function (x) { return x.id !== fid; });
          Store.save(); App.refresh(); UI.toast('已移入回收站');
        }, { title: '删除公式', submitText: '删除' });
        return;
      }
      if (act === 'addChapter') { chapterModal(btn.getAttribute('data-sub')); return; }
      if (act === 'editChapter') {
        var esub = Store.subjectById(btn.getAttribute('data-sub'));
        var echId = btn.getAttribute('data-ch');
        var ech = esub && esub.chapters.filter(function (c) { return c.id === echId; })[0];
        if (esub && ech) chapterModal(esub.id, ech);
        return;
      }
      if (act === 'delChapter') {
        var dsubId = btn.getAttribute('data-sub');
        var dchId = btn.getAttribute('data-ch');
        var dsub = Store.subjectById(dsubId);
        var dch = dsub && dsub.chapters.filter(function (c) { return c.id === dchId; })[0];
        if (!dsub || !dch) return;
        UI.confirm('删除知识点「' + dch.name + '」？', function () {
          dsub.chapters = dsub.chapters.filter(function (c) { return c.id !== dchId; });
          Store.save(); App.refresh(); UI.toast('已删除知识点');
        }, { title: '删除知识点', submitText: '删除' });
        return;
      }

      if (act === 'randomCard') { openRandomCardModal(''); return; }
    }

    root.onclick = onAct;
    var tb = document.getElementById('topbarRight');
    if (tb) tb.onclick = onAct;

    /* 公式搜索：局部重绘并同步条数徽章，不整页刷新，输入不丢焦点 */
    var fs = document.getElementById('fSearch');
    if (fs) {
      fs.oninput = function () {
        state.formulaQuery = fs.value;
        var filtered = filterFormulas();
        var host = document.getElementById('formulaList');
        if (host) host.innerHTML = formulaListHtml(filtered);
        var cnt = document.getElementById('formulaCount');
        if (cnt) cnt.textContent = filtered.length + ' 条';
      };
    }
    App.setKeyHandler(function (e) {
      if (state.tab === 'cards' && global.Cards && global.Cards.handleKey(e)) return;
      if (e.key === 'Escape' && state.formulaQuery) {
        state.formulaQuery = '';
        App.refresh();
      }
    });

    /* 计算器交互 */
    if (global.Tools) global.Tools.mount(root);
  }

  function studyCardModal(editC) {
    var isEdit = !!(editC && editC.id);
    UI.modal({
      title: isEdit ? '编辑考点卡片' : '添加考点卡片',
      wide: true,
      fields: [
        { name: 'title', label: '卡片标题', type: 'text', required: true, value: isEdit ? (editC.title || '') : '', placeholder: '例：洛必达法则常见陷阱' },
        { name: 'subject', label: '所属科目', type: 'text', required: true, value: isEdit ? (editC.subject || '') : '高等数学' },
        { name: 'tag', label: '小标签（可选）', type: 'text', full: true, value: isEdit ? (editC.tag || '') : '', placeholder: '例：易错点 / 核心结论' },
        { name: 'body', label: '卡片内容', type: 'textarea', required: true, full: true, rows: 4, value: isEdit ? (editC.body || '') : '' }
      ],
      submitText: isEdit ? '保存修改' : '添加',
      onSubmit: function (v) {
        if (isEdit) {
          editC.title = v.title; editC.subject = v.subject; editC.tag = v.tag || ''; editC.body = v.body; editC.updatedAt = Date.now();
          Store.save(); App.refresh(); UI.toast('考点卡片已更新', 'ok');
        } else {
          D().cards = D().cards || [];
          D().cards.push({ id: Store.uid('cc_'), title: v.title, subject: v.subject, tag: v.tag || '', body: v.body, createdAt: Date.now() });
          Store.save(); App.refresh(); UI.toast('已添加考点卡片', 'ok');
        }
      }
    });
  }

  /* ---------------- 弹窗 ---------------- */
  function formulaModal(editF) {
    var isEdit = !!(editF && editF.id);
    var subs = formulaSubjects().filter(function (x) { return x !== '全部'; });
    UI.modal({
      title: isEdit ? '编辑自定义公式' : '添加公式',
      sub: isEdit ? '修改公式名称、表达式或适用条件' : '写下来才算真正记住了一半',
      wide: true,
      fields: [
        { name: 'name', label: '公式名', type: 'text', required: true,
          value: isEdit ? (editF.name || '') : '',
          placeholder: '例：二阶系统阻尼比公式' },
        { name: 'subject', label: '所属科目', type: 'text', required: true,
          value: isEdit ? (editF.subject || '') : (subs.length ? subs[0] : '自动控制原理'), placeholder: '可自由填写' },
        { name: 'expr', label: '表达式', type: 'textarea', required: true, full: true, rows: 2,
          value: isEdit ? (editF.expr || '') : '',
          placeholder: '例：σ% = e^(−πζ/√(1−ζ²)) × 100%' },
        { name: 'note', label: '备注 / 适用条件', type: 'textarea', full: true, rows: 2,
          value: isEdit ? (editF.note || '') : '',
          placeholder: '什么时候用？有什么坑？' }
      ],
      submitText: isEdit ? '保存修改' : '确定',
      onSubmit: function (v) {
        if (isEdit) {
          editF.name = v.name;
          editF.subject = v.subject;
          editF.expr = v.expr;
          editF.note = v.note || '';
          editF.updatedAt = Date.now();
          Store.save(); App.refresh(); UI.toast('公式已更新', 'ok');
        } else {
          D().formulas.push({
            id: Store.uid('cf_'), name: v.name, subject: v.subject, expr: v.expr, note: v.note, createdAt: Date.now()
          });
          Store.save(); App.refresh(); UI.toast('已添加', 'ok');
        }
      }
    });
  }

  function chapterModal(subId, editCh) {
    var isEdit = !!(editCh && editCh.id);
    var subs = D().subjects.map(function (s) { return { value: s.id, label: s.name }; });
    var fields = isEdit
      ? [{ name: 'name', label: '知识点 / 章节名', type: 'text', required: true, full: true,
           value: editCh.name || '', placeholder: '例：劳斯判据的应用' }]
      : [
          { name: 'sub', label: '科目', type: 'select', options: subs, value: subId || '' },
          { name: 'name', label: '知识点 / 章节名', type: 'text', required: true, full: true,
            placeholder: '例：劳斯判据的应用' }
        ];
    UI.modal({
      title: isEdit ? '重命名知识点' : '添加知识点',
      fields: fields,
      submitText: isEdit ? '保存修改' : '确定',
      onSubmit: function (v) {
        if (isEdit) {
          editCh.name = v.name;
          editCh.updatedAt = Date.now();
          Store.save(); App.refresh(); UI.toast('知识点已更新', 'ok');
          return;
        }
        var sub = Store.subjectById(v.sub);
        if (!sub) return;
        sub.chapters.push({ id: Store.uid('ch'), name: v.name, mastery: 0, createdAt: Date.now() });
        Store.save(); App.refresh(); UI.toast('已添加知识点', 'ok');
      }
    });
  }

  global.Study = {
    render: render,
    mount: mount,
    MASTERY_LABEL: MASTERY_LABEL,
    __editFormula: formulaModal,
    __editChapter: chapterModal,
    __setTab: function (t) { state.tab = t || 'map'; }
  };
})(window);
