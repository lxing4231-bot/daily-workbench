/* ============================================================
   sync.js — 云同步（GitHub Gist 私有仓库）

   三条铁律（都是踩过坑换来的）：
   1. 配置与运行时状态独立存储，绝不写进业务数据
      —— 否则「填个 token」都会改变数据时间戳，导致同步方向判断错误
   2. 上传云端前剥离凭据
      —— 否则 GitHub 密钥扫描会扫到 ghp_ token 并自动吊销
   3. 拉取后用云端的时间戳纠正本地
      —— 否则 importJSON 内部的 save 会把本地时间戳刷新成「现在」，
         让本机永远显得比云端新，反过来覆盖云端
   ============================================================ */
(function (global) {
  'use strict';

  var API = 'https://api.github.com';
  var FILE = 'daily-data.json';
  var GIST_DESC = 'daily · 个人数据（勿删，用于多设备同步）';
  var CFG_KEY = 'aaaai.sync.cfg';
  var STATE_KEY = 'aaaai.sync.state';

  var _running = null;   // 正在进行的同步任务
  var _timer = null;

  function D() { return Store.data; }

  /* ---------------- 配置（独立存储） ---------------- */
  function readCfg() {
    try { return JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch (e) { return {}; }
  }
  function writeCfg(c) {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) {}
  }

  /* 兼容旧版：早期把配置塞在 data.settings.sync 里，这里自动迁移出来 */
  function getCfg() {
    var c = readCfg();
    var legacy = D().settings && D().settings.sync;
    if (legacy && legacy.token && !c.token) {
      c.token = legacy.token;
      c.gistId = legacy.gistId || '';
      c.enabled = !!legacy.enabled;
      writeCfg(c);
      delete legacy.token;
      delete legacy.gistId;
      delete legacy.enabled;
      Store.save();
    }
    return c;
  }

  function setCfg(patch) {
    var c = readCfg();
    Object.keys(patch).forEach(function (k) { c[k] = patch[k]; });
    writeCfg(c);
    return c;
  }

  function isConfigured() { return !!getCfg().token; }

  /* ---------------- 运行时状态（独立存储） ---------------- */
  function readState() {
    try { return JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch (e) { return {}; }
  }
  function writeState(s) {
    try { localStorage.setItem(STATE_KEY, JSON.stringify(s)); } catch (e) {}
  }
  function getState() {
    var s = readState();
    return {
      status: s.status || 'idle',
      error: s.error || '',
      lastSyncAt: s.lastSyncAt || 0
    };
  }
  function setStatus(status, error) {
    var s = readState();
    s.status = status;
    s.error = error || '';
    writeState(s);
    notify();
  }
  function setLastSync(ts) {
    var s = readState();
    s.lastSyncAt = ts || Date.now();
    s.status = 'ok';
    s.error = '';
    writeState(s);
    notify();
  }
  function notify() {
    try {
      var ev;
      if (typeof CustomEvent === 'function') {
        ev = new CustomEvent('sync:state', { detail: getState() });
      } else if (document.createEvent) {
        ev = document.createEvent('CustomEvent');
        ev.initCustomEvent('sync:state', false, false, getState());
      } else {
        return;
      }
      document.dispatchEvent(ev);
    } catch (e) {}
  }

  /* ---------------- 同步日志（便于排查「到底同步了没」） ---------------- */
  var LOG_KEY = 'aaaai.sync.log';

  function getLogs() {
    try { return JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); } catch (e) { return []; }
  }
  function logSync(direction, ok, detail) {
    try {
      var logs = getLogs();
      logs.unshift({
        t: Date.now(),
        d: direction,
        ok: !!ok,
        msg: detail || ''
      });
      localStorage.setItem(LOG_KEY, JSON.stringify(logs.slice(0, 20)));
    } catch (e) {}
  }

  /* ---------------- 请求 ---------------- */
  function headers() {
    return {
      'Authorization': 'Bearer ' + getCfg().token,
      'Accept': 'application/vnd.github+json',
      'Content-Type': 'application/json'
    };
  }

  var FETCH_TIMEOUT = 15000;

  /* 统一带超时的安全请求：防止半开连接永久锁死 _running，并兼容非 JSON 错误页（502/503） */
  function fetchJson(url, opts) {
    opts = opts || {};
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var tid = ctrl ? setTimeout(function () { ctrl.abort(); }, FETCH_TIMEOUT) : null;
    var reqOpts = {
      method: opts.method || 'GET',
      headers: opts.headers || headers()
    };
    if (opts.body !== undefined) reqOpts.body = opts.body;
    if (ctrl) reqOpts.signal = ctrl.signal;

    return fetch(url, reqOpts).then(function (r) {
      if (tid) clearTimeout(tid);
      return r.text().then(function (txt) {
        var j = null;
        if (txt) {
          try { j = JSON.parse(txt); } catch (e) { j = null; }
        }
        if (!r.ok) {
          throwHttp(r, j || { message: txt ? txt.slice(0, 120) : ('HTTP ' + r.status) });
        }
        if (j === null) throw new Error('云端返回的响应格式异常（HTTP ' + r.status + '）');
        return j;
      });
    }, function (err) {
      if (tid) clearTimeout(tid);
      if (err && err.name === 'AbortError') throw new Error('请求超时，请检查网络连接');
      throw err;
    });
  }

  function fetchRawText(url) {
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var tid = ctrl ? setTimeout(function () { ctrl.abort(); }, FETCH_TIMEOUT) : null;
    var reqOpts = ctrl ? { signal: ctrl.signal } : {};
    return fetch(url, reqOpts).then(function (r) {
      if (tid) clearTimeout(tid);
      if (!r.ok) throw new Error('拉取大文件失败（HTTP ' + r.status + '）');
      return r.text();
    }, function (err) {
      if (tid) clearTimeout(tid);
      if (err && err.name === 'AbortError') throw new Error('拉取云端数据超时，请检查网络');
      throw err;
    });
  }

  /* 快照：上传云端前剥离凭据（凭据现在已不在 data 里，这里再兜一层） */
  function snapshot() {
    var d = JSON.parse(JSON.stringify(D()));
    delete d._droppedPhotoRefs;
    if (d.settings && d.settings.sync) {
      delete d.settings.sync.token;
      delete d.settings.sync.gistId;
    }
    return JSON.stringify(d);
  }

  /* 去掉时间戳与运行期临时字段后的内容，用于判断「是否真的相同」 */
  function contentOf(jsonStr) {
    try {
      var o = JSON.parse(jsonStr);
      delete o._updatedAt;
      delete o._droppedPhotoRefs;
      return JSON.stringify(o);
    } catch (e) { return null; }
  }

  function throwHttp(r, body) {
    throw new Error((body && body.message) ? body.message : ('HTTP ' + r.status));
  }

  function friendly(msg) {
    var m = String(msg || '');
    if (/bad credentials|requires authentication|invalid token/i.test(m)) {
      return 'Token 无效或已被撤销 —— 请到 GitHub 重新生成一个（只勾 gist 权限），生成后直接粘到这里，别发给任何人';
    }
    if (/not found/i.test(m)) {
      return '找不到数据仓库（可能被删了）。再点一次「立即同步」会自动重新认领或新建一个';
    }
    if (/rate limit|abuse/i.test(m)) {
      return '请求太频繁，等几分钟再试';
    }
    if (/超时|timeout|aborted/i.test(m)) {
      return '连接 GitHub 超时（网络较慢），稍后再试';
    }
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(m)) {
      return '连不上 GitHub（网络问题）。可能是当前网络访问 GitHub 不稳定';
    }
    if (/permission|forbidden|scope/i.test(m)) {
      return '这个 Token 没有 gist 权限 —— 重新生成时请勾上 gist';
    }
    return m;
  }

  /* ---------------- Gist 操作 ---------------- */
  function createGist() {
    var payload = { description: GIST_DESC, public: false, files: {} };
    payload.files[FILE] = { content: snapshot() };
    return fetchJson(API + '/gists', {
      method: 'POST', headers: headers(), body: JSON.stringify(payload)
    }).then(function (g) {
      setCfg({ gistId: g.id });
      return g;
    });
  }

  function readGist() {
    return fetchJson(API + '/gists/' + encodeURIComponent(getCfg().gistId), { headers: headers() });
  }

  /* 提取 Gist 文件完整内容：超过 ~1MB 时 GitHub API 会置 truncated=true，需从 raw_url 拉取全文 */
  function resolveGistContent(g) {
    var f = g && g.files && g.files[FILE];
    if (!f) return Promise.resolve(null);
    if (f.truncated && f.raw_url) {
      return fetchRawText(f.raw_url);
    }
    return Promise.resolve(f.content || null);
  }

  function writeGist(content) {
    var payload = { files: {} };
    payload.files[FILE] = { content: content };
    return fetchJson(API + '/gists/' + encodeURIComponent(getCfg().gistId), {
      method: 'PATCH', headers: headers(), body: JSON.stringify(payload)
    });
  }

  /* ---------------- 拉取（静默落盘 + 保留云端时间戳，不触发二次回推） ---------------- */
  function pullFromCloud(content) {
    var remoteUpdated = 0;
    try { remoteUpdated = JSON.parse(content)._updatedAt || 0; } catch (e) {}
    Store.importJSON(content, { silent: true, skipSnapshot: true, updatedAt: remoteUpdated });
  }

  /* ---------------- 认领云端已有的数据仓库 ---------------- */
  /* 列出本账号下属于「日常」的仓库，按最近更新排序 */
  function listCandidates() {
    return fetchJson(API + '/gists?per_page=100', { headers: headers() })
      .then(function (j) {
        return (j && j.length ? j : []).filter(function (g) {
          return String(g.description || '').indexOf(GIST_DESC) === 0;
        }).sort(function (a, b) {
          var ua = String(a.updated_at || ''), ub = String(b.updated_at || '');
          return ua === ub ? 0 : (ua < ub ? 1 : -1);   // 新的在前
        }).map(gistInfo);
      });
  }

  function gistInfo(g) {
    var f = g.files && g.files[FILE];
    return {
      id: g.id,
      url: g.html_url || ('https://gist.github.com/' + g.id),
      updatedAt: g.updated_at || '',
      size: f ? (f.size || 0) : 0,
      hasData: !!(f)
    };
  }

  /* 决定这次该用哪个仓库：本机记着的优先 → 云端最近的 → 都没有才新建
     返回 { gist, created, reused, candidates } */
  function ensureGist() {
    var c = getCfg();
    return listCandidates().then(function (list) {
      var picked = null;
      if (c.gistId) {
        picked = list.filter(function (x) { return x.id === c.gistId; })[0] || null;
      }
      if (!picked && list.length) picked = list[0];       /* 兜底：认领最近更新的那个 */
      if (picked) {
        setCfg({ gistId: picked.id });
        return readGist().then(function (g) {
          return { gist: g, created: false, reused: true, candidates: list };
        });
      }
      return createGist().then(function (g) {
        return { gist: g, created: true, reused: false, candidates: [] };
      });
    });
  }

  /* 手动切换到另一个已有仓库（面板里「用这个」） */
  function switchGist(id) {
    setCfg({ gistId: id });
    return run('auto');
  }

  /* ---------------- 连接 ---------------- */
  /* 支持直接传入待验证 token，验证成功后再落盘，失败绝不残留坏 token；
     认领已有云端仓库后立即执行一次自动同步对齐，防止新设备后续改动反向覆写多年云端数据 */
  function connect(tokenOverride) {
    var prevCfg = readCfg();
    if (tokenOverride) setCfg({ token: String(tokenOverride).trim() });
    setStatus('connecting');
    return fetchJson(API + '/user', { headers: headers() })
      .then(function (user) {
        return ensureGist().then(function (res) {
          setCfg({ enabled: true });
          var out = {
            user: user,
            created: res.created,
            reused: res.reused,
            gistId: getCfg().gistId,
            candidates: res.candidates,
            syncResult: null
          };
          if (res.reused) {
            return run('auto').then(function (sr) {
              out.syncResult = sr;
              return out;
            });
          }
          setLastSync();
          return out;
        });
      })
      .catch(function (e) {
        if (tokenOverride) writeCfg(prevCfg);
        var m = friendly(e && e.message);
        setStatus('error', m);
        throw new Error(m);
      });
  }

  /* ---------------- 同步 ---------------- */
  /* mode: 'auto' | 'push' | 'pull'
     手动（push/pull）优先：会取消排队中的自动同步，并排队等待正在跑的任务结束，
     不会像以前那样「撞上就返回 busy 且假装完成」 */
  function run(mode) {
    if (!isConfigured()) return Promise.resolve({ direction: 'unconfigured' });

    if (mode !== 'auto') clearTimeout(_timer);

    if (_running) {
      if (mode === 'auto') return Promise.resolve({ direction: 'busy' });
      return _running.then(function () { return run(mode); },
                           function () { return run(mode); });
    }

    setStatus('connecting');

    var c = getCfg();
    /* gistId 可能已失效（仓库被删 / 换了账号）。
       只在确认是「找不到」时才重新认领；网络抽风不能把记住的 gistId 抹掉。 */
    var ensure = c.gistId
      ? readGist().catch(function (e) {
          if (!/not found|404/i.test(String(e && e.message || ''))) throw e;
          setCfg({ gistId: '' });
          return ensureGist().then(function (r) { return r.gist; });
        })
      : ensureGist().then(function (r) { return r.gist; });

    var task = ensure.then(function (g) {
      return resolveGistContent(g);
    }).then(function (remoteStr) {
      /* 在远端数据就绪后再拍摄本地最新快照，避免网络请求期间的改动漏同步 */
      var localStr = snapshot();

      /* --- 强制方向 --- */
      if (mode === 'push') {
        return writeGist(localStr).then(function () { return { direction: 'push-forced' }; });
      }
      if (mode === 'pull') {
        if (!remoteStr) throw new Error('云端还没有数据，没法覆盖本机');
        /* 覆盖本机之前整份留底，事后能捞回来 */
        var stF = Store.stashConflict ? Store.stashConflict() : false;
        pullFromCloud(remoteStr);
        return { direction: 'pull-forced', stashed: stF };
      }

      /* --- 自动：先比内容，再做条目级智能合并（支持双端并行离线记录不互盖） --- */
      if (!remoteStr) {
        return writeGist(localStr).then(function () { return { direction: 'push-first' }; });
      }
      var localBody = contentOf(localStr);
      var remoteBody = contentOf(remoteStr);
      if (localBody !== null && remoteBody !== null && localBody === remoteBody) {
        return { direction: 'same' };
      }

      var remoteObj = null;
      try { remoteObj = JSON.parse(remoteStr); } catch (e) {}
      var remoteUpdated = (remoteObj && remoteObj._updatedAt) || 0;
      var localUpdated = D()._updatedAt || 0;

      /* 全新空设备首次连接时优先采用云端数据，避免误覆写 */
      if (Store.isFresh && Store.isFresh() && remoteBody !== null) {
        pullFromCloud(remoteStr);
        return { direction: 'pull', time: remoteUpdated, stashed: false };
      }

      /* 条目级智能合并：当双端都有合法数据时，自动合并两边的新增与修改 */
      if (Store.mergeDB && remoteObj && typeof remoteObj === 'object') {
        var localObj = null;
        try { localObj = JSON.parse(localStr); } catch (e) {}
        if (localObj) {
          var res = Store.mergeDB(localObj, remoteObj);
          var mergedStr = JSON.stringify(res.data);
          var mergedBody = contentOf(mergedStr);

          /* 合并结果与本机完全相同 → 仅本机有新改动，直接推送 */
          if (mergedBody !== null && mergedBody === localBody) {
            return writeGist(localStr).then(function () { return { direction: 'push', time: localUpdated }; });
          }
          /* 合并结果与云端完全相同 → 仅云端有新改动，直接拉取 */
          if (mergedBody !== null && mergedBody === remoteBody) {
            var stP = Store.stashConflict ? Store.stashConflict() : false;
            pullFromCloud(remoteStr);
            return { direction: 'pull', time: remoteUpdated, stashed: stP };
          }
          /* 真正双端并发改动：先留退路，静默落盘合并结果，再同步推上云端 */
          var stM = Store.stashConflict ? Store.stashConflict() : false;
          if (Store.replaceSilent) {
            Store.replaceSilent(res.data, res.data._updatedAt);
          } else {
            pullFromCloud(mergedStr);
          }
          var finalStr = snapshot();
          return writeGist(finalStr).then(function () {
            return { direction: 'merge', stats: res.stats, stashed: stM };
          });
        }
      }

      if (remoteUpdated > localUpdated) {
        var st = Store.stashConflict ? Store.stashConflict() : false;
        pullFromCloud(remoteStr);
        return { direction: 'pull', time: remoteUpdated, stashed: st };
      }
      if (remoteUpdated < localUpdated) {
        return writeGist(localStr).then(function () { return { direction: 'push', time: localUpdated }; });
      }
      var stC = Store.stashConflict ? Store.stashConflict() : false;
      pullFromCloud(remoteStr);
      return { direction: 'pull-conflict', stashed: stC };
    }).then(function (res) {
      setLastSync();
      logSync(res.direction, true, mode);
      return res;
    }).catch(function (e) {
      var m = friendly(e && e.message);
      setStatus('error', m);
      logSync(mode, false, (e && e.message) || '');
      throw new Error(m);
    });

    _running = task.then(function (r) { _running = null; return r; },
                         function (e) { _running = null; throw e; });
    return _running;
  }

  function syncNow() { return run('auto'); }
  function forcePush() { return run('push'); }
  function forcePull() { return run('pull'); }

  /* ---------------- 自动触发 ---------------- */
  function schedulePush() {
    var c = getCfg();
    if (!c.enabled || !c.token) return;
    clearTimeout(_timer);
    _timer = setTimeout(function () { run('auto').catch(function () {}); }, 2500);
  }

  function autoPull() {
    var c = getCfg();
    if (!c.enabled || !c.token) return;
    setTimeout(function () { run('auto').catch(function () {}); }, 1200);
  }

  /* ---------------- 断开 ---------------- */
  /* 只清凭据，**故意保留 gistId**：
     旧版连 gistId 一起清掉，导致「断开 → 重连」被当成新设备、又新建一个仓库
     （这就是仓库越攒越多的直接原因）。保留它，重连才会回到同一个仓库。 */
  function disconnect() {
    clearTimeout(_timer);
    _timer = null;
    setCfg({ token: '', enabled: false });
    writeState({ status: 'idle', error: '', lastSyncAt: 0 });
    notify();
  }

  global.Sync = {
    isConfigured: isConfigured,
    connect: connect,
    syncNow: syncNow,
    forcePush: forcePush,
    forcePull: forcePull,
    schedulePush: schedulePush,
    autoPull: autoPull,
    disconnect: disconnect,
    listCandidates: listCandidates,
    switchGist: switchGist,
    getState: getState,
    getCfg: getCfg,
    setCfg: setCfg,
    getLogs: getLogs,
    gistUrl: function () {
      var id = getCfg().gistId;
      return id ? ('https://gist.github.com/' + id) : '';
    },
    FILE: FILE
  };
})(window);
