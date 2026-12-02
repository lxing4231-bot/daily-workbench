/* ============================================================
   pwa.js — 装到主屏 / 离线可用
   - 注册 Service Worker（只在 http(s) 下；file:// 浏览器不允许）
   - 捕获 beforeinstallprompt，提供应用内「一键安装」
   - 检测是否已经在独立窗口里跑（standalone）
   ============================================================ */
(function (global) {
  'use strict';

  var HINT_KEY = 'aaaai.pwaHintDismissed';
  var _deferred = null;      /* beforeinstallprompt 事件 */
  var _reg = null;
  var _failed = false;
  var _installed = false;
  var _updateShown = false;  /* 更新横幅只挂一次（waiting + updatefound 会先后触发） */

  /* 新版本已在后台装好：用顶部持久横幅，不再用几秒就消失的 toast。
     历史上多次出现「线上已是新版、用户还停在旧版」的事故，就是因为提示太容易错过。 */
  function showUpdateBar() {
    if (_updateShown) return;
    _updateShown = true;
    if (global.App && global.App.showAlert) {
      global.App.showAlert('✨ <b>有新版本可用</b>，'
        + '<a href="javascript:void(0)" data-alert="reload"><b>点这里立即刷新</b></a>');
    } else {
      UI.toast('有新版本可用，刷新页面即生效');
    }
  }

  function isHttp() {
    var p = global.location && global.location.protocol;
    return p === 'http:' || p === 'https:';
  }

  function isStandalone() {
    try {
      if (global.navigator.standalone === true) return true;
      return !!(global.matchMedia && global.matchMedia('(display-mode: standalone)').matches);
    } catch (e) { return false; }
  }

  function isIos() {
    var ua = global.navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) && !global.MSStream;
  }

  function isMobile() {
    var ua = global.navigator.userAgent || '';
    return /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(ua);
  }

  function hintDismissed() {
    try { return global.localStorage.getItem(HINT_KEY) === '1'; } catch (e) { return true; }
  }
  function dismissHint() {
    try { global.localStorage.setItem(HINT_KEY, '1'); } catch (e) {}
  }

  function swSupported() {
    return !!(global.navigator && 'serviceWorker' in global.navigator) && isHttp();
  }

  /* 是否值得给用户看「装到主屏」的提示 */
  function shouldHint() {
    if (isStandalone() || hintDismissed()) return false;
    if (!isMobile()) return false;
    /* 能弹原生安装提示，或者 iOS（要手动加）才提示 */
    return !!_deferred || isIos();
  }

  var _reloading = false;

  /* 通知等待中的新 Service Worker 立即接管并刷新页面 */
  function applyUpdate() {
    if (_reg && _reg.waiting) {
      try { _reg.waiting.postMessage({ type: 'SKIP_WAITING' }); return; } catch (e) {}
    }
    global.location.reload();
  }

  /* 一键清理全部离线缓存并重装（排查版本卡住用） */
  function clearCache() {
    var tasks = [];
    if (global.caches && global.caches.keys) {
      tasks.push(global.caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (k) {
          return k.indexOf('aaaai-') === 0 ? global.caches.delete(k) : null;
        }));
      }));
    }
    if (swSupported() && global.navigator.serviceWorker.getRegistrations) {
      tasks.push(global.navigator.serviceWorker.getRegistrations().then(function (regs) {
        return Promise.all(regs.map(function (r) { return r.unregister(); }));
      }));
    }
    return Promise.all(tasks);
  }

  function register() {
    /* 经典 v28 回退子目录由根目录统一管理离线缓存，此处不重复注册 SW 以免冲突 */
    return;
  }

  function _unusedRegister() {
    if (!swSupported()) return;
    /* 当新 SW 接管控制权时自动刷新一次，确保资源版本完全一致 */
    global.navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (_reloading) return;
      _reloading = true;
      global.location.reload();
    });

    global.addEventListener('load', function () {
      global.navigator.serviceWorker.register('sw.js').then(function (reg) {
        _reg = reg;
        if (reg.waiting && global.navigator.serviceWorker.controller) {
          showUpdateBar();
        }
        reg.addEventListener('updatefound', function () {
          var w = reg.installing;
          if (!w) return;
          w.addEventListener('statechange', function () {
            if (w.state === 'installed' && global.navigator.serviceWorker.controller) {
              showUpdateBar();
            }
          });
        });
      }).catch(function (e) {
        _failed = true;
        console.warn('[pwa] service worker 注册失败', e);
      });
    });

    global.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      _deferred = e;
      if (global.App && global.App.refresh) global.App.refresh();
    });

    global.addEventListener('appinstalled', function () {
      _installed = true;
      _deferred = null;
      dismissHint();
      UI.toast('已装到主屏，之后点图标就能直接打开', 'ok');
    });
  }

  /* 触发原生安装弹窗；返回 true 表示弹窗已弹出 */
  function promptInstall() {
    if (!_deferred) return false;
    try {
      _deferred.prompt();
      var p = _deferred.userChoice;
      if (p && p.then) {
        p.then(function () { _deferred = null; if (global.App && global.App.refresh) global.App.refresh(); });
      } else {
        _deferred = null;
      }
      return true;
    } catch (e) {
      _deferred = null;
      return false;
    }
  }

  function status() {
    var sw = !swSupported() ? 'unsupported' : (_failed ? 'failed' : (_reg ? 'ready' : 'pending'));
    return {
      sw: sw,
      http: isHttp(),
      standalone: isStandalone(),
      canPrompt: !!_deferred,
      installed: _installed,
      ios: isIos(),
      mobile: isMobile(),
      secure: !!(global.isSecureContext)
    };
  }

  global.PWA = {
    register: register,
    applyUpdate: applyUpdate,
    clearCache: clearCache,
    promptInstall: promptInstall,
    status: status,
    isStandalone: isStandalone,
    isIos: isIos,
    isMobile: isMobile,
    shouldHint: shouldHint,
    dismissHint: dismissHint,
    hintDismissed: hintDismissed
  };
})(window);
