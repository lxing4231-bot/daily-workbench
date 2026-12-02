/* ============================================================
   app.js — 应用外壳：路由、导航、主题、数据导入导出
   ============================================================ */
(function (global) {
  'use strict';

  var VIEWS = [
    { id: 'dash',      name: '今日',   icon: '☀',  mod: 'Dash'      },
    { id: 'life',      name: '生活',   icon: '🌱', mod: 'Life'      },
    { id: 'exam',      name: '备考',   icon: '🎯', mod: 'Exam'      },
    { id: 'work',      name: '课业',   icon: '🧩', mod: 'Work'      },
    { id: 'study',     name: '知识库', icon: '📚', mod: 'Study'     },
    { id: 'journal',   name: '记录',   icon: '📖', mod: 'Journal'   },
    { id: 'calendar',  name: '日历',   icon: '📅', mod: 'Calendar'  },
    { id: 'analytics', name: '分析',   icon: '📈', mod: 'Analytics' }
  ];

  var current = 'dash';
  var mountedMod = null;
  var _ignoreNextHash = false;

  /* 视图级键盘处理器统一收口。
     以前各页直接 document.onkeydown = ... 互相覆盖（共 6 处），
     全靠挂载顺序「恰好」能用；现在由各视图在 mount 时注册，
     每次 render 自动清空，弹窗打开时不派发（空格不会隔着弹窗操控番茄钟）。 */
  var viewKeyHandler = null;
  function setKeyHandler(fn) { viewKeyHandler = typeof fn === 'function' ? fn : null; }

  function viewEl() { return document.getElementById('view'); }

  /* ---------- 顶部告警条：需要人看见的问题就挂在这儿 ---------- */
  function showAlert(html) {
    var bar = document.getElementById('alertBar');
    if (!bar) return;
    if (!html) { bar.hidden = true; bar.innerHTML = ''; return; }
    bar.innerHTML = html;
    bar.hidden = false;
  }

  /* ---------- 导航 ---------- */
  function badgeFor(id) {
    var d = Store.data;
    var today = Store.dateStr();
    if (id === 'exam') {
      /* 课业任务归课业页的角标，别在这里重复计数 */
      return Store.tasksOn(today).filter(function (t) {
        return !t.done && t.type !== 'life' && t.type !== 'work';
      }).length;
    }
    if (id === 'work') {
      return Store.workTasksOn(today).filter(function (t) { return !t.done; }).length;
    }
    if (id === 'life') {
      return Store.moodOn(today) ? 0 : 1;      // 今天还没记心情
    }
    if (id === 'journal') {
      return d.diary.some(function (x) { return x.date === today; }) ? 0 : 1;
    }
    return 0;
  }

  var MOBILE_PRIMARY = ['dash', 'life', 'exam', 'journal'];

  function renderNav() {
    var nav = document.getElementById('nav');
    if (nav) {
      var h = '';
      VIEWS.forEach(function (v) {
        var b = badgeFor(v.id);
        var active = v.id === current;
        h += '<button type="button" class="nav-item' + (active ? ' active' : '') + '" data-nav="' + v.id + '"'
          + (active ? ' aria-current="page"' : '') + '>'
          +   '<span class="nav-ico" aria-hidden="true">' + v.icon + '</span>'
          +   '<span>' + UI.esc(v.name) + '</span>'
          +   (b > 0 ? '<span class="nav-badge" aria-label="待处理 ' + b + ' 项">' + b + '</span>' : '')
          + '</button>';
      });
      nav.innerHTML = h;
    }

    /* 移动端底部导航栏（4 个高频主入口 + 「更多」抽屉，单手触达） */
    var mnav = document.getElementById('mobileNav');
    if (mnav) {
      var mh = '';
      MOBILE_PRIMARY.forEach(function (id) {
        var v = null;
        for (var i = 0; i < VIEWS.length; i++) if (VIEWS[i].id === id) { v = VIEWS[i]; break; }
        if (!v) return;
        var b = badgeFor(v.id);
        var active = v.id === current;
        mh += '<button type="button" class="mnav-item' + (active ? ' active' : '') + '" data-nav="' + v.id + '"'
          + (active ? ' aria-current="page"' : '') + '>'
          +   '<span class="mnav-ico" aria-hidden="true">' + v.icon
          +     (b > 0 ? '<span class="mnav-dot">' + (b > 9 ? '9+' : b) + '</span>' : '')
          +   '</span>'
          +   '<span class="mnav-lbl">' + UI.esc(v.name) + '</span>'
          + '</button>';
      });
      var inMore = MOBILE_PRIMARY.indexOf(current) < 0;
      var moreBadge = badgeFor('work');
      mh += '<button type="button" class="mnav-item' + (inMore ? ' active' : '') + '" data-mnav-more aria-label="更多页面与设置">'
        +   '<span class="mnav-ico" aria-hidden="true">☰'
        +     (moreBadge > 0 ? '<span class="mnav-dot">' + (moreBadge > 9 ? '9+' : moreBadge) + '</span>' : '')
        +   '</span>'
        +   '<span class="mnav-lbl">更多</span>'
        + '</button>';
      mnav.innerHTML = mh;
    }
  }

  /* ---------- 渲染 ---------- */
  function render() {
    var v = null;
    for (var i = 0; i < VIEWS.length; i++) if (VIEWS[i].id === current) v = VIEWS[i];
    if (!v) v = VIEWS[0];

    var mod = global[v.mod];
    /* 切换到其他视图前通知旧模块做清理（如关闭照片大图层、释放 objectURL） */
    if (mountedMod && mountedMod !== mod && typeof mountedMod.unmount === 'function') {
      try { mountedMod.unmount(); } catch (e) { console.error('[app] 旧模块卸载失败', e); }
    }
    mountedMod = mod || null;

    /* 旧视图的键盘处理器先撤掉，再由新视图 mount 时注册自己的 */
    viewKeyHandler = null;

    var out = { html: '', topbar: '', sub: '' };

    if (mod && typeof mod.render === 'function') {
      try {
        out = mod.render() || out;
        if (typeof out === 'string') out = { html: out };
      } catch (e) {
        console.error('[app] 模块 ' + v.mod + ' 渲染失败', e);
        out = {
          html: '<div class="card"><h3>渲染出错</h3><p class="muted mt8">'
              + UI.esc(e && e.message ? e.message : String(e))
              + '</p></div>',
          topbar: '', sub: ''
        };
      }
    }

    document.getElementById('viewTitle').textContent = v.name;
    document.getElementById('viewSub').textContent = out.sub || '';
    document.getElementById('topbarRight').innerHTML = out.topbar || '';

    var el = viewEl();
    el.innerHTML = out.html;

    if (mod && typeof mod.mount === 'function') {
      try { mod.mount(el); } catch (e) { console.error('[app] 模块 ' + v.mod + ' 挂载失败', e); }
    }

    renderNav();
    document.getElementById('brandSub').textContent = brandText();
  }

  function brandText() {
    var d = Store.data;
    var n = Store.daysUntil(d.settings.examDate);
    return (n >= 0 ? '距初试 ' + n + ' 天' : '初试已过 ' + Math.abs(n) + ' 天');
  }

  function refresh() { render(); }

  /* 局部刷新：只重画当前视图（用于打卡、勾选等高频操作） */
  function repaint() { refresh(); }

  /* ---------- 路由 ---------- */
  function go(id) {
    var ok = VIEWS.some(function (v) { return v.id === id; });
    id = ok ? id : 'dash';
    current = id;
    if (location.hash !== '#/' + id) {
      _ignoreNextHash = true;
      location.hash = '#/' + id;
    }
    /* 切换视图前停止正在进行的语音听写，释放麦克风 */
    if (global.Voice && typeof global.Voice.stop === 'function') global.Voice.stop();
    render();
    closeDrawer();
    try { global.scrollTo({ top: 0, behavior: 'auto' }); } catch (e) { try { global.scrollTo(0, 0); } catch (e2) {} }
  }

  function readHash() {
    var m = /^#\/([a-z]+)/i.exec(location.hash || '');
    var id = m ? m[1].toLowerCase() : 'dash';
    var ok = VIEWS.some(function (v) { return v.id === id; });
    current = ok ? id : 'dash';
  }

  /* ---------- 抽屉（移动端） ---------- */
  function openDrawer() {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('drawerMask').classList.add('on');
    var mb = document.getElementById('menuBtn');
    if (mb) mb.setAttribute('aria-expanded', 'true');
  }
  function closeDrawer() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('drawerMask').classList.remove('on');
    var mb = document.getElementById('menuBtn');
    if (mb) mb.setAttribute('aria-expanded', 'false');
  }

  /* ---------- 数据导入导出 ---------- */
  function doExport() {
    var stamp = Store.dateStr().replace(/-/g, '');
    UI.download('作战台备份_' + stamp + '.json', Store.exportJSON());
    Store.markBackup();
    UI.toast('已导出备份文件', 'ok');
  }

  function doImport(file) {
    var reader = new FileReader();
    reader.onerror = function () {
      UI.toast('读取备份文件失败，请重试', 'err');
    };
    reader.onload = function () {
      var text = String(reader.result || '');
      /* 先预解析确认是合法备份，再二次确认覆盖（导入前自动存快照留底） */
      try {
        var parsed = JSON.parse(text);
        var incoming = parsed && parsed.data ? parsed.data : parsed;
        if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
          throw new Error('文件结构不正确');
        }
      } catch (e) {
        UI.toast('导入失败：文件不是有效的 JSON 备份', 'err');
        return;
      }
      UI.confirm(
        '确定用「' + (file.name || '所选文件') + '」覆盖当前本机数据？导入前会自动把现有数据存一份快照，出问题可在「🗄 数据 → 从快照恢复」找回。',
        function () {
          try {
            Store.importJSON(text);
            UI.toast('数据导入成功', 'ok');
            render();
          } catch (e) {
            UI.toast('导入失败：' + (e && e.message ? e.message : '文件格式不正确'), 'err');
            console.error(e);
          }
        },
        { title: '导入数据备份', submitText: '确认导入' }
      );
    };
    reader.readAsText(file, 'utf-8');
  }

  /* ---------- 老内核能力检测 ---------- */
  /* flex 的 gap 在 Chromium 84 以下不生效（grid 的 gap 早就支持），
     不支持时给 <html> 加 no-flex-gap，由 CSS 降级成 margin 布局 */
  function detectFlexGap() {
    try {
      var box = document.createElement('div');
      box.style.cssText = 'display:flex;gap:10px;position:absolute;visibility:hidden;top:-9999px;left:-9999px';
      box.appendChild(document.createElement('i'));
      box.appendChild(document.createElement('i'));
      document.body.appendChild(box);
      var kids = box.children;
      var ok = (kids[1].getBoundingClientRect().left - kids[0].getBoundingClientRect().right) >= 9;
      document.body.removeChild(box);
      return ok;
    } catch (e) {
      return true;   // 检测失败就不降级，避免误伤
    }
  }

  function applyCompatClasses() {
    try {
      if (!detectFlexGap()) document.documentElement.classList.add('no-flex-gap');
    } catch (e) {}
  }

  /* ---------- 初始化 ---------- */
  function init() {
    Store.load();
    Store.setTheme(Store.getTheme());
    if (Store.setFontScale) Store.setFontScale(Store.getFontScale());
    applyCompatClasses();

    readHash();

    /* 导航点击（桌面侧边栏 + 移动端底部栏） */
    document.getElementById('nav').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-nav]');
      if (btn) go(btn.getAttribute('data-nav'));
    });
    var mnavEl = document.getElementById('mobileNav');
    if (mnavEl) {
      mnavEl.addEventListener('click', function (e) {
        if (e.target.closest('[data-mnav-more]')) { openDrawer(); return; }
        var btn = e.target.closest('[data-nav]');
        if (btn) go(btn.getAttribute('data-nav'));
      });
    }
    var mSearchBtn = document.getElementById('mobileSearchBtn');
    if (mSearchBtn) {
      mSearchBtn.addEventListener('click', function () {
        if (global.Search) global.Search.open();
      });
    }

    /* 抽屉 */
    document.getElementById('menuBtn').addEventListener('click', openDrawer);
    document.getElementById('drawerMask').addEventListener('click', closeDrawer);

    /* 主题工坊（6 套配色 + 3 档字号） */
    document.getElementById('themeBtn').addEventListener('click', function () {
      if (global.Settings && global.Settings.themes) {
        global.Settings.themes();
      } else {
        var next = Store.getTheme() === 'dark' ? 'light' : 'dark';
        Store.setTheme(next);
        UI.toast(next === 'dark' ? '已切换到暗色' : '已切换到亮色');
        render();
      }
    });

    /* 一键返回经典 v28 版本 */
    var v28Btn = document.getElementById('v28Btn');
    if (v28Btn) {
      v28Btn.addEventListener('click', function () {
        if (global.Settings && global.Settings.goV28) global.Settings.goV28();
        else global.location.href = './v28/index.html';
      });
    }

    /* 帮助 / 快捷键速查 */
    var helpBtn = document.getElementById('helpBtn');
    if (helpBtn) {
      helpBtn.addEventListener('click', function () {
        if (global.Settings && global.Settings.help) global.Settings.help();
      });
    }

    /* 备份导入（统一收口在「🗄 数据」面板，同时保留导出/导入按钮兼容） */
    var expBtn = document.getElementById('exportBtn');
    if (expBtn) expBtn.addEventListener('click', doExport);
    var impBtn = document.getElementById('importBtn');
    if (impBtn) impBtn.addEventListener('click', function () {
      var f = document.getElementById('importFile');
      if (f) f.click();
    });
    document.getElementById('importFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) doImport(f);
      e.target.value = '';
    });

    /* 设置 & 数据管理 */
    var sb = document.getElementById('settingsBtn');
    if (sb) sb.addEventListener('click', function () {
      if (global.Settings) global.Settings.open(); else UI.toast('设置模块未加载', 'err');
    });
    var db2 = document.getElementById('dataBtn');
    if (db2) db2.addEventListener('click', function () {
      if (global.Settings) global.Settings.data(); else UI.toast('设置模块未加载', 'err');
    });
    var syncBtn = document.getElementById('syncBtn');
    if (syncBtn) syncBtn.addEventListener('click', function () {
      if (global.Settings) global.Settings.sync(); else UI.toast('同步模块未加载', 'err');
    });

    var searchBtn = document.getElementById('searchBtn');
    if (searchBtn) searchBtn.addEventListener('click', function () {
      if (global.Search) global.Search.open();
    });

    /* 同步状态指示：按钮上用颜色点表示「已同步 / 同步中 / 出错」 */
    document.addEventListener('sync:state', function (e) {
      var btn = document.getElementById('syncBtn');
      if (!btn) return;
      var st = (e && e.detail) || {};
      var dot = st.status === 'ok' ? '🟢'
              : st.status === 'connecting' ? '🟡'
              : st.status === 'error' ? '🔴'
              : '☁';
      btn.textContent = dot + ' 同步';
      btn.title = '云同步' + (st.error ? '（出错：' + st.error + '）' : '');
    });

    /* 路由 */
    global.addEventListener('hashchange', function () {
      if (_ignoreNextHash) { _ignoreNextHash = false; return; }
      readHash();
      render();
    });

    /* 快捷键：Alt+1~8 切页 · Ctrl+K 搜索/指令 · ? 帮助 · Esc 关闭移动端抽屉 */
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var sbEl = document.getElementById('sidebar');
        if (sbEl && sbEl.classList.contains('open')) { closeDrawer(); return; }
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        if (global.Search) global.Search.open();
        return;
      }
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        var tg = (e.target && e.target.tagName ? e.target.tagName : '').toLowerCase();
        var mrOpen = document.getElementById('modalRoot');
        if (tg !== 'input' && tg !== 'textarea' && tg !== 'select' && !(mrOpen && mrOpen.classList.contains('open'))) {
          e.preventDefault();
          if (global.Settings && global.Settings.help) global.Settings.help();
          return;
        }
      }
      if (!e.altKey) return;
      if (e.key === 'v' || e.key === 'V') {
        e.preventDefault();
        if (global.Voice && global.Voice.openQuickModal) global.Voice.openQuickModal();
        return;
      }
      var i = ['1', '2', '3', '4', '5', '6', '7', '8'].indexOf(e.key);
      if (i >= 0 && VIEWS[i]) {
        e.preventDefault();
        go(VIEWS[i].id);
      }
    });

    /* 派发给当前视图注册的键盘处理器（番茄钟空格/R、知识库 Esc、记录页 Ctrl+S 等）。
       弹窗开着时不派发：模态框自己会处理 Esc，空格也不该隔着弹窗启动番茄钟。 */
    document.addEventListener('keydown', function (e) {
      if (!viewKeyHandler) return;
      var mr = document.getElementById('modalRoot');
      if (mr && mr.classList.contains('open')) return;
      viewKeyHandler(e);
    });

    /* 网络恢复后自动补推一次：断网期间的改动 schedulePush 失败后不会自己重试，
       没有这个监听，就得再改一条数据才会触发同步，容易误以为「已经同步了」 */
    global.addEventListener('online', function () {
      if (global.Sync && global.Sync.isConfigured && global.Sync.isConfigured()
          && typeof global.Sync.syncNow === 'function') {
        global.Sync.syncNow();
      }
    });

    /* 跨天自动刷新（长时间挂着的时候） */
    var lastDay = Store.dateStr();
    setInterval(function () {
      var d = Store.dateStr();
      if (d !== lastDay) { lastDay = d; render(); }
    }, 60000);

    /* 数据变化时轻量重绘导航角标 + 触发云同步 */
    Store.subscribe(function () {
      renderNav();
      var brand = document.getElementById('brandSub');
      if (brand) brand.textContent = brandText();
      if (global.Sync) global.Sync.schedulePush();
    });

    /* 多标签页：别的页写了数据，本页内存里的就是旧的，必须跟上，
       否则本页下一次保存会把别页的改动整体抹掉 */
    Store.onExternalChange(function () {
      render();
      UI.toast('另一个标签页更新了数据，已同步刷新');
    });
    Store.bindTabSync();

    /* 写不进去（配额满 / 隐私模式）必须让人当场知道 */
    Store.onQuota(function (full) {
      if (full) {
        showAlert('⚠ <b>浏览器存储已满，刚才的改动没能保存。</b>'
          + '请先<a href="javascript:void(0)" data-alert="data">导出备份</a>，再清理空间。');
        UI.toast('存储已满，改动未保存！', 'err', 12000);
      } else {
        showAlert('');
      }
    });
    if (Store.isQuotaFull && Store.isQuotaFull()) {
      showAlert('⚠ <b>浏览器存储已满，改动无法保存。</b>'
        + '请先<a href="javascript:void(0)" data-alert="data">导出备份</a>，再清理空间。');
    }

    /* PWA：注册 Service Worker（http/https 下生效，file:// 浏览器不允许） */
    if (global.PWA) global.PWA.register();

    /* 原生语音输入监听（全局声明式 data-voice-for / data-voice-finance） */
    if (global.Voice) global.Voice.init();

    /* 告警条里的链接 */
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-alert]') : null;
      if (!t) return;
      e.preventDefault();
      var kind = t.getAttribute('data-alert');
      if (kind === 'data' && global.Settings) global.Settings.data();
      if (kind === 'reload') {
        if (global.PWA && typeof global.PWA.applyUpdate === 'function') {
          global.PWA.applyUpdate();
        } else {
          global.location.reload();
        }
      }
    });

    render();
    console.log('%c⚡ 日常已就绪', 'color:#5b8dff;font-weight:bold');

    /* 启动后若已配置云同步，自动拉取一次远端数据 */
    if (global.Sync) global.Sync.autoPull();
  }

  global.App = {
    init: init,
    render: render,
    refresh: refresh,
    repaint: repaint,
    exportBackup: doExport,
    go: go,
    VIEWS: VIEWS,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    setKeyHandler: setKeyHandler,
    brandText: brandText,
    showAlert: showAlert
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
