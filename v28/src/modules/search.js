/* ============================================================
   search.js — 全局搜索（Ctrl+K）
   一处搜全部：任务 / 日记 / 速记 / 书影音 / 目标 / 模考 / 记账 / 公式 / 知识点 / 卡片
   支持 ↑/↓ 键盘选择、直达详情预览/编辑弹窗与页面定位高亮
   ============================================================ */
(function (global) {
  'use strict';

  function D() { return Store.data; }

  var lastQuery = '';
  var _lastItems = [];
  var _activeIdx = 0;

  function cut(s, n) {
    s = String(s || '').replace(/\s+/g, ' ');
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  function search(q) {
    q = String(q || '').trim().toLowerCase();
    if (!q) return { items: [], total: 0 };
    var out = [];
    function hit() {
      for (var i = 0; i < arguments.length; i++) {
        if (String(arguments[i] || '').toLowerCase().indexOf(q) >= 0) return true;
      }
      return false;
    }
    function push(g, t, s, go, kind, id, item, extra) {
      var rec = { g: g, t: t, s: s, go: go, kind: kind, id: id || '', item: item || null };
      if (extra) {
        Object.keys(extra).forEach(function (k) { rec[k] = extra[k]; });
      }
      out.push(rec);
    }

    (D().tasks || []).forEach(function (t) {
      /* 课业任务（v21）跳课业页，别把人送错地方 */
      var isWork = t.type === 'work';
      if (hit(t.title)) {
        push(isWork ? '课业任务' : '任务', t.title,
          t.date + (t.done ? ' · 已完成' : ' · 未完成'), isWork ? 'work' : 'exam',
          isWork ? 'workTask' : 'task', t.id, t);
      }
    });
    /* v23：错题本已下线，不再进搜索索引（老数据还在本地，但应用里没有入口了） */
    (D().diary || []).forEach(function (x) {
      if (hit(x.content, (x.tags || []).join(' '))) {
        push('日记', cut(x.content, 70), x.date + (x.time ? ' ' + x.time : ''), 'journal', 'diary', x.id, x);
      }
    });
    (D().notes || []).forEach(function (n) {
      if (hit(n.content, (n.tags || []).join(' '))) {
        push('速记', cut(n.content, 70), n.date + (n.time ? ' ' + n.time : ''), 'journal', 'note', n.id, n);
      }
    });
    (D().books || []).forEach(function (b) {
      if (hit(b.title, b.author, b.note)) {
        push('书影音', b.title, b.author || '', 'journal', 'book', b.id, b);
      }
    });
    (D().goals || []).forEach(function (g) {
      if (hit(g.title, g.category)) {
        push('目标', g.title, (g.category || '') + ' · ' + (g.progress || 0) + '%', 'journal', 'goal', g.id, g);
      }
    });
    (D().exams || []).forEach(function (e) {
      if (hit(e.name, e.note)) {
        push('模考', e.name, e.date + ' · ' + e.score + '/' + e.fullScore, 'exam', 'exam', e.id, e);
      }
    });
    (D().finance && D().finance.records || []).forEach(function (r) {
      if (hit(r.note, r.category)) {
        push('记账', (r.note || r.category) + ' ¥' + r.amount, r.date + ' · ' + (r.type === 'income' ? '收入' : '支出'), 'life', 'finance', r.id, r);
      }
    });
    Store.BUILTIN_FORMULAS.concat(D().formulas || []).forEach(function (f) {
      if (hit(f.name, f.expr, f.note, f.subject)) {
        push('公式', f.name, f.expr, 'study', 'formula', f.id || f.name, f);
      }
    });
    (D().subjects || []).forEach(function (sub) {
      (sub.chapters || []).forEach(function (c) {
        if (hit(c.name)) {
          push('知识点', c.name, sub.name, 'study', 'chapter', c.id, c, { subId: sub.id, subName: sub.name });
        }
      });
    });
    Store.BUILTIN_CARDS.concat(D().cards || []).forEach(function (c) {
      if (hit(c.title, c.body, c.subject)) {
        push('卡片', c.title, c.subject, 'study', 'card', c.id || c.title, c);
      }
    });

    return { items: out.slice(0, 40), total: out.length };
  }

  /* 跳转到目标页并定位滚动高亮对应条目 */
  function navigateAndLocate(go, itemId) {
    if (global.App && App.go) App.go(go);
    if (!itemId) return;
    setTimeout(function () {
      var view = document.getElementById('view');
      if (!view) return;
      var nodes = view.querySelectorAll('[data-item-id]');
      var target = null;
      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i].getAttribute('data-item-id') === itemId) {
          target = nodes[i];
          break;
        }
      }
      if (!target) return;
      try { target.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
      target.classList.remove('search-flash');
      /* 强制 reflow 以便重复定位同条目也能重新播动画 */
      void target.offsetWidth;
      target.classList.add('search-flash');
      setTimeout(function () { target.classList.remove('search-flash'); }, 2200);
    }, 100);
  }

  /* 判断条目是否支持直接打开编辑弹窗 */
  function canDirectEdit(r) {
    if (!r || !r.item) return false;
    switch (r.kind) {
      case 'diary': return !!(global.Journal && Journal.__editDiary);
      case 'note': return !!(global.Journal && Journal.__editNote);
      case 'book': return !!(global.Journal && Journal.__editBook);
      case 'goal': return !!(global.Journal && Journal.__editGoal);
      case 'finance': return !!(global.Life && Life.__editFinance);
      case 'exam': return !!(global.Exam && Exam.__editExam);
      case 'task': return !!(global.Exam && Exam.__editTask);
      case 'workTask': return !!(global.Work && Work.__editTask);
      case 'formula':
        return !!(r.item.id && String(r.item.id).indexOf('cf_') === 0 && global.Study && Study.__editFormula);
      default: return false;
    }
  }

  function invokeDirectEdit(r) {
    if (!r || !r.item) return;
    switch (r.kind) {
      case 'diary': if (global.Journal && Journal.__editDiary) Journal.__editDiary(r.item); break;
      case 'note': if (global.Journal && Journal.__editNote) Journal.__editNote(r.item); break;
      case 'book': if (global.Journal && Journal.__editBook) Journal.__editBook(r.item); break;
      case 'goal': if (global.Journal && Journal.__editGoal) Journal.__editGoal(r.item); break;
      case 'finance': if (global.Life && Life.__editFinance) Life.__editFinance(r.item); break;
      case 'exam': if (global.Exam && Exam.__editExam) Exam.__editExam(r.item); break;
      case 'task': if (global.Exam && Exam.__editTask) Exam.__editTask(null, r.item); break;
      case 'workTask': if (global.Work && Work.__editTask) Work.__editTask(null, r.item); break;
      case 'formula': if (global.Study && Study.__editFormula) Study.__editFormula(r.item); break;
    }
  }

  /* 构建直达预览弹窗的正文 */
  function previewBodyHtml(r) {
    var it = r.item || {};
    var h = '';
    if (r.kind === 'diary' || r.kind === 'note') {
      var tags = (it.tags || []).map(function (t) { return '<span class="tag gray">#' + UI.esc(t) + '</span>'; }).join(' ');
      h += '<div class="row wrap mb12" style="gap:6px">'
        + '<span class="tag gray">' + UI.esc(r.g) + '</span>'
        + '<span class="tiny faint">' + UI.cnDate(it.date) + (it.time ? ' · ' + UI.esc(it.time) : '') + '</span>'
        + (it.weather ? '<span class="tiny faint">' + UI.esc(it.weather) + '</span>' : '')
        + tags
        + '</div>';
      h += '<div class="quote" style="white-space:pre-wrap;line-height:1.8">' + UI.esc(it.content || '') + '</div>';
    } else if (r.kind === 'book') {
      var stLabel = it.status === 'done' ? '已看完' : (it.status === 'reading' ? '在看' : '想看');
      h += '<div class="row wrap mb12" style="gap:6px">'
        + '<span class="tag gray">' + UI.esc(stLabel) + '</span>'
        + (it.author ? '<span class="small faint">' + UI.esc(it.author) + '</span>' : '')
        + (it.rating ? '<span class="small" style="color:var(--amber)">' + '★'.repeat(it.rating) + '</span>' : '')
        + '</div>';
      h += it.note
        ? '<div class="quote" style="white-space:pre-wrap">' + UI.esc(it.note) + '</div>'
        : '<div class="small faint">（暂无短评）</div>';
    } else if (r.kind === 'goal') {
      h += '<div class="row wrap mb12" style="gap:6px">'
        + '<span class="tag gray">' + UI.esc(it.category || '目标') + '</span>'
        + '<span class="small bold">' + (Number(it.progress) || 0) + '%</span>'
        + (it.deadline ? '<span class="tiny faint">截止 ' + UI.esc(it.deadline) + '</span>' : '')
        + '</div>';
      h += UI.bar((Number(it.progress) || 0) / 100, '', 'thick');
    } else if (r.kind === 'exam') {
      var sub = Store.subjectById(it.subjectId);
      h += '<div class="row wrap mb12" style="gap:8px">'
        + UI.subjectTag(sub)
        + '<span class="bold" style="font-size:18px;color:var(--amber)">' + (Number(it.score) || 0) + ' / ' + (Number(it.fullScore) || 0) + '</span>'
        + '<span class="tiny faint">' + UI.cnDate(it.date) + '</span>'
        + (it.minutes ? '<span class="tiny faint">用时 ' + (Number(it.minutes) || 0) + ' 分钟</span>' : '')
        + '</div>';
      h += it.note
        ? '<div class="quote" style="white-space:pre-wrap">' + UI.esc(it.note) + '</div>'
        : '<div class="small faint">（暂无复盘备注）</div>';
    } else if (r.kind === 'finance') {
      var isInc = it.type === 'income';
      h += '<div class="row wrap mb12" style="gap:8px">'
        + '<span class="tag ' + (isInc ? 'green' : 'amber') + '">' + (isInc ? '收入' : '支出') + '</span>'
        + '<span class="tag gray">' + UI.esc(it.category || '其他') + '</span>'
        + '<span class="bold" style="font-size:18px;color:' + (isInc ? 'var(--green)' : 'var(--text)') + '">'
        + (isInc ? '+' : '−') + '¥' + (Number(it.amount) || 0).toFixed(2) + '</span>'
        + '<span class="tiny faint">' + UI.cnDate(it.date) + '</span>'
        + '</div>';
      h += it.note
        ? '<div class="quote">' + UI.esc(it.note) + '</div>'
        : '<div class="small faint">（无备注）</div>';
    } else if (r.kind === 'formula') {
      h += '<div class="row wrap mb12" style="gap:6px">'
        + '<span class="tag gray">' + UI.esc(it.subject || '') + '</span>'
        + (it.id && String(it.id).indexOf('cf_') === 0 ? '<span class="tag teal">自定义</span>' : '<span class="tag gray">内置公式</span>')
        + '</div>';
      h += '<div class="formula"><div class="fexpr" style="margin-top:0">' + UI.esc(it.expr || '') + '</div>'
        + (it.note ? '<div class="fnote">' + UI.esc(it.note) + '</div>' : '') + '</div>';
    } else if (r.kind === 'card') {
      h += '<div class="row wrap mb12" style="gap:6px">'
        + '<span class="tag gray">' + UI.esc(it.subject || '') + '</span>'
        + (it.tag ? '<span class="tag teal">' + UI.esc(it.tag) + '</span>' : '')
        + '</div>';
      h += '<div class="quote" style="white-space:pre-wrap">' + UI.esc(it.body || '') + '</div>';
    } else {
      /* 历史任务 */
      h += '<div class="row wrap mb12" style="gap:6px">'
        + '<span class="tag gray">' + UI.esc(r.g) + '</span>'
        + '<span class="tag ' + (it.done ? 'green' : 'amber') + '">' + (it.done ? '已完成' : '未完成') + '</span>'
        + '<span class="tiny faint">' + UI.cnDate(it.date) + '</span>'
        + (it.estMin ? '<span class="tiny faint">预估 ' + (Number(it.estMin) || 0) + ' 分钟</span>' : '')
        + '</div>';
      h += '<div class="quote">' + UI.esc(it.title || r.t) + '</div>';
    }
    return h;
  }

  function openPreviewModal(r) {
    var editable = canDirectEdit(r);
    var actionsHtml = '<div class="row wrap mt16" style="gap:8px;justify-content:flex-end">'
      + '<button type="button" class="btn sm" data-sp="go">前往所在页面 →</button>'
      + (editable ? '<button type="button" class="btn sm primary" data-sp="edit">✎ 直接编辑</button>' : '')
      + '</div>';

    UI.modal({
      title: r.g + ' · ' + cut(r.t, 34),
      sub: r.s || '',
      wide: true,
      body: previewBodyHtml(r) + actionsHtml,
      submitText: '关闭',
      cancelText: null,
      onSubmit: function () {}
    });

    UI.onModalClick(function (e) {
      var b = e.target.closest('[data-sp]');
      if (!b) return;
      var act = b.getAttribute('data-sp');
      if (act === 'go') {
        UI.closeModal();
        setTimeout(function () { navigateAndLocate(r.go, r.id); }, 70);
      } else if (act === 'edit') {
        UI.closeModal();
        setTimeout(function () { invokeDirectEdit(r); }, 70);
      }
    });
  }

  function openHit(r) {
    if (!r) return;
    UI.closeModal();
    /* 知识点，或「今天的任务」：直接跳转页面并定位高亮；历史任务与内容类条目弹直达预览/编辑卡 */
    var isTodayTask = (r.kind === 'task' || r.kind === 'workTask')
      && r.item && r.item.date === Store.dateStr();
    if (r.kind === 'chapter' || isTodayTask) {
      setTimeout(function () { navigateAndLocate(r.go, r.id); }, 70);
      return;
    }
    setTimeout(function () { openPreviewModal(r); }, 70);
  }

  function resultHtml(q) {
    if (!String(q || '').trim()) {
      _lastItems = [];
      _activeIdx = 0;
      return '<div class="small faint center" style="padding:26px 0">输入关键词，搜任务、日记、速记、公式…（↑↓ 选择，回车直达）</div>';
    }
    var res = search(q);
    var list = res.items;
    _lastItems = list;
    _activeIdx = 0;
    if (!list.length) {
      return '<div class="small faint center" style="padding:26px 0">没有找到「' + UI.esc(q) + '」</div>';
    }
    return '<div class="row tiny faint mb8">'
      + '<span>找到 ' + res.total + ' 条' + (res.total > 40 ? '（仅显示前 40 条）' : '') + '</span>'
      + '<span class="spacer"></span>'
      + '<span>↑↓ 切换 · 回车预览/定位</span>'
      + '</div>'
      + list.map(function (r, idx) {
          return '<button type="button" class="item search-hit' + (idx === 0 ? ' active' : '')
            + '" style="width:100%;text-align:left;margin-bottom:6px" data-idx="' + idx + '" data-go="' + UI.esc(r.go)
            + '" aria-selected="' + (idx === 0 ? 'true' : 'false') + '">'
            + '<div class="item-body">'
            +   '<div class="row" style="gap:8px">'
            +     '<span class="tag gray">' + UI.esc(r.g) + '</span>'
            +     '<span class="item-title">' + UI.esc(r.t) + '</span>'
            +   '</div>'
            +   (r.s ? '<div class="item-sub">' + UI.esc(r.s) + '</div>' : '')
            + '</div></button>';
        }).join('');
  }

  function syncActiveClass() {
    var box = document.getElementById('searchResult');
    if (!box) return;
    var btns = box.querySelectorAll('.search-hit');
    for (var i = 0; i < btns.length; i++) {
      var on = i === _activeIdx;
      btns[i].classList.toggle('active', on);
      btns[i].setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) {
        try { btns[i].scrollIntoView({ block: 'nearest' }); } catch (e) {}
      }
    }
  }

  function open() {
    UI.clearModalHandlers();
    UI.modal({
      title: '🔍 搜索',
      sub: '任务 · 日记 · 速记 · 书影音 · 目标 · 模考 · 记账 · 公式 · 知识点 · 卡片',
      body: '<input class="input" id="searchInput" aria-label="全局搜索关键词" placeholder="输入关键词…" value="' + UI.esc(lastQuery) + '" autocomplete="off" />'
          + '<div id="searchResult" class="mt12" style="max-height:56vh;overflow-y:auto">' + resultHtml(lastQuery) + '</div>',
      footer: false,
      onSubmit: function () {}
    });

    var input = document.getElementById('searchInput');
    var debounceTimer = null;
    if (input) {
      setTimeout(function () { try { input.focus(); } catch (e) {} }, 80);
      input.oninput = function () {
        lastQuery = input.value;
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(function () {
          var box = document.getElementById('searchResult');
          if (box) box.innerHTML = resultHtml(input.value);
        }, 120);
      };
      input.onkeydown = function (e) {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'ArrowDown') {
          if (_lastItems.length) {
            e.preventDefault();
            _activeIdx = (_activeIdx + 1) % _lastItems.length;
            syncActiveClass();
          }
          return;
        }
        if (e.key === 'ArrowUp') {
          if (_lastItems.length) {
            e.preventDefault();
            _activeIdx = (_activeIdx - 1 + _lastItems.length) % _lastItems.length;
            syncActiveClass();
          }
          return;
        }
        if (e.key === 'Enter') {
          if (_lastItems.length) {
            e.preventDefault();
            openHit(_lastItems[_activeIdx] || _lastItems[0]);
          }
        }
      };
    }

    UI.onModalClick(function (e) {
      var item = e.target.closest('[data-idx]');
      if (!item) return;
      var idx = Number(item.getAttribute('data-idx'));
      if (_lastItems[idx]) openHit(_lastItems[idx]);
    });
  }

  global.Search = {
    open: open,
    search: function (q) { return search(q).items; },
    __openHit: openHit,
    __previewBody: previewBodyHtml
  };
})(window);
