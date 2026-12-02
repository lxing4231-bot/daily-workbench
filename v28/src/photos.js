/* ============================================================
   photos.js — 照片存储（IndexedDB）

   为什么不用 localStorage：
     整个应用的数据是 localStorage 里的一个 JSON，浏览器上限约 5MB。
     手机随手一张照片就 2~5MB，存进去立刻撑爆（还会连带文本数据一起写不进去）。
     所以照片单独放 IndexedDB —— 同样是浏览器本地存储、同样离线可用，
     配额却是几百 MB 到几 GB 级别。

   约定：
     · 数据库里只存 photoId（存在 diary[].photos），照片本体永不进 Store.data
     · 因此照片**不参与云同步**，换设备看不到原图（界面要如实说明，不能装作有）
     · 上传即压缩：长边 1600 / JPEG 0.82 当原图，另存一张长边 320 / 0.75 的缩略图
     · 任何一步失败都不能让整个应用崩 —— 不支持 IndexedDB 时 supported() 返回 false，
       上层据此隐藏选图入口
   ============================================================ */
(function (global) {
  'use strict';

  var DB_NAME = 'aaaai-media';
  var DB_VER = 1;
  var STORE = 'photos';

  var MAX_EDGE = 1600;        /* 原图长边上限 */
  var THUMB_EDGE = 320;       /* 缩略图长边 */
  var QUALITY = 0.82;
  var THUMB_Q = 0.75;
  var MAX_INPUT = 30 * 1024 * 1024;   /* 单张输入上限，超过直接拒绝（避免解压炸弹式内存占用） */
  var MAX_PER_ENTRY = 9;

  var _db = null;
  var _dbPromise = null;
  var _dead = false;          /* 打开失败过就不再重试，避免每次操作都卡一下 */
  var _deadMsg = '';
  var _urls = [];             /* 本批次创建的 objectURL，换批次时统一回收 */
  var _lbUrl = null;          /* 大图查看器专用，单独回收 */

  function supported() {
    return !_dead && !!global.indexedDB;
  }
  function reason() { return _deadMsg || (global.indexedDB ? '' : '这个浏览器不支持 IndexedDB'); }

  /* ---------------- 打开数据库 ---------------- */
  function openDB() {
    if (_db) return Promise.resolve(_db);
    if (_dbPromise) return _dbPromise;
    if (_dead) return Promise.reject(new Error(_deadMsg || '照片存储不可用'));
    if (!global.indexedDB) {
      _dead = true; _deadMsg = '这个浏览器不支持 IndexedDB';
      return Promise.reject(new Error(_deadMsg));
    }
    _dbPromise = new Promise(function (res, rej) {
      var req;
      try { req = global.indexedDB.open(DB_NAME, DB_VER); }
      catch (e) { _dead = true; _deadMsg = e.message; _dbPromise = null; rej(e); return; }

      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          var os = db.createObjectStore(STORE, { keyPath: 'id' });
          os.createIndex('createdAt', 'createdAt');
          os.createIndex('date', 'date');
        }
      };
      req.onsuccess = function () {
        _db = req.result;
        _dbPromise = null;
        /* 多标签页升级或删库时主动让出连接，避免死锁阻塞 */
        _db.onversionchange = function () {
          try { _db.close(); } catch (e) {}
          _db = null;
        };
        askPersist();
        res(_db);
      };
      req.onerror = function () {
        _dead = true;
        _dbPromise = null;
        _deadMsg = (req.error && req.error.message) || '无法打开照片库';
        rej(new Error(_deadMsg));
      };
      /* 别的标签页还开着旧版本连接，本页会被阻塞 —— 也要给个说法 */
      req.onblocked = function () {
        _dead = true;
        _dbPromise = null;
        _deadMsg = '有其它标签页正占用照片库，关掉多余标签页再试';
        rej(new Error(_deadMsg));
      };
    });
    return _dbPromise;
  }

  /* 照片是「尽力而为」的存储：配额够大，但浏览器在磁盘吃紧时**可以悄悄回收**。
     实测 Chrome 里 navigator.storage.persisted() 默认是 false（连 file:// 也一样）。
     申请持久化不会弹窗（Chrome 按站点参与度自动判定），同意了就不再被自动清理。
     失败也无所谓，只是把状态如实显示出来，别让用户以为照片一定安全。 */
  var _persist = null;          /* null=还没问过 / true / false */
  function askPersist() {
    try {
      if (!global.navigator || !navigator.storage) return;
      if (navigator.storage.persisted) {
        navigator.storage.persisted().then(function (p) {
          if (p) { _persist = true; return; }
          if (navigator.storage.persist) {
            return navigator.storage.persist().then(function (ok) { _persist = !!ok; });
          }
        }).catch(function () {});
      }
    } catch (e) { /* 不支持就算了 */ }
  }

  function run(mode, fn) {    return openDB().then(function (db) {
      return new Promise(function (res, rej) {
        var t;
        try { t = db.transaction(STORE, mode); }
        catch (e) { rej(e); return; }
        var os = t.objectStore(STORE);
        var out;
        try { out = fn(os); } catch (e) { rej(e); return; }
        t.oncomplete = function () { res(out && out.__val !== undefined ? out.__val : out); };
        t.onerror = function () { rej((t.error && t.error.message ? new Error(t.error.message) : new Error('照片库读写失败'))); };
        t.onabort = function () { rej((t.error && t.error.message ? new Error(t.error.message) : new Error('照片库写入被中止'))); };
      });
    });
  }

  /* ---------------- 图片处理 ---------------- */
  function fileToImage(file) {
    return new Promise(function (res, rej) {
      var url;
      try { url = URL.createObjectURL(file); }
      catch (e) { rej(new Error('读不出这个文件')); return; }
      var img = new Image();
      var done = false;
      img.onload = function () { if (!done) { done = true; res({ img: img, url: url }); } };
      img.onerror = function () { if (!done) { done = true; URL.revokeObjectURL(url); rej(new Error('不是能识别的图片')); } };
      img.src = url;
      /* 兜底：某些内核 onload 不触发也不报错 */
      setTimeout(function () {
        if (done) return;
        if (!(img.naturalWidth || img.width)) { done = true; URL.revokeObjectURL(url); rej(new Error('图片解码超时')); }
      }, 15000);
    });
  }

  function drawScaled(img, maxEdge) {
    var w = img.naturalWidth || img.width || 0;
    var h = img.naturalHeight || img.height || 0;
    if (!w || !h) throw new Error('图片尺寸读不到');
    var scale = Math.min(1, maxEdge / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    var ctx = c.getContext('2d');
    /* JPEG 没有透明通道：不先铺白底，带透明的 PNG 会变成黑块 */
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    return c;
  }

  function dataURLToBlob(data) {
    var parts = String(data).split(',');
    var mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/jpeg';
    var bin = atob(parts[1] || '');
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: mime });
  }

  function canvasBlob(c, type, q) {
    return new Promise(function (res) {
      if (c.toBlob) {
        try {
          c.toBlob(function (b) { res(b || null); }, type, q);
          return;
        } catch (e) { /* 落到下面的 toDataURL */ }
      }
      try { res(dataURLToBlob(c.toDataURL(type, q))); } catch (e) { res(null); }
    });
  }

  function newId() {
    return 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* ---------------- 写入一张 ---------------- */
  function addOne(file) {
    if (file.size > MAX_INPUT) {
      return Promise.reject(new Error('单张超过 ' + Math.round(MAX_INPUT / 1024 / 1024) + 'MB'));
    }
    return fileToImage(file).then(function (o) {
      var sw = o.img.naturalWidth || o.img.width || 0;      /* 源图尺寸 */
      var sh = o.img.naturalHeight || o.img.height || 0;
      var bigC, smallC;
      try {
        bigC = drawScaled(o.img, MAX_EDGE);
        smallC = drawScaled(o.img, THUMB_EDGE);
      } catch (e) { URL.revokeObjectURL(o.url); return Promise.reject(e); }
      return Promise.all([
        canvasBlob(bigC, 'image/jpeg', QUALITY),
        canvasBlob(smallC, 'image/jpeg', THUMB_Q)
      ]).then(function (bs) {
        URL.revokeObjectURL(o.url);
        var bw = bigC.width, bh = bigC.height;
        /* 及时归零画布尺寸，释放移动端 Safari/WebView 显存 */
        bigC.width = 0; bigC.height = 0;
        smallC.width = 0; smallC.height = 0;
        if (!bs[0]) throw new Error('压缩失败');
        /* ⚠️ w/h 必须是「存下来的那张」的尺寸，不是源图尺寸。
           曾经写成源图尺寸 → 查看大图时显示 2400×1600 而实际是 1600×1067。
           源图尺寸另存 srcW/srcH，只用来告诉用户「原图多大」。 */
        var rec = {
          id: newId(),
          name: file.name || '',
          w: bw, h: bh,
          srcW: sw, srcH: sh,
          size: bs[0].size,
          rawSize: file.size,
          big: bs[0],
          thumb: bs[1] || bs[0],
          createdAt: Date.now(),
          date: (global.Store && Store.dateStr) ? Store.dateStr() : ''
        };
        return run('readwrite', function (os) { os.put(rec); return { __val: 1 }; })
          .then(function () {
            return { id: rec.id, w: rec.w, h: rec.h, srcW: rec.srcW, srcH: rec.srcH,
              size: rec.size, rawSize: rec.rawSize, name: rec.name };
          });
      });
    });
  }

  /* 逐张串行处理：手机上一次选 9 张，并发解码很容易把内存打爆 */
  function add(files) {
    var list = [];
    for (var i = 0; i < (files ? files.length : 0); i++) list.push(files[i]);
    list = list.filter(function (f) { return /^image\//.test(f.type || '') || /\.(jpe?g|png|gif|webp|heic|heif|bmp)$/i.test(f.name || ''); });
    if (!list.length) return Promise.reject(new Error('没选中图片'));
    if (list.length > MAX_PER_ENTRY) list = list.slice(0, MAX_PER_ENTRY);

    var out = [];
    return list.reduce(function (chain, f) {
      return chain.then(function () {
        return addOne(f).then(
          function (r) { out.push(r); },
          function (e) { out.push({ error: (f.name || '图片') + '：' + e.message }); }
        );
      });
    }, Promise.resolve()).then(function () { return out; });
  }

  /* ---------------- 读取 ----------------
     读操作单独写：IDB 的请求是异步的，必须等 onsuccess 才能拿 result，
     不能像写操作那样在事务 oncomplete 时把返回对象当结果用 */
  function readOne(fn) {
    if (!supported()) return Promise.resolve(null);
    return openDB().then(function (db) {
      return new Promise(function (res) {
        var t, req;
        try {
          t = db.transaction(STORE, 'readonly');
          req = fn(t.objectStore(STORE));
        } catch (e) { res(null); return; }
        var done = false;
        var finish = function (v) { if (!done) { done = true; res(v); } };
        req.onsuccess = function () { finish(req.result === undefined ? null : req.result); };
        req.onerror = function () { finish(null); };
        t.onabort = function () { finish(null); };
      });
    }).catch(function () { return null; });
  }

  function get(id) {
    if (!id) return Promise.resolve(null);
    return readOne(function (os) { return os.get(id); });
  }

  function getMany(ids) {
    var want = (ids || []).filter(Boolean);
    if (!want.length || !supported()) return Promise.resolve({});
    return openDB().then(function (db) {
      return new Promise(function (res) {
        var out = {}, n = 0, done = false;
        var finish = function () { if (!done) { done = true; res(out); } };
        var t;
        try { t = db.transaction(STORE, 'readonly'); } catch (e) { res(out); return; }
        var os = t.objectStore(STORE);
        t.oncomplete = finish;      /* 事务结束即全部读完 */
        t.onerror = finish;
        t.onabort = finish;
        want.forEach(function (id) {
          var r = os.get(id);
          r.onsuccess = function () { if (r.result) out[id] = r.result; n++; };
          r.onerror = function () { n++; };
        });
        /* 空列表的情况下事务会立刻 complete，上面已在同步阶段挂好回调 */
        setTimeout(finish, 8000);   /* 极端情况的兜底，不让界面一直转 */
      });
    }).catch(function () { return {}; });
  }

  function count() {
    return readOne(function (os) { return os.count(); }).then(function (v) { return v || 0; });
  }

  function stats() {
    if (!supported()) return Promise.resolve({ count: 0, bytes: 0, ok: false, persisted: false });
    return openDB().then(function (db) {
      return new Promise(function (res) {
        var out = { count: 0, bytes: 0, ok: true, persisted: _persist };
        var done = false;
        var finish = function (v) { if (!done) { done = true; res(v); } };
        var t, cur;
        try {
          t = db.transaction(STORE, 'readonly');
          cur = t.objectStore(STORE).openCursor();
        } catch (e) { finish({ count: 0, bytes: 0, ok: false, persisted: _persist }); return; }
        cur.onsuccess = function () {
          var c = cur.result;
          if (!c) { finish(out); return; }
          var v = c.value || {};
          out.count++;
          out.bytes += (v.size || 0) + (v.thumb ? v.thumb.size : 0);
          c.continue();
        };
        cur.onerror = function () { finish({ count: 0, bytes: 0, ok: false, persisted: _persist }); };
        t.onabort = function () { finish({ count: 0, bytes: 0, ok: false, persisted: _persist }); };
      });
    }).catch(function () { return { count: 0, bytes: 0, ok: false, persisted: _persist }; });
  }

  /* ---------------- 删除 ---------------- */
  function remove(ids) {
    var want = (ids || []).filter(Boolean);
    if (!want.length) return Promise.resolve(0);
    if (!supported()) return Promise.resolve(0);
    return run('readwrite', function (os) {
      want.forEach(function (id) { os.delete(id); });
      return { __val: want.length };
    }).catch(function () { return 0; });
  }

  /* 清空整个照片库（配合「清空所有数据」用） */
  function clear() {
    if (!supported()) return Promise.resolve(0);
    return openDB().then(function (db) {
      return new Promise(function (res) {
        var t;
        try { t = db.transaction(STORE, 'readwrite'); } catch (e) { res(0); return; }
        var req = t.objectStore(STORE).clear();
        req.onsuccess = function () { res(1); };
        req.onerror = function () { res(0); };
        t.onabort = function () { res(0); };
      });
    }).catch(function () { return 0; });
  }

  /* 列出没有被任何日记引用的照片。
     keepIds 由调用方给；另外把「最近 10 分钟刚加的」也算在用 ——
     编辑器里选了图还没点保存时，那些 id 只存在内存里，不保护就会被误删。 */
  var FRESH_GRACE = 10 * 60 * 1000;

  function listOrphans(keepIds) {
    if (!supported()) return Promise.resolve({ ids: [], bytes: 0 });
    var keep = {};
    (keepIds || []).forEach(function (id) { keep[id] = true; });
    var cutoff = Date.now() - FRESH_GRACE;
    return openDB().then(function (db) {
      return new Promise(function (res) {
        var ids = [], bytes = 0;
        var done = false;
        var finish = function (v) { if (!done) { done = true; res(v); } };
        var t, cur;
        try {
          t = db.transaction(STORE, 'readonly');
          cur = t.objectStore(STORE).openCursor();
        } catch (e) { finish({ ids: [], bytes: 0 }); return; }
        cur.onsuccess = function () {
          var c = cur.result;
          if (!c) return;
          var v = c.value || {};
          if (!keep[v.id] && !(v.createdAt > cutoff)) {
            ids.push(v.id);
            bytes += (v.size || 0) + (v.thumb ? v.thumb.size : 0);
          }
          c.continue();
        };
        t.oncomplete = function () { finish({ ids: ids, bytes: bytes }); };
        t.onerror = function () { finish({ ids: [], bytes: 0 }); };
        t.onabort = function () { finish({ ids: [], bytes: 0 }); };
      });
    }).catch(function () { return { ids: [], bytes: 0 }; });
  }

  /* 删掉没有被任何日记引用的照片 */
  function cleanOrphans(keepIds) {
    return listOrphans(keepIds).then(function (o) {
      if (!o.ids.length) return { removed: 0, bytes: 0 };
      return remove(o.ids).then(function () { return { removed: o.ids.length, bytes: o.bytes }; });
    });
  }

  /* ---------------- objectURL 管理 ----------------
     每次重新渲染前先 releaseUrls()，否则同一批图看几次就漏掉几百 KB */
  function thumbUrl(rec) {
    if (!rec || !rec.thumb) return '';
    try { var u = URL.createObjectURL(rec.thumb); _urls.push(u); return u; }
    catch (e) { return ''; }
  }
  function bigUrl(rec) {
    if (!rec) return '';
    try { var u = URL.createObjectURL(rec.big || rec.thumb); _urls.push(u); return u; }
    catch (e) { return ''; }
  }
  function releaseUrls() {
    _urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
    _urls = [];
  }
  /* 大图查看器要跨渲染存活，单独一条 URL 生命周期 */
  function openViewerUrl(rec) {
    closeViewerUrl();
    if (!rec) return '';
    try { _lbUrl = URL.createObjectURL(rec.big || rec.thumb); return _lbUrl; }
    catch (e) { return ''; }
  }
  function closeViewerUrl() {
    if (_lbUrl) { try { URL.revokeObjectURL(_lbUrl); } catch (e) {} _lbUrl = null; }
  }

  /* 由调用方把「所有在用的 id」交进来，用于清理与统计口径一致：
     覆盖 ① 现存日记 ② 回收站中待还原日记 ③ 当前编辑器未保存草稿照片 */
  function usedIds() {
    var d = (global.Store && Store.data) ? Store.data : null;
    if (!d) return [];
    var out = [];
    (d.diary || []).forEach(function (x) {
      if (x && Array.isArray(x.photos)) {
        x.photos.forEach(function (id) { if (id) out.push(id); });
      }
    });
    (d.trash || []).forEach(function (t) {
      if (t && t.type === 'diary' && t.item && Array.isArray(t.item.photos)) {
        t.item.photos.forEach(function (id) { if (id) out.push(id); });
      }
    });
    if (global.Journal && typeof global.Journal.getDraftPhotos === 'function') {
      try {
        (global.Journal.getDraftPhotos() || []).forEach(function (id) { if (id) out.push(id); });
      } catch (e) {}
    }
    return out;
  }

  global.Photos = {
    supported: supported,
    reason: reason,
    add: add,
    get: get,
    getMany: getMany,
    count: count,
    stats: stats,
    remove: remove,
    clear: clear,
    listOrphans: listOrphans,
    cleanOrphans: cleanOrphans,
    thumbUrl: thumbUrl,
    bigUrl: bigUrl,
    releaseUrls: releaseUrls,
    openViewerUrl: openViewerUrl,
    closeViewerUrl: closeViewerUrl,
    usedIds: usedIds,
    persisted: function () { return _persist; },
    askPersist: askPersist,
    MAX_PER_ENTRY: MAX_PER_ENTRY,
    MAX_EDGE: MAX_EDGE,
    THUMB_EDGE: THUMB_EDGE
  };
})(window);
