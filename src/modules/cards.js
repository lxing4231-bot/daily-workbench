/* ============================================================
   cards.js — SM-2 间隔重复闪卡记忆系统（Anki-lite）
   支持 4 档记忆评分、自动计算下次复习日、键盘 1~4 极速刷卡、公式一键转卡
   ============================================================ */
(function (global) {
  'use strict';

  function D() { return Store.data; }

  var uiState = {
    subject: '全部',
    flipped: false,
    reviewedToday: 0,
    manageOpen: false
  };

  var SEED_CARDS = [
    { subject: '高等数学', front: 'x → 0 时，x − sin x 与 x − tan x 的等价无穷小分别是？', back: 'x − sin x ~ (1/6)x³\nx − tan x ~ −(1/3)x³\n（泰勒展开前三项必背！）' },
    { subject: '高等数学', front: '泰勒展开中，ln(1+x) 和 e^x 的前三项展开式？', back: 'e^x = 1 + x + x²/2! + x³/3! + o(x³)\nln(1+x) = x − x²/2 + x³/3 + o(x³)' },
    { subject: '线性代数', front: 'n 阶实对称矩阵最重要的 3 条性质是什么？', back: '1. 特征值全为实数\n2. 不同特征值对应的特征向量正交\n3. 必存在正交矩阵 Q 使 QᵀAQ = Λ（一定可正交对角化）' },
    { subject: '概率论', front: '随机变量 X ~ N(μ, σ²)，Y = aX + b (a≠0) 服从什么分布？', back: 'Y ~ N(aμ + b, a²σ²)\n注意：方差系数是 a² 不是 a！' },
    { subject: '自动控制原理', front: '欠阻尼二阶系统工程最佳阻尼比 ζ 及对应超调量 σ%？', back: 'ζ = √2/2 ≈ 0.707\nσ% = e^(−π) × 100% ≈ 4.32%' },
    { subject: '自动控制原理', front: 'PID 控制器中 P、I、D 各自的主要作用与副作用？', back: 'P（比例）：加快响应、减小稳态误差，过大易振荡\nI（积分）：彻底消除阶跃稳态误差，降低系统稳定裕度\nD（微分）：增加阻尼、减小超调，但放大高频噪声' },
    { subject: '自动控制原理', front: '奈奎斯特稳定判据公式 Z = P − 2N 中各字母含义？', back: 'Z：闭环右半平面极点数（Z=0 才稳定）\nP：开环右半平面极点数\nN：ω 从 0→+∞ 时奈氏曲线逆时针包围 (−1, j0) 的净圈数' },
    { subject: '英语一', front: '考研大作文高频高级替换词：「越来越重要」怎么表达？', back: 'assume growing significance / play an increasingly pivotal role / be of paramount importance' },
    { subject: '英语一', front: '阅读常见熟词僻义：address / harbor / modest / compromise', back: 'address：解决、应对（问题）\nharbor：怀有（想法/偏见）\nmodest：适度的、不太大的\ncompromise：损害、危及（安全/健康）' },
    { subject: '政治', front: '唯物辩证法的总观点（总特征）与实质核心分别是？', back: '总特征：联系的观点、发展的观点\n实质和核心：对立统一规律（矛盾规律）' }
  ];

  /* 标准 SM-2 间隔重复算法（q: 1=重来 2=困难 3=良好 4=简单） */
  function sm2Review(card, q, todayStr) {
    var today = todayStr || Store.dateStr();
    var ease = Math.max(1.3, Number(card.ease) || 2.5);
    var interval = Math.max(0, Math.round(Number(card.interval) || 0));
    var reps = Math.max(0, Math.round(Number(card.reps) || 0));

    if (q === 1) {
      reps = 0;
      interval = 0;
      ease = Math.max(1.3, Math.round((ease - 0.2) * 100) / 100);
      card.due = today; /* 重来：留在今日队列继续巩固 */
    } else if (q === 2) {
      reps = Math.max(1, reps);
      interval = reps <= 1 ? 1 : Math.max(1, Math.round(interval * 1.2));
      ease = Math.max(1.3, Math.round((ease - 0.15) * 100) / 100);
      card.due = Store.addDays(today, interval);
    } else if (q === 3) {
      reps += 1;
      if (reps === 1) interval = 1;
      else if (reps === 2) interval = 6;
      else interval = Math.max(1, Math.round(interval * ease));
      card.due = Store.addDays(today, interval);
    } else {
      reps += 1;
      interval = reps === 1 ? 4 : Math.max(6, Math.round(Math.max(4, interval) * ease * 1.3));
      ease = Math.min(3.0, Math.round((ease + 0.15) * 100) / 100);
      card.due = Store.addDays(today, interval);
    }

    card.ease = ease;
    card.interval = interval;
    card.reps = reps;
    card.lastReviewedAt = Date.now();
    card.updatedAt = Date.now();
    return card;
  }

  function previewNextInterval(card, q) {
    var clone = { ease: card.ease, interval: card.interval, reps: card.reps };
    sm2Review(clone, q, Store.dateStr());
    if (clone.interval === 0) return '稍后重练';
    return clone.interval + ' 天后';
  }

  function dueCards() {
    var today = Store.dateStr();
    return (D().flashcards || []).filter(function (c) {
      if (uiState.subject !== '全部' && c.subject !== uiState.subject) return false;
      return !c.due || c.due <= today;
    }).sort(function (a, b) {
      return (a.lastReviewedAt || 0) - (b.lastReviewedAt || 0);
    });
  }

  function subjectsList() {
    var set = {};
    (D().flashcards || []).forEach(function (c) { if (c.subject) set[c.subject] = true; });
    return ['全部'].concat(Object.keys(set));
  }

  function cardModal(editCard, prefill) {
    var isEdit = !!(editCard && editCard.id);
    prefill = prefill || {};
    var subs = (D().subjects || []).map(function (s) { return s.name; });
    UI.modal({
      title: isEdit ? '编辑闪卡' : '新建记忆闪卡',
      sub: '正面写问题/触发词，背面写答案与易错提醒',
      wide: true,
      fields: [
        { name: 'subject', label: '所属科目', type: 'text', required: true, full: true,
          value: isEdit ? (editCard.subject || '') : (prefill.subject || subs[0] || '自动控制原理'),
          placeholder: '例：高等数学 / 自动控制原理 / 英语一' },
        { name: 'front', label: '正面（问题 / 公式名）', type: 'textarea', required: true, full: true, rows: 3,
          value: isEdit ? (editCard.front || '') : (prefill.front || ''),
          placeholder: '写一个能在 10 秒内尝试回忆的问题' },
        { name: 'back', label: '背面（答案 / 推导要点）', type: 'textarea', required: true, full: true, rows: 4,
          value: isEdit ? (editCard.back || '') : (prefill.back || ''),
          placeholder: '写出关键结论、条件与避坑点' }
      ],
      submitText: isEdit ? '保存修改' : '加入闪卡库',
      onSubmit: function (v) {
        if (isEdit) {
          editCard.subject = v.subject;
          editCard.front = v.front;
          editCard.back = v.back;
          editCard.updatedAt = Date.now();
          Store.save(); App.refresh(); UI.toast('闪卡已更新', 'ok');
        } else {
          D().flashcards.push({
            id: Store.uid('fc'),
            subject: v.subject,
            front: v.front,
            back: v.back,
            ease: 2.5,
            interval: 0,
            reps: 0,
            due: Store.dateStr(),
            lastReviewedAt: 0,
            createdAt: Date.now()
          });
          Store.save(); App.refresh(); UI.toast('已添加到闪卡记忆库', 'ok');
        }
      }
    });
  }

  function importSeedCards() {
    var exist = {};
    (D().flashcards || []).forEach(function (c) { exist[c.front] = true; });
    var added = 0;
    var today = Store.dateStr();
    SEED_CARDS.forEach(function (s) {
      if (exist[s.front]) return;
      D().flashcards.push({
        id: Store.uid('fc'),
        subject: s.subject,
        front: s.front,
        back: s.back,
        ease: 2.5,
        interval: 0,
        reps: 0,
        due: today,
        lastReviewedAt: 0,
        createdAt: Date.now()
      });
      added += 1;
    });
    if (added > 0) {
      Store.save();
      if (global.App && App.refresh) App.refresh();
      UI.toast('已导入 ' + added + ' 张精选考研闪卡', 'ok');
    } else {
      UI.toast('精选闪卡都已在库里啦');
    }
  }

  function addFromFormula(f) {
    if (!f) return;
    var front = '请写出「' + f.name + '」的表达式及适用条件';
    var exist = (D().flashcards || []).some(function (c) { return c.front === front; });
    if (exist) { UI.toast('这条公式已经在闪卡库里了'); return; }
    D().flashcards.push({
      id: Store.uid('fc'),
      subject: f.subject || '公式',
      front: front,
      back: f.expr + (f.note ? '\n\n备注：' + f.note : ''),
      ease: 2.5,
      interval: 0,
      reps: 0,
      due: Store.dateStr(),
      lastReviewedAt: 0,
      createdAt: Date.now()
    });
    Store.save();
    UI.toast('已一键转为 SM-2 记忆闪卡', 'ok');
    App.refresh();
  }

  function render() {
    var all = D().flashcards || [];
    var due = dueCards();
    var subs = subjectsList();
    var cur = due[0] || null;
    var mastered = all.filter(function (c) { return (c.interval || 0) >= 6; }).length;

    var headCard = ''
      + '<div class="card">'
      +   '<div class="card-head">'
      +     '<h3>🃏 艾宾浩斯智能闪卡（SM-2）</h3>'
      +     '<span class="tag ' + (due.length ? 'amber' : 'green') + '">待复习 ' + due.length + '</span>'
      +     '<span class="spacer"></span>'
      +     '<button type="button" class="icon-btn" data-fc="importSeed">✨ 精选词卡</button>'
      +     '<button type="button" class="icon-btn" data-fc="toggleManage">' + (uiState.manageOpen ? '返回刷卡' : '管理卡片（' + all.length + '）') + '</button>'
      +     '<button type="button" class="btn primary sm" data-fc="add">＋ 新建闪卡</button>'
      +   '</div>'
      +   '<div class="grid g4 mb12" style="gap:10px">'
      +     '<div class="stat"><div class="stat-val" style="font-size:20px;color:var(--amber)">' + due.length + '</div><div class="stat-cap">今日待复习</div></div>'
      +     '<div class="stat"><div class="stat-val" style="font-size:20px;color:var(--accent)">' + uiState.reviewedToday + '</div><div class="stat-cap">本次已刷</div></div>'
      +     '<div class="stat"><div class="stat-val" style="font-size:20px;color:var(--green)">' + mastered + '</div><div class="stat-cap">已入长时记忆</div></div>'
      +     '<div class="stat"><div class="stat-val" style="font-size:20px">' + all.length + '</div><div class="stat-cap">总卡片数</div></div>'
      +   '</div>'
      +   (subs.length > 1
            ? '<div class="chips mb12">' + subs.map(function (s) {
                return '<button type="button" class="chip' + (uiState.subject === s ? ' active' : '')
                  + '" data-fc="sub" data-v="' + UI.esc(s) + '">' + UI.esc(s) + '</button>';
              }).join('') + '</div>'
            : '');

    if (uiState.manageOpen) {
      var list = all.filter(function (c) { return uiState.subject === '全部' || c.subject === uiState.subject; });
      headCard += list.length
        ? list.map(function (c) {
            var cid = UI.esc(c.id);
            return '<div class="item" style="margin-bottom:7px">'
              + '<div class="item-body">'
              +   '<div class="row wrap" style="gap:6px"><span class="tag gray">' + UI.esc(c.subject) + '</span>'
              +     '<span class="item-title">' + UI.esc(String(c.front || '').slice(0, 60)) + '</span></div>'
              +   '<div class="item-sub">下次复习：' + UI.esc(c.due || '今天') + ' · 间隔 ' + (c.interval || 0) + ' 天 · 难度因子 ' + (Number(c.ease) || 2.5).toFixed(2) + '</div>'
              + '</div>'
              + '<div class="item-actions" style="opacity:1">'
              +   '<button type="button" class="icon-btn" data-fc="edit" data-id="' + cid + '">改</button>'
              +   '<button type="button" class="icon-btn" data-fc="del" data-id="' + cid + '">删</button>'
              + '</div>'
              + '</div>';
          }).join('')
        : UI.empty('🃏', '还没有闪卡，点右上角「✨ 精选词卡」一键体验，或「＋ 新建闪卡」自己写一张');
    } else if (!all.length) {
      headCard += '<div class="empty"><span class="ico">🃏</span>'
        + '<div>用 SM-2 间隔重复算法记住易忘公式、单词与核心考点</div>'
        + '<div class="row center mt12" style="justify-content:center;gap:8px">'
        +   '<button type="button" class="btn primary sm" data-fc="importSeed">✨ 一键导入 10 张考研精选闪卡</button>'
        +   '<button type="button" class="btn sm" data-fc="add">＋ 自己建一张</button>'
        + '</div></div>';
    } else if (!cur) {
      headCard += '<div class="empty"><span class="ico">🎉</span>'
        + '<div class="bold" style="color:var(--green)">今天待复习的闪卡已全部清空！</div>'
        + '<div class="small faint mt8">系统会根据每张卡的遗忘曲线，在恰当的日子再次推给你。</div>'
        + '<div class="row center mt12" style="justify-content:center;gap:8px">'
        +   '<button type="button" class="btn sm" data-fc="add">＋ 再加新卡</button>'
        +   '<button type="button" class="btn sm ghost" data-fc="toggleManage">查看全部 ' + all.length + ' 张</button>'
        + '</div></div>';
    } else {
      headCard += '<div class="fc-stage">'
        + '<div class="fc-card' + (uiState.flipped ? ' flipped' : '') + '" data-fc="flip" role="button" tabindex="0">'
        +   '<div class="row mb12" style="width:100%"><span class="tag teal">' + UI.esc(cur.subject) + '</span>'
        +     '<span class="spacer"></span><span class="tiny faint">复习次数 ' + (cur.reps || 0) + ' · 剩余 ' + due.length + ' 张</span></div>'
        +   '<div class="fc-q">' + UI.esc(cur.front) + '</div>'
        +   (uiState.flipped
              ? '<div class="fc-a">' + UI.esc(cur.back) + '</div>'
              : '<div class="tiny faint mt16">点击卡片或按 <kbd>空格</kbd> 显示答案</div>')
        + '</div>'
        + '</div>';

      if (uiState.flipped) {
        headCard += '<div class="fc-rate-grid">'
          + '<button type="button" class="fc-rate-btn r1" data-fc="rate" data-q="1" data-id="' + UI.esc(cur.id) + '">'
          +   '<span class="bold" style="color:var(--red)">1 · 重来</span><span class="tiny faint">' + previewNextInterval(cur, 1) + '</span></button>'
          + '<button type="button" class="fc-rate-btn r2" data-fc="rate" data-q="2" data-id="' + UI.esc(cur.id) + '">'
          +   '<span class="bold" style="color:var(--amber)">2 · 困难</span><span class="tiny faint">' + previewNextInterval(cur, 2) + '</span></button>'
          + '<button type="button" class="fc-rate-btn r3" data-fc="rate" data-q="3" data-id="' + UI.esc(cur.id) + '">'
          +   '<span class="bold" style="color:var(--green)">3 · 良好</span><span class="tiny faint">' + previewNextInterval(cur, 3) + '</span></button>'
          + '<button type="button" class="fc-rate-btn r4" data-fc="rate" data-q="4" data-id="' + UI.esc(cur.id) + '">'
          +   '<span class="bold" style="color:var(--teal)">4 · 简单</span><span class="tiny faint">' + previewNextInterval(cur, 4) + '</span></button>'
          + '</div>';
      } else {
        headCard += '<div class="row center mt12" style="justify-content:center">'
          + '<button type="button" class="btn primary" data-fc="flip">显示答案（空格）</button>'
          + '</div>';
      }
    }

    headCard += '</div>';
    return headCard;
  }

  function handleClick(e) {
    var btn = e.target.closest('[data-fc]');
    if (!btn) return false;
    var act = btn.getAttribute('data-fc');
    var id = btn.getAttribute('data-id');

    if (act === 'add') { cardModal(); return true; }
    if (act === 'importSeed') { importSeedCards(); return true; }
    if (act === 'toggleManage') { uiState.manageOpen = !uiState.manageOpen; uiState.flipped = false; App.refresh(); return true; }
    if (act === 'sub') { uiState.subject = btn.getAttribute('data-v') || '全部'; uiState.flipped = false; App.refresh(); return true; }
    if (act === 'flip') { uiState.flipped = !uiState.flipped; App.refresh(); return true; }
    if (act === 'rate') {
      var q = Number(btn.getAttribute('data-q')) || 3;
      var c = (D().flashcards || []).filter(function (x) { return x.id === id; })[0];
      if (c) {
        sm2Review(c, q);
        uiState.reviewedToday += 1;
        uiState.flipped = false;
        Store.save();
        App.refresh();
      }
      return true;
    }
    if (act === 'edit') {
      var ec = (D().flashcards || []).filter(function (x) { return x.id === id; })[0];
      if (ec) cardModal(ec);
      return true;
    }
    if (act === 'del') {
      var dc = (D().flashcards || []).filter(function (x) { return x.id === id; })[0];
      if (!dc) return true;
      UI.confirm('删除这张闪卡？', function () {
        Store.toTrash('flashcard', dc);
        D().flashcards = D().flashcards.filter(function (x) { return x.id !== id; });
        Store.save(); App.refresh(); UI.toast('已移入回收站');
      });
      return true;
    }
    return false;
  }

  function handleKey(e) {
    if (uiState.manageOpen) return false;
    var tag = (e.target && e.target.tagName ? e.target.tagName : '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return false;
    var due = dueCards();
    if (!due.length) return false;
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      uiState.flipped = !uiState.flipped;
      App.refresh();
      return true;
    }
    if (uiState.flipped && ['1', '2', '3', '4'].indexOf(e.key) >= 0) {
      e.preventDefault();
      sm2Review(due[0], Number(e.key));
      uiState.reviewedToday += 1;
      uiState.flipped = false;
      Store.save();
      App.refresh();
      return true;
    }
    return false;
  }

  global.Cards = {
    render: render,
    handleClick: handleClick,
    handleKey: handleKey,
    addFromFormula: addFromFormula,
    cardModal: cardModal,
    importSeedCards: importSeedCards,
    sm2Review: sm2Review,
    dueCards: dueCards
  };
})(window);
