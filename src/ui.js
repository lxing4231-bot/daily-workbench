/* ============================================================
   ui.js — 通用工具：转义、日期、Toast、模态框、SVG 组件
   暴露 window.UI
   ============================================================ */
(function (global) {
  'use strict';

  /* ---------- 转义与安全过滤 ---------- */
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* 仅允许安全的十六进制色值、CSS 变量、rgb/rgba，阻断 style 属性注入 */
  function safeColor(c, fallback) {
    var fb = fallback || 'var(--accent)';
    var s = String(c === null || c === undefined ? '' : c).trim();
    if (!s) return fb;
    if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(s)) return s;
    if (/^var\(--[a-zA-Z0-9_-]+\)$/.test(s)) return s;
    if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/.test(s)) return s;
    return fb;
  }

  function safeUrl(u, allowPrefix) {
    var s = String(u === null || u === undefined ? '' : u).trim();
    if (!s) return '';
    if (allowPrefix && s.indexOf(allowPrefix) !== 0) return '';
    if (/^https?:\/\//i.test(s)) return s;
    return '';
  }

  /* ---------- 日期 ---------- */
  var WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function weekday(s) {
    var d = Store.parseDate(s);
    if (isNaN(d.getTime())) return '';
    return WD[d.getDay()] || '';
  }

  /* 09-16 */
  function md(s) {
    var m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(s || ''));
    return m ? (m[1] + '-' + m[2]) : String(s || '');
  }

  /* 9月16日 */
  function cnDate(s) {
    var m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(s || ''));
    return m ? (Number(m[1]) + '月' + Number(m[2]) + '日') : String(s || '');
  }

  /* 今天 / 明天 / 昨天 / 09-16 周三 */
  function relLabel(s) {
    var d = Store.dayDiff(s, Store.dateStr());
    if (d === 0) return '今天';
    if (d === 1) return '明天';
    if (d === -1) return '昨天';
    if (d === 2) return '后天';
    if (d < 0) return Math.abs(d) + ' 天前';
    return md(s) + ' ' + weekday(s);
  }

  /* 2027-12-25 → 2027年12月25日 */
  function fullDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
    return m ? (m[1] + '年' + Number(m[2]) + '月' + Number(m[3]) + '日') : String(s || '');
  }

  function nowTime() {
    var d = new Date();
    return d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
  }

  function hhmm(sec) {
    var m = Math.floor(Math.abs(sec) / 60);
    var s = Math.abs(sec) % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function fmtMinutes(min) {
    min = Math.round(min || 0);
    if (min < 60) return min + ' 分';
    var h = Math.floor(min / 60);
    var m = min % 60;
    return m ? (h + ' 小时 ' + m + ' 分') : (h + ' 小时');
  }

  function pct(n) { return Math.round((n || 0) * 100); }

  /* 连续天数区间，用于柱状图 */
  function lastNDays(n, endDate) {
    var end = endDate || Store.dateStr();
    var out = [];
    for (var i = n - 1; i >= 0; i--) out.push(Store.addDays(end, -i));
    return out;
  }

  /* ---------- Toast ---------- */
  function toast(msg, type, ms) {
    var wrap = document.getElementById('toastWrap');
    if (!wrap) return;
    /* 最多同时保留 5 条，避免高频点击撑满屏幕 */
    while (wrap.children.length >= 5) {
      wrap.removeChild(wrap.firstChild);
    }
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.setAttribute('role', type === 'err' ? 'alert' : 'status');
    el.textContent = msg;
    wrap.appendChild(el);
    var life = typeof ms === 'number' ? ms : (type === 'err' ? 4200 : 2100);
    setTimeout(function () {
      el.style.transition = 'opacity .28s, transform .28s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(10px)';
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 300);
    }, life);
  }

  /* ---------- 模态框 ---------- */
  var _modalCleanup = null;
  var _modalExtHandlers = [];

  var _lastFocus = null;

  /* 摘掉「上一轮弹窗」留下的监听器。
     关键：有些弹窗是原地重绘的（刷题每答一题就重开一次），它们并不先 closeModal，
     于是 root 上的 onRootClick / document 上的 onKey 会一轮轮叠上去。旧监听器先触发，
     它自己的 onSubmit 往往是空的 —— 结果就是「点保存弹窗关了，但什么都没存」。
     所以开新弹窗前必须先解绑，保证同一时刻只有一套监听器。 */
  function detachModalListeners(root) {
    if (!root) return;
    _modalExtHandlers.forEach(function (fn) { root.removeEventListener('click', fn); });
    _modalExtHandlers = [];
    if (_modalCleanup) { _modalCleanup(); _modalCleanup = null; }
  }

  function closeModal() {
    var root = document.getElementById('modalRoot');
    if (!root) return;
    /* 关闭后把焦点还给打开弹窗的那个按钮，键盘用户不会「丢失焦点」 */
    if (_lastFocus && _lastFocus.focus) {
      try { _lastFocus.focus(); } catch (e) {}
    }
    _lastFocus = null;
    detachModalListeners(root);
    root.classList.remove('open');
    root.innerHTML = '';
  }

  /* 为当前弹窗追加点击处理；弹窗关闭时自动解绑 */
  function onModalClick(fn) {
    var root = document.getElementById('modalRoot');
    if (!root) return;
    root.addEventListener('click', fn);
    _modalExtHandlers.push(fn);
  }

  /* 只解绑外部追加的监听器（弹窗内部重绘时用，避免重复绑定） */
  function clearModalHandlers() {
    var root = document.getElementById('modalRoot');
    if (!root) return;
    _modalExtHandlers.forEach(function (fn) { root.removeEventListener('click', fn); });
    _modalExtHandlers = [];
  }

  /**
   * opts = {
   *   title, sub, submitText, cancelText,
   *   wide: bool,
   *   fields: [{ name, label, type, value, options, placeholder, hint, full, min, max, step, required }],
   *   onSubmit: function(values) -> false 则不关闭
   * }
   */
  function modal(opts) {
    opts = opts || {};
    var root = document.getElementById('modalRoot');
    if (!root) return;
    var wasOpen = root.classList.contains('open');
    /* 原地重绘的弹窗（刷题等）不会先关闭自己 —— 先解绑，否则监听器越叠越多 */
    detachModalListeners(root);
    var fields = opts.fields || [];
    var h = '';

    var titleId = 'modalTitle';
    h += '<div class="modal-mask" data-modal-cancel aria-hidden="true"></div>';
    h += '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="' + titleId + '" tabindex="-1"'
       + (opts.wide ? ' style="max-width:720px"' : '') + '>';
    h += '<h3 id="' + titleId + '">' + esc(opts.title || '') + '</h3>';
    if (opts.sub) h += '<div class="modal-sub">' + esc(opts.sub) + '</div>';

    if (fields.length) {
      h += '<div class="modal-grid">';
      fields.forEach(function (f) {
        var v = f.value === null || f.value === undefined ? '' : f.value;
        h += '<div class="field' + (f.full ? ' full' : '') + '">';
        h += '<label for="fld_' + esc(f.name) + '">' + esc(f.label || '') + '</label>';

        if (f.type === 'textarea') {
          h += '<textarea class="textarea" id="fld_' + esc(f.name) + '" data-field="' + esc(f.name) + '"'
             + ' placeholder="' + esc(f.placeholder || '') + '"'
             + (f.rows ? ' rows="' + f.rows + '"' : '') + '>' + esc(v) + '</textarea>';
        } else if (f.type === 'select') {
          h += '<select class="select" id="fld_' + esc(f.name) + '" data-field="' + esc(f.name) + '">';
          var optionHtml = function (o) {
            var ov = typeof o === 'string' ? o : o.value;
            var ol = typeof o === 'string' ? o : o.label;
            return '<option value="' + esc(ov) + '"' + (String(ov) === String(v) ? ' selected' : '') + '>'
               + esc(ol) + '</option>';
          };
          /* 选项可带 group 字段 -> 渲染成 <optgroup>（番茄钟要分「考研 / 课业」两组） */
          var order = [], buckets = {};
          (f.options || []).forEach(function (o) {
            var g = (o && typeof o === 'object' && o.group) ? String(o.group) : '';
            if (!buckets[g]) { buckets[g] = []; order.push(g); }
            buckets[g].push(o);
          });
          order.forEach(function (g) {
            if (!g) { h += buckets[g].map(optionHtml).join(''); return; }
            h += '<optgroup label="' + esc(g) + '">' + buckets[g].map(optionHtml).join('') + '</optgroup>';
          });
          h += '</select>';
        } else {
          h += '<input class="input" id="fld_' + esc(f.name) + '" data-field="' + esc(f.name) + '"'
             + ' type="' + esc(f.type || 'text') + '" value="' + esc(v) + '"'
             + (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '')
             + (f.min !== undefined ? ' min="' + esc(f.min) + '"' : '')
             + (f.max !== undefined ? ' max="' + esc(f.max) + '"' : '')
             + (f.step !== undefined ? ' step="' + esc(f.step) + '"' : '')
             + (f.maxlength !== undefined ? ' maxlength="' + esc(f.maxlength) + '"' : '')
             + ' />';
        }
        if (f.hint) h += '<div class="tiny faint">' + esc(f.hint) + '</div>';
        h += '</div>';
      });
      h += '</div>';
    } else if (opts.body) {
      h += '<div>' + opts.body + '</div>';
    }

    if (opts.footer !== false) {
      h += '<div class="modal-foot">';
      if (opts.cancelText !== null) {
        h += '<button type="button" class="btn ghost" data-modal-cancel>' + esc(opts.cancelText || '取消') + '</button>';
      }
      h += '<button type="button" class="btn primary" data-modal-submit>' + esc(opts.submitText || '保存') + '</button>';
      h += '</div>';
    }
    h += '</div>';

    root.innerHTML = h;
    root.classList.add('open');

    function findFieldNode(name) {
      var list = root.querySelectorAll('[data-field]');
      for (var k = 0; k < list.length; k++) {
        if (list[k].getAttribute('data-field') === name) return list[k];
      }
      return null;
    }

    function collect() {
      var vals = {};
      fields.forEach(function (f) {
        var node = findFieldNode(f.name);
        if (!node) return;
        var val = node.value;
        if (f.type === 'number') {
          if (String(val).trim() === '') {
            val = f.allowEmpty ? '' : (f.min !== undefined ? Number(f.min) : 0);
          } else {
            var num = parseFloat(val);
            val = isFinite(num) ? num : NaN;
          }
        }
        vals[f.name] = typeof val === 'string' ? val.trim() : val;
      });
      return vals;
    }

    function submit() {
      var vals = collect();
      for (var i = 0; i < fields.length; i++) {
        var f = fields[i];
        var v = vals[f.name];
        var node = findFieldNode(f.name);
        if (f.required && (v === '' || v === undefined || (typeof v === 'number' && !isFinite(v)))) {
          toast('「' + (f.label || f.name) + '」不能为空', 'err');
          if (node) node.focus();
          return;
        }
        if (f.type === 'number' && v !== '') {
          if (typeof v !== 'number' || !isFinite(v)) {
            toast('「' + (f.label || f.name) + '」请输入有效数字', 'err');
            if (node) node.focus();
            return;
          }
          if (f.min !== undefined && v < Number(f.min)) {
            toast('「' + (f.label || f.name) + '」不能小于 ' + f.min, 'err');
            if (node) node.focus();
            return;
          }
          if (f.max !== undefined && v > Number(f.max)) {
            toast('「' + (f.label || f.name) + '」不能大于 ' + f.max, 'err');
            if (node) node.focus();
            return;
          }
        }
      }
      if (typeof opts.onSubmit === 'function') {
        if (opts.onSubmit(vals) === false) return;
      }
      closeModal();
    }

    function onRootClick(e) {
      if (e.target.closest('[data-modal-cancel]')) { closeModal(); return; }
      if (e.target.closest('[data-modal-submit]')) { submit(); return; }
    }

    function onKey(e) {
      if (e.key === 'Escape') { closeModal(); return; }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { submit(); return; }
      /* 焦点陷阱：Tab 不该跑到背后的页面上去 */
      if (e.key === 'Tab') {
        var nodes = root.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (!nodes.length) return;
        var first = nodes[0], last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }

    /* 仅在首次打开弹窗时记录焦点，原地重绘时不要覆盖原页面触发按钮 */
    if (!wasOpen) {
      try { _lastFocus = document.activeElement; } catch (e) {}
    }

    root.addEventListener('click', onRootClick);
    document.addEventListener('keydown', onKey);
    _modalCleanup = function () {
      root.removeEventListener('click', onRootClick);
      document.removeEventListener('keydown', onKey);
    };

    var firstFocus = root.querySelector('input, select, textarea') || root.querySelector('.modal');
    if (firstFocus) setTimeout(function () { try { firstFocus.focus(); } catch (e) {} }, 60);
  }

  function confirmDialog(msg, onYes, opts) {
    opts = opts || {};
    modal({
      title: opts.title || '确认操作',
      sub: msg,
      fields: [],
      submitText: opts.submitText || '确认',
      cancelText: '取消',
      onSubmit: function () { onYes(); }
    });
  }

  /* ---------- SVG 组件 ---------- */
  /* 环形进度 */
  function ring(percent, o) {
    o = o || {};
    var size = o.size || 120;
    var sw = o.stroke || 9;
    var r = (size - sw) / 2;
    var c = 2 * Math.PI * r;
    var p = Math.max(0, Math.min(1, percent || 0));
    var off = c * (1 - p);
    var color = safeColor(o.color, 'var(--accent)');
    var cap = o.label !== undefined ? o.label : Math.round(p * 100) + '%';
    var sub = o.caption || '';

    return ''
      + '<div class="ring" style="width:' + size + 'px;height:' + size + 'px">'
      +   '<svg width="' + size + '" height="' + size + '">'
      +     '<circle class="ring-bg" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '"'
      +       ' fill="none" stroke-width="' + sw + '"></circle>'
      +     '<circle class="ring-fg" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '"'
      +       ' fill="none" stroke="' + color + '" stroke-width="' + sw + '"'
      +       ' stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + off.toFixed(2) + '"></circle>'
      +   '</svg>'
      +   '<div class="ring-label">'
      +     '<div class="ring-val" style="font-size:' + (size / 4.6).toFixed(0) + 'px">' + esc(cap) + '</div>'
      +     (sub ? '<div class="ring-cap">' + esc(sub) + '</div>' : '')
      +   '</div>'
      + '</div>';
  }

  /* 环形倒计时（更大，带副标题） */
  function bigRing(percent, timeText, caption, color) {
    var size = 168, sw = 11;
    var r = (size - sw) / 2;
    var c = 2 * Math.PI * r;
    var p = Math.max(0, Math.min(1, percent || 0));
    return ''
      + '<div class="pomo-ring" style="width:' + size + 'px;height:' + size + 'px">'
      +   '<svg width="' + size + '" height="' + size + '" style="transform:rotate(-90deg)">'
      +     '<circle class="ring-bg" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '"'
      +       ' fill="none" stroke-width="' + sw + '"></circle>'
      +     '<circle class="ring-fg" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '"'
      +       ' fill="none" stroke="' + safeColor(color, 'var(--accent)') + '" stroke-width="' + sw + '"'
      +       ' stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + (c * (1 - p)).toFixed(2) + '"></circle>'
      +   '</svg>'
      +   '<div class="pomo-inner">'
      +     '<div class="pomo-time">' + esc(timeText) + '</div>'
      +     '<div class="pomo-mode">' + esc(caption || '') + '</div>'
      +   '</div>'
      + '</div>';
  }

  /* 水平进度条 */
  function bar(percent, colorClass, thick) {
    var p = Math.max(0, Math.min(1, percent || 0));
    var c = colorClass ? safeColor(colorClass, '') : '';
    return '<div class="bar' + (thick ? ' ' + esc(thick) : '') + '">'
      + '<i style="width:' + (p * 100).toFixed(1) + '%;'
      + (c ? 'background:' + c : '') + '"></i></div>';
  }

  /* 柱状图 */
  function bars(items, o) {
    o = o || {};
    var max = 1;
    /* 标了 dim 的柱子（样本不足）不参与定标 —— 否则它会把别的柱子压扁 */
    items.forEach(function (it) { if (!it.dim && it.value > max) max = it.value; });
    var h = '<div class="bars' + (o.cls ? ' ' + esc(o.cls) : '') + '">';
    items.forEach(function (it) {
      var hp = Math.max(2, ((it.value || 0) / max) * 100);
      var hit = o.goal && it.value >= o.goal;
      var col = it.color ? safeColor(it.color, '') : '';
      h += '<div class="bcol" title="' + esc(it.title || it.label) + ': '
         + (it.value === null || it.value === undefined ? '样本不足' : esc(it.value)) + '">';
      h += '<div class="bval">' + (it.value ? esc(o.unit ? Math.round(it.value) : it.value)
                                             : (it.dim ? '—' : '')) + '</div>';
      h += '<div class="bfill' + (hit ? ' goal-hit' : '') + (it.dim ? ' dim' : '')
         + '" style="height:' + hp + '%' + (col ? ';background:' + col : '') + '"></div>';
      h += '<div class="blabel">' + esc(it.label) + '</div>';
      if (it.sub) h += '<div class="bsub">' + esc(it.sub) + '</div>';
      h += '</div>';
    });
    return h + '</div>';
  }

  /* 热力图（按周排列） */
  function heatmap(dayMap, weeks, o) {
    o = o || {};
    var days = lastNDays(weeks * 7);
    var h = '<div class="heat">';
    var i = 0;
    for (var w = 0; w < weeks; w++) {
      h += '<div class="heat-row">';
      for (var d = 0; d < 7; d++) {
        var day = days[i++];
        var v = dayMap[day] || 0;
        var lv = 0;
        if (v > 0) lv = 1;
        if (o.level2 && v >= o.level2) lv = 2;
        if (o.level3 && v >= o.level3) lv = 3;
        if (o.level4 && v >= o.level4) lv = 4;
        var lab = cnDate(day) + ' · ' + (o.format ? o.format(v) : v);
        h += '<div class="heat-cell' + (lv ? ' l' + lv : '') + '" title="' + esc(lab) + '"></div>';
      }
      h += '</div>';
    }
    h += '</div>';
    h += '<div class="heat-legend mt8"><span>少</span>'
       + '<span class="heat-cell"></span><span class="heat-cell l1"></span><span class="heat-cell l2"></span>'
       + '<span class="heat-cell l3"></span><span class="heat-cell l4"></span><span>多</span></div>';
    return h;
  }

  function emptyBox(icon, text) {
    return '<div class="empty"><span class="ico">' + esc(icon || '∅') + '</span>' + esc(text || '暂无内容') + '</div>';
  }

  function subjectTag(sub) {
    if (!sub) return '<span class="tag gray">未分类</span>';
    var c = safeColor(sub.color, '#5b8dff');
    var bg = /^#[0-9a-fA-F]{6}$/.test(c) ? (c + '22') : 'var(--accent-soft)';
    return '<span class="tag" style="background:' + bg + ';color:' + c + '">'
      + esc(sub.icon || '') + ' ' + esc(sub.name) + '</span>';
  }

  /* 折线图（纯 SVG，无依赖） */
  function lineChart(items, o) {
    o = o || {};
    if (!items || !items.length) return emptyBox('📈', o.emptyText || '还没有数据');

    var W = 580, H = o.height || 168;
    var pl = 40, pr = 16, pt = 18, pb = 28;
    var iw = W - pl - pr, ih = H - pt - pb;
    var n = items.length;

    var maxV = o.max || 0;
    items.forEach(function (it) { if (it.value > maxV) maxV = it.value; });
    if (o.goal && Number(o.goal) > maxV) maxV = Number(o.goal);
    if (maxV <= 0) maxV = 1;
    /* Y 轴起点：取值范围窄的数据（比如睡眠 7~8 小时）从 0 起会挤成一条直线 */
    var minV = typeof o.base === 'number' ? o.base : 0;
    if (o.goal && typeof o.base === 'number' && Number(o.goal) < minV) minV = Number(o.goal);
    if (maxV <= minV) maxV = minV + 1;
    /* 顶部留白：轴没抬时按最大值的 12%；**轴抬起来之后**必须按「跨度」留 ——
       否则体重 67~69kg 会配一条 67→77 的轴，折线被压成一条平线，图就白画了 */
    maxV = typeof o.base === 'number'
      ? maxV + (maxV - minV) * 0.15
      : maxV * 1.12;
    /* 跨度小（体重 2kg 上下的波动）时刻度带一位小数，否则相邻刻度会撞成同一个整数 */
    var yFmt = (maxV - minV) < 4
      ? function (v) { return (Math.round(v * 10) / 10).toFixed(1); }
      : function (v) { return String(Math.round(v)); };

    function X(i) { return n === 1 ? pl + iw / 2 : pl + iw * i / (n - 1); }
    function Y(v) { return pt + ih - ih * (v - minV) / (maxV - minV); }

    var color = safeColor(o.color, 'var(--accent)');
    var pts = items.map(function (it, i) { return X(i).toFixed(1) + ',' + Y(it.value).toFixed(1); });

    var h = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block">';

    /* 网格 + Y 轴刻度 */
    for (var g = 0; g <= 4; g++) {
      var gy = pt + ih * g / 4;
      h += '<line x1="' + pl + '" y1="' + gy.toFixed(1) + '" x2="' + (pl + iw) + '" y2="' + gy.toFixed(1)
         + '" stroke="var(--border-soft)" stroke-width="1"></line>';
      h += '<text x="' + (pl - 8) + '" y="' + (gy + 3.5).toFixed(1) + '" text-anchor="end" font-size="10"'
         + ' fill="var(--text-faint)">' + yFmt(maxV - (maxV - minV) * g / 4) + '</text>';
    }

    /* 目标线 */
    if (o.goal) {
      var gy2 = Y(o.goal);
      h += '<line x1="' + pl + '" y1="' + gy2.toFixed(1) + '" x2="' + (pl + iw) + '" y2="' + gy2.toFixed(1)
         + '" stroke="var(--green)" stroke-width="1.5" stroke-dasharray="5 4"></line>';
      h += '<text x="' + (pl + iw) + '" y="' + Math.max(12, gy2 - 5).toFixed(1) + '" text-anchor="end" font-size="10"'
         + ' fill="var(--green)">目标 ' + esc(o.goal) + '</text>';
    }

    /* 面积 + 折线 */
    if (n > 1) {
      h += '<polygon points="' + pl + ',' + (pt + ih) + ' ' + pts.join(' ') + ' ' + (pl + iw) + ',' + (pt + ih)
         + '" fill="' + color + '" opacity="0.10"></polygon>';
      h += '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + color
         + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"></polyline>';
    }

    /* 数据点 + 数值（点过多时抽样显示文字避免重叠） */
    var valStep = n > 14 ? Math.ceil(n / 10) : 1;
    var lblStep = n > 8 ? Math.ceil(n / 7) : 1;
    items.forEach(function (it, i) {
      var cx = X(i), cy = Y(it.value);
      h += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="3.4" fill="var(--card)" stroke="'
         + color + '" stroke-width="2"><title>' + esc((it.label || '') + ': ' + it.value) + '</title></circle>';
      if (i % valStep === 0 || i === n - 1) {
        h += '<text x="' + cx.toFixed(1) + '" y="' + (cy - 9).toFixed(1) + '" text-anchor="middle" font-size="10.5"'
           + ' fill="var(--text)">' + esc(it.value) + '</text>';
      }
      if (it.label && (i % lblStep === 0 || i === n - 1)) {
        h += '<text x="' + cx.toFixed(1) + '" y="' + (pt + ih + 16) + '" text-anchor="middle" font-size="10"'
           + ' fill="var(--text-faint)">' + esc(it.label) + '</text>';
      }
    });

    h += '</svg>';
    return h;
  }

  /* 浮动条（range chart）：每行一天的「入睡 → 起床」是一根横条。
     为什么不用柱状图：时长只说睡够了没有，说不了**作息稳不稳**。
     横轴是「距 19:00 的分钟数」，所以 23:30 → 07:10 是一根连续的条，跨午夜不绕回原点。
     缺记的日子画「没记」而不是 0 长度的条 —— 缺记 ≠ 睡了 0 小时。 */
  function rangeChart(items, o) {
    o = o || {};
    if (!items || !items.length) return emptyBox('🛏', o.emptyText || '还没有数据');

    var W = o.width || 500;
    var pl = 58, pr = 14, pb = 22;
    var pt = o.avgFrom != null ? 26 : 12;          /* 有平均线就给它留一行标题 */
    var rowH = o.rowH || 17, rowGap = o.rowGap || 8;
    var step = rowH + rowGap;
    var iw = W - pl - pr;
    var H = pt + items.length * step - rowGap + pb;
    var total = o.total || 1080;                   /* 19:00 → 次日 13:00 */
    var TICKS = o.ticks || [[60, '20:00'], [300, '00:00'], [540, '04:00'], [780, '08:00'], [1020, '12:00']];

    function X(m) { return pl + iw * Math.max(0, Math.min(1, m / total)); }
    function tone(hours) {
      return hours >= 7 ? 'var(--green)' : hours >= 6 ? 'var(--accent)' : 'var(--amber)';
    }

    var h = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block">';

    /* 竖向刻度线 + 底部标签 */
    TICKS.forEach(function (t) {
      var x = X(t[0]).toFixed(1);
      h += '<line x1="' + x + '" y1="' + (pt - 6) + '" x2="' + x + '" y2="' + (pt + items.length * step - rowGap)
         + '" stroke="var(--border-soft)" stroke-width="1"></line>';
      h += '<text x="' + x + '" y="' + (H - 6) + '" text-anchor="middle" font-size="11"'
         + ' fill="var(--text-faint)">' + esc(t[1]) + '</text>';
    });

    /* 平均入睡时刻：唯一一条参考线（起床是被闹钟定的，入睡才是自己能决定的那个） */
    if (o.avgFrom != null) {
      var ax = X(o.avgFrom).toFixed(1);
      h += '<line x1="' + ax + '" y1="' + (pt - 8) + '" x2="' + ax + '" y2="' + (pt + items.length * step - rowGap)
         + '" stroke="var(--teal)" stroke-width="1.4" stroke-dasharray="5 4" opacity="0.85"></line>';
      h += '<text x="' + ax + '" y="' + (pt - 12) + '" text-anchor="middle" font-size="11"'
         + ' fill="var(--teal)">平均 ' + esc(o.avgLabel || '') + ' 入睡</text>';
    }

    items.forEach(function (it, i) {
      var y = pt + i * step;
      h += '<text x="' + (pl - 8) + '" y="' + (y + rowH - 3).toFixed(1) + '" text-anchor="end" font-size="11"'
         + ' fill="var(--text-faint)">' + esc(it.label || '') + '</text>';

      if (!it.ok) {
        h += '<text x="' + (pl + 6) + '" y="' + (y + rowH - 3).toFixed(1) + '" font-size="10.5"'
           + ' fill="var(--text-faint)" opacity="0.7">没记</text>';
        return;
      }

      var x1 = X(it.from), x2 = X(it.to);
      var w = Math.max(6, x2 - x1);
      h += '<rect x="' + x1.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1)
         + '" height="' + rowH + '" rx="' + (rowH / 2) + '" fill="' + tone(it.hours) + '" opacity="0.88"></rect>';
      if (w >= 40) {
        h += '<text x="' + (x1 + w - 7).toFixed(1) + '" y="' + (y + rowH - 4.5).toFixed(1) + '" text-anchor="end"'
           + ' font-size="10.5" fill="#fff" opacity="0.95">' + esc(it.hours + 'h') + '</text>';
      }
    });

    h += '</svg>';
    return h;
  }

  /* 复制到剪贴板。
     实测（Chrome）：`file://` 也算安全上下文，`navigator.clipboard` **是存在的**
     —— 但它的 writeText 需要页面聚焦 + 用户手势，在部分场景会 reject。
     所以 file:// 下直接走 execCommand 回落，别赌它会不会被拒。 */
  function copy(text) {
    var t = String(text == null ? '' : text);
    try {
      if (navigator.clipboard && location.protocol !== 'file:') {
        navigator.clipboard.writeText(t).catch(function () { legacyCopy(t); });
        return true;
      }
    } catch (e) {}
    return legacyCopy(t);
  }

  function legacyCopy(t) {
    try {
      var ta = document.createElement('textarea');
      ta.value = t;
      ta.setAttribute('readonly', 'readonly');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, t.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function download(filename, text, mime) {
    var ct = mime;
    if (!ct) {
      var low = String(filename || '').toLowerCase();
      if (/\.md$/.test(low)) ct = 'text/markdown;charset=utf-8';
      else if (/\.csv$/.test(low)) ct = 'text/csv;charset=utf-8';
      else if (/\.txt$/.test(low)) ct = 'text/plain;charset=utf-8';
      else ct = 'application/json;charset=utf-8';
    }
    var blob = new Blob([text], { type: ct });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  global.UI = {
    esc: esc,
    safeColor: safeColor,
    safeUrl: safeUrl,
    weekday: weekday,
    md: md,
    cnDate: cnDate,
    fullDate: fullDate,
    relLabel: relLabel,
    nowTime: nowTime,
    hhmm: hhmm,
    fmtMinutes: fmtMinutes,
    pct: pct,
    lastNDays: lastNDays,
    toast: toast,
    modal: modal,
    closeModal: closeModal,
    onModalClick: onModalClick,
    clearModalHandlers: clearModalHandlers,
    confirm: confirmDialog,
    ring: ring,
    bigRing: bigRing,
    bar: bar,
    bars: bars,
    lineChart: lineChart,
    rangeChart: rangeChart,
    heatmap: heatmap,
    empty: emptyBox,
    subjectTag: subjectTag,
    copy: copy,
    download: download
  };
})(window);
