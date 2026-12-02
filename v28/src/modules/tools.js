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
  }

  global.Tools = {
    render: render,
    mount: mount,
    secondOrder: secondOrder,
    zetaFromSigma: zetaFromSigma,
    steadyError: steadyError
  };
})(window);
