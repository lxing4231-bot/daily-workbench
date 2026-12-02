/* ============================================================
   日常 — Service Worker
   策略：app shell 预缓存 + 静态资源「缓存优先、后台更新」
   目的：装到手机主屏后，断网也能打开、能记录
   注意：file:// 下 SW 不可用（浏览器规定），只有 http(s) 部署才生效
   ============================================================ */
var SW_VER = 'v31';
var SHELL = 'aaaai-shell-' + SW_VER;
var RUNTIME = 'aaaai-rt-' + SW_VER;

/* 完整预缓存应用外壳 + 全部脚本与样式，确保装到主屏后首次断网也 100% 可用 */
var PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest?v=' + SW_VER.slice(1),
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './styles/main.css?v=' + SW_VER.slice(1),
  './src/store.js?v=' + SW_VER.slice(1),
  './src/ui.js?v=' + SW_VER.slice(1),
  './src/pomodoro.js?v=' + SW_VER.slice(1),
  './src/photos.js?v=' + SW_VER.slice(1),
  './src/pwa.js?v=' + SW_VER.slice(1),
  './src/modules/voice.js?v=' + SW_VER.slice(1),
  './src/modules/zen.js?v=' + SW_VER.slice(1),
  './src/modules/awards.js?v=' + SW_VER.slice(1),
  './src/modules/cards.js?v=' + SW_VER.slice(1),
  './src/modules/calendar.js?v=' + SW_VER.slice(1),
  './src/modules/dash.js?v=' + SW_VER.slice(1),
  './src/modules/life.js?v=' + SW_VER.slice(1),
  './src/modules/exam.js?v=' + SW_VER.slice(1),
  './src/modules/work.js?v=' + SW_VER.slice(1),
  './src/modules/study.js?v=' + SW_VER.slice(1),
  './src/modules/tools.js?v=' + SW_VER.slice(1),
  './src/modules/journal.js?v=' + SW_VER.slice(1),
  './src/modules/analytics.js?v=' + SW_VER.slice(1),
  './src/modules/search.js?v=' + SW_VER.slice(1),
  './src/modules/sync.js?v=' + SW_VER.slice(1),
  './src/modules/obsidian.js?v=' + SW_VER.slice(1),
  './src/modules/settings.js?v=' + SW_VER.slice(1),
  './src/app.js?v=' + SW_VER.slice(1)
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(SHELL).then(function (c) {
      /* 逐个 add：任何一个失败都不至于整批安装失败 */
      return Promise.all(PRECACHE.map(function (u) {
        return c.add(u).catch(function () {});
      }));
    })
  );
});

/* 由前端「立即刷新」横幅显式通知切换新版本，避免正在使用时新旧脚本混用 */
self.addEventListener('message', function (e) {
  if (e && e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k.indexOf('aaaai-') === 0 && k !== SHELL && k !== RUNTIME) return caches.delete(k);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  /* 只接管同源请求：GitHub API / Gemini API 之类的跨域请求不要碰 */
  if (url.origin !== self.location.origin) return;

  /* 页面导航：网络优先（保证能拿到新版）；/v28/ 回退版独立缓存，绝不污染根目录 index.html */
  if (req.mode === 'navigate') {
    var isLegacyV28 = url.pathname.indexOf('/v28/') >= 0;
    e.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok && (res.type === 'basic' || res.type === 'default')) {
          var copy = res.clone();
          if (isLegacyV28) {
            caches.open(RUNTIME).then(function (c) { c.put(req, copy).catch(function () {}); });
          } else {
            caches.open(SHELL).then(function (c) { c.put('./index.html', copy).catch(function () {}); });
          }
        }
        return res;
      }).catch(function () {
        if (isLegacyV28) {
          return caches.match(req).then(function (r) { return r || caches.match('./v28/index.html'); });
        }
        return caches.match('./index.html').then(function (r) {
          return r || caches.match('./');
        });
      })
    );
    return;
  }

  /* 静态资源：缓存优先，同时后台拉新（仅缓存 200 正常响应，不污染缓存） */
  e.respondWith(
    caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok && res.status === 200 && (res.type === 'basic' || res.type === 'default')) {
          var copy = res.clone();
          caches.open(RUNTIME).then(function (c) { c.put(req, copy).catch(function () {}); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});
