/* ============================================================
   tools.js — 工程小工具
   自控原理常用计算（二阶系统指标、阻尼比反算、稳态误差系数、根轨迹渐近线）
   ============================================================ */
(function (global) {
  'use strict';

  var state = {
    zeta: 0.707,
    wn: 1,
    sigma: 5,
    type: 1,        // 系统型号 0/1/2
    input: 'step',  // step | ramp | accel
    K: 10
  };

  /* ---------------- 计算 ---------------- */

  /* 二阶系统性能指标（欠阻尼精准公式；临界/过阻尼时无振荡指标，返回 undefined 展示为 —） */
  function secondOrder(zeta, wn) {
    var out = { zeta: zeta, wn: wn };
    if (!(zeta > 0) || !(wn > 0)) return out;

    if (zeta < 1) {
      var sq = Math.sqrt(1 - zeta * zeta);
      out.sigma = Math.exp(-Math.PI * zeta / sq) * 100;      // 超调量 %
      out.tp = Math.PI / (wn * sq);                          // 峰值时间
      out.tr = (Math.PI - Math.acos(zeta)) / (wn * sq);      // 上升时间
      out.td = (1 + 0.7 * zeta) / wn;                        // 延迟时间（近似）
      out.ts5 = 3 / (zeta * wn);                             // 调节时间 ±5%（包络近似）
      out.ts2 = 4 / (zeta * wn);                             // 调节时间 ±2%（包络近似）
      out.wd = wn * sq;                                      // 阻尼振荡角频率
      out.beta = Math.acos(zeta) * 180 / Math.PI;            // 闭环极点与负实轴夹角
      out.osc = true;
    } else {
      out.sigma = 0;
      out.tp = undefined;
      out.tr = undefined;
      out.td = undefined;
      out.ts5 = undefined;
      out.ts2 = undefined;
      out.wd = undefined;
      out.beta = 0;
      out.osc = false;
    }
    return out;
  }

  /* 由超调量反算阻尼比 */
  function zetaFromSigma(sigma) {
    var s = sigma / 100;
    if (!(s > 0) || s >= 1) return null;
    var l = Math.log(s);
    return -l / Math.sqrt(Math.PI * Math.PI + l * l);
  }

  /* 稳态误差系数与稳态误差（胡寿松《自动控制原理》标准单位输入口径：
     单位阶跃 r(t)=1(t) → ess=1/(1+Kp)；
     单位斜坡 r(t)=t    → ess=1/Kv；
     单位加速度 r(t)=½t² → ess=1/Ka） */
  function steadyError(type, input, K) {
    K = Number(K);
    if (!isFinite(K) || K <= 0) return { kind: '请填写正数开环增益 K', ess: '—' };
    var ess = '—', kind = '';
    if (input === 'step') {
      kind = '位置误差系数 Kp';
      if (type === 0) ess = (1 / (1 + K)).toFixed(4);
      else ess = '0';
    } else if (input === 'ramp') {
      kind = '速度误差系数 Kv';
      if (type === 0) ess = '∞（无法跟踪）';
      else if (type === 1) ess = (1 / K).toFixed(4);
      else ess = '0';
    } else {
      kind = '加速度误差系数 Ka（r(t)=½t²）';
      if (type <= 1) ess = '∞（无法跟踪）';
      else if (type === 2) ess = (1 / K).toFixed(4);
      else ess = '0';
    }
    return { kind: kind, ess: ess };
  }

  function fmt(v, digits) {
    if (v === undefined || v === null || v === '') return '—';
    if (typeof v === 'string') return v;
    if (!isFinite(v)) return v > 0 ? '∞' : '−∞';
    var d = digits === undefined ? 3 : digits;
    return Number(v).toFixed(d).replace(/\.?0+$/, '') || '0';
  }

  function secondOrderResultHtml(r) {
    var tip = r.osc === false
      ? 'ζ ≥ 1 时系统为临界/过阻尼（无振荡、无超调，欠阻尼包络公式不再适用）。'
      : (r.zeta < 0.4 ? '⚠ ζ 偏小，超调较大、振荡明显。' :
         r.zeta > 0.8 ? '⚠ ζ 偏大，响应偏慢、超调很小。' :
         '✓ ζ 在 0.4~0.8 之间，是工程上比较舒服的区间（0.707 最优）。');
    return '<div class="grid g3 mt12" style="gap:12px">'
      +   '<div class="stat"><div class="stat-val" style="color:var(--amber)">'
      +     fmt(r.sigma, 2) + (r.sigma !== undefined ? '<span class="small faint">%</span>' : '')
      +     '</div><div class="stat-cap">超调量 σ%</div></div>'
      +   '<div class="stat"><div class="stat-val">' + fmt(r.tp, 3)
      +     '</div><div class="stat-cap">峰值时间 tp (s)</div></div>'
      +   '<div class="stat"><div class="stat-val">' + fmt(r.tr, 3)
      +     '</div><div class="stat-cap">上升时间 tr (s)</div></div>'
      +   '<div class="stat"><div class="stat-val">' + fmt(r.ts5, 3)
      +     '</div><div class="stat-cap">调节时间 ts ±5%</div></div>'
      +   '<div class="stat"><div class="stat-val">' + fmt(r.ts2, 3)
      +     '</div><div class="stat-cap">调节时间 ts ±2%</div></div>'
      +   '<div class="stat"><div class="stat-val">' + fmt(r.wd, 3)
      +     '</div><div class="stat-cap">阻尼振荡频率 ωd</div></div>'
      + '</div>'
      + '<div class="small faint mt12">' + tip + '</div>';
  }

  function sigmaResultHtml(zBack) {
    return '<div class="stat-val" style="color:var(--accent)">' + (zBack ? zBack.toFixed(4) : '—') + '</div>'
      + '<div class="stat-cap">所需阻尼比 ζ</div>';
  }

  function sigmaHintHtml(zBack) {
    return zBack
      ? '即闭环极点在 s 平面上与负实轴的夹角 β ≈ ' + (Math.acos(Math.min(1, zBack)) * 180 / Math.PI).toFixed(1) + '°'
      : '请输入 0~100 之间的数值';
  }

  function steadyResultHtml(se) {
    return '<div class="stat"><div class="stat-val" style="color:var(--red)">' + UI.esc(fmt(se.ess))
      +   '</div><div class="stat-cap">稳态误差 ess</div></div>'
      + '<div class="stat"><div class="stat-val" style="font-size:14px;font-weight:600">' + UI.esc(se.kind)
      +   '</div><div class="stat-cap">依据</div></div>';
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    var r = secondOrder(state.zeta, state.wn);
    var zBack = zetaFromSigma(state.sigma);
    var se = steadyError(state.type, state.input, state.K);

    var html = ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>🧮 自控计算器</h3>'
      +     '<span class="spacer"></span>'
      +     '<span class="tiny faint">输入即算，局部实时刷新不丢焦点</span>'
      +   '</div>'

      /* 二阶系统 */
      +   '<div class="grid g2" style="gap:16px">'
      +     '<div class="field"><label for="cZeta">阻尼比 ζ</label>'
      +       '<input class="input" id="cZeta" type="number" step="0.01" min="0.01" value="' + state.zeta + '" /></div>'
      +     '<div class="field"><label for="cWn">无阻尼自然频率 ωn (rad/s)</label>'
      +       '<input class="input" id="cWn" type="number" step="0.1" min="0.01" value="' + state.wn + '" /></div>'
      +   '</div>'
      +   '<div id="cSecondOut">' + secondOrderResultHtml(r) + '</div>'
      + '</div>'

      /* 反算阻尼比 */
      + '<div class="card">'
      +   '<div class="card-head"><h3>↩️ 由超调量反算阻尼比</h3></div>'
      +   '<div class="row" style="gap:10px">'
      +     '<div class="field" style="flex:1"><label for="cSigma">期望超调量 σ%</label>'
      +       '<input class="input" id="cSigma" type="number" step="0.5" min="0.1" max="99" value="' + state.sigma + '" /></div>'
      +     '<div class="stat" id="cSigmaOut" style="flex:1;padding-top:16px">' + sigmaResultHtml(zBack) + '</div>'
      +   '</div>'
      +   '<div class="small faint mt8" id="cSigmaHint">' + sigmaHintHtml(zBack) + '</div>'
      + '</div>'

      /* 稳态误差 */
      + '<div class="card">'
      +   '<div class="card-head"><h3>📐 稳态误差速查</h3>'
      +     '<span class="spacer"></span><span class="tiny faint">标准单位输入口径</span>'
      +   '</div>'
      +   '<div class="grid g3" style="gap:14px">'
      +     '<div class="field"><label for="cType">系统型号</label>'
      +       '<select class="select" id="cType">'
      +         '<option value="0"' + (state.type === 0 ? ' selected' : '') + '>0 型</option>'
      +         '<option value="1"' + (state.type === 1 ? ' selected' : '') + '>I 型</option>'
      +         '<option value="2"' + (state.type === 2 ? ' selected' : '') + '>II 型</option>'
      +       '</select></div>'
      +     '<div class="field"><label for="cInput">输入信号</label>'
      +       '<select class="select" id="cInput">'
      +         '<option value="step"' + (state.input === 'step' ? ' selected' : '') + '>单位阶跃 1(t)</option>'
      +         '<option value="ramp"' + (state.input === 'ramp' ? ' selected' : '') + '>单位斜坡 t</option>'
      +         '<option value="accel"' + (state.input === 'accel' ? ' selected' : '') + '>单位加速度 ½t²</option>'
      +       '</select></div>'
      +     '<div class="field"><label for="cK">开环增益 K</label>'
      +       '<input class="input" id="cK" type="number" step="1" min="0.01" value="' + state.K + '" /></div>'
      +   '</div>'
      +   '<div class="mt12 row" id="cSteadyOut" style="gap:16px">' + steadyResultHtml(se) + '</div>'
      +   '<div class="small faint mt8">0 型对阶跃有差、I 型对斜坡有差、II 型对加速度有差 —— 型号每加一级，能无差跟踪的信号就升一阶。</div>'
      + '</div>'

      /* 小抄 */
      + '<div class="card">'
      +   '<div class="card-head"><h3>📌 常用结论速记</h3></div>'
      +   '<div class="quote">'
      +     '<p class="mb8"><b>σ% 只与 ζ 有关</b>，与 ωn 无关 —— 想减小超调只能加阻尼。</p>'
      +     '<p class="mb8"><b>ts ≈ 3/(ζωn)</b> —— 想快，就同时提高 ζ 和 ωn（或让极点远离虚轴）。</p>'
      +     '<p class="mb8"><b>β = arccos ζ</b> —— 闭环极点与负实轴的夹角，等 ζ 线就是从原点出发的一束射线。</p>'
      +     '<p><b>ζ = 0.707 时 σ% ≈ 4.3%</b>，是工程上常说的「最佳阻尼比」。</p>'
      +   '</div>'
      + '</div>';

    /* 考研目标分拆解 + 常用工程单位换算器（v30） */
    var subs = (Store.data && Store.data.subjects) || [];
    var targets = (Store.data && Store.data.examTargets) || {};
    var sumTarget = 0;
    var targetRows = subs.map(function (s) {
      var full = (s.name.indexOf('英语') >= 0 || s.name.indexOf('政治') >= 0) ? 100 : 150;
      var defVal = full === 100 ? 75 : 120;
      var val = targets[s.id] !== undefined ? Number(targets[s.id]) : defVal;
      if (!isFinite(val)) val = defVal;
      sumTarget += val;
      var exs = ((Store.data && Store.data.exams) || []).filter(function (e) { return e.subjectId === s.id; });
      var avg = exs.length ? Math.round(exs.reduce(function (a, e) { return a + (Number(e.score) || 0); }, 0) / exs.length) : null;
      var gap = avg !== null ? (avg - val) : null;
      return '<div class="row" style="gap:8px;margin-bottom:8px">'
        + '<span class="small" style="min-width:96px">' + UI.esc((s.icon || '') + ' ' + s.name) + '</span>'
        + '<input class="input" type="number" min="0" max="' + full + '" step="1" data-t-score="' + UI.esc(s.id) + '" value="' + val + '" style="max-width:86px" />'
        + '<span class="tiny faint">/ ' + full + '</span>'
        + '<span class="spacer"></span>'
        + (gap !== null
            ? '<span class="tiny" style="color:' + (gap >= 0 ? 'var(--green)' : 'var(--amber)') + '">模考均 ' + avg + '（' + (gap >= 0 ? '+' : '') + gap + '）</span>'
            : '<span class="tiny faint">暂无模考</span>')
        + '</div>';
    }).join('');

    html += ''
      + '<div class="card">'
      +   '<div class="card-head"><h3>🎯 考研目标分拆解</h3>'
      +     '<span class="tag amber" id="tTargetSum">目标总分 ' + sumTarget + '</span>'
      +   '</div>'
      +   targetRows
      +   '<div class="tiny faint mt8">把目标总分拆到每一科，实时对照模考均分，一眼看清哪科最值得投入。</div>'
      + '</div>'
      + '<div class="card">'
      +   '<div class="card-head"><h3>🔄 工程常用换算器</h3><span class="tag gray">dB · 角度 · 频率</span></div>'
      +   '<div class="grid g2" style="gap:10px">'
      +     '<div class="field"><label for="tDbGain">线性幅值 |G| → 分贝 dB</label>'
      +       '<input class="input" id="tDbGain" type="number" step="0.1" min="0.0001" value="10" />'
      +       '<div class="tiny faint mt4" id="tDbOut">20·lg(10) = <b>20.00 dB</b></div></div>'
      +     '<div class="field"><label for="tDeg">角度 (°) → 弧度 (rad)</label>'
      +       '<input class="input" id="tDeg" type="number" step="5" value="45" />'
      +       '<div class="tiny faint mt4" id="tRadOut">45° = <b>0.7854 rad</b>（0.25π）</div></div>'
      +   '</div>'
      +   '<div class="grid g2 mt12" style="gap:10px">'
      +     '<div class="field"><label for="tFreq">频率 f (Hz) → ω & 周期 T</label>'
      +       '<input class="input" id="tFreq" type="number" step="1" min="0.001" value="50" />'
      +       '<div class="tiny faint mt4" id="tFreqOut">ω = <b>314.16 rad/s</b> · T = <b>20.00 ms</b></div></div>'
      +     '<div class="field"><label for="tTemp">摄氏度 (°C) → °F & K</label>'
      +       '<input class="input" id="tTemp" type="number" step="1" value="25" />'
      +       '<div class="tiny faint mt4" id="tTempOut"><b>77.0 °F</b> · <b>298.15 K</b></div></div>'
      +   '</div>'
      + '</div>';

    return html;
  }

  /* ---------------- 挂载（局部 DOM 更新，彻底解决 type="number" 敲字失焦） ---------------- */
  function mount() {
    var z = document.getElementById('cZeta');
    var w = document.getElementById('cWn');
    var s = document.getElementById('cSigma');
    var t = document.getElementById('cType');
    var i = document.getElementById('cInput');
    var k = document.getElementById('cK');

    function updateSecond() {
      var out = document.getElementById('cSecondOut');
      if (out) out.innerHTML = secondOrderResultHtml(secondOrder(state.zeta, state.wn));
    }
    function updateSigma() {
      var zb = zetaFromSigma(state.sigma);
      var out = document.getElementById('cSigmaOut');
      var hint = document.getElementById('cSigmaHint');
      if (out) out.innerHTML = sigmaResultHtml(zb);
      if (hint) hint.textContent = sigmaHintHtml(zb);
    }
    function updateSteady() {
      var out = document.getElementById('cSteadyOut');
      if (out) out.innerHTML = steadyResultHtml(steadyError(state.type, state.input, state.K));
    }

    if (z) z.oninput = function () {
      var v = parseFloat(z.value);
      if (isFinite(v) && v > 0) { state.zeta = v; updateSecond(); }
    };
    if (w) w.oninput = function () {
      var v = parseFloat(w.value);
      if (isFinite(v) && v > 0) { state.wn = v; updateSecond(); }
    };
    if (s) s.oninput = function () {
      var v = parseFloat(s.value);
      state.sigma = isFinite(v) ? v : 0;
      updateSigma();
    };
    if (t) t.onchange = function () { state.type = Number(t.value); updateSteady(); };
    if (i) i.onchange = function () { state.input = i.value; updateSteady(); };
    if (k) k.oninput = function () {
      var v = parseFloat(k.value);
      state.K = isFinite(v) ? v : 0;
      updateSteady();
    };

    /* 目标分拆解实时保存 */
    var tInputs = document.querySelectorAll('[data-t-score]');
    for (var idx = 0; idx < tInputs.length; idx++) {
      tInputs[idx].oninput = function () {
        var sid = this.getAttribute('data-t-score');
        var v = Math.max(0, Math.min(200, Number(this.value) || 0));
        Store.data.examTargets = Store.data.examTargets || {};
        Store.data.examTargets[sid] = v;
        Store.save();
        var sum = 0;
        var allIn = document.querySelectorAll('[data-t-score]');
        for (var j = 0; j < allIn.length; j++) sum += (Number(allIn[j].value) || 0);
        var badge = document.getElementById('tTargetSum');
        if (badge) badge.textContent = '目标总分 ' + sum;
      };
    }

    /* 工程换算器实时计算 */
    var dbIn = document.getElementById('tDbGain');
    if (dbIn) dbIn.oninput = function () {
      var g = parseFloat(dbIn.value);
      var out = document.getElementById('tDbOut');
      if (!out) return;
      if (!(g > 0)) { out.textContent = '线性幅值必须 > 0'; return; }
      var db = 20 * Math.log(g) / Math.LN10;
      out.innerHTML = '20·lg(' + g + ') = <b>' + db.toFixed(2) + ' dB</b>';
    };
    var degIn = document.getElementById('tDeg');
    if (degIn) degIn.oninput = function () {
      var dg = parseFloat(degIn.value);
      var out = document.getElementById('tRadOut');
      if (!out || !isFinite(dg)) return;
      var rad = dg * Math.PI / 180;
      out.innerHTML = dg + '° = <b>' + rad.toFixed(4) + ' rad</b>（' + (dg / 180).toFixed(2) + 'π）';
    };
    var fIn = document.getElementById('tFreq');
    if (fIn) fIn.oninput = function () {
      var f = parseFloat(fIn.value);
      var out = document.getElementById('tFreqOut');
      if (!out) return;
      if (!(f > 0)) { out.textContent = '频率必须 > 0'; return; }
      var om = 2 * Math.PI * f;
      var Tms = 1000 / f;
      out.innerHTML = 'ω = <b>' + om.toFixed(2) + ' rad/s</b> · T = <b>' + (Tms >= 1000 ? (Tms / 1000).toFixed(3) + ' s' : Tms.toFixed(2) + ' ms') + '</b>';
    };
    var tmpIn = document.getElementById('tTemp');
    if (tmpIn) tmpIn.oninput = function () {
      var c = parseFloat(tmpIn.value);
      var out = document.getElementById('tTempOut');
      if (!out || !isFinite(c)) return;
      out.innerHTML = '<b>' + (c * 9 / 5 + 32).toFixed(1) + ' °F</b> · <b>' + (c + 273.15).toFixed(2) + ' K</b>';
    };
  }

  global.Tools = {
    render: render,
    mount: mount,
    secondOrder: secondOrder,
    zetaFromSigma: zetaFromSigma,
    steadyError: steadyError
  };
})(window);
