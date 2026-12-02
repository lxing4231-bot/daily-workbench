/* ============================================================
   journal.js — 记录
   日记 · 灵感速记 · 书影音 · 目标愿望
   ============================================================ */
(function (global) {
  'use strict';

  function D() { return Store.data; }

  var uiState = {
    draft: '', draftDirty: false, draftDate: '',
    noteDraft: '', bookFilter: 'all',
    diaryLimit: 20, diaryQuery: '', noteLimit: 12,
    diaryPreview: false,
    draftPhotos: [],      /* 本次编辑新加、还没保存的照片 id */
    removedPhotos: []     /* 本次编辑标记要删掉的照片 id（保存时才真正删） */
  };

  var DIARY_TEMPLATES = {
    good3: '### ✨ 今日三件好事\n1. \n2. \n3. \n\n> 值得记住的一个小瞬间：\n#三件好事',
    exam: '### 🎯 今日备考复盘\n- **今日完成**：\n- **卡壳 / 易错点**：\n- **明天头号任务**：\n#复盘',
    mood: '### 🌿 情绪随笔\n- **此刻最在意的事**：\n- **我的真实感受**：\n- **能立刻做的一件小事**：\n#情绪',
    mini: '- 今天做了：\n- 新收获：\n- 明天计划：'
  };

  /* 安全简易 Markdown 渲染（先全量 HTML 转义，彻底杜绝 XSS） */
  function renderMiniMd(raw) {
    var safe = UI.esc(String(raw || ''));
    if (!safe.trim()) return '<span class="faint">（暂无内容可预览）</span>';
    var lines = safe.split('\n');
    var out = [];
    var inList = false;
    lines.forEach(function (line) {
      if (/^###\s+/.test(line)) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push('<h3>' + inlineMd(line.replace(/^###\s+/, '')) + '</h3>');
      } else if (/^##\s+/.test(line)) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push('<h2>' + inlineMd(line.replace(/^##\s+/, '')) + '</h2>');
      } else if (/^#\s+/.test(line)) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push('<h1>' + inlineMd(line.replace(/^#\s+/, '')) + '</h1>');
      } else if (/^&gt;\s?/.test(line)) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push('<blockquote>' + inlineMd(line.replace(/^&gt;\s?/, '')) + '</blockquote>');
      } else if (/^[-*]\s+/.test(line)) {
        if (!inList) { out.push('<ul>'); inList = true; }
        out.push('<li>' + inlineMd(line.replace(/^[-*]\s+/, '')) + '</li>');
      } else {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push(line ? '<p>' + inlineMd(line) + '</p>' : '<br>');
      }
    });
    if (inList) out.push('</ul>');
    return out.join('');
  }

  function inlineMd(s) {
    return s
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/(^|\s)(#[\u4e00-\u9fa5A-Za-z0-9_-]+)/g, '$1<span class="tag gray">$2</span>');
  }

  function openRandomMemory(prevId) {
    var list = D().diary || [];
    if (!list.length) { UI.toast('还没有往日日记，写下第一篇吧'); return; }
    var pool = list.length > 1 ? list.filter(function (x) { return x.id !== prevId; }) : list;
    var pick = pool[Math.floor(Math.random() * pool.length)];
    UI.modal({
      title: '🎲 时光漫步 · ' + UI.cnDate(pick.date),
      sub: UI.weekday(pick.date) + (pick.time ? ' · ' + pick.time : '') + ' · 共 ' + String(pick.content || '').length + ' 字',
      wide: true,
      body: '<div class="md-preview">' + renderMiniMd(pick.content) + '</div>'
        + (list.length > 1 ? '<div class="mt12"><button type="button" class="btn sm" data-mem-next>🎲 再翻一篇</button></div>' : ''),
      submitText: '收起回忆',
      cancelText: null,
      onSubmit: function () {}
    });
    UI.onModalClick(function (e) {
      if (e.target.closest('[data-mem-next]')) openRandomMemory(pick.id);
    });
  }

  function moodIdx(score) {
    return Math.max(0, Math.min(4, Math.round(Number(score) || 3) - 1));
  }

  function safeStars(rating) {
    var n = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
    return n > 0 ? '★'.repeat(n) : '';
  }

  function syncDraftDate(today) {
    if (uiState.draftDate && uiState.draftDate !== today) {
      uiState.draft = '';
      uiState.draftDirty = false;
      uiState.draftPhotos = [];
      uiState.removedPhotos = [];
    }
    uiState.draftDate = today;
  }

  function diaryOn(date) {
    for (var i = 0; i < D().diary.length; i++) {
      if (D().diary[i].date === date) return D().diary[i];
    }
    return null;
  }

  /* ---------------- 照片（本体在 IndexedDB，见 src/photos.js） ----------------
     照片不在 Store.data 里，所以渲染只能先画占位，等 mount 之后再异步填图。
     「草稿新增 / 标记删除」都先在 uiState 里记着，点保存才落到数据上 ——
     这样半途刷新或反悔都不会留下脏数据，也不会误删原图。 */
  function photosOk() { return !!(global.Photos && Photos.supported()); }

  /* 编辑器里当前「应该显示」的照片：已有的 - 待删的 + 新加的 */
  function editorPhotoIds() {
    var cur = diaryOn(Store.dateStr());
    var base = ((cur && cur.photos) || []).filter(function (id) {
      return uiState.removedPhotos.indexOf(id) < 0;
    });
    return base.concat(uiState.draftPhotos);
  }

  function stripHtml(ids, mode) {
    if (!photosOk()) return '';
    var list = (ids || []).filter(Boolean);
    var h = '<div class="ph-strip" data-ph="' + UI.esc(list.join(',')) + '" data-ph-mode="' + mode + '">';
    list.forEach(function (id) {
      var eid = UI.esc(id);
      if (mode === 'view') {
        h += '<button type="button" class="ph-cell" data-ph-id="' + eid + '" data-act="viewPhoto" data-id="' + eid + '" aria-label="查看大图">'
          + '<span class="ph-ph">·</span></button>';
      } else {
        h += '<div class="ph-cell" data-ph-id="' + eid + '">'
          + '<span class="ph-ph">·</span>'
          + '<button type="button" class="ph-del" data-act="delPhoto" data-id="' + eid + '" title="移除" aria-label="移除这张照片">×</button>'
          + '</div>';
      }
    });
    if (mode === 'edit' && list.length < Photos.MAX_PER_ENTRY) {
      h += '<button type="button" class="ph-cell ph-add" data-act="pickPhoto" title="添加照片" aria-label="添加照片">＋</button>';
    }
    h += '</div>';
    if (mode === 'view') h += '<div class="tiny faint ph-missnote" hidden></div>';
    return h;
  }

  /* 挂载之后把占位换成真实图片（支持传入单个 .ph-strip 或容器节点） */
  function fillPhotoStrips(root) {
    if (!photosOk() || !root) return;
    var strips = (root.classList && root.classList.contains('ph-strip'))
      ? [root]
      : Array.prototype.slice.call(root.querySelectorAll('.ph-strip'));
    if (!strips.length) return;
    var all = [];
    strips.forEach(function (s) {
      (s.getAttribute('data-ph') || '').split(',').filter(Boolean).forEach(function (id) { all.push(id); });
    });
    if (!all.length) return;

    Photos.getMany(all).then(function (map) {
      strips.forEach(function (s) {
        if (!s.isConnected) return;
        var miss = 0;
        Array.prototype.slice.call(s.querySelectorAll('.ph-cell[data-ph-id]')).forEach(function (cell) {
          var id = cell.getAttribute('data-ph-id');
          var rec = map[id];
          var holder = cell.querySelector('.ph-ph');
          /* 已经渲染成 <img> 的单元直接跳过，避免重复创建 objectURL 或误判缺失 */
          if (!holder) return;
          if (!rec) {
            miss++;
            cell.classList.add('ph-missing');
            cell.removeAttribute('data-act');
            cell.title = '这张照片不在这台设备上（照片不参与云同步）';
            holder.textContent = '?';
            return;
          }
          var u = Photos.thumbUrl(rec);
          if (!u) { miss++; return; }
          var img = document.createElement('img');
          img.alt = '照片';
          img.loading = 'lazy';
          img.src = u;
          holder.parentNode.replaceChild(img, holder);
          cell.title = '点开看大图';
        });
        s.setAttribute('data-ph-miss', String(miss));
        var head = s.parentNode;
        var note = head ? head.querySelector('.ph-missnote') : null;
        if (note) {
          note.textContent = miss
            ? miss + ' 张照片不在这台设备上 —— 照片只存本机，不参与云同步'
            : '';
          note.hidden = !miss;
        }
      });
    }).catch(function () {});
  }

  /* ---------------- 大图查看器 ---------------- */
  var viewer = { ids: [], idx: 0, open: false, reqSeq: 0 };

  function viewerEl() {
    var el = document.getElementById('phViewer');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'phViewer';
    el.className = 'ph-viewer';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', '查看照片');
    el.innerHTML = '<button type="button" class="phv-nav phv-prev" data-phv="prev" aria-label="上一张">‹</button>'
      + '<img class="phv-img" alt="照片" />'
      + '<button type="button" class="phv-nav phv-next" data-phv="next" aria-label="下一张">›</button>'
      + '<div class="phv-bar">'
      +   '<span class="phv-count"></span>'
      +   '<span class="spacer"></span>'
      +   '<span class="tiny faint phv-hint">← → 切换 · Esc 关闭</span>'
      +   '<button type="button" class="btn sm" data-phv="close">关闭</button>'
      + '</div>';
    document.body.appendChild(el);
    el.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('[data-phv]') : null;
      var act = b ? b.getAttribute('data-phv') : (e.target === el ? 'close' : '');
      if (act === 'prev') stepViewer(-1);
      else if (act === 'next') stepViewer(1);
      else if (act === 'close') closeViewer();
    };
    return el;
  }

  function stepViewer(d) {
    if (viewer.ids.length < 2) return;
    viewer.idx = (viewer.idx + d + viewer.ids.length) % viewer.ids.length;
    showViewer();
  }

  function showViewer() {
    var el = viewerEl();
    var id = viewer.ids[viewer.idx];
    var seq = ++viewer.reqSeq;
    var img = el.querySelector('.phv-img');
    var cnt = el.querySelector('.phv-count');
    var single = viewer.ids.length < 2;
    el.querySelector('.phv-prev').style.display = single ? 'none' : '';
    el.querySelector('.phv-next').style.display = single ? 'none' : '';

    Photos.get(id).then(function (rec) {
      /* 防止异步返回时用户已经翻页或关闭查看器导致错图与 URL 泄漏 */
      if (!viewer.open || seq !== viewer.reqSeq) return;
      if (!rec) {
        Photos.closeViewerUrl();
        if (img) { img.removeAttribute('src'); img.alt = '照片不在这台设备上'; }
        if (cnt) cnt.textContent = '这张照片不在这台设备上';
        return;
      }
      var u = Photos.openViewerUrl(rec);
      if (u && img) img.src = u;
      if (cnt) {
        var shrunk = rec.srcW && rec.srcW > rec.w;
        cnt.textContent = (viewer.idx + 1) + ' / ' + viewer.ids.length
          + ' · ' + rec.w + '×' + rec.h + (shrunk ? '（已压缩）' : '')
          + ' · ' + (Store.formatBytes ? Store.formatBytes(rec.size) : Math.round(rec.size / 1024) + ' KB');
        cnt.title = shrunk
          ? '原图 ' + rec.srcW + '×' + rec.srcH + '，存的是 ' + rec.w + '×' + rec.h
            + '（长边上限 ' + Photos.MAX_EDGE + 'px）'
          : '';
      }
    }).catch(function () {});
  }

  function openViewer(ids, idx) {
    viewer.ids = (ids || []).slice();
    if (!viewer.ids.length) return;
    viewer.idx = Math.max(0, Math.min(idx || 0, viewer.ids.length - 1));
    viewer.open = true;
    viewerEl().classList.add('on');
    showViewer();
  }

  function closeViewer() {
    viewer.open = false;
    viewer.reqSeq++;
    Photos.closeViewerUrl();
    var el = document.getElementById('phViewer');
    if (el) el.classList.remove('on');
    viewer.ids = [];
  }

  function unmount() {
    closeViewer();
    if (global.Photos) Photos.releaseUrls();
  }

  /* ---------------- 选照片 ---------------- */
  function pickPhotos() {
    if (!photosOk()) {
      UI.toast('这台设备存不了照片：' + (global.Photos ? Photos.reason() : '照片模块没加载'), 'err');
      return;
    }
    var inp = document.getElementById('phInput');
    if (!inp) return;
    inp.value = '';
    inp.click();
  }

  function refreshEditorStrip() {
    var strip = document.querySelector('.ph-strip[data-ph-mode="edit"]');
    if (!strip || !strip.parentNode) return;
    var box = document.createElement('div');
    box.innerHTML = stripHtml(editorPhotoIds(), 'edit');
    var next = box.firstChild;
    if (!next) return;
    strip.parentNode.replaceChild(next, strip);
    /* 只填充新替换出来的编辑区照片条，绝不再扫整页历史照片 */
    fillPhotoStrips(next);
  }

  function onPhotosPicked(input) {
    var files = input.files;
    if (!files || !files.length) return;
    var room = Photos.MAX_PER_ENTRY - editorPhotoIds().length;
    if (room <= 0) { UI.toast('一条日记最多 ' + Photos.MAX_PER_ENTRY + ' 张照片', 'err'); return; }
    var arr = [];
    for (var i = 0; i < files.length && arr.length < room; i++) arr.push(files[i]);
    if (arr.length < files.length) UI.toast('最多 ' + Photos.MAX_PER_ENTRY + ' 张，先处理前 ' + arr.length + ' 张', 'err');

    UI.toast('正在压缩 ' + arr.length + ' 张…', 'ok');
    Photos.add(arr).then(function (res) {
      var okN = 0, errs = [];
      res.forEach(function (r) {
        if (r && r.id) { uiState.draftPhotos.push(r.id); okN++; }
        else if (r && r.error) errs.push(r.error);
      });
      refreshEditorStrip();
      if (errs.length) UI.toast(errs[0] + (errs.length > 1 ? '（还有 ' + (errs.length - 1) + ' 张失败）' : ''), 'err');
      else if (okN) UI.toast('加了 ' + okN + ' 张，记得点保存', 'ok');
    }).catch(function (e) {
      UI.toast('加照片失败：' + ((e && e.message) || '未知错误'), 'err');
    });
  }

  /* ---------------- 日记 ---------------- */
  function saveDiary() {
    var ta = document.getElementById('diaryText');
    var content = (ta ? ta.value : uiState.draft || '').trim();
    var today = Store.dateStr();
    var add = uiState.draftPhotos.slice();
    var del = uiState.removedPhotos.slice();
    if (!content && !editorPhotoIds().length) {
      UI.toast('写点什么，或者加张照片', 'err');
      return;
    }
    var tags = (content.match(/#[^\s#]+/g) || []).map(function (s) { return s.slice(1); });
    var cur = diaryOn(today);
    if (cur) {
      cur.content = content;
      cur.tags = tags;
      cur.photos = ((cur.photos || []).filter(function (id) { return del.indexOf(id) < 0; })).concat(add);
      cur.updatedAt = Date.now();
    } else {
      D().diary.push({
        id: Store.uid('dy'), date: today, time: UI.nowTime(),
        content: content, tags: tags, photos: add, createdAt: Date.now()
      });
    }
    uiState.draft = '';
    uiState.draftDirty = false;
    uiState.draftPhotos = [];
    uiState.removedPhotos = [];
    Store.save();
    /* 标记要删的照片这时才真正删掉：cur.photos 已剔除 del，后台静默清理即可，避免二次重绘闪烁 */
    if (del.length && global.Photos) {
      Photos.remove(del).catch(function () {});
    }
    UI.toast(del.length ? '已保存，并移除了 ' + del.length + ' 张照片' : '写下了', 'ok');
    App.refresh();
  }

  /* ---------------- 灵感 ---------------- */
  function saveNote() {
    var el = document.getElementById('noteDraft');
    var text = (el ? el.value : uiState.noteDraft || '').trim();
    if (!text) { UI.toast('先写点什么吧', 'err'); return; }
    var tags = (text.match(/#[^\s#]+/g) || []).map(function (s) { return s.slice(1); });
    D().notes.push({
      id: Store.uid('nt'), content: text, tags: tags,
      date: Store.dateStr(), time: UI.nowTime(), createdAt: Date.now()
    });
    Store.save();
    uiState.noteDraft = '';
    UI.toast('已收进速记', 'ok');
    App.refresh();
  }

  function copyText(text) {
    var ok = UI.copy(text);
    UI.toast(ok ? '已复制' : '复制失败，请手动选择', ok ? 'ok' : 'err');
  }

  /* ---------------- 书影音 ---------------- */
  var BOOK_STATUS = {
    want: { label: '想看', color: 'gray' },
    reading: { label: '在看', color: 'amber' },
    done: { label: '看完', color: 'green' }
  };

  function diaryEditModal(entry) {
    if (!entry) return;
    UI.modal({
      title: '编辑日记 · ' + UI.cnDate(entry.date),
      sub: '修改正文或日期（保留原配图）',
      wide: true,
      fields: [
        { name: 'date', label: '日期', type: 'date', required: true, value: entry.date },
        { name: 'content', label: '正文（支持 #标签）', type: 'textarea', full: true, rows: 8, value: entry.content || '' }
      ],
      submitText: '保存修改',
      onSubmit: function (v) {
        var text = String(v.content || '').trim();
        if (!text && !(entry.photos && entry.photos.length)) {
          UI.toast('正文和照片不能同时为空', 'err');
          return false;
        }
        entry.date = v.date || entry.date;
        entry.content = text;
        entry.tags = (text.match(/#[^\s#]+/g) || []).map(function (s) { return s.slice(1); });
        entry.updatedAt = Date.now();
        if (entry.date === Store.dateStr()) {
          uiState.draft = text;
          uiState.draftDirty = false;
        }
        Store.save(); App.refresh(); UI.toast('日记已更新', 'ok');
      }
    });
  }

  function noteEditModal(note) {
    if (!note) return;
    UI.modal({
      title: '编辑速记',
      wide: true,
      fields: [
        { name: 'content', label: '内容（支持 #标签）', type: 'textarea', required: true, full: true, rows: 5, value: note.content || '' }
      ],
      submitText: '保存修改',
      onSubmit: function (v) {
        var text = String(v.content || '').trim();
        note.content = text;
        note.tags = (text.match(/#[^\s#]+/g) || []).map(function (s) { return s.slice(1); });
        note.updatedAt = Date.now();
        Store.save(); App.refresh(); UI.toast('速记已更新', 'ok');
      }
    });
  }

  function bookModal(prefill) {
    var isEdit = !!(prefill && prefill.id);
    UI.modal({
      title: isEdit ? '编辑书影音' : '添加一本',
      sub: '书、电影、剧、纪录片都行',
      fields: [
        { name: 'title', label: '名称', type: 'text', required: true, full: true, value: (prefill && prefill.title) || '', placeholder: '例：控制论与科学方法论' },
        { name: 'author', label: '作者 / 导演', type: 'text', value: (prefill && prefill.author) || '', placeholder: '可选' },
        { name: 'status', label: '状态', type: 'select', value: (prefill && prefill.status) || 'want', options: [
          { value: 'want', label: '想看' }, { value: 'reading', label: '在看' }, { value: 'done', label: '看完' }
        ] },
        { name: 'total', label: '总页数 / 集数', type: 'number', value: (prefill && prefill.total) || 0, min: 0 },
        { name: 'progress', label: '当前进度', type: 'number', value: (prefill && prefill.progress) || 0, min: 0 },
        { name: 'rating', label: '评分（0-5）', type: 'number', value: (prefill && prefill.rating) || 0, min: 0, max: 5, step: 0.5 },
        { name: 'note', label: '一句话感想', type: 'text', full: true, value: (prefill && prefill.note) || '', placeholder: '可选' }
      ],
      submitText: isEdit ? '保存修改' : '保存',
      onSubmit: function (v) {
        var total = Math.max(0, Number(v.total) || 0);
        var progress = Math.max(0, Number(v.progress) || 0);
        var rating = Math.max(0, Math.min(5, Number(v.rating) || 0));
        if (isEdit) {
          prefill.title = v.title;
          prefill.author = v.author || '';
          prefill.status = v.status || 'want';
          prefill.total = total;
          prefill.progress = total ? Math.min(total, progress) : progress;
          prefill.rating = rating;
          prefill.note = v.note || '';
          if (prefill.status === 'done' && !prefill.finishedAt) prefill.finishedAt = Store.dateStr();
          prefill.updatedAt = Date.now();
          Store.save(); App.refresh(); UI.toast('已更新', 'ok');
          return;
        }
        D().books.push({
          id: Store.uid('bk'), title: v.title, author: v.author || '',
          status: v.status || 'want', total: total,
          progress: total ? Math.min(total, progress) : progress, rating: rating,
          note: v.note || '', createdAt: Date.now()
        });
        Store.save(); App.refresh(); UI.toast('已加入', 'ok');
      }
    });
  }

  function cycleBook(id) {
    var b = D().books.filter(function (x) { return x.id === id; })[0];
    if (!b) return;
    var order = ['want', 'reading', 'done'];
    var i = order.indexOf(b.status);
    b.status = order[(i + 1) % order.length];
    if (b.status === 'done' && b.total) b.progress = b.total;
    if (b.status === 'done') b.finishedAt = Store.dateStr();
    Store.save(); App.refresh();
  }

  /* ---------------- 目标 ---------------- */
  var GOAL_CATS = ['学习', '健康', '财务', '兴趣', '人际', '其他'];

  function goalModal(editGoal) {
    var isEdit = !!(editGoal && editGoal.id);
    UI.modal({
      title: isEdit ? '编辑目标' : '设一个目标',
      sub: '可量化的目标才有进度可言',
      fields: [
        { name: 'title', label: '目标', type: 'text', required: true, full: true, value: (editGoal && editGoal.title) || '', placeholder: '例：读完 12 本书 / 跑满 300 公里' },
        { name: 'category', label: '分类', type: 'select', value: (editGoal && editGoal.category) || '学习',
          options: GOAL_CATS.map(function (c) { return { value: c, label: c }; }) },
        { name: 'deadline', label: '截止日期', type: 'date', value: (editGoal && editGoal.deadline) || Store.addDays(Store.dateStr(), 90) },
        { name: 'current', label: '当前进度', type: 'number', value: editGoal ? (editGoal.current || 0) : 0, min: 0 },
        { name: 'target', label: '目标值', type: 'number', value: editGoal ? (editGoal.target || 1) : 1, min: 1 },
        { name: 'unit', label: '单位', type: 'text', value: (editGoal && editGoal.unit) || '个', placeholder: '本 / 公里 / 次' }
      ],
      submitText: isEdit ? '保存修改' : '保存',
      onSubmit: function (v) {
        var cur = Math.max(0, Number(v.current) || 0);
        var tgt = Math.max(1, Number(v.target) || 1);
        if (isEdit) {
          editGoal.title = v.title;
          editGoal.category = v.category || '其他';
          editGoal.current = cur;
          editGoal.target = tgt;
          editGoal.unit = v.unit || '个';
          editGoal.deadline = v.deadline || '';
          editGoal.done = cur >= tgt;
          editGoal.updatedAt = Date.now();
          Store.save(); App.refresh(); UI.toast('目标已更新', 'ok');
          return;
        }
        D().goals.push({
          id: Store.uid('gl'), title: v.title, category: v.category || '其他',
          current: cur, target: tgt,
          unit: v.unit || '个', deadline: v.deadline || '',
          done: cur >= tgt, createdAt: Date.now()
        });
        Store.save(); App.refresh(); UI.toast('目标已立', 'ok');
      }
    });
  }

  function bumpGoal(id, delta) {
    var g = D().goals.filter(function (x) { return x.id === id; })[0];
    if (!g) return;
    g.current = Math.max(0, (g.current || 0) + delta);
    if (g.current >= g.target) g.done = true;
    else g.done = false;
    Store.save(); App.refresh();
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    var d = D();
    var today = Store.dateStr();
    syncDraftDate(today);
    /* 上一批 objectURL 在这里回收，避免看几次就漏掉几 MB */
    if (global.Photos) Photos.releaseUrls();

    /* ---- 写日记 ---- */
    var cur = diaryOn(today);
    var editorVal = uiState.draftDirty ? uiState.draft : (cur ? cur.content : uiState.draft);
    var mood = Store.moodOn(today);
    var streakDiary = (function () {
      var days = {};
      d.diary.forEach(function (x) { days[x.date] = true; });
      var c = days[today] ? today : Store.addDays(today, -1);
      var n = 0;
      while (days[c]) { n += 1; c = Store.addDays(c, -1); if (n > 2000) break; }
      return n;
    })();

    var diaryHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>📖 今天写点什么</h3>'
      +     (mood ? '<span class="tag teal">' + Store.MOOD_FACES[moodIdx(mood.score)] + ' '
                + Store.MOOD_LABELS[moodIdx(mood.score)] + '</span>' : '')
      +     '<span class="spacer"></span>'
      +     (streakDiary > 1 ? '<span class="tiny faint">已连续写 ' + streakDiary + ' 天</span>' : '')
      +     (d.diary.length ? '<button type="button" class="icon-btn" data-act="randomMemory" title="随机重温一篇往日日记">🎲 随便翻一篇</button>' : '')
      +   '</div>'
      +   '<div class="row wrap mb8" style="gap:6px">'
      +     '<span class="tiny faint">模板：</span>'
      +     '<button type="button" class="chip" data-act="diaryTpl" data-tpl="good3">✨ 三件好事</button>'
      +     '<button type="button" class="chip" data-act="diaryTpl" data-tpl="exam">🎯 考研复盘</button>'
      +     '<button type="button" class="chip" data-act="diaryTpl" data-tpl="mood">🌿 情绪随笔</button>'
      +     '<button type="button" class="chip" data-act="diaryTpl" data-tpl="mini">📝 极简三行</button>'
      +     '<span class="spacer"></span>'
      +     '<button type="button" class="icon-btn" data-act="toggleDiaryPreview" style="padding:2px 8px;font-size:11.5px">'
      +       (uiState.diaryPreview ? '✎ 回到编辑' : '👁 Markdown 预览') + '</button>'
      +   '</div>'
      +   (uiState.diaryPreview
            ? '<div class="md-preview">' + renderMiniMd(editorVal) + '</div>'
            : '<textarea class="textarea" id="diaryText" rows="7" placeholder="'
              + UI.esc(cur ? '继续补充今天的记录…' : '今天发生了什么？想到了什么？无聊也算。写下来就是痕迹。\n\n支持 #标签 与 **加粗** / - 列表') + '">'
              + UI.esc(editorVal) + '</textarea>')
      +   (photosOk()
            ? '<input type="file" id="phInput" accept="image/*" multiple hidden />'
              + '<div class="row mt8 wrap" style="gap:8px;align-items:center">'
              +   '<span class="tiny faint">照片</span>'
              +   '<span class="tiny faint">最多 ' + Photos.MAX_PER_ENTRY + ' 张 · 自动压缩到长边 '
              +     Photos.MAX_EDGE + 'px</span>'
              + '</div>'
              + stripHtml(editorPhotoIds(), 'edit')
            : '<div class="tiny faint mt8">这台设备不能用照片功能（' + UI.esc(global.Photos ? Photos.reason() : '照片模块没加载') + '）</div>')
      +   '<div class="row wrap mt8" style="gap:8px">'
      +     '<button type="button" class="btn primary sm" data-act="saveDiary">保存</button>'
      +     '<button type="button" class="icon-btn voice-btn" data-voice-for="diaryText" data-voice-mode="continuous" data-voice-label="⏹ 停听写" title="连续语音口述写日记">🎤 语音写日记</button>'
      +     '<span class="tiny faint">Ctrl+Enter 保存</span>'
      +     '<span class="spacer"></span>'
      +     '<span class="tiny faint" id="diaryWordCount">' + String(editorVal || '').replace(/\s+/g, '').length + ' 字</span>'
      +     (cur ? '<span class="tiny faint">· 写于 ' + UI.esc(cur.time) + '</span>' : '')
      +   '</div>';

    var dq = String(uiState.diaryQuery || '').trim().toLowerCase();
    var allHistory = d.diary.slice().sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || ''));
    }).filter(function (x) {
      if (!dq) return true;
      var txt = (String(x.date || '') + ' ' + String(x.content || '') + ' ' + (x.tags || []).join(' ')).toLowerCase();
      return txt.indexOf(dq) >= 0;
    });
    var history = allHistory.slice(0, uiState.diaryLimit);
    if (d.diary.length) {
      diaryHtml += '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:13px">'
        + '<div class="row wrap mb8" style="gap:8px">'
        +   '<span class="small faint">过去的记录（' + allHistory.length + ' 篇）</span>'
        +   '<span class="spacer"></span>'
        +   '<input class="input" id="diaryFilter" aria-label="筛选历史日记" placeholder="搜日记/日期/#标签…" value="' + UI.esc(uiState.diaryQuery) + '" style="max-width:190px;padding:4px 9px;font-size:12px" />'
        + '</div>'
        + (history.length ? history.map(function (x) {
            var m = Store.moodOn(x.date);
            var ph = (x.photos || []).filter(Boolean);
            var xid = UI.esc(x.id);
            return '<div class="item" style="margin-bottom:7px" data-item-id="' + xid + '">'
              + '<div class="item-body">'
              +   '<div class="row" style="gap:7px">'
              +     '<span class="small bold">' + UI.cnDate(x.date) + '</span>'
              +     '<span class="tiny faint">' + UI.weekday(x.date) + '</span>'
              +     (m ? '<span class="tiny">' + Store.MOOD_FACES[moodIdx(m.score)] + '</span>' : '')
              +     (ph.length ? '<span class="tiny faint">📷 ' + ph.length + '</span>' : '')
              +     '<span class="spacer"></span>'
              +     (x.tags || []).map(function (t) { return '<span class="tag gray">#' + UI.esc(t) + '</span>'; }).join('')
              +   '</div>'
              +   (x.content
                    ? '<div class="small muted mt8" style="white-space:pre-wrap;line-height:1.7">' + UI.esc(x.content) + '</div>'
                    : '')
              +   (ph.length ? '<div class="mt8">' + stripHtml(ph, 'view') + '</div>' : '')
              + '</div>'
              + '<div class="item-actions">'
              +   '<button type="button" class="icon-btn" data-act="editDiary" data-id="' + xid + '">改</button>'
              +   '<button type="button" class="icon-btn" data-act="delDiary" data-id="' + xid + '">删</button>'
              + '</div>'
              + '</div>';
          }).join('') : '<div class="tiny faint center" style="padding:14px 0">没有匹配的日记</div>')
        + (allHistory.length > history.length
            ? '<div class="row center mt8" style="justify-content:center;gap:8px">'
              + '<button type="button" class="btn sm ghost" data-act="diaryMore">展开更多（还有 ' + (allHistory.length - history.length) + ' 篇）</button>'
              + '<button type="button" class="btn sm ghost" data-act="diaryAll">全部显示</button>'
              + '</div>'
            : '')
        + '</div>';
    }
    diaryHtml += '</div>';

    /* ---- 灵感速记 ---- */
    var notesHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>💭 灵感速记</h3>'
      +     '<span class="tag gray">' + d.notes.length + ' 条</span>'
      +     '<span class="spacer"></span>'
      +     '<button type="button" class="icon-btn" data-act="exportNotes">导出 MD</button>'
      +   '</div>'
      +   '<textarea class="textarea" id="noteDraft" rows="3" placeholder="闪过一个想法？先扔进来，别让它跑掉。支持 #标签">'
      +   UI.esc(uiState.noteDraft) + '</textarea>'
      +   '<div class="row wrap mt8" style="gap:8px">'
      +     '<button type="button" class="btn primary sm" data-act="saveNote">保存</button>'
      +     '<button type="button" class="icon-btn voice-btn" data-voice-for="noteDraft" data-voice-mode="continuous" data-voice-label="⏹ 停听写" title="语音输入灵感速记">🎤 语音速记</button>'
      +     '<span class="tiny faint">Ctrl+Enter</span>'
      +   '</div>';

    if (d.notes.length) {
      var allNotes = d.notes.slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      var shownNotes = allNotes.slice(0, uiState.noteLimit);
      notesHtml += '<div class="mt16" style="border-top:1px solid var(--border-soft);padding-top:13px">'
        + shownNotes.map(function (n) {
            var nid = UI.esc(n.id);
            return '<div class="item" style="margin-bottom:7px" data-item-id="' + nid + '">'
              + '<div class="item-body">'
              +   '<div class="small" style="white-space:pre-wrap;line-height:1.65">' + UI.esc(n.content) + '</div>'
              +   '<div class="item-sub row" style="gap:6px">'
              +     '<span class="tiny faint">' + UI.cnDate(n.date) + ' ' + UI.esc(n.time || '') + '</span>'
              +     (n.tags || []).map(function (t) { return '<span class="tag">#' + UI.esc(t) + '</span>'; }).join('')
              +   '</div>'
              + '</div>'
              + '<div class="item-actions">'
              +   '<button type="button" class="icon-btn" data-act="editNote" data-id="' + nid + '">改</button>'
              +   '<button type="button" class="icon-btn" data-act="copyNote" data-id="' + nid + '">复制</button>'
              +   '<button type="button" class="icon-btn" data-act="delNote" data-id="' + nid + '">删</button>'
              + '</div></div>';
          }).join('')
        + (allNotes.length > shownNotes.length
            ? '<div class="center mt8"><button type="button" class="btn sm ghost" data-act="noteMore">展开更多（还有 ' + (allNotes.length - shownNotes.length) + ' 条）</button></div>'
            : '')
        + '</div>';
    }
    notesHtml += '</div>';

    /* ---- 书影音 ---- */
    var bs = Store.bookStats();
    var filter = uiState.bookFilter;
    var books = d.books.slice().sort(function (a, b) {
      var order = { reading: 1, want: 2, done: 3 };
      return (order[a.status] || 9) - (order[b.status] || 9);
    }).filter(function (b) { return filter === 'all' || b.status === filter; });

    var booksHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>📚 书影音</h3>'
      +     '<span class="spacer"></span>'
      +     '<button type="button" class="btn primary sm" data-act="addBook">＋ 添加</button>'
      +   '</div>'
      +   '<div class="chips mb12">'
      +     [['all', '全部 ' + d.books.length], ['reading', '在看 ' + bs.reading],
            ['want', '想看 ' + bs.want], ['done', '看完 ' + bs.done]]
            .map(function (x) {
              return '<button type="button" class="chip' + (filter === x[0] ? ' active' : '') + '" data-act="bookFilter" data-v="'
                + x[0] + '">' + x[1] + '</button>';
            }).join('')
      +   '</div>';

    if (!books.length) {
      booksHtml += UI.empty('📚', '想看的、在看的、看完的 —— 攒起来，回头看是很厚的一摞。');
    } else {
      booksHtml += books.map(function (b) {
        var st = BOOK_STATUS[b.status] || BOOK_STATUS.want;
        var p = b.total ? (Number(b.progress) || 0) / b.total : 0;
        var stars = safeStars(b.rating);
        var bid = UI.esc(b.id);
        return '<div class="item" style="margin-bottom:7px">'
          + '<div class="item-body">'
          +   '<div class="row" style="gap:7px">'
          +     '<span class="item-title">' + UI.esc(b.title) + '</span>'
          +     '<button type="button" class="tag ' + st.color + '" data-act="cycleBook" data-id="' + bid + '"'
          +       ' style="border:none;cursor:pointer" title="点击切换状态">' + st.label + '</button>'
          +     '<span class="spacer"></span>'
          +     (stars ? '<span class="tiny faint" aria-label="评分 ' + Math.round(Number(b.rating) || 0) + ' 星">' + stars + '</span>' : '')
          +   '</div>'
          +   '<div class="item-sub">'
          +     (b.author ? UI.esc(b.author) + ' · ' : '')
          +     (b.total ? (Number(b.progress) || 0) + ' / ' + (Number(b.total) || 0) : '')
          +   '</div>'
          +   (b.total ? '<div class="mt8">' + UI.bar(p, '', 'thin') + '</div>' : '')
          +   (b.note ? '<div class="tiny faint mt8">' + UI.esc(b.note) + '</div>' : '')
          + '</div>'
          + '<div class="item-actions">'
          +   (b.status === 'reading' ? '<button type="button" class="icon-btn" data-act="bookPlus" data-id="' + bid + '">+1</button>' : '')
          +   '<button type="button" class="icon-btn" data-act="editBook" data-id="' + bid + '">改</button>'
          +   '<button type="button" class="icon-btn" data-act="delBook" data-id="' + bid + '">删</button>'
          + '</div>'
          + '</div>';
      }).join('');
    }
    booksHtml += '</div>';

    /* ---- 目标 ---- */
    var goals = d.goals.slice().sort(function (a, b) {
      if (a.done !== b.done) return a.done ? 1 : -1;
      return String(a.deadline || 'z').localeCompare(String(b.deadline || 'z'));
    });

    var goalsHtml = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>🎯 目标与愿望</h3>'
      +     '<span class="tag gray">' + d.goals.filter(function (g) { return g.done; }).length
      +       ' / ' + d.goals.length + '</span>'
      +     '<span class="spacer"></span>'
      +     '<button type="button" class="btn primary sm" data-act="addGoal">＋ 立一个</button>'
      +   '</div>';

    if (!goals.length) {
      goalsHtml += UI.empty('🎯', '写下来才算数。哪怕只是「这学期读完 5 本书」。');
    } else {
      goalsHtml += goals.map(function (g) {
        var p = Store.goalProgress(g);
        var left = g.deadline ? Store.dayDiff(g.deadline, today) : null;
        var gid = UI.esc(g.id);
        return '<div class="mt12" style="padding-bottom:12px;border-bottom:1px solid var(--border-soft)">'
          + '<div class="row" style="gap:8px">'
          +   '<button type="button" class="check' + (g.done ? ' on' : '') + '" data-act="toggleGoal" data-id="' + gid + '" aria-label="切换目标完成状态">✓</button>'
          +   '<span class="bold" style="flex:1;font-size:13.5px' + (g.done ? ';text-decoration:line-through;opacity:.6' : '') + '">'
          +     UI.esc(g.title) + '</span>'
          +   '<span class="tiny faint">' + (Number(g.current) || 0) + ' / ' + (Number(g.target) || 0) + ' ' + UI.esc(g.unit || '') + '</span>'
          + '</div>'
          + '<div class="row mt8" style="gap:7px">'
          +   '<span class="tag gray">' + UI.esc(g.category || '其他') + '</span>'
          +   (left !== null ? '<span class="tag' + (left < 0 ? ' red' : left <= 14 ? ' amber' : ' gray') + '">'
              + (left < 0 ? '已过期 ' + Math.abs(left) + ' 天' : '还剩 ' + left + ' 天') + '</span>' : '')
          +   '<span class="spacer"></span>'
          +   '<button type="button" class="icon-btn" data-act="goalMinus" data-id="' + gid + '" aria-label="进度减一" style="padding:1px 8px">−</button>'
          +   '<button type="button" class="icon-btn" data-act="goalPlus" data-id="' + gid + '" aria-label="进度加一" style="padding:1px 8px">＋</button>'
          +   '<button type="button" class="icon-btn" data-act="editGoal" data-id="' + gid + '" style="padding:1px 8px">改</button>'
          +   '<button type="button" class="icon-btn" data-act="delGoal" data-id="' + gid + '" style="padding:1px 8px">删</button>'
          + '</div>'
          + '<div class="mt8">' + UI.bar(p, p >= 1 ? 'var(--green)' : '', 'thin') + '</div>'
          + '</div>';
      }).join('');
    }
    goalsHtml += '</div>';

    return {
      html: '<div class="grid g-2-1">' + diaryHtml
        +   '<div class="grid" style="gap:16px;grid-template-columns:1fr">' + booksHtml + goalsHtml + '</div>'
        + '</div>'
        + '<div class="grid g2">' + notesHtml
        +   '<div class="card">'
        +     '<div class="card-head"><h3>🛠 数据与工具</h3></div>'
        +     '<div class="row wrap" style="gap:9px">'
        +       '<button type="button" class="btn sm primary" data-act="openSettings">⚙ 设置</button>'
        +       '<button type="button" class="btn sm" data-act="openSubjects">科目管理</button>'
        +       '<button type="button" class="btn sm" data-act="report">生成周报</button>'
        +       '<button type="button" class="btn sm" data-act="exportAllNotes">导出全部笔记</button>'
        +     '</div>'
        +     '<div class="mt12 small faint">数据保存在这台电脑的浏览器里（localStorage），不上传任何服务器。'
        +       '换电脑或清理浏览器数据前，记得先导出备份。</div>'
        +   '</div>'
        + '</div>',
      sub: '日记 ' + d.diary.length + ' 篇 · 速记 ' + d.notes.length + ' 条 · 书影音 '
        + d.books.length + ' 部 · 目标 ' + d.goals.length + ' 个',
      topbar: '<button type="button" class="btn sm" data-act="addBook">＋ 书影音</button>'
        + '<button type="button" class="btn primary sm" data-act="saveDiary">保存日记</button>'
    };
  }

  /* ---------------- 挂载 ---------------- */
  function mount(root) {
    function onAct(e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      var id = btn.getAttribute('data-id');

      if (act === 'saveDiary') { saveDiary(); return; }
      if (act === 'saveNote') { saveNote(); return; }
      if (act === 'randomMemory') { openRandomMemory(''); return; }
      if (act === 'toggleDiaryPreview') {
        uiState.diaryPreview = !uiState.diaryPreview;
        App.refresh();
        return;
      }
      if (act === 'diaryTpl') {
        var tk = btn.getAttribute('data-tpl');
        var tpl = DIARY_TEMPLATES[tk];
        if (tpl) {
          var curObj = diaryOn(Store.dateStr());
          var baseTxt = uiState.draftDirty ? uiState.draft : (curObj ? curObj.content : uiState.draft);
          uiState.draft = (baseTxt ? baseTxt + '\n\n' : '') + tpl;
          uiState.draftDirty = true;
          uiState.diaryPreview = false;
          App.refresh();
          var dtEl = document.getElementById('diaryText');
          if (dtEl) { dtEl.focus(); dtEl.selectionStart = dtEl.selectionEnd = dtEl.value.length; }
        }
        return;
      }

      /* ---- 照片 ---- */
      if (act === 'pickPhoto') { pickPhotos(); return; }
      if (act === 'viewPhoto') {
        var strip = btn.closest ? btn.closest('.ph-strip') : null;
        var ids = strip ? (strip.getAttribute('data-ph') || '').split(',').filter(Boolean) : [];
        if (ids.length) openViewer(ids, ids.indexOf(id));
        return;
      }
      if (act === 'delPhoto') {
        var wasDraft = uiState.draftPhotos.indexOf(id) >= 0;
        if (wasDraft) {
          /* 刚加还没保存 —— 直接从草稿里撤掉，并把文件删掉免得留垃圾 */
          uiState.draftPhotos = uiState.draftPhotos.filter(function (x) { return x !== id; });
          if (global.Photos) Photos.remove([id]).catch(function () {});
        } else if (uiState.removedPhotos.indexOf(id) < 0) {
          uiState.removedPhotos.push(id);
        }
        refreshEditorStrip();
        UI.toast(wasDraft ? '已移除草稿照片' : '已标记移除，点保存后生效', 'ok');
        return;
      }

      if (act === 'editDiary') {
        var de = D().diary.filter(function (x) { return x.id === id; })[0];
        if (de) diaryEditModal(de);
        return;
      }
      if (act === 'diaryMore') { uiState.diaryLimit += 20; App.refresh(); return; }
      if (act === 'diaryAll') { uiState.diaryLimit = D().diary.length + 10; App.refresh(); return; }
      if (act === 'noteMore') { uiState.noteLimit += 20; App.refresh(); return; }
      if (act === 'editNote') {
        var ne = D().notes.filter(function (x) { return x.id === id; })[0];
        if (ne) noteEditModal(ne);
        return;
      }
      if (act === 'delDiary') {
        UI.confirm('删除这篇日记？（可在「🗄 数据 → 回收站」找回）', function () {
          var rec = D().diary.filter(function (x) { return x.id === id; })[0];
          Store.toTrash('diary', rec);
          D().diary = D().diary.filter(function (x) { return x.id !== id; });
          var kept = (rec && rec.photos) ? rec.photos.length : 0;
          Store.save(); App.refresh();
          UI.toast(kept ? '日记已删，' + kept + ' 张照片已保留供回收站还原' : '已移入回收站', 'ok');
        }, { title: '删除日记', submitText: '删除' });
        return;
      }
      if (act === 'delNote') {
        Store.toTrash('note', D().notes.filter(function (x) { return x.id === id; })[0]);
        D().notes = D().notes.filter(function (x) { return x.id !== id; });
        Store.save(); App.refresh(); UI.toast('已移入回收站'); return;
      }
      if (act === 'copyNote') {
        var n = D().notes.filter(function (x) { return x.id === id; })[0];
        if (n) copyText(n.content + '\n\n> ' + n.date);
        return;
      }
      if (act === 'exportNotes' || act === 'exportAllNotes') { exportNotes(); return; }

      if (act === 'addBook') { bookModal(); return; }
      if (act === 'editBook') {
        var bk = D().books.filter(function (x) { return x.id === id; })[0];
        if (bk) bookModal(bk);
        return;
      }
      if (act === 'bookFilter') { uiState.bookFilter = btn.getAttribute('data-v'); App.refresh(); return; }
      if (act === 'cycleBook') { cycleBook(id); return; }
      if (act === 'bookPlus') {
        var b = D().books.filter(function (x) { return x.id === id; })[0];
        if (b) {
          b.progress = Math.min(b.total || 9999, (b.progress || 0) + 1);
          if (b.total && b.progress >= b.total) { b.status = 'done'; b.finishedAt = Store.dateStr(); }
          Store.save(); App.refresh();
        }
        return;
      }
      if (act === 'delBook') {
        UI.confirm('删除这部书影音记录？', function () {
          Store.toTrash('book', D().books.filter(function (x) { return x.id === id; })[0]);
          D().books = D().books.filter(function (x) { return x.id !== id; });
          Store.save(); App.refresh(); UI.toast('已移入回收站');
        }, { title: '删除书影音', submitText: '删除' });
        return;
      }

      if (act === 'addGoal') { goalModal(); return; }
      if (act === 'editGoal') {
        var ge = D().goals.filter(function (x) { return x.id === id; })[0];
        if (ge) goalModal(ge);
        return;
      }
      if (act === 'goalPlus') { bumpGoal(id, 1); return; }
      if (act === 'goalMinus') { bumpGoal(id, -1); return; }
      if (act === 'toggleGoal') {
        var g = D().goals.filter(function (x) { return x.id === id; })[0];
        if (g) { g.done = !g.done; if (g.done) g.current = g.target; Store.save(); App.refresh(); }
        return;
      }
      if (act === 'delGoal') {
        UI.confirm('删除这个目标？', function () {
          Store.toTrash('goal', D().goals.filter(function (x) { return x.id === id; })[0]);
          D().goals = D().goals.filter(function (x) { return x.id !== id; });
          Store.save(); App.refresh(); UI.toast('已移入回收站');
        }, { title: '删除目标', submitText: '删除' });
        return;
      }

      if (act === 'openSettings' && global.Settings) { global.Settings.open(); return; }
      if (act === 'openSubjects' && global.Settings) { global.Settings.subjects(); return; }
      if (act === 'report' && global.Settings) { global.Settings.report(); return; }
    }

    root.onclick = onAct;
    var tb = document.getElementById('topbarRight');
    if (tb) tb.onclick = onAct;

    var dt = document.getElementById('diaryText');
    if (dt) {
      dt.oninput = function () {
        uiState.draft = dt.value;
        uiState.draftDirty = true;
        var wc = document.getElementById('diaryWordCount');
        if (wc) wc.textContent = String(dt.value || '').replace(/\s+/g, '').length + ' 字';
      };
      dt.onkeydown = function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); saveDiary(); }
      };
    }

    var df = document.getElementById('diaryFilter');
    if (df) {
      var dfTimer = null;
      df.oninput = function () {
        uiState.diaryQuery = df.value;
        clearTimeout(dfTimer);
        dfTimer = setTimeout(function () {
          var pos = df.selectionStart;
          App.refresh();
          var again = document.getElementById('diaryFilter');
          if (again) {
            again.focus();
            try { again.setSelectionRange(pos, pos); } catch (e) {}
          }
        }, 220);
      };
    }

    var nd = document.getElementById('noteDraft');
    if (nd) {
      nd.oninput = function () { uiState.noteDraft = nd.value; };
      nd.onkeydown = function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); saveNote(); }
      };
    }

    /* 照片：文件选择 + 异步填图 */
    var ph = document.getElementById('phInput');
    if (ph) ph.onchange = function () { onPhotosPicked(ph); };
    fillPhotoStrips(root);

    App.setKeyHandler(function (e) {
      /* 大图查看器开着时，方向键翻页、Esc 关闭（它不是 modalRoot 弹窗，仍要收到按键） */
      var v = document.getElementById('phViewer');
      if (v && v.classList.contains('on')) {
        if (e.key === 'Escape') { e.preventDefault(); closeViewer(); return; }
        if (e.key === 'ArrowLeft') { e.preventDefault(); stepViewer(-1); return; }
        if (e.key === 'ArrowRight') { e.preventDefault(); stepViewer(1); return; }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveDiary();
      }
    });
  }

  function exportNotes() {
    var d = D();
    var md = '# 我的记录\n\n> 导出自「日常」 · ' + Store.dateStr() + '\n\n';

    if (d.diary.length) {
      md += '## 日记\n\n';
      d.diary.slice().sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')); }).forEach(function (x) {
        var m = Store.moodOn(x.date);
        md += '### ' + x.date + ' ' + UI.weekday(x.date) + (m ? ' ' + Store.MOOD_LABELS[moodIdx(m.score)] : '') + '\n\n';
        md += (x.content || '') + '\n\n';
        if (x.tags && x.tags.length) md += '标签：' + x.tags.map(function (t) { return '#' + t; }).join(' ') + '\n\n';
        /* 照片是二进制，塞不进这篇 MD —— 要带图请走「🗄 数据 → 导出 Obsidian 库」 */
        if (x.photos && x.photos.length) md += '📷 ' + x.photos.length + ' 张照片（用「导出 Obsidian 库」才会带上图片）\n\n';
        md += '---\n\n';
      });
    }

    if (d.notes.length) {
      md += '## 灵感速记\n\n';
      d.notes.slice().sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); }).forEach(function (n) {
        md += '- ' + n.date + ' ' + (n.time || '') + '　' + n.content + '\n';
      });
      md += '\n';
    }

    if (d.books.length) {
      md += '## 书影音\n\n';
      ['reading', 'want', 'done'].forEach(function (st) {
        var list = d.books.filter(function (b) { return b.status === st; });
        if (!list.length) return;
        md += '### ' + BOOK_STATUS[st].label + '\n\n';
        list.forEach(function (b) {
          var stars = safeStars(b.rating);
          md += '- ' + b.title + (b.author ? ' / ' + b.author : '')
            + (stars ? '　' + stars : '')
            + (b.note ? '　' + b.note : '') + '\n';
        });
        md += '\n';
      });
    }

    if (d.goals.length) {
      md += '## 目标\n\n';
      d.goals.forEach(function (g) {
        md += '- [' + (g.done ? 'x' : ' ') + '] ' + g.title + '　'
          + (g.current || 0) + '/' + g.target + ' ' + (g.unit || '') + '\n';
      });
      md += '\n';
    }

    if (!d.diary.length && !d.notes.length && !d.books.length && !d.goals.length) {
      UI.toast('还没有可导出的内容', 'err');
      return;
    }

    UI.download('我的记录_' + Store.dateStr() + '.md', md);
    UI.toast('已导出 Markdown，可拖进 Obsidian', 'ok');
  }

  global.Journal = {
    render: render,
    mount: mount,
    unmount: unmount,
    getDraftPhotos: function () { return uiState.draftPhotos.slice(); },
    saveDiary: saveDiary,
    exportNotes: exportNotes,
    __diaryOn: diaryOn,
    __editDiary: diaryEditModal,
    __editNote: noteEditModal,
    __editBook: bookModal,
    __editGoal: goalModal
  };
})(window);
