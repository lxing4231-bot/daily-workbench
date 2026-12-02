/* ============================================================
   store.js — 数据层
   全部数据存 localStorage，键名前缀 aaaai.
   暴露 window.Store
   ============================================================ */
(function (global) {
  'use strict';

  var KEY = 'aaaai.db.v1';
  var THEME_KEY = 'aaaai.theme';
  var _seq = 0;

  /* ---------- 工具 ---------- */
  function uid(p) {
    _seq += 1;
    return (p || 'id') + Date.now().toString(36) + _seq.toString(36);
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function dateStr(d) {
    var t = d ? new Date(d) : new Date();
    return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate());
  }

  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '').trim());
    if (!m) return new Date(NaN);
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function isValidDate(d) {
    return d instanceof Date && !isNaN(d.getTime());
  }

  function addDays(s, n) {
    var d = parseDate(s);
    if (!isValidDate(d)) d = new Date();
    d.setDate(d.getDate() + (Number(n) || 0));
    return dateStr(d);
  }

  /* 两个日期相差的天数（a - b） */
  function dayDiff(a, b) {
    var da = parseDate(a), db = parseDate(b);
    if (!isValidDate(da) || !isValidDate(db)) return 0;
    var ms = da.getTime() - db.getTime();
    return Math.round(ms / 86400000);
  }

  function daysUntil(target) {
    var t = String(target || '').slice(0, 10);
    if (!t || !isValidDate(parseDate(t))) return 0;
    return dayDiff(t, dateStr());
  }

  function num(v, fb) {
    var n = Number(v);
    return isFinite(n) ? n : (fb || 0);
  }

  /* ---------- 默认数据 ---------- */
  function chapter(names) {
    return names.map(function (n) { return { id: uid('ch'), name: n, mastery: 0 }; });
  }

  function defaultDB() {
    return {
      version: 1,
      _updatedAt: 0,       // 数据版本时间戳，供云同步做冲突判断
      settings: {
        userName: '小宝',
        examDate: '2027-12-25',
        startDate: '2026-09-16',
        examName: '2027 考研初试',
        phase: '基础期',
        target: '',
        dailyGoalMin: 240,
        /* 课业每日目标（v21）：课业页的达标天数按它算，跟考研的 dailyGoalMin 各管各的 */
        workGoalMin: 60,
        pomodoroMin: 25,
        breakMin: 5,
        guideDismissed: false,
        /* 云同步配置（运行时状态另存，避免污染数据版本） */
        sync: {
          enabled: false,        // 是否开启自动同步
          token: '',             // GitHub token（仅 gist 权限）
          gistId: ''             // 数据所在的 gist id
        }
      },
      subjects: [
        {
          id: 's_math', name: '数学一', color: '#f5a623', icon: '∑',
          chapters: chapter([
            '函数·极限·连续', '一元函数微分学', '一元函数积分学',
            '多元函数微分学', '多元函数积分学', '无穷级数', '常微分方程',
            '行列式', '矩阵', '向量组', '线性方程组', '特征值与特征向量', '二次型',
            '随机事件与概率', '一维随机变量', '多维随机变量', '数字特征',
            '大数定律与中心极限定理', '数理统计', '参数估计'
          ])
        },
        {
          id: 's_eng', name: '英语一', color: '#4f8cff', icon: 'A',
          chapters: chapter([
            '核心词汇 5500', '长难句拆解', '阅读理解 Part A',
            '新题型', '翻译', '小作文', '大作文', '完形填空'
          ])
        },
        {
          id: 's_pol', name: '政治', color: '#f87171', icon: '★',
          chapters: chapter([
            '马原·哲学', '马原·政经', '马原·科社',
            '毛中特', '中国近现代史纲要', '思修与法基', '形势与政策'
          ])
        },
        {
          id: 's_pro', name: '专业课', color: '#a78bfa', icon: '⚙',
          chapters: chapter([
            '拉普拉斯变换与数学基础', '系统数学模型', '时域分析法',
            '根轨迹法', '频域分析法', '系统校正', '非线性系统',
            '采样控制系统', '状态空间分析法'
          ])
        }
      ],

      /* 任务：type = exam(备考) | life(杂事) */
      tasks: [],

      /* 番茄记录：{ id, date, minutes, kind:'exam'|'work', subjectId, workId, at }
         kind 省略 = exam（老记录一律算考研，历史统计一分不变） */
      pomodoros: [],

      /* 课业分类（v20）：课程作业 / 项目训练 / 竞赛 这些「非考研」的专注方向。
         故意跟 subjects 分开 —— subjects 上挂着掌握度、正确率、备考进度，
         课业时间混进去会把考研的统计口径搞脏 */
      works: [
        { id: 'w_hw', name: '课程作业', icon: '📝', color: '#5b8dff' },
        { id: 'w_proj', name: '项目训练', icon: '🛠', color: '#2dd4bf' },
        { id: 'w_race', name: '竞赛', icon: '🏆', color: '#f5a524' }
      ],

      /* 错题本（v23 起功能已下线：界面/搜索/周报里都没有入口了）
         —— 字段**必须保留**：老数据要能原样读回来，云同步的 JSON 形状也不能变。
         应用内只在「🗄 数据」面板显示条数，想彻底清空走清空数据 */
      mistakes: [],

      /* 里程碑 */
      milestones: [
        { id: uid('ms'), name: '基础期启动 · 大三上', date: '2026-09-16', done: false },
        { id: uid('ms'), name: '大三上期末', date: '2027-01-10', done: false },
        { id: uid('ms'), name: '寒假强化启动', date: '2027-01-20', done: false },
        { id: uid('ms'), name: '大三下期末', date: '2027-07-05', done: false },
        { id: uid('ms'), name: '暑假强化 · 真题启动', date: '2027-07-15', done: false },
        { id: uid('ms'), name: '目标院校确定', date: '2027-10-01', done: false },
        { id: uid('ms'), name: '初试 · 决战', date: '2027-12-25', done: false }
      ],

      /* 习惯打卡 */
      habits: [
        { id: uid('hb'), name: '早起', icon: '☀', log: {} },
        { id: uid('hb'), name: '背单词', icon: '📖', log: {} },
        { id: uid('hb'), name: '运动 30min', icon: '🏃', log: {} },
        { id: uid('hb'), name: '23:30 前睡', icon: '🌙', log: {} }
      ],

      /* 每日复盘 */
      reviews: [],

      /* 灵感 / 快速笔记 */
      notes: [],

      /* 自定义公式 */
      formulas: [],

      /* 自定义考点卡片 */
      cards: [],

      /* 回收站 */
      trash: [],

      /* 模考成绩 */
      exams: [],

      /* ============ 生活 ============ */

      /* 记账 */
      finance: {
        monthlyBudget: 2000,
        categories: ['餐饮', '交通', '学习', '娱乐', '购物', '医疗', '人情', '住宿', '其他'],
        records: []          // { id, date, type:'expense'|'income', amount, category, note }
      },

      /* 健康：睡眠 / 运动 / 体重 / 饮水 */
      health: {
        weightGoal: 0,
        logs: []             // { date, sleepAt, wakeAt, sleepMin, exerciseType, exerciseMin, weight, water }
      },

      /* 心情（每天一条） */
      moods: [],             // { date, score:1-5, note }

      /* 重要的日子：生日 / 纪念日 / 倒数日 */
      importantDates: [],    // { id, name, date, type, repeat:'yearly'|'once', note }

      /* ============ 记录 ============ */

      /* 日记 */
      diary: [],             // { id, date, time, mood, weather, content, tags, photos:[photoId] }
                             //   photos 只存 id，照片本体在 IndexedDB（见 src/photos.js），
                             //   所以照片不参与云同步；换设备会看到「在另一台设备上」的占位

      /* 书影音 */
      books: [],             // { id, title, author, status:'want'|'reading'|'done', progress, rating, note }

      /* 目标 / 愿望清单 */
      goals: [],             // { id, title, category, current, target, unit, deadline, done }

      /* ============ v30 增强模块 ============ */
      /* 间隔重复闪卡（SM-2） */
      flashcards: [],        // { id, subject, front, back, ease, interval, reps, due, lastReviewedAt }

      /* 今日时间块日程（Time-Blocking） */
      timeBlocks: [],        // { id, date, start, end, title, kind:'exam'|'work'|'life', subjectId, workId, done }

      /* 储蓄攒钱罐 */
      savings: [],           // { id, name, icon, target, saved, deadline, note, logs:[{date,amount,note}] }

      /* 记账快捷常记模板 */
      quickFin: [
        { id: 'qf_1', label: '🍚 食堂正餐', type: 'expense', amount: 15, category: '餐饮', note: '食堂' },
        { id: 'qf_2', label: '☕ 咖啡奶茶', type: 'expense', amount: 18, category: '餐饮', note: '饮品' },
        { id: 'qf_3', label: '🚇 地铁公交', type: 'expense', amount: 4,  category: '交通', note: '通勤' },
        { id: 'qf_4', label: '📚 资料打印', type: 'expense', amount: 10, category: '学习', note: '打印资料' }
      ],

      /* 考研各科目标分数（用于目标分倒推器） */
      examTargets: {}
    };
  }

  /* ---------- 内置公式库 ---------- */
  var BUILTIN_FORMULAS = [
    { id: 'f1', subject: '自动控制原理', name: '传递函数定义', expr: 'G(s) = C(s) / R(s)  (零初始条件)', note: '线性定常系统，输出拉氏变换与输入拉氏变换之比' },
    { id: 'f2', subject: '自动控制原理', name: '一阶系统调节时间', expr: 'ts ≈ 3T (5%误差) ;  ts ≈ 4T (2%误差)', note: 'T 为时间常数，ts 与 T 成正比，与闭环增益无关' },
    { id: 'f3', subject: '自动控制原理', name: '二阶系统超调量', expr: 'σ% = e^(−πζ/√(1−ζ²)) × 100%', note: 'ζ 越小超调越大；ζ=0.707 时 σ%≈4.3%，工程最佳阻尼' },
    { id: 'f4', subject: '自动控制原理', name: '峰值时间', expr: 'tp = π / (ωn·√(1−ζ²))', note: 'ωn 为无阻尼自然频率' },
    { id: 'f5', subject: '自动控制原理', name: '上升时间', expr: 'tr = (π − arccos ζ) / (ωn·√(1−ζ²))', note: '0→100% 首次到达所需时间' },
    { id: 'f6', subject: '自动控制原理', name: '闭环主导极点', expr: 'ts ≈ 3 / (ζ·ωn)   (5% 误差带)', note: '由最靠近虚轴的共轭极点主导响应速度' },
    { id: 'f7', subject: '自动控制原理', name: '稳态误差（终值定理）', expr: 'ess = lim(s→0) s·E(s) = lim(s→0) s·R(s)/(1+G(s)H(s))', note: '0型系统阶跃有差；I型系统阶跃无差、斜坡有差' },
    { id: 'f8', subject: '自动控制原理', name: '奈奎斯特判据', expr: 'Z = P − 2N', note: 'Z 闭环右极点数，P 开环右极点数，N 逆时针包围(−1,j0)圈数' },
    { id: 'f9', subject: '自动控制原理', name: '相位裕度与幅值裕度', expr: 'γ = 180° + φ(ωc) ;  h = 1 / |G(jωg)|', note: '工程上 γ 取 30°~60°，45° 左右较优' },
    { id: 'f10', subject: '自动控制原理', name: 'PID 控制器', expr: 'Gc(s) = Kp · (1 + 1/(Ti·s) + Td·s)', note: 'P 提高快速性，I 消稳态误差，D 增加阻尼抑制超调' },
    { id: 'f11', subject: '自动控制原理', name: '根轨迹幅值/相角条件', expr: '|G(s)H(s)| = 1 ;  ∠G(s)H(s) = (2k+1)·180°', note: 'n 阶系统有 n 条根轨迹，起始于开环极点、终止于开环零点' },
    { id: 'f12', subject: '自动控制原理', name: '劳斯判据', expr: '劳斯表首列元素全部同号 → 系统稳定', note: '首列符号变化次数 = 右半平面极点数' },
    { id: 'f13', subject: '自动控制原理', name: '采样定理（香农）', expr: 'ωs ≥ 2·ωmax', note: '采样频率至少为信号最高频率的两倍，否则频谱混叠' },
    { id: 'f14', subject: '自动控制原理', name: 'Z 变换基本对', expr: '1 ↔ z/(z−1) ;  e^(−akT) ↔ z/(z−e^(−aT))', note: '离散系统分析基础，z = e^(sT)' },
    { id: 'f15', subject: '自动控制原理', name: '能控性判据', expr: 'rank[B  AB  A²B … A^(n−1)B] = n', note: '秩等于系统阶数 n 则状态完全能控' },
    { id: 'f16', subject: '自动控制原理', name: '能观性判据', expr: 'rank[C ; CA ; CA² ; … ; CA^(n−1)] = n', note: '行满秩（秩为 n）则状态完全能观' },
    { id: 'f17', subject: '高等数学', name: '常用等价无穷小', expr: 'sin x ~ tan x ~ arcsin x ~ arctan x ~ ln(1+x) ~ e^x−1 ~ x', note: 'x→0；1−cos x ~ x²/2；(1+x)^α − 1 ~ αx' },
    { id: 'f18', subject: '高等数学', name: '泰勒公式（佩亚诺余项）', expr: 'f(x) = Σ f⁽ⁿ⁾(x0)/n! · (x−x0)ⁿ + o((x−x0)ⁿ)', note: '极限、估值、级数判敛的核心工具' },
    { id: 'f19', subject: '高等数学', name: '格林公式', expr: '∮L (P dx + Q dy) = ∬D (∂Q/∂x − ∂P/∂y) dxdy', note: 'L 取正向；高斯公式、斯托克斯公式同理推广' },
    { id: 'f20', subject: '线性代数', name: '矩阵可逆等价条件', expr: '|A| ≠ 0 ⟺ r(A)=n ⟺ Ax=0 仅有零解 ⟺ 列向量线性无关', note: '可逆 ⇔ 满秩 ⇔ 特征值全非零' },
    { id: 'f21', subject: '线性代数', name: '相似对角化', expr: 'A ~ Λ ⟺ A 有 n 个线性无关的特征向量', note: '实对称矩阵必可正交对角化，不同特征值的特征向量正交' },
    { id: 'f22', subject: '概率论', name: '全概率与贝叶斯', expr: 'P(B)=ΣP(Ai)P(B|Ai) ;  P(Ai|B)=P(Ai)P(B|Ai)/P(B)', note: 'Ai 构成样本空间的一个划分' },
    { id: 'f23', subject: '概率论', name: '正态分布数字特征', expr: 'X~N(μ,σ²) → E(X)=μ, D(X)=σ², E(X²)=μ²+σ²', note: '标准化 Z=(X−μ)/σ ~ N(0,1)' }
  ];

  /* ---------- 内置考点卡片 ---------- */
  var BUILTIN_CARDS = [
    { id: 'c1', subject: '自动控制原理', title: '为什么用拉氏变换？', body: '把微分方程变成代数方程，把卷积变成乘积。控制系统大多数结论（传递函数、稳定性判据、稳态误差）都建立在 s 域上。考场上先想：能不能在 s 域把问题变成代数问题。', tag: '思想' },
    { id: 'c2', subject: '自动控制原理', title: '稳定性判据三条路', body: '① 时域：劳斯/赫尔维茨（看特征方程系数）② 复域：根轨迹（参数变化看极点走向）③ 频域：奈奎斯特/伯德（用开环频率特性推闭环）。三条路等价，选计算量最小的。', tag: '方法' },
    { id: 'c3', subject: '自动控制原理', title: '校正装置的直觉', body: '超前校正——提高相位裕度、加快响应（牺牲增益）；滞后校正——提高低频增益、减小稳态误差（降低带宽）；滞后超前——两者兼顾。口诀：超前抢速度，滞后补精度。', tag: '工程' },
    { id: 'c4', subject: '自动控制原理', title: '根轨迹六条作图规则', body: '① 起止：开环极点→零点 ② 条数 = n ③ 对称于实轴 ④ 实轴段：右侧实极点+实零点个数为奇数 ⑤ 渐近线 n−m 条，交点 (Σp−Σz)/(n−m) ⑥ 分离点与出射角。', tag: '考点' },
    { id: 'c5', subject: '高等数学', title: '极限题的三板斧', body: '看到极限先分类：① 0/0 或 ∞/∞ → 洛必达 / 等价无穷小 ② 幂指函数 → 取对数 ③ 数列递推 → 单调有界准则。别一上来就洛必达，等价无穷小往往更快。', tag: '方法' },
    { id: 'c6', subject: '英语一', title: '阅读的定位逻辑', body: '考研阅读答案 = 原文的同义替换。做错题先问：我选的那项，原文哪一句支撑？多数错选是"常识正确但原文没提"。题目顺序一般与段落顺序一致，可按段定位。', tag: '方法' }
  ];

  /* ---------- 读写 ---------- */
  var data = null;
  var listeners = [];
  var _idxCache = null;

  function invalidateCache() { _idxCache = null; }

  /* 轻量日期索引签名：兼顾性能与防脏（即使外部直接改了数组长度也能立刻察觉重建） */
  function cacheSig(d) {
    return (d._updatedAt || 0)
      + ':' + d.tasks.length + ':' + d.pomodoros.length
      + ':' + d.moods.length + ':' + (d.health && d.health.logs ? d.health.logs.length : 0)
      + ':' + (d.finance && d.finance.records ? d.finance.records.length : 0)
      + ':' + d.diary.length + ':' + d.mistakes.length;
  }

  /* 一次线性遍历建立按日期索引，把分析页/今日页 O(days*N) 查询降至 O(1) */
  function getIndex() {
    if (!data) return null;
    var sig = cacheSig(data);
    if (_idxCache && _idxCache.ref === data && _idxCache.sig === sig) {
      return _idxCache;
    }
    var tasksByDate = Object.create(null);
    var workTasksByDate = Object.create(null);
    var pomoByDate = Object.create(null);
    var moodByDate = Object.create(null);
    var healthByDate = Object.create(null);
    var expByDate = Object.create(null);
    var anyDates = Object.create(null);

    var i, x, dt, m;
    for (i = 0; i < data.tasks.length; i++) {
      x = data.tasks[i];
      if (!x || !x.date) continue;
      dt = x.date;
      anyDates[dt] = true;
      (tasksByDate[dt] || (tasksByDate[dt] = [])).push(x);
      if (x.type === 'work') (workTasksByDate[dt] || (workTasksByDate[dt] = [])).push(x);
    }
    for (i = 0; i < data.pomodoros.length; i++) {
      x = data.pomodoros[i];
      if (!x || !x.date) continue;
      dt = x.date;
      anyDates[dt] = true;
      m = num(x.minutes, 0);
      var bucket = pomoByDate[dt] || (pomoByDate[dt] = { exam: 0, work: 0, total: 0 });
      if (x.kind === 'work') bucket.work += m; else bucket.exam += m;
      bucket.total += m;
    }
    for (i = 0; i < data.moods.length; i++) {
      x = data.moods[i];
      if (!x || !x.date) continue;
      anyDates[x.date] = true;
      if (!moodByDate[x.date]) moodByDate[x.date] = x;
    }
    var hlogs = (data.health && data.health.logs) || [];
    for (i = 0; i < hlogs.length; i++) {
      x = hlogs[i];
      if (!x || !x.date) continue;
      anyDates[x.date] = true;
      if (!healthByDate[x.date]) healthByDate[x.date] = x;
    }
    var frecs = (data.finance && data.finance.records) || [];
    for (i = 0; i < frecs.length; i++) {
      x = frecs[i];
      if (!x || !x.date) continue;
      anyDates[x.date] = true;
      if (x.type !== 'income') expByDate[x.date] = (expByDate[x.date] || 0) + num(x.amount, 0);
    }
    for (i = 0; i < data.diary.length; i++) {
      x = data.diary[i];
      if (x && x.date) anyDates[x.date] = true;
    }
    for (i = 0; i < data.mistakes.length; i++) {
      x = data.mistakes[i];
      if (x && x.date) anyDates[x.date] = true;
    }

    _idxCache = {
      ref: data, sig: sig,
      tasksByDate: tasksByDate,
      workTasksByDate: workTasksByDate,
      pomoByDate: pomoByDate,
      moodByDate: moodByDate,
      healthByDate: healthByDate,
      expByDate: expByDate,
      anyDates: anyDates
    };
    return _idxCache;
  }

  var CORRUPT_KEY = 'aaaai.corrupt.backup';

  function load() {
    var raw = null;
    markInstall();
    try { raw = global.localStorage.getItem(KEY); } catch (e) { raw = null; }
    if (!raw) { data = defaultDB(); persist(); return data; }
    try {
      data = migrate(JSON.parse(raw));
    } catch (e) {
      console.warn('[store] 数据解析失败，先保留损坏原文并尝试从最近快照恢复', e);
      try { global.localStorage.setItem(CORRUPT_KEY, raw); } catch (err) {}
      var snap = getSnapshot();
      if (snap && snap.data) {
        data = migrate(snap.data);
        persist();
      } else {
        data = defaultDB();
      }
    }
    return data;
  }

  /* 兜底补全缺失字段，避免老数据导致崩溃 */
  function migrate(d) {
    var base = defaultDB();
    if (!d || typeof d !== 'object') return base;
    Object.keys(base).forEach(function (k) {
      if (d[k] === undefined || d[k] === null) d[k] = base[k];
    });
    if (!d.settings) d.settings = base.settings;
    Object.keys(base.settings).forEach(function (k) {
      if (d.settings[k] === undefined) d.settings[k] = base.settings[k];
    });
    ['tasks', 'pomodoros', 'mistakes', 'milestones', 'habits', 'reviews', 'notes', 'formulas', 'cards', 'exams', 'subjects', 'trash',
     'moods', 'importantDates', 'diary', 'books', 'goals',
     'flashcards', 'timeBlocks', 'savings'].forEach(function (k) {
      if (!Array.isArray(d[k])) d[k] = [];
    });
    if (!Array.isArray(d.quickFin)) d.quickFin = base.quickFin.slice();
    if (!d.examTargets || typeof d.examTargets !== 'object' || Array.isArray(d.examTargets)) {
      d.examTargets = {};
    }
    d.flashcards = d.flashcards.filter(function (c) { return c && typeof c === 'object'; });
    d.flashcards.forEach(function (c) {
      c.ease = Math.max(1.3, num(c.ease, 2.5));
      c.interval = Math.max(0, Math.round(num(c.interval, 0)));
      c.reps = Math.max(0, Math.round(num(c.reps, 0)));
      if (!c.due) c.due = dateStr();
    });
    d.timeBlocks = d.timeBlocks.filter(function (b) { return b && typeof b === 'object'; });
    d.savings = d.savings.filter(function (s) { return s && typeof s === 'object'; });
    d.savings.forEach(function (s) {
      s.target = Math.max(1, num(s.target, 1000));
      s.saved = Math.max(0, num(s.saved, 0));
      if (!Array.isArray(s.logs)) s.logs = [];
    });

    /* 课业分类（v20）：老数据第一次升级时给默认三项；
       顺带把每项的形状补齐，避免渲染时拼出 undefined */
    if (!Array.isArray(d.works) || !d.works.length) d.works = base.works.slice();
    d.works = d.works.filter(function (w) { return w && typeof w === 'object'; }).map(function (w, i) {
      if (typeof w.id !== 'string' || !w.id) w.id = 'w_' + i;
      if (typeof w.name !== 'string' || !w.name) w.name = '分类 ' + (i + 1);
      if (typeof w.icon !== 'string') w.icon = '•';
      if (typeof w.color !== 'string' || !w.color) w.color = '#5b8dff';
      return w;
    });
    if (!d.works.length) d.works = base.works.slice();

    /* 番茄记录（v20）：课业记录的 subjectId 要清掉、考研记录的 workId 要清掉，
       否则按科目汇总时课业的时长会掉进「未分科」桶里，把考研的科目占比搅浑 */
    d.pomodoros = d.pomodoros.filter(function (p) { return p && typeof p === 'object'; });
    d.pomodoros.forEach(function (p) {
      p.minutes = Math.max(0, num(p.minutes, 0));
      if (p.kind === 'work') p.subjectId = '';
      else p.workId = '';
    });

    /* 课业目标（v21）：老数据没有这项，补一个；顺手把脏值收回来 */
    if (typeof d.settings.workGoalMin !== 'number' || !isFinite(d.settings.workGoalMin) || !(d.settings.workGoalMin > 0)) {
      d.settings.workGoalMin = base.settings.workGoalMin;
    }
    if (typeof d.settings.dailyGoalMin !== 'number' || !isFinite(d.settings.dailyGoalMin) || !(d.settings.dailyGoalMin > 0)) {
      d.settings.dailyGoalMin = base.settings.dailyGoalMin;
    }
    if (typeof d.settings.pomodoroMin !== 'number' || !isFinite(d.settings.pomodoroMin) || !(d.settings.pomodoroMin > 0)) {
      d.settings.pomodoroMin = base.settings.pomodoroMin;
    }
    if (typeof d.settings.breakMin !== 'number' || !isFinite(d.settings.breakMin) || !(d.settings.breakMin > 0)) {
      d.settings.breakMin = base.settings.breakMin;
    }

    /* 课业任务（v21）：type = 'work' + workId。
       同样强制互斥 —— 课业任务不留 subjectId（否则界面会挂上考研科目的标签），
       考研/杂事任务不留 workId（否则课业页会把它们捞走） */
    d.tasks = d.tasks.filter(function (t) { return t && typeof t === 'object'; });
    d.tasks.forEach(function (t) {
      if (t.type === 'work') {
        t.subjectId = '';
        if (typeof t.workId !== 'string') t.workId = '';
      } else {
        t.workId = '';
      }
    });

    /* 嵌套对象：逐字段补齐，避免老数据崩 */
    if (!d.finance || typeof d.finance !== 'object' || Array.isArray(d.finance)) d.finance = base.finance;
    if (!Array.isArray(d.finance.records)) d.finance.records = [];
    d.finance.records = d.finance.records.filter(function (r) { return r && typeof r === 'object'; });
    d.finance.records.forEach(function (r) {
      r.amount = Math.max(0, num(r.amount, 0));
    });
    if (!Array.isArray(d.finance.categories) || !d.finance.categories.length) {
      d.finance.categories = base.finance.categories.slice();
    }
    if (typeof d.finance.monthlyBudget !== 'number' || !isFinite(d.finance.monthlyBudget) || d.finance.monthlyBudget < 0) {
      d.finance.monthlyBudget = base.finance.monthlyBudget;
    }

    if (!d.health || typeof d.health !== 'object' || Array.isArray(d.health)) d.health = base.health;
    if (!Array.isArray(d.health.logs)) d.health.logs = [];
    if (typeof d.health.weightGoal !== 'number' || !isFinite(d.health.weightGoal) || d.health.weightGoal < 0) {
      d.health.weightGoal = 0;
    }

    /* 云同步配置兜底 */
    if (!d.settings.sync || typeof d.settings.sync !== 'object') d.settings.sync = base.settings.sync;
    var syncBase = base.settings.sync;
    Object.keys(syncBase).forEach(function (k) {
      if (d.settings.sync[k] === undefined) d.settings.sync[k] = syncBase[k];
    });
    if (typeof d._updatedAt !== 'number') d._updatedAt = 0;

    /* 日记配图（v18）：老数据没有 photos 字段，补成空数组。
       这里只补一个 id 数组 —— 照片本体在 IndexedDB，永远不进这份数据，
       所以云同步只会带过来 id，换设备时那些 id 在本机是「取不到图」的。 */
    var _droppedPhotoRefs = 0;
    d.diary.forEach(function (x) {
      if (!x) return;
      if (!Array.isArray(x.photos)) { x.photos = []; return; }
      /* 顺手清掉非字符串的脏值，避免渲染时拼出奇怪的东西 */
      var clean = x.photos.filter(function (id) { return typeof id === 'string' && id; });
      if (clean.length !== x.photos.length) _droppedPhotoRefs += x.photos.length - clean.length;
      x.photos = clean;
    });
    d._droppedPhotoRefs = _droppedPhotoRefs;

    if (!d._tombstones || typeof d._tombstones !== 'object' || Array.isArray(d._tombstones)) {
      d._tombstones = {};
    }

    return d;
  }

  /* ---------- 配额感知：写不进去一定要让人知道，不能静默丢数据 ---------- */
  var _quotaFull = false;
  var quotaListeners = [];

  function onQuota(fn) { quotaListeners.push(fn); }
  function isQuotaFull() { return _quotaFull; }

  function notifyQuota(full) {
    _quotaFull = full;
    quotaListeners.forEach(function (fn) { try { fn(full); } catch (e) {} });
  }

  function persist() {
    var payload = JSON.stringify(data);
    try {
      global.localStorage.setItem(KEY, payload);
      if (_quotaFull) notifyQuota(false);
      return true;
    } catch (e) {
      /* 空间不足时优先腾出最老的自动快照槽位保住主数据 */
      try {
        var snaps = listSnapshots();
        if (snaps.length) {
          var oldest = snaps[snaps.length - 1];
          global.localStorage.removeItem(oldest.slot);
          global.localStorage.removeItem(oldest.slot + SNAP_AT);
          global.localStorage.setItem(KEY, payload);
          if (_quotaFull) notifyQuota(false);
          return true;
        }
      } catch (e2) {}
      console.warn('[store] 写入失败（可能空间不足或隐私模式）', e);
      notifyQuota(true);
      return false;
    }
  }

  /* 本应用在 localStorage 里占了多少（UTF-16，每字符 2 字节） */
  function storageInfo() {
    var bytes = 0, count = 0;
    try {
      var ls = global.localStorage;
      for (var i = 0; i < ls.length; i++) {
        var k = ls.key(i);
        if (!k || k.indexOf('aaaai.') !== 0) continue;
        var v = ls.getItem(k);
        bytes += (k.length + (v ? v.length : 0)) * 2;
        count += 1;
      }
    } catch (e) {}
    var quota = 5 * 1024 * 1024;   /* 浏览器普遍上限，仅作参考 */
    return {
      bytes: bytes,
      count: count,
      quota: quota,
      pct: quota > 0 ? Math.min(1, bytes / quota) : 0,
      full: _quotaFull
    };
  }

  function formatBytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }

  function save() {
    data._updatedAt = Date.now();
    invalidateCache();
    var ok = persist();
    if (ok) autoSnapshot();
    listeners.forEach(function (fn) { try { fn(data); } catch (e) { console.error(e); } });
  }

  /* 静默替换内存并落盘（供双端智能合并后落地用，不触发重复 schedulePush） */
  function replaceSilent(nextObj, updatedAt) {
    data = migrate(nextObj);
    if (typeof updatedAt === 'number' && updatedAt > 0) data._updatedAt = updatedAt;
    invalidateCache();
    persist();
    return data;
  }

  function subscribe(fn) {
    listeners.push(fn);
    return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
  }

  /* ---------- 多标签页：别的页写入了，本页必须跟上 ----------
     否则本页内存里还是旧数据，下一次保存会把别页的改动整体抹掉 */
  var tabListeners = [];
  var _tabBound = false;

  function onExternalChange(fn) {
    tabListeners.push(fn);
    return function () { tabListeners = tabListeners.filter(function (f) { return f !== fn; }); };
  }

  function bindTabSync() {
    if (_tabBound) return;
    _tabBound = true;
    try {
      global.addEventListener('storage', function (e) {
        if (!e || e.key !== KEY || !e.newValue) return;
        var incoming;
        try { incoming = migrate(JSON.parse(e.newValue)); }
        catch (err) { return; }
        /* 只换内存、不写盘、不触发云推送，避免两个标签页互相打架 */
        data = incoming;
        invalidateCache();
        tabListeners.forEach(function (fn) { try { fn(data); } catch (err2) {} });
      });
    } catch (e) {}
  }

  /* ---------- 导出 / 导入 ---------- */
  function exportJSON() {
    /* 备份文件里不留 token，避免文件被同步/转发时泄露 */
    var d = JSON.parse(JSON.stringify(data));
    if (d.settings && d.settings.sync) {
      d.settings.sync.token = '';
      d.settings.sync.gistId = '';
    }
    return JSON.stringify({ _app: 'aaaai', _exportedAt: new Date().toISOString(), data: d }, null, 2);
  }

  function importJSON(text, opts) {
    opts = opts || {};
    var parsed = JSON.parse(text);
    var incoming = parsed && parsed.data ? parsed.data : parsed;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      throw new Error('文件结构不正确，不是有效的备份');
    }
    /* 至少要含一个本应用的业务字段，避免把无关 JSON 导进来冲掉数据 */
    var known = ['tasks', 'mistakes', 'subjects', 'pomodoros', 'notes', 'diary',
                 'finance', 'health', 'moods', 'books', 'goals', 'exams', 'habits', 'works'];
    var ok = false;
    for (var i = 0; i < known.length; i++) {
      if (incoming[known[i]] !== undefined) { ok = true; break; }
    }
    if (!ok) throw new Error('这不像是「日常」的备份文件');
    if (data && !opts.skipSnapshot) writeSnapshot(Date.now());
    var prevSync = (data && data.settings && data.settings.sync) ? JSON.parse(JSON.stringify(data.settings.sync)) : null;
    data = migrate(incoming);
    if (prevSync && data.settings && data.settings.sync && !data.settings.sync.token && prevSync.token) {
      data.settings.sync = prevSync;
    }
    if (opts.silent) {
      if (typeof opts.updatedAt === 'number' && opts.updatedAt > 0) data._updatedAt = opts.updatedAt;
      invalidateCache();
      persist();
      return data;
    }
    save();
    return data;
  }

  /* 清空本应用在 localStorage 中的全部键（防止残留同步 Token、快照或 AI Key 导致数据复活或泄露） */
  function clearAllStorage(keepAuth) {
    try {
      var ls = global.localStorage;
      var keys = [];
      for (var i = 0; i < ls.length; i++) {
        var k = ls.key(i);
        if (k && k.indexOf('aaaai.') === 0) keys.push(k);
      }
      keys.forEach(function (k) {
        if (keepAuth && (k === 'aaaai.sync.cfg' || k === 'aaaai.geminiKey' || k === THEME_KEY)) return;
        ls.removeItem(k);
      });
    } catch (e) {}
  }

  /* ---------- 主题与字号（v30 支持 6 套精选主题 + 3 档字号） ---------- */
  var FONT_KEY = 'aaaai.fontScale';
  var THEMES = [
    { id: 'dark',   name: '极夜深空', icon: '🌌', metaColor: '#0b0e14', dark: true,  desc: '经典深蓝暗色，专注沉浸' },
    { id: 'light',  name: '晴空纸墨', icon: '☁️', metaColor: '#f4f6fb', dark: false, desc: '清爽高对比亮色，白日高效' },
    { id: 'forest', name: '莫兰迪森', icon: '🌿', metaColor: '#0e1614', dark: true,  desc: '低饱和护眼深绿，久看不累' },
    { id: 'paper',  name: '日落暖纸', icon: '🌅', metaColor: '#f7f2e8', dark: false, desc: '温柔米黄纸感，适合阅读日记' },
    { id: 'sakura', name: '樱花粉雾', icon: '🌸', metaColor: '#fbf5f8', dark: false, desc: '柔和浅粉微紫，轻盈治愈' },
    { id: 'ocean',  name: '深海靛蓝', icon: '🌊', metaColor: '#09111f', dark: true,  desc: '静谧海洋冷调，深夜冲刺' }
  ];

  function themeInfo(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return THEMES[0];
  }

  function getTheme() {
    var t = null;
    try { t = global.localStorage.getItem(THEME_KEY); } catch (e) {}
    if (t) {
      for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === t) return t;
    }
    /* 没手动设过就跟系统走 */
    try {
      if (global.matchMedia && global.matchMedia('(prefers-color-scheme: light)').matches) return 'light';
    } catch (e) {}
    return 'dark';
  }
  function setTheme(t) {
    var info = themeInfo(t);
    try { global.localStorage.setItem(THEME_KEY, info.id); } catch (e) {}
    document.documentElement.setAttribute('data-theme', info.id);
    try {
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', info.metaColor);
    } catch (e) {}
  }

  function getFontScale() {
    var sc = 'normal';
    try { sc = global.localStorage.getItem(FONT_KEY) || 'normal'; } catch (e) {}
    return (sc === 'compact' || sc === 'large') ? sc : 'normal';
  }
  function setFontScale(sc) {
    sc = (sc === 'compact' || sc === 'large') ? sc : 'normal';
    try { global.localStorage.setItem(FONT_KEY, sc); } catch (e) {}
    document.documentElement.setAttribute('data-font', sc);
  }

  function timeBlocksOn(date) {
    return (data.timeBlocks || []).filter(function (b) { return b.date === date; })
      .sort(function (a, b) { return String(a.start || '').localeCompare(String(b.start || '')); });
  }

  function dueFlashcardsCount(date) {
    var today = date || dateStr();
    return (data.flashcards || []).filter(function (c) { return !c.due || c.due <= today; }).length;
  }

  /* ---------- 查询辅助 ---------- */
  function subjectById(id) {
    for (var i = 0; i < data.subjects.length; i++) {
      if (data.subjects[i].id === id) return data.subjects[i];
    }
    return null;
  }

  function subjectProgress(sub) {
    if (!sub || !sub.chapters || !sub.chapters.length) return 0;
    var sum = 0;
    sub.chapters.forEach(function (c) { sum += (c.mastery || 0); });
    return sum / (sub.chapters.length * 4);
  }

  function overallProgress() {
    if (!data.subjects.length) return 0;
    var sum = 0;
    data.subjects.forEach(function (s) { sum += subjectProgress(s); });
    return sum / data.subjects.length;
  }

  function tasksOn(date) {
    var idx = getIndex();
    var arr = idx && idx.tasksByDate[date];
    return arr ? arr.slice() : [];
  }

  /* 课业任务（v21）：type = 'work'。备考页与课业页靠这个字段分流，
     别用「有没有 workId」来判断 —— 老数据里 workId 可能是空串 */
  function workTasksOn(date) {
    var idx = getIndex();
    var arr = idx && idx.workTasksByDate[date];
    return arr ? arr.slice() : [];
  }

  /* 全部课业任务，按日期从新到旧 */
  function allWorkTasks() {
    return data.tasks.filter(function (t) { return t.type === 'work'; })
      .sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
  }

  /* 一个区间内按课业分类统计「任务条数 / 完成数」 */
  function workTaskStats(days) {
    var set = {};
    (days || []).forEach(function (d) { set[d] = true; });
    var out = {};
    data.tasks.forEach(function (t) {
      if (t.type !== 'work') return;
      if (days && days.length && !set[t.date]) return;
      var k = t.workId || '_none';
      if (!out[k]) out[k] = { total: 0, done: 0 };
      out[k].total += 1;
      if (t.done) out[k].done += 1;
    });
    return out;
  }

  /* 专注分钟。
     kind 省略 = 全部（考研 + 课业）；传 'exam' / 'work' 只算那一边。
     老记录没有 kind → 一律当考研（v20 之前只有考研番茄） */
  function minutesOn(date, kind) {
    var idx = getIndex();
    var b = idx && idx.pomoByDate[date];
    if (!b) return 0;
    if (kind === 'work') return b.work;
    if (kind === 'exam') return b.exam;
    return b.total;
  }

  /* 一天的两类专注 + 总数。今日页要「总数 + 拆分」同时用 */
  function minutesSplitOn(date) {
    var idx = getIndex();
    var b = idx && idx.pomoByDate[date];
    return b ? { exam: b.exam, work: b.work, total: b.total } : { exam: 0, work: 0, total: 0 };
  }

  /* 一个区间（日期数组）内、按课业分类汇总的分钟 */
  function workTotals(days) {
    var set = {};
    (days || []).forEach(function (d) { set[d] = true; });
    var out = {};
    data.pomodoros.forEach(function (p) {
      if (!p || p.kind !== 'work') return;
      if (days && days.length && !set[p.date]) return;
      var k = p.workId || '_none';
      out[k] = (out[k] || 0) + num(p.minutes, 0);
    });
    return out;
  }

  function workById(id) {
    var list = Array.isArray(data.works) ? data.works : [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) return list[i];
    }
    return null;
  }

  /* 连续打卡天数 */
  function streakOf(habit) {
    var today = dateStr();
    var cursor = (habit.log && habit.log[today]) ? today : addDays(today, -1);
    var n = 0;
    while (habit.log && habit.log[cursor]) {
      n += 1;
      cursor = addDays(cursor, -1);
      if (n > 2000) break;
    }
    return n;
  }

  /* 艾宾浩斯复习间隔（天）。
     v23 起错题本已下线，这个常量仅为兼容老数据里的 stage/nextReview 字段而保留 —— 别再拿它做新功能 */
  var EBBINGHAUS = [1, 2, 4, 7, 15, 30, 60];

  /* 最近用过的任务标题（用于一键复用）。
     kind 省略 = 全部；'exam' = 排除课业任务；'work' = 只看课业任务。
     备考页必须传 'exam' —— 否则「一键复用」的 chip 会把课业任务捞进去 */
  function recentTaskTitles(n, kind) {
    var seen = {};
    var out = [];
    var sorted = data.tasks.slice().sort(function (a, b) {
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    for (var i = 0; i < sorted.length && out.length < (n || 6); i++) {
      var t = sorted[i];
      if (kind === 'work' && t.type !== 'work') continue;
      if (kind === 'exam' && t.type === 'work') continue;
      if (!t.title || seen[t.title]) continue;
      seen[t.title] = true;
      out.push({ title: t.title, subjectId: t.subjectId || '', workId: t.workId || '', estMin: t.estMin || 0, type: t.type });
    }
    return out;
  }

  /* 是否全新（没有任何记录） */
  function isFresh() {
    return !data.tasks.length && !data.mistakes.length && !data.pomodoros.length
        && !data.notes.length && !data.exams.length && !data.reviews.length
        && !data.diary.length && !data.moods.length
        && !(data.finance && data.finance.records.length)
        && !(data.health && data.health.logs.length);
  }

  /* 所有习惯今日打卡数 */
  function habitDoneToday() {
    var today = dateStr();
    return data.habits.filter(function (h) { return h.log && h.log[today]; }).length;
  }

  /* 最近一次导出备份的时间（用于备份提醒） */
  var BACKUP_KEY = 'aaaai.lastBackup';
  var BACKUP_HINT_KEY = 'aaaai.backupHintAt';   /* 上次手动关掉提醒的时间 */
  var INSTALL_KEY = 'aaaai.installAt';          /* 首次使用时间：从未备份时从它算起 */
  var BACKUP_GRACE = 7;                         /* 超过 7 天没备份才提醒 */

  function markBackup() {
    try { global.localStorage.setItem(BACKUP_KEY, String(Date.now())); } catch (e) {}
  }
  function daysSinceBackup() {
    var t = null;
    try { t = global.localStorage.getItem(BACKUP_KEY); } catch (e) {}
    if (!t) return -1;
    return Math.floor((Date.now() - Number(t)) / 86400000);
  }

  /* 首次加载记下安装时间（只写一次，换浏览器/清数据后重新计） */
  function markInstall() {
    try {
      if (!global.localStorage.getItem(INSTALL_KEY)) {
        global.localStorage.setItem(INSTALL_KEY, String(Date.now()));
      }
    } catch (e) {}
  }

  /* 今日页该不该催备份：
     · 备份过 → 距上次备份 ≥7 天
     · 从没备份过 → 安装满 7 天才开始催（新用户头一周不该被打扰）
     · 手动关掉后 7 天内不再出现；7 天后若仍未备份，重新提醒 */
  function shouldRemindBackup() {
    var now = Date.now();
    var since = daysSinceBackup();
    var overdue;
    if (since >= 0) {
      overdue = since;
    } else {
      var installed = 0;
      try { installed = Number(global.localStorage.getItem(INSTALL_KEY) || 0); } catch (e) {}
      if (!installed) return false;
      overdue = Math.floor((now - installed) / 86400000);
    }
    if (overdue < BACKUP_GRACE) return false;
    var dismissedAt = 0;
    try { dismissedAt = Number(global.localStorage.getItem(BACKUP_HINT_KEY) || 0); } catch (e) {}
    if (dismissedAt && Math.floor((now - dismissedAt) / 86400000) < BACKUP_GRACE) return false;
    return true;
  }

  function dismissBackupHint() {
    try { global.localStorage.setItem(BACKUP_HINT_KEY, String(Date.now())); } catch (e) {}
  }

  /* ---------- 回收站与删除墓碑：删错能捞回，云同步合并时不复活 ---------- */
  var TRASH_LIMIT = 150;
  var TOMB_LIMIT = 500;

  var TRASH_MAP = {
    task: 'tasks', mistake: 'mistakes', note: 'notes', diary: 'diary',
    book: 'books', goal: 'goals', date: 'importantDates', habit: 'habits',
    formula: 'formulas', card: 'cards', exam: 'exams', milestone: 'milestones',
    flashcard: 'flashcards', timeBlock: 'timeBlocks', saving: 'savings'
  };

  var TRASH_LABEL = {
    task: '任务', mistake: '错题', note: '速记', diary: '日记', book: '书影音',
    goal: '目标', date: '重要的日子', habit: '习惯', formula: '公式',
    card: '考点卡片', exam: '模考', finance: '记账', milestone: '里程碑',
    flashcard: '闪卡', timeBlock: '时间块', saving: '攒钱目标'
  };

  function recordTombstone(coll, id) {
    if (!coll || !id || !data) return;
    data._tombstones = data._tombstones || {};
    data._tombstones[coll + ':' + id] = Date.now();
    var keys = Object.keys(data._tombstones);
    if (keys.length > TOMB_LIMIT) {
      keys.sort(function (a, b) { return (data._tombstones[b] || 0) - (data._tombstones[a] || 0); });
      var next = {};
      for (var i = 0; i < TOMB_LIMIT; i++) next[keys[i]] = data._tombstones[keys[i]];
      data._tombstones = next;
    }
  }

  function clearTombstone(coll, id) {
    if (!coll || !id || !data || !data._tombstones) return;
    delete data._tombstones[coll + ':' + id];
  }

  function toTrash(type, item) {
    if (!item) return;
    var coll = type === 'finance' ? 'finance' : TRASH_MAP[type];
    if (coll && item.id) recordTombstone(coll, item.id);
    data.trash = data.trash || [];
    data.trash.unshift({
      id: uid('tr'),
      type: type,
      item: JSON.parse(JSON.stringify(item)),
      at: Date.now()
    });
    if (data.trash.length > TRASH_LIMIT) data.trash.length = TRASH_LIMIT;
  }

  function restoreTrash(id) {
    var list = data.trash || [];
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) { idx = i; break; }
    if (idx < 0) return false;
    var rec = list[idx];
    var it = rec.item;
    if (it && typeof it === 'object') it.updatedAt = Date.now();
    if (rec.type === 'finance') {
      data.finance.records.push(it);
      if (it && it.id) clearTombstone('finance', it.id);
    } else {
      var coll = TRASH_MAP[rec.type];
      if (!coll || !Array.isArray(data[coll])) return false;
      data[coll].push(it);
      if (it && it.id) clearTombstone(coll, it.id);
    }
    list.splice(idx, 1);
    save();
    return true;
  }

  /* ---------- 条目级智能合并引擎（双端并发离线编辑时自动合并不互相覆盖） ---------- */
  function itemTime(it) {
    if (!it || typeof it !== 'object') return 0;
    return Number(it.updatedAt || it.doneAt || it.at || it.createdAt || 0) || 0;
  }

  function mergeById(localArr, remoteArr, coll, tombs, preferRemote, customMerge) {
    var map = Object.create(null);
    var order = [];
    var stats = { fromRemote: 0, fromLocal: 0 };

    function isDead(it) {
      if (!it || !it.id) return false;
      var tAt = tombs[coll + ':' + it.id];
      return !!(tAt && tAt > itemTime(it));
    }

    (localArr || []).forEach(function (it) {
      if (!it || !it.id || isDead(it)) return;
      map[it.id] = JSON.parse(JSON.stringify(it));
      order.push(it.id);
    });
    (remoteArr || []).forEach(function (it) {
      if (!it || !it.id || isDead(it)) return;
      var copy = JSON.parse(JSON.stringify(it));
      if (!map[it.id]) {
        map[it.id] = copy;
        order.push(it.id);
        stats.fromRemote += 1;
      } else if (customMerge) {
        map[it.id] = customMerge(map[it.id], copy, preferRemote);
      } else {
        var lt = itemTime(map[it.id]), rt = itemTime(copy);
        if (rt > lt || (rt === lt && preferRemote)) {
          map[it.id] = copy;
        }
      }
    });

    /* 统计本机独有而远端没有的条数 */
    var rIds = Object.create(null);
    (remoteArr || []).forEach(function (it) { if (it && it.id) rIds[it.id] = true; });
    order.forEach(function (id) { if (!rIds[id]) stats.fromLocal += 1; });

    return {
      list: order.map(function (id) { return map[id]; }),
      stats: stats
    };
  }

  function mergeHabit(loc, rem, preferRemote) {
    var base = (itemTime(rem) > itemTime(loc) || (itemTime(rem) === itemTime(loc) && preferRemote)) ? rem : loc;
    var mergedLog = {};
    Object.keys((loc && loc.log) || {}).forEach(function (d) { if (loc.log[d]) mergedLog[d] = true; });
    Object.keys((rem && rem.log) || {}).forEach(function (d) { if (rem.log[d]) mergedLog[d] = true; });
    base.log = mergedLog;
    return base;
  }

  function mergeHealthLogs(localLogs, remoteLogs, preferRemote) {
    var map = Object.create(null);
    var order = [];
    (localLogs || []).forEach(function (x) {
      if (!x || !x.date) return;
      map[x.date] = JSON.parse(JSON.stringify(x));
      order.push(x.date);
    });
    (remoteLogs || []).forEach(function (x) {
      if (!x || !x.date) return;
      var r = JSON.parse(JSON.stringify(x));
      if (!map[x.date]) { map[x.date] = r; order.push(x.date); return; }
      var l = map[x.date];
      var p = preferRemote ? r : l;
      var s = preferRemote ? l : r;
      /* 同一天字段级互补：手机记饮水 + 电脑记睡眠，合并后两边都在 */
      map[x.date] = {
        date: x.date,
        sleepAt: p.sleepAt || s.sleepAt || '',
        wakeAt: p.wakeAt || s.wakeAt || '',
        exerciseType: p.exerciseType || s.exerciseType || '',
        exerciseMin: Math.max(num(l.exerciseMin, 0), num(r.exerciseMin, 0)),
        weight: num(p.weight, 0) || num(s.weight, 0),
        water: Math.max(num(l.water, 0), num(r.water, 0))
      };
    });
    return order.map(function (d) { return map[d]; });
  }

  function mergeByDate(localArr, remoteArr, preferRemote) {
    var map = Object.create(null);
    var order = [];
    (localArr || []).forEach(function (x) {
      if (!x || !x.date) return;
      map[x.date] = JSON.parse(JSON.stringify(x));
      order.push(x.date);
    });
    (remoteArr || []).forEach(function (x) {
      if (!x || !x.date) return;
      var r = JSON.parse(JSON.stringify(x));
      if (!map[x.date]) { map[x.date] = r; order.push(x.date); return; }
      var lt = itemTime(map[x.date]), rt = itemTime(r);
      if (rt > lt || (rt === lt && preferRemote)) map[x.date] = r;
    });
    return order.map(function (d) { return map[d]; });
  }

  function mergeDB(localRaw, remoteRaw) {
    var loc = migrate(JSON.parse(JSON.stringify(localRaw)));
    var rem = migrate(JSON.parse(JSON.stringify(remoteRaw)));
    var preferRemote = (rem._updatedAt || 0) >= (loc._updatedAt || 0);

    var tombs = {};
    Object.keys(loc._tombstones || {}).forEach(function (k) { tombs[k] = loc._tombstones[k]; });
    Object.keys(rem._tombstones || {}).forEach(function (k) {
      tombs[k] = Math.max(tombs[k] || 0, rem._tombstones[k] || 0);
    });

    /* 以较新一方的骨架设置为主，逐集合条目级合并 */
    var out = JSON.parse(JSON.stringify(preferRemote ? rem : loc));
    out._tombstones = tombs;
    out._updatedAt = Math.max(loc._updatedAt || 0, rem._updatedAt || 0, Date.now());

    var fromRemote = 0, fromLocal = 0;
    ['tasks', 'pomodoros', 'mistakes', 'milestones', 'notes', 'formulas', 'cards',
     'exams', 'diary', 'books', 'goals', 'importantDates',
     'flashcards', 'timeBlocks', 'savings', 'quickFin'].forEach(function (coll) {
      var res = mergeById(loc[coll], rem[coll], coll, tombs, preferRemote);
      out[coll] = res.list;
      fromRemote += res.stats.fromRemote;
      fromLocal += res.stats.fromLocal;
    });

    var hbRes = mergeById(loc.habits, rem.habits, 'habits', tombs, preferRemote, mergeHabit);
    out.habits = hbRes.list;
    fromRemote += hbRes.stats.fromRemote;
    fromLocal += hbRes.stats.fromLocal;

    var finRes = mergeById(loc.finance.records, rem.finance.records, 'finance', tombs, preferRemote);
    out.finance.records = finRes.list;
    fromRemote += finRes.stats.fromRemote;
    fromLocal += finRes.stats.fromLocal;

    out.moods = mergeByDate(loc.moods, rem.moods, preferRemote);
    out.reviews = mergeByDate(loc.reviews, rem.reviews, preferRemote);
    out.health.logs = mergeHealthLogs(loc.health.logs, rem.health.logs, preferRemote);

    /* 回收站合并去重 */
    var trRes = mergeById(loc.trash, rem.trash, 'trash', {}, preferRemote);
    out.trash = trRes.list.sort(function (a, b) { return (b.at || 0) - (a.at || 0); }).slice(0, TRASH_LIMIT);

    return {
      data: migrate(out),
      stats: { fromRemote: fromRemote, fromLocal: fromLocal }
    };
  }

  function purgeTrash(id) {
    data.trash = (data.trash || []).filter(function (x) { return x.id !== id; });
    save();
  }

  function emptyTrash() {
    data.trash = [];
    save();
  }

  /* ---------- 自动快照：轮转保留 3 份 ----------
     单份快照的问题：数据在中途被写坏且已过 10 分钟，那一份也是坏的。 */
  var SNAP_KEY = 'aaaai.snapshot';
  var SNAP_SLOTS = [SNAP_KEY, SNAP_KEY + '.1', SNAP_KEY + '.2'];
  var SNAP_INTERVAL = 10 * 60 * 1000;   // 至少间隔 10 分钟存一次
  var SNAP_AT = '.at';
  var _lastSnap = 0;
  var _snapTurn = 0;

  function readSlot(slot) {
    try {
      var raw = global.localStorage.getItem(slot);
      if (!raw) return null;
      return {
        slot: slot,
        data: JSON.parse(raw),
        at: Number(global.localStorage.getItem(slot + SNAP_AT) || 0)
      };
    } catch (e) { return null; }
  }

  function autoSnapshot() {
    var now = Date.now();
    if (now - _lastSnap < SNAP_INTERVAL) return;
    _lastSnap = now;
    writeSnapshot(now);
  }

  /* 挑选应该写入的槽位：优先空槽，其次时间戳最老的槽，避免刷新页面后总覆写同一个槽 */
  function pickSnapshotSlot() {
    var oldestSlot = SNAP_SLOTS[0];
    var oldestAt = Infinity;
    for (var i = 0; i < SNAP_SLOTS.length; i++) {
      var s = SNAP_SLOTS[i];
      var exists = false;
      try { exists = !!global.localStorage.getItem(s); } catch (e) {}
      if (!exists) return s;
      var at = 0;
      try { at = Number(global.localStorage.getItem(s + SNAP_AT) || 0); } catch (e) {}
      if (at < oldestAt) { oldestAt = at; oldestSlot = s; }
    }
    return oldestSlot;
  }

  /* 立即存一份（不节流），供「改大事之前先留底」用 */
  function writeSnapshot(now) {
    var slot = pickSnapshotSlot();
    try {
      global.localStorage.setItem(slot, JSON.stringify(data));
      global.localStorage.setItem(slot + SNAP_AT, String(now || Date.now()));
      return true;
    } catch (e) { return false; }
  }

  /* 所有快照，时间从新到旧 */
  function listSnapshots() {
    var out = [];
    for (var i = 0; i < SNAP_SLOTS.length; i++) {
      var it = readSlot(SNAP_SLOTS[i]);
      if (it) out.push(it);
    }
    out.sort(function (a, b) { return b.at - a.at; });
    return out;
  }

  function getSnapshot() {
    var all = listSnapshots();
    return all.length ? all[0] : null;
  }

  function restoreSnapshot(slot) {
    var snap = slot ? readSlot(slot) : getSnapshot();
    if (!snap) return false;
    data = migrate(snap.data);
    save();
    return true;
  }

  /* ---------- 冲突备份 ----------
     云端比本机新时，本机那些「还没推上去的改动」会被覆盖。
     覆盖前先整份留底，事后可恢复，不再静默丢。 */
  var CONFLICT_KEY = 'aaaai.conflict';

  function stashConflict() {
    try {
      global.localStorage.setItem(CONFLICT_KEY, JSON.stringify({ at: Date.now(), data: data }));
      return true;
    } catch (e) { return false; }
  }

  function getConflict() {
    try {
      var raw = global.localStorage.getItem(CONFLICT_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.data) return null;
      return o;
    } catch (e) { return null; }
  }

  function clearConflict() {
    try { global.localStorage.removeItem(CONFLICT_KEY); } catch (e) {}
  }

  function restoreConflict() {
    var c = getConflict();
    if (!c) return false;
    data = migrate(c.data);
    save();
    clearConflict();
    return true;
  }

  /* ---------- 生活：财务 ---------- */
  function monthKey(d) { return String(d).slice(0, 7); }

  function financeOfMonth(ym) {
    ym = ym || monthKey(dateStr());
    var out = { income: 0, expense: 0, byCategory: {} };
    data.finance.records.forEach(function (r) {
      if (!r || monthKey(r.date) !== ym) return;
      var amt = num(r.amount, 0);
      if (r.type === 'income') {
        out.income += amt;
      } else {
        out.expense += amt;
        var c = r.category || '其他';
        out.byCategory[c] = (out.byCategory[c] || 0) + amt;
      }
    });
    return out;
  }

  function expenseLastNDays(n) {
    var idx = getIndex();
    var byDate = idx ? idx.expByDate : {};
    var out = [];
    for (var i = n - 1; i >= 0; i--) {
      var d = addDays(dateStr(), -i);
      out.push({ date: d, value: byDate[d] || 0 });
    }
    return out;
  }

  /* ---------- 生活：健康 ---------- */
  function healthOn(date) {
    var idx = getIndex();
    return (idx && idx.healthByDate[date]) || null;
  }

  /* 睡眠时长（小时），跨零点也能算 */
  function sleepHours(log) {
    if (!log || !log.sleepAt || !log.wakeAt) return 0;
    var a = String(log.sleepAt).split(':').map(Number);
    var b = String(log.wakeAt).split(':').map(Number);
    if (a.length < 2 || b.length < 2 || !isFinite(a[0]) || !isFinite(a[1]) || !isFinite(b[0]) || !isFinite(b[1])) return 0;
    var mins = (b[0] * 60 + b[1]) - (a[0] * 60 + a[1]);
    if (mins < 0) mins += 1440;
    return Math.round(mins / 6) / 10;   // 保留一位小数
  }

  function sleepLastNDays(n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) {
      var d = addDays(dateStr(), -i);
      out.push({ date: d, value: sleepHours(healthOn(d)) });
    }
    return out;
  }

  /* ---------- 作息（入睡 / 起床「时刻」，不只是时长） ----------
     时长只说睡够了没有，时刻才说作息稳不稳。
     坐标统一成「距 19:00 的分钟数」（19:00 = 0，次日 13:00 = 1080），
     这样跨午夜的 23:30 → 07:10 是一根连续的条，不会绕回原点。 */
  var NIGHT_ANCHOR = 19 * 60;

  function clockOffset(t) {
    var p = String(t == null ? '' : t).split(':');
    if (p.length < 2) return null;
    var h = Number(p[0]), m = Number(p[1]);
    if (isNaN(h) || isNaN(m)) return null;
    return (((h * 60 + m) - NIGHT_ANCHOR) % 1440 + 1440) % 1440;
  }

  function minutesToHM(m) {
    var v = ((Math.round(m) % 1440) + 1440) % 1440;
    var h = Math.floor(v / 60), mm = v % 60;
    return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm;
  }

  /* 近 n 天的作息窗口。缺记的日子 ok:false（不是 0 —— 缺记 ≠ 睡了 0 小时） */
  function sleepWindowLastNDays(n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) {
      var d = addDays(dateStr(), -i);
      var log = healthOn(d);
      var a = log ? clockOffset(log.sleepAt) : null;
      var b = log ? clockOffset(log.wakeAt) : null;
      if (a === null || b === null || b <= a) { out.push({ date: d, ok: false }); continue; }
      out.push({
        date: d, ok: true, from: a, to: b,
        sleepAt: log.sleepAt, wakeAt: log.wakeAt,
        hours: sleepHours(log)
      });
    }
    return out;
  }

  /* 作息汇总：平均入睡 / 起床时刻、入睡时刻的波动（分钟）、最近是不是在往后挪。
     注意 `rows` 返回的是**全部**日期（含「没记」的空行）—— 画图要靠它把缺口画出来，
     如果只返回有记录的天，缺口会被悄悄抹平，「哪几天没记」就再也看不出来了。 */
  function sleepRhythm(days) {
    var all = sleepWindowLastNDays(days || 14);
    var rows = all.filter(function (r) { return r.ok; });
    var blank = {
      n: 0, days: days || 14, rows: all,
      avgFrom: null, avgTo: null,
      avgSleepAt: '', avgWakeAt: '', driftMin: 0, recentDrift: null, avgHours: 0
    };
    if (!rows.length) return blank;

    var sumFrom = 0, sumTo = 0, sumH = 0;
    rows.forEach(function (r) { sumFrom += r.from; sumTo += r.to; sumH += r.hours; });
    var avgFrom = sumFrom / rows.length;
    var avgTo = sumTo / rows.length;
    var drift = Math.sqrt(rows.reduce(function (s, r) {
      return s + (r.from - avgFrom) * (r.from - avgFrom);
    }, 0) / rows.length);

    /* 后半段 vs 前半段：>15 分钟才算「在漂」，否则只是噪声 */
    var recentDrift = null;
    if (rows.length >= 6) {
      var half = Math.floor(rows.length / 2);
      var prev = rows.slice(0, half), now = rows.slice(rows.length - half);
      function meanFrom(arr) { return arr.reduce(function (s, r) { return s + r.from; }, 0) / arr.length; }
      recentDrift = Math.round(meanFrom(now) - meanFrom(prev));
      if (Math.abs(recentDrift) <= 15) recentDrift = 0;
    }

    return {
      n: rows.length, days: days || 14, rows: all,
      avgFrom: avgFrom, avgTo: avgTo,
      avgSleepAt: minutesToHM(avgFrom + NIGHT_ANCHOR),
      avgWakeAt: minutesToHM(avgTo + NIGHT_ANCHOR),
      driftMin: Math.round(drift),
      recentDrift: recentDrift,
      avgHours: Math.round(sumH / rows.length * 10) / 10
    };
  }

  /* ---------- 心情 ---------- */
  var MOOD_FACES = ['😫', '😔', '😐', '🙂', '😄'];
  var MOOD_LABELS = ['很差', '一般', '还行', '不错', '很好'];

  function moodOn(date) {
    var idx = getIndex();
    return (idx && idx.moodByDate[date]) || null;
  }

  function moodsLastNDays(n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) {
      var d = addDays(dateStr(), -i);
      var m = moodOn(d);
      out.push({ date: d, value: m ? m.score : 0 });
    }
    return out;
  }

  /* ---------- 重要的日子 ---------- */
  /* 下一次到来的日期（支持每年重复） */
  function nextOccurrence(item) {
    var today = dateStr();
    if (!item || !item.date) return today;
    if (item.repeat !== 'yearly') return String(item.date).slice(0, 10);
    var base = parseDate(item.date);
    if (!isValidDate(base)) return String(item.date).slice(0, 10);
    var t = parseDate(today);
    var next = new Date(t.getFullYear(), base.getMonth(), base.getDate());
    if (dayDiff(dateStr(next), today) < 0) {
      next = new Date(t.getFullYear() + 1, base.getMonth(), base.getDate());
    }
    return dateStr(next);
  }

  function upcomingDates(limit) {
    return data.importantDates.map(function (it) {
      var next = nextOccurrence(it);
      var days = dayDiff(next, dateStr());
      var years = 0;
      if (it.repeat === 'yearly') {
        var b = parseDate(it.date), n = parseDate(next);
        if (isValidDate(b) && isValidDate(n)) years = Math.max(0, n.getFullYear() - b.getFullYear());
      }
      return { item: it, next: next, days: days, years: years };
    }).filter(function (x) { return x.days >= 0; })
      .sort(function (a, b) { return a.days - b.days; })
      .slice(0, limit || 50);
  }

  /* ---------- 书影音 ---------- */
  function bookStats() {
    var out = { want: 0, reading: 0, done: 0 };
    data.books.forEach(function (b) { out[b.status] = (out[b.status] || 0) + 1; });
    return out;
  }

  /* ---------- 目标 ---------- */
  function goalProgress(g) {
    if (!g || !g.target) return 0;
    return Math.max(0, Math.min(1, (g.current || 0) / g.target));
  }

  /* ============================================================
     生活统计（v22）
     ------------------------------------------------------------
     唯一口径：**没记录 = null，绝不是 0**。
     心情分值域是 1-5，填 0 会被折线画成「心情极差的一天」；
     专注分钟填 0 也有风险 ——「没打开应用」和「打开了但没学」不是一回事。
     所以下面的取数函数一律：没记录给 null；专注分钟还要先过 hasAnyRecord()，
     只有「那天确实有痕迹」才认这个 0。
     ============================================================ */

  /* 样本门槛：低于 MIN 不给数字，低于 ENOUGH 只给图和数字、不给结论句 */
  var SAMPLE_MIN = 5;
  var SAMPLE_ENOUGH = 14;

  var SLEEP_BUCKETS = [
    { label: '<6h',  min: 0,   max: 6 },
    { label: '6-7h', min: 6,   max: 7 },
    { label: '7-8h', min: 7,   max: 8 },
    { label: '>8h',  min: 8,   max: 999 }
  ];

  var MOOD_BUCKETS = [
    { label: '1-2分', min: 1, max: 3 },
    { label: '3分',   min: 3, max: 4 },
    { label: '4-5分', min: 4, max: 9 }
  ];

  /* 这一天有没有任何痕迹。用来区分「真的 0」和「不知道」（走 O(1) 日期索引） */
  function hasAnyRecord(date) {
    var idx = getIndex();
    return !!(idx && idx.anyDates[date]);
  }

  function eachDay(days, fn) {
    for (var i = days - 1; i >= 0; i--) fn(addDays(dateStr(), -i), i);
  }

  /* 心情序列：{ date, value: 1-5 | null } */
  function moodSeries(days) {
    var out = [];
    eachDay(days, function (d) {
      var m = moodOn(d);
      out.push({ date: d, value: m ? m.score : null });
    });
    return out;
  }

  /* 睡眠序列：{ date, value: 小时 | null } */
  function sleepSeries(days) {
    var out = [];
    eachDay(days, function (d) {
      var h = sleepHours(healthOn(d));
      out.push({ date: d, value: h > 0 ? h : null });
    });
    return out;
  }

  /* 专注序列：{ date, value: 分钟 | null }。kind 省略 = 考研 + 课业 */
  function focusSeries(days, kind) {
    var out = [];
    eachDay(days, function (d) {
      out.push({ date: d, value: hasAnyRecord(d) ? minutesOn(d, kind) : null });
    });
    return out;
  }

  /* 一组序列的平均值 + 有效样本量 */
  function statOf(series) {
    var n = 0, sum = 0;
    series.forEach(function (s) {
      if (s.value === null || s.value === undefined) return;
      n++; sum += s.value;
    });
    return { avg: n ? sum / n : null, n: n };
  }

  /* 心情的均分 / 波动（标准差）/ 最好的三天 / 最差的三天 */
  function moodStats(days) {
    var vals = moodSeries(days).filter(function (s) { return s.value !== null; });
    var n = vals.length;
    if (!n) return { n: 0, avg: null, sd: null, best: [], worst: [] };

    var sum = 0;
    vals.forEach(function (s) { sum += s.value; });
    var avg = sum / n;

    var acc = 0;
    vals.forEach(function (s) { acc += (s.value - avg) * (s.value - avg); });

    var sorted = vals.slice().sort(function (a, b) {
      return b.value - a.value || (a.date < b.date ? -1 : 1);
    });

    return {
      n: n,
      avg: avg,
      sd: Math.sqrt(acc / n),
      best: sorted.slice(0, 3),
      worst: sorted.slice(-3).reverse()
    };
  }

  /* 习惯坚持率：打勾天数 ÷（习惯数 × 天数） */
  function habitRate(days) {
    if (!data.habits.length) return { rate: null, done: 0, total: 0, habits: 0 };
    var done = 0;
    eachDay(days, function (d) {
      data.habits.forEach(function (h) { if (h.log && h.log[d]) done++; });
    });
    var total = data.habits.length * days;
    return { rate: total ? done / total : null, done: done, total: total, habits: data.habits.length };
  }

  /* 近 n 天的生活摘要（4 个数字 + 各自覆盖率） */
  function lifeSummary(days) {
    days = days || 30;
    var mood = statOf(moodSeries(days));
    var sleepSer = sleepSeries(days);
    var sleep = statOf(sleepSer);

    var sleepOk = 0;
    sleepSer.forEach(function (s) { if (s.value !== null && s.value >= 7) sleepOk++; });

    var expenseTotal = 0, expenseDays = 0;
    expenseLastNDays(days).forEach(function (x) {
      expenseTotal += x.value;
      if (x.value > 0) expenseDays++;
    });

    return {
      days: days,
      mood:    { avg: mood.avg, n: mood.n },
      sleep:   { avg: sleep.avg, n: sleep.n, ok: sleepOk },
      expense: { total: expenseTotal, n: expenseDays },
      habit:   habitRate(days)
    };
  }

  /* 心情分档：**按他自己的分位点切三档**，不是固定的 1-2 / 3 / 4-5。
     为什么：心情分布通常偏高位（多数日子 4-5 分），固定档位会让最低那档
     永远凑不到 5 天 → 这张卡就永远给不出结论，等于白做。
     样本太少（<15 天）时退回固定档位，反正那时候本来也不下结论。 */
  function moodTerciles(days) {
    var vals = moodSeries(days).filter(function (s) { return s.value !== null; })
      .map(function (s) { return s.value; })
      .sort(function (a, b) { return a - b; });

    if (vals.length < SAMPLE_MIN * 3) return MOOD_BUCKETS.slice();

    var a = vals[Math.floor((vals.length - 1) / 3)];
    var b = vals[Math.floor((vals.length - 1) * 2 / 3)];
    if (a >= b) return MOOD_BUCKETS.slice();     /* 分数全一样，没有可分的信息 */

    function lab(lo, hi) { return lo === hi ? (lo + '分') : (lo + '-' + hi + '分'); }
    return [
      { label: lab(vals[0], a), min: -1,        max: a + 0.5 },
      { label: lab(a + 1, b),   min: a + 0.5,   max: b + 0.5 },
      { label: lab(b + 1, vals[vals.length - 1]), min: b + 0.5, max: 999 }
    ];
  }

  /* 分桶统计：samples = [{ x, y }]，任一为 null 的样本直接丢 */
  function bucketStats(samples, buckets) {
    return (buckets || []).map(function (b) {
      var vals = [];
      samples.forEach(function (s) {
        if (s.x === null || s.x === undefined) return;
        if (s.y === null || s.y === undefined) return;
        if (s.x < b.min || s.x >= b.max) return;
        vals.push(s.y);
      });
      var sum = 0;
      vals.forEach(function (v) { sum += v; });
      return { label: b.label, n: vals.length, avg: vals.length ? sum / vals.length : null };
    });
  }

  /* 隔夜关联样本：x = 前一晚睡眠小时，y = 次日专注分钟 */
  function sleepToNextFocus(days) {
    var out = [];
    for (var i = days - 1; i >= 1; i--) {
      var night = addDays(dateStr(), -i);
      var next = addDays(dateStr(), -(i - 1));
      var h = sleepHours(healthOn(night));
      out.push({
        x: h > 0 ? h : null,
        y: hasAnyRecord(next) ? minutesOn(next) : null,
        date: night,
        next: next
      });
    }
    return out;
  }

  /* 同日关联样本：x = 当天心情分，y = 当天专注分钟 */
  function moodToFocus(days) {
    var out = [];
    eachDay(days, function (d) {
      var m = moodOn(d);
      out.push({ x: m ? m.score : null, y: m ? minutesOn(d) : null, date: d });
    });
    return out;
  }

  /* 结论句：把桶说成人话，必须带两边的天数和数值 */
  function bucketSentence(buckets, unit, days) {
    var ok = (buckets || []).filter(function (b) {
      return b.n >= SAMPLE_MIN && b.avg !== null;
    });
    if (ok.length < 2) return '';
    var hi = ok[0], lo = ok[ok.length - 1];
    ok.forEach(function (b) {
      if (b.avg > hi.avg) hi = b;
      if (b.avg < lo.avg) lo = b;
    });
    return '在你这 ' + days + ' 天里，' + hi.label + ' 的 ' + hi.n + ' 天平均 '
         + Math.round(hi.avg) + unit + '，' + lo.label + ' 的 ' + lo.n + ' 天平均 '
         + Math.round(lo.avg) + unit + '。只是同时出现的规律，不是因果。';
  }

  global.Store = {
    KEY: KEY,
    EBBINGHAUS: EBBINGHAUS,
    get data() { return data; },
    load: load,
    save: save,
    persistNow: persist,      // 只落盘，不改 _updatedAt（拉取云端数据后纠正时间戳用）
    replaceSilent: replaceSilent,
    invalidateCache: invalidateCache,
    mergeDB: mergeDB,
    recordTombstone: recordTombstone,
    subscribe: subscribe,
    uid: uid,
    dateStr: dateStr,
    parseDate: parseDate,
    addDays: addDays,
    dayDiff: dayDiff,
    daysUntil: daysUntil,
    subjectById: subjectById,
    subjectProgress: subjectProgress,
    overallProgress: overallProgress,
    tasksOn: tasksOn,
    workTasksOn: workTasksOn,
    allWorkTasks: allWorkTasks,
    workTaskStats: workTaskStats,
    minutesOn: minutesOn,
    minutesSplitOn: minutesSplitOn,
    workTotals: workTotals,
    workById: workById,
    streakOf: streakOf,
    recentTaskTitles: recentTaskTitles,
    isFresh: isFresh,
    habitDoneToday: habitDoneToday,
    getSnapshot: getSnapshot,
    listSnapshots: listSnapshots,
    writeSnapshot: writeSnapshot,
    restoreSnapshot: restoreSnapshot,
    stashConflict: stashConflict,
    getConflict: getConflict,
    clearConflict: clearConflict,
    restoreConflict: restoreConflict,
    onQuota: onQuota,
    isQuotaFull: isQuotaFull,
    storageInfo: storageInfo,
    formatBytes: formatBytes,
    onExternalChange: onExternalChange,
    bindTabSync: bindTabSync,
    toTrash: toTrash,
    restoreTrash: restoreTrash,
    purgeTrash: purgeTrash,
    emptyTrash: emptyTrash,
    TRASH_LABEL: TRASH_LABEL,
    markBackup: markBackup,
    daysSinceBackup: daysSinceBackup,
    shouldRemindBackup: shouldRemindBackup,
    dismissBackupHint: dismissBackupHint,
    markInstall: markInstall,
    /* 生活相关 */
    financeOfMonth: financeOfMonth,
    expenseLastNDays: expenseLastNDays,
    healthOn: healthOn,
    sleepHours: sleepHours,
    sleepLastNDays: sleepLastNDays,
    moodOn: moodOn,
    moodsLastNDays: moodsLastNDays,
    nextOccurrence: nextOccurrence,
    upcomingDates: upcomingDates,
    bookStats: bookStats,
    goalProgress: goalProgress,
    MOOD_FACES: MOOD_FACES,
    MOOD_LABELS: MOOD_LABELS,
    /* 生活统计（v22）：口径全在这里，analytics.js 只负责画 */
    SAMPLE_MIN: SAMPLE_MIN,
    SAMPLE_ENOUGH: SAMPLE_ENOUGH,
    SLEEP_BUCKETS: SLEEP_BUCKETS,
    MOOD_BUCKETS: MOOD_BUCKETS,
    hasAnyRecord: hasAnyRecord,
    moodSeries: moodSeries,
    sleepSeries: sleepSeries,
    focusSeries: focusSeries,
    moodStats: moodStats,
    moodTerciles: moodTerciles,
    habitRate: habitRate,
    lifeSummary: lifeSummary,
    bucketStats: bucketStats,
    sleepToNextFocus: sleepToNextFocus,
    moodToFocus: moodToFocus,
    bucketSentence: bucketSentence,
    /* 作息（v24）：入睡/起床「时刻」，不只是时长 */
    clockOffset: clockOffset,
    minutesToHM: minutesToHM,
    sleepWindowLastNDays: sleepWindowLastNDays,
    sleepRhythm: sleepRhythm,
    exportJSON: exportJSON,
    importJSON: importJSON,
    clearAllStorage: clearAllStorage,
    getTheme: getTheme,
    setTheme: setTheme,
    THEMES: THEMES,
    themeInfo: themeInfo,
    getFontScale: getFontScale,
    setFontScale: setFontScale,
    timeBlocksOn: timeBlocksOn,
    dueFlashcardsCount: dueFlashcardsCount,
    defaultDB: defaultDB,
    migrate: migrate,
    BUILTIN_FORMULAS: BUILTIN_FORMULAS,
    BUILTIN_CARDS: BUILTIN_CARDS
  };
})(window);
