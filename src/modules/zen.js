/* ============================================================
   zen.js — 全屏禅意沉浸专注模式 + 四通道合成环境音 + 4-7-8 呼吸引导
   纯前端 Web Audio API 实时合成（零外部音频文件依赖，离线 100% 可用）
   ============================================================ */
(function (global) {
  'use strict';

  var SOUNDS = [
    { id: 'off',  icon: '🔇', name: '静音' },
    { id: 'pink', icon: '🌊', name: '粉红噪音' },
    { id: 'rain', icon: '🌧️', name: '窗外细雨' },
    { id: 'cafe', icon: '☕', name: '暖频底噪' },
    { id: 'wind', icon: '🍃', name: '林间微风' }
  ];

  var _open = false;
  var _tickTimer = null;
  var _breathMode = false;
  var _breathTimer = null;
  var _breathSec = 0;

  /* 音频引擎状态 */
  var audio = {
    ctx: null,
    src: null,
    lfo: null,
    gain: null,
    sound: 'off',
    volume: 0.35
  };

  function stopAudio() {
    try {
      if (audio.src) { audio.src.stop(); audio.src.disconnect(); audio.src = null; }
      if (audio.lfo) { audio.lfo.stop(); audio.lfo.disconnect(); audio.lfo = null; }
      if (audio.gain) { audio.gain.disconnect(); audio.gain = null; }
    } catch (e) {}
  }

  function startAudio(kind) {
    stopAudio();
    audio.sound = kind || 'off';
    if (audio.sound === 'off') return;
    try {
      var Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return;
      if (!audio.ctx) audio.ctx = new Ctx();
      var ctx = audio.ctx;
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();

      var size = 3 * ctx.sampleRate;
      var buf = ctx.createBuffer(1, size, ctx.sampleRate);
      var ch = buf.getChannelData(0);
      var last = 0, b0 = 0, b1 = 0, b2 = 0;

      for (var i = 0; i < size; i++) {
        var white = Math.random() * 2 - 1;
        if (audio.sound === 'pink') {
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          ch[i] = (b0 + b1 + b2 + white * 0.02) * 1.4;
        } else if (audio.sound === 'rain') {
          /* 雨声：高频白噪叠轻微颗粒感 */
          last = 0.72 * last + 0.28 * white;
          ch[i] = last * 0.9 + (Math.random() > 0.996 ? white * 0.65 : 0);
        } else if (audio.sound === 'cafe') {
          /* 咖啡馆/图书馆暖频：布朗噪基底 */
          last = (last + 0.025 * white) / 1.025;
          ch[i] = last * 3.8;
        } else {
          /* 林间微风：温和粉红基底交给滤波器与 LFO 调制 */
          last = (last + 0.04 * white) / 1.04;
          ch[i] = last * 2.6;
        }
      }

      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      var filter = ctx.createBiquadFilter();
      if (audio.sound === 'rain') {
        filter.type = 'bandpass';
        filter.frequency.value = 1400;
        filter.Q.value = 0.6;
      } else if (audio.sound === 'cafe') {
        filter.type = 'lowpass';
        filter.frequency.value = 340;
      } else if (audio.sound === 'wind') {
        filter.type = 'bandpass';
        filter.frequency.value = 480;
        filter.Q.value = 1.4;
        var lfo = ctx.createOscillator();
        var lfoGain = ctx.createGain();
        lfo.frequency.value = 0.12; /* 约 8 秒一次自然起伏 */
        lfoGain.gain.value = 260;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        audio.lfo = lfo;
      } else {
        filter.type = 'lowpass';
        filter.frequency.value = 1800;
      }

      var g = ctx.createGain();
      g.gain.value = Math.max(0, Math.min(1, audio.volume)) * 0.28;
      src.connect(filter);
      filter.connect(g);
      g.connect(ctx.destination);
      src.start();
      audio.src = src;
      audio.gain = g;
    } catch (e) {}
  }

  function setVolume(v) {
    audio.volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (audio.gain) {
      try { audio.gain.gain.value = audio.volume * 0.28; } catch (e) {}
    }
  }

  /* 4-7-8 呼吸引导状态机：吸气 4s -> 屏息 7s -> 呼气 8s（19s 一循环） */
  function breathPhase(sec) {
    var s = sec % 19;
    if (s < 4) return { cls: 'inhale', label: '深吸气', rem: 4 - s };
    if (s < 11) return { cls: 'hold', label: '轻屏息', rem: 11 - s };
    return { cls: 'exhale', label: '慢呼气', rem: 19 - s };
  }

  function stopBreath() {
    clearInterval(_breathTimer);
    _breathTimer = null;
    _breathMode = false;
  }

  function updateBreathDom() {
    var orb = document.getElementById('zenBreathOrb');
    var tip = document.getElementById('zenBreathTip');
    if (!orb) return;
    var p = breathPhase(_breathSec);
    orb.className = 'zen-breath-orb ' + p.cls;
    orb.textContent = p.label + ' ' + p.rem + 's';
    if (tip) tip.textContent = '4-7-8 放松呼吸法 · 吸 4 秒 → 屏 7 秒 → 呼 8 秒（缓解焦虑与眼疲劳）';
  }

  function renderOverlay() {
    var host = document.getElementById('zenOverlay');
    if (!host) {
      host = document.createElement('div');
      host.id = 'zenOverlay';
      host.className = 'zen-overlay';
      host.setAttribute('role', 'dialog');
      host.setAttribute('aria-label', '禅意沉浸专注模式');
      document.body.appendChild(host);
    }
    var Pom = global.Pomodoro;
    if (Pom) Pom.init();
    var st = Pom ? Pom.state : { remain: 1500, mode: 'work', running: false };
    var total = Pom ? Pom.totalSec() : 1500;
    var pct = 1 - (st.remain / Math.max(1, total));
    var lbl = Pom ? Pom.targetLabel() : '专注';

    var centerHtml = _breathMode
      ? ('<div class="zen-breath-orb inhale" id="zenBreathOrb">深吸气 4s</div>'
        + '<div class="small faint" id="zenBreathTip">4-7-8 放松呼吸法 · 吸 4 秒 → 屏 7 秒 → 呼 8 秒</div>'
        + '<button type="button" class="btn sm" data-zen="toggleBreath">回到倒计时</button>')
      : ('<div class="tag ' + (st.mode === 'work' ? 'amber' : 'teal') + '" id="zenModeTag">'
          + (st.mode === 'work' ? '🍅 专注中 · ' : '☕ 休息中 · ') + UI.esc(lbl) + '</div>'
        + '<div class="zen-clock" id="zenClock">' + UI.hhmm(st.remain) + '</div>'
        + '<div style="width:100%;max-width:340px">' + UI.bar(pct, st.mode === 'work' ? 'var(--accent)' : 'var(--teal)', 'thick') + '</div>'
        + '<div class="row center" style="justify-content:center;gap:10px;margin-top:6px">'
        +   '<button type="button" class="btn primary" data-zen="toggleRun" id="zenRunBtn">'
        +     (st.running ? '⏸ 暂停' : '▶ 开始专注') + '</button>'
        +   '<button type="button" class="btn ghost" data-zen="reset">重置</button>'
        +   '<button type="button" class="btn ghost" data-zen="skip">跳过</button>'
        +   '<button type="button" class="btn ghost" data-zen="toggleBreath">🫁 呼吸引导</button>'
        + '</div>');

    host.innerHTML = ''
      + '<div class="zen-top">'
      +   '<span class="small faint">🧘 禅意沉浸模式 · <kbd>空格</kbd> 开始/暂停 · <kbd>Esc</kbd> 退出</span>'
      +   '<button type="button" class="btn sm" data-zen="close">✕ 退出沉浸</button>'
      + '</div>'
      + '<div class="zen-center">' + centerHtml + '</div>'
      + '<div class="zen-bottom">'
      +   '<div class="zen-sound-grid">'
      +     SOUNDS.map(function (s) {
              return '<button type="button" class="chip' + (audio.sound === s.id ? ' active' : '')
                + '" data-zen-sound="' + s.id + '">' + s.icon + ' ' + s.name + '</button>';
            }).join('')
      +   '</div>'
      +   (audio.sound !== 'off'
            ? '<div class="row center" style="justify-content:center;gap:10px">'
              + '<span class="tiny faint">音量</span>'
              + '<input type="range" id="zenVol" min="0" max="100" value="' + Math.round(audio.volume * 100)
              + '" style="width:160px" aria-label="环境音音量" />'
              + '</div>'
            : '')
      +   '<div class="row" style="gap:8px">'
      +     '<input class="input" id="zenNoteInput" placeholder="脑子里闪过杂念？写一句回车存进速记，别打断专注…" />'
      +     '<button type="button" class="icon-btn voice-btn" data-voice-for="zenNoteInput" data-voice-mode="append" title="语音闪记" aria-label="语音闪记">🎤</button>'
      +     '<button type="button" class="btn sm" data-zen="saveNote">闪记</button>'
      +   '</div>'
      + '</div>';

    var vol = document.getElementById('zenVol');
    if (vol) {
      vol.oninput = function () { setVolume(Number(vol.value) / 100); };
    }
    var ni = document.getElementById('zenNoteInput');
    if (ni) {
      ni.onkeydown = function (e) {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter' && ni.value.trim()) {
          e.preventDefault();
          saveZenNote();
        }
      };
    }
    if (_breathMode) updateBreathDom();
  }

  function saveZenNote() {
    var ni = document.getElementById('zenNoteInput');
    if (!ni || !ni.value.trim()) return;
    var txt = ni.value.trim();
    Store.data.notes.push({
      id: Store.uid('nt'),
      date: Store.dateStr(),
      time: UI.nowTime(),
      content: txt,
      tags: ['专注闪记'],
      createdAt: Date.now()
    });
    Store.save();
    ni.value = '';
    UI.toast('已记入灵感速记，继续专注', 'ok');
  }

  function syncClockDom() {
    if (!_open || _breathMode || !global.Pomodoro) return;
    var st = Pomodoro.state;
    var clk = document.getElementById('zenClock');
    if (clk) clk.textContent = UI.hhmm(st.remain);
    var btn = document.getElementById('zenRunBtn');
    if (btn) btn.textContent = st.running ? '⏸ 暂停' : '▶ 开始专注';
  }

  function onClick(e) {
    if (!_open) return;
    var host = document.getElementById('zenOverlay');
    if (!host || !host.contains(e.target)) return;

    var snd = e.target.closest('[data-zen-sound]');
    if (snd) {
      startAudio(snd.getAttribute('data-zen-sound'));
      renderOverlay();
      return;
    }
    var btn = e.target.closest('[data-zen]');
    if (!btn) return;
    var act = btn.getAttribute('data-zen');
    if (act === 'close') { close(); return; }
    if (act === 'saveNote') { saveZenNote(); return; }
    if (act === 'toggleBreath') {
      if (_breathMode) {
        stopBreath();
      } else {
        _breathMode = true;
        _breathSec = 0;
        clearInterval(_breathTimer);
        _breathTimer = setInterval(function () { _breathSec += 1; updateBreathDom(); }, 1000);
      }
      renderOverlay();
      return;
    }
    if (!global.Pomodoro) return;
    if (act === 'toggleRun') {
      if (Pomodoro.state.running) Pomodoro.pause(); else Pomodoro.start();
      renderOverlay();
    } else if (act === 'reset') {
      Pomodoro.reset(false);
      renderOverlay();
    } else if (act === 'skip') {
      Pomodoro.finish();
      renderOverlay();
    }
  }

  function onKey(e) {
    if (!_open) return;
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    var tag = (e.target && e.target.tagName ? e.target.tagName : '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      if (global.Pomodoro) {
        if (Pomodoro.state.running) Pomodoro.pause(); else Pomodoro.start();
        renderOverlay();
      }
    }
  }

  function open(opts) {
    opts = opts || {};
    if (opts.target && global.Pomodoro && !Pomodoro.state.running) {
      Pomodoro.setTarget(opts.target);
    }
    if (_open) { renderOverlay(); return; }
    _open = true;
    _breathMode = !!opts.breath;
    renderOverlay();
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    _tickTimer = setInterval(syncClockDom, 250);
    if (_breathMode) {
      _breathSec = 0;
      _breathTimer = setInterval(function () { _breathSec += 1; updateBreathDom(); }, 1000);
    }
    if (opts.autoStart && global.Pomodoro && !Pomodoro.state.running) {
      Pomodoro.start();
      renderOverlay();
    }
  }

  function close() {
    if (!_open) return;
    _open = false;
    stopBreath();
    stopAudio();
    audio.sound = 'off';
    clearInterval(_tickTimer);
    _tickTimer = null;
    document.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    var host = document.getElementById('zenOverlay');
    if (host && host.parentNode) host.parentNode.removeChild(host);
    if (global.App && App.refresh) App.refresh();
  }

  global.Zen = {
    open: open,
    close: close,
    isOpen: function () { return _open; },
    SOUNDS: SOUNDS,
    __breathPhase: breathPhase
  };
})(window);
