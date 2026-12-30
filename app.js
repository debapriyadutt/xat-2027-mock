/* XAT 2027 Multi-Mock Exam Engine (11 Mocks: 4 Original + 7 Official PYQs) */
(function () {
  'use strict';

  const LAST_MOCK_KEY = 'xat2027_last_mock_id';
  const HISTORY_KEY = 'xat2027_mock_history_v1';
  const THEME_KEY = 'xat2027_theme';
  const SCRATCH_KEY = 'xat2027_scratch';
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];

  const REGISTRY = window.XAT_MOCK_REGISTRY || [];
  window.XAT_MOCKS = window.XAT_MOCKS || {};

  const SECTION_META = {
    VALR: { name: 'VALR', full: 'Verbal Ability & Logical Reasoning', part: 1 },
    DM:   { name: 'DM',   full: 'Decision Making', part: 1 },
    QADI: { name: 'QADI', full: 'Quantitative Aptitude & Data Interpretation', part: 1 },
    GK:   { name: 'GK',   full: 'General Knowledge', part: 2 }
  };

  // Runtime state
  let selectedMockId = localStorage.getItem(LAST_MOCK_KEY) || (REGISTRY[0] && REGISTRY[0].id) || 'mock-2027-1';
  if (!REGISTRY.some((m) => m.id === selectedMockId)) selectedMockId = 'mock-2027-1';
  let libFilter = 'all';
  let config = { mode: 'guided', skipLimit: 12, timerMode: 'soft' };
  let activeMock = null; // { meta, stimuli, questions }
  let state = null;
  let tickHandle = null;
  let soundOn = false;
  let audioCtx = null;
  let paletteFilter = 'all';
  let reviewFilter = 'all';
  let showMobilePassage = true;
  let currentCalcExpr = '';

  const $ = (id) => document.getElementById(id);
  const saveKey = (mockId) => `xat2027_attempt_${mockId}`;

  // ======== Theme ========
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem(THEME_KEY, t);
    const label = t === 'dark' ? 'Light' : 'Dark';
    if ($('btn-theme-lobby')) $('btn-theme-lobby').textContent = label;
    if ($('btn-theme-exam')) $('btn-theme-exam').textContent = label;
  }
  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  }
  applyTheme(localStorage.getItem(THEME_KEY) || 'light');

  // ======== Dynamic Mock Loader ========
  function loadMock(mockId) {
    return new Promise((resolve, reject) => {
      if (window.XAT_MOCKS[mockId]) {
        resolve(window.XAT_MOCKS[mockId]);
        return;
      }
      const entry = REGISTRY.find((m) => m.id === mockId);
      if (!entry) { reject(new Error('Unknown mock id: ' + mockId)); return; }
      $('loading-text').textContent = `Loading ${entry.title}…`;
      $('loading-overlay').classList.remove('hidden');
      const s = document.createElement('script');
      s.src = entry.file + '?v=' + Date.now();
      s.onload = () => {
        $('loading-overlay').classList.add('hidden');
        if (window.XAT_MOCKS[mockId]) resolve(window.XAT_MOCKS[mockId]);
        else reject(new Error(`Mock file loaded but did not register ${mockId}`));
      };
      s.onerror = () => {
        $('loading-overlay').classList.add('hidden');
        reject(new Error(`Could not load ${entry.file}. This mock may still be compiling.`));
      };
      document.head.appendChild(s);
    });
  }

  // ======== History & Storage ========
  function getHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '{}'); } catch (_) { return {}; }
  }
  function recordHistory(mockId, entry) {
    const h = getHistory();
    const prev = h[mockId];
    h[mockId] = {
      attempts: (prev ? prev.attempts : 0) + 1,
      bestNet: prev && prev.bestNet !== null ? Math.max(prev.bestNet, entry.net) : entry.net,
      lastNet: entry.net,
      lastPct: entry.pct,
      lastDate: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      totalQs: entry.totalQs
    };
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h)); } catch (_) {}
  }
  function getSavedAttempt(mockId) {
    try {
      const raw = localStorage.getItem(saveKey(mockId));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && !parsed.submitted) ? parsed : null;
    } catch (_) { return null; }
  }
  function saveState() {
    if (!state) return;
    try { localStorage.setItem(saveKey(state.mockId), JSON.stringify(state)); } catch (_) {}
  }

  // ======== Helpers ========
  function fmtTime(sec) {
    const neg = sec < 0;
    const s = Math.abs(Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const mm = String(m).padStart(2, '0');
    const rr = String(r).padStart(2, '0');
    return (neg ? '+' : '') + (h > 0 ? `${h}:${mm}:${rr}` : `${mm}:${rr}`);
  }
  function fmtSecShort(sec) {
    const m = Math.floor(sec / 60);
    const r = sec % 60;
    return m > 0 ? (r > 0 ? `${m}m ${r}s` : `${m}m`) : `${r}s`;
  }
  function getStimulus(q) {
    const map = activeMock ? (activeMock.stimuli || {}) : {};
    if (q.passageId && map[q.passageId]) return map[q.passageId];
    if (q.caseletId && map[q.caseletId]) return map[q.caseletId];
    if (q.diSetId && map[q.diSetId]) return map[q.diSetId];
    return null;
  }
  function activeQuestions() {
    if (!activeMock || !state) return [];
    const byId = new Map(activeMock.questions.map((q) => [q.id, q]));
    return state.questionIds.map((id) => byId.get(id)).filter(Boolean);
  }
  function currentQ() {
    const qs = activeQuestions();
    return qs[state.currentIndex] || qs[0];
  }
  function playChime() {
    if (!soundOn) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = 660;
      g.gain.setValueAtTime(0.08, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.35);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + 0.36);
    } catch (_) {}
  }

  // ======== Lobby Controls & Library Rendering ========
  function setSegValue(id, val) {
    const el = $(id);
    if (!el) return;
    el.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.val === String(val));
    });
  }
  function bindSeg(id, key, onUpdate) {
    const el = $(id);
    if (!el) return;
    el.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setSegValue(id, btn.dataset.val);
        config[key] = key === 'skipLimit' ? Number(btn.dataset.val) : btn.dataset.val;
        if (onUpdate) onUpdate(config[key]);
      });
    });
  }
  bindSeg('cfg-mode', 'mode', (v) => {
    $('hint-mode').textContent = v === 'guided'
      ? 'Shows full step-by-step solution immediately after each question is answered or revealed.'
      : 'Authentic TCS iON CBT mode: solutions stay hidden until submission (or peek if needed).';
  });
  bindSeg('cfg-skip', 'skipLimit');
  bindSeg('cfg-timer', 'timerMode');

  function selectMock(mockId) {
    const entry = REGISTRY.find((m) => m.id === mockId);
    if (!entry) return;
    selectedMockId = mockId;
    localStorage.setItem(LAST_MOCK_KEY, mockId);
    config.skipLimit = entry.defaultSkipLimit || 12;
    setSegValue('cfg-skip', config.skipLimit);
    $('selected-mock-label').innerHTML = `Selected: <strong>${entry.title}</strong>`;
    $('sec-for-label').textContent = `— from ${entry.title}`;
    $('btn-start-full').textContent = `Start ${entry.badge} (${entry.expectedQs} Qs)`;
    renderMockGrid();
    checkSavedAttempt();
  }

  function renderMockGrid() {
    const hist = getHistory();
    const list = REGISTRY.filter((m) => libFilter === 'all' || m.category === libFilter);
    $('mock-grid').innerHTML = list.map((m) => {
      const saved = getSavedAttempt(m.id);
      const h = hist[m.id];
      const loadedMeta = window.XAT_MOCKS[m.id] ? window.XAT_MOCKS[m.id].meta : null;
      const qLabel = loadedMeta && loadedMeta.totalQs ? `${loadedMeta.totalQs} Qs` : `${m.expectedQs} Qs`;
      let statusHTML = '<span class="mock-status" style="color:var(--text-faint)">Not started</span>';
      if (saved) {
        const cnt = Object.values(saved.answers || {}).filter((a) => a !== null && a !== undefined).length;
        statusHTML = `<span class="mock-status prog">In progress · ${cnt}/${saved.questionIds.length}</span>`;
      } else if (h) {
        statusHTML = `<span class="mock-status done">Best: ${h.bestNet.toFixed(2)} (${h.lastDate})</span>`;
      }
      return `<div class="mock-card ${m.id === selectedMockId ? 'selected' : ''}" data-select-mock="${m.id}">
        <div>
          <div class="mock-card-top">
            <span class="mock-badge ${m.category === 'pyq' ? 'pyq' : 'orig'}">${m.badge}</span>
            <span class="badge">${m.difficulty}</span>
          </div>
          <h3>${m.title}</h3>
          <p>${m.subtitle}</p>
        </div>
        <div>
          <div class="mock-meta-row">
            <span class="mono">${qLabel} · ${m.durationMin}m</span>
            ${statusHTML}
          </div>
          <div class="mock-card-actions" style="margin-top:0.65rem;">
            <button type="button" class="btn btn-sm ${m.id === selectedMockId ? 'btn-primary' : ''}" style="flex:1;" data-launch-mock="${m.id}">${saved ? 'Resume →' : 'Start Mock →'}</button>
          </div>
        </div>
      </div>`;
    }).join('');

    $('mock-grid').querySelectorAll('[data-select-mock]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-launch-mock]')) return;
        selectMock(card.dataset.selectMock);
      });
    });
    $('mock-grid').querySelectorAll('[data-launch-mock]').forEach((btn) => {
      btn.addEventListener('click', () => launchMock(btn.dataset.launchMock));
    });
  }

  function checkSavedAttempt() {
    const saved = getSavedAttempt(selectedMockId);
    if (!saved) { $('resume-banner').classList.add('hidden'); return; }
    const entry = REGISTRY.find((m) => m.id === selectedMockId);
    const ansCount = Object.values(saved.answers || {}).filter((a) => a !== null && a !== undefined).length;
    $('resume-title').textContent = `Saved attempt: ${entry ? entry.title : selectedMockId}`;
    $('resume-summary').textContent = `${saved.scopeLabel} · ${saved.config.mode === 'guided' ? 'Guided' : 'CBT Sim'} · ${ansCount}/${saved.questionIds.length} answered`;
    $('resume-banner').classList.remove('hidden');
  }

  async function launchMock(mockId, sectionOnly = null) {
    try {
      const entry = REGISTRY.find((m) => m.id === mockId);
      const mockObj = await loadMock(mockId);
      activeMock = mockObj;
      if (selectedMockId !== mockId && entry) {
        config.skipLimit = entry.defaultSkipLimit || 12;
        setSegValue('cfg-skip', config.skipLimit);
      }
      selectedMockId = mockId;
      localStorage.setItem(LAST_MOCK_KEY, mockId);

      // If no sectional filter and an in-progress full attempt exists, resume it
      if (!sectionOnly) {
        const saved = getSavedAttempt(mockId);
        if (saved) {
          state = saved;
          enterExamView();
          return;
        }
      }

      const qs = sectionOnly
        ? mockObj.questions.filter((q) => q.section === sectionOnly)
        : mockObj.questions;
      if (!qs.length) {
        alert(`No ${sectionOnly} questions found in this mock.`);
        return;
      }
      const label = sectionOnly
        ? `${mockObj.meta.title} — ${SECTION_META[sectionOnly].full}`
        : mockObj.meta.title;
      startSession(mockObj, qs.map((q) => q.id), label);
    } catch (err) {
      alert(err.message);
    }
  }

  function startSession(mockObj, questionIds, scopeLabel) {
    activeMock = mockObj;
    const byId = new Map(mockObj.questions.map((q) => [q.id, q]));
    const qs = questionIds.map((id) => byId.get(id)).filter(Boolean);
    const p1Sec = qs.filter((q) => q.section !== 'GK').reduce((s, q) => s + q.timeLimit, 0);
    const p2Sec = qs.filter((q) => q.section === 'GK').reduce((s, q) => s + q.timeLimit, 0);
    state = {
      mockId: mockObj.meta.id,
      scopeLabel,
      config: { ...config },
      questionIds: qs.map((q) => q.id),
      currentIndex: 0,
      answers: {},
      locked: {},
      revealed: {},
      flagged: {},
      visited: {},
      timeSpent: {},
      chimeFired: {},
      part1Remaining: p1Sec || 0,
      part2Remaining: p2Sec || 0,
      paused: false,
      submitted: false,
      startedAt: Date.now()
    };
    state.visited[qs[0].id] = true;
    saveState();
    enterExamView();
  }

  function enterExamView() {
    $('view-lobby').classList.add('hidden');
    $('view-results').classList.add('hidden');
    $('view-exam').classList.remove('hidden');
    $('pf-wrong').classList.toggle('hidden', state.config.mode !== 'guided' && !state.submitted);
    renderExam();
    startTimer();
  }

  function showLobby() {
    stopTimer();
    $('calc-modal').classList.add('hidden');
    $('scratch-modal').classList.add('hidden');
    $('view-exam').classList.add('hidden');
    $('view-results').classList.add('hidden');
    $('view-lobby').classList.remove('hidden');
    renderMockGrid();
    checkSavedAttempt();
  }

  // ======== Timer ========
  function startTimer() {
    stopTimer();
    tickHandle = setInterval(() => {
      if (!state || state.paused || state.submitted) return;
      const q = currentQ();
      if (!q) return;
      if (q.section === 'GK') {
        if (state.part2Remaining > 0) state.part2Remaining--;
      } else {
        if (state.part1Remaining > 0) state.part1Remaining--;
      }
      if (!state.revealed[q.id]) {
        state.timeSpent[q.id] = (state.timeSpent[q.id] || 0) + 1;
        const rem = q.timeLimit - state.timeSpent[q.id];
        if (rem <= 0 && !state.chimeFired[q.id]) {
          state.chimeFired[q.id] = true;
          playChime();
          if (state.config.timerMode === 'strict') {
            state.locked[q.id] = true;
            state.revealed[q.id] = true;
            saveState();
            renderExam();
            return;
          }
        }
      }
      updateTimerUI();
      if ((state.timeSpent[q.id] || 0) % 5 === 0) saveState();
    }, 1000);
  }
  function stopTimer() {
    if (tickHandle) { clearInterval(tickHandle); tickHandle = null; }
  }
  function updateTimerUI() {
    if (!state) return;
    const q = currentQ();
    const spent = state.timeSpent[q.id] || 0;
    const rem = q.timeLimit - spent;
    const pct = Math.max(0, Math.min(100, (rem / q.timeLimit) * 100));
    const qBox = $('q-timer-box'), qVal = $('q-timer-val'), fill = $('q-prog-fill');
    qBox.classList.remove('warn', 'danger');
    if (state.revealed[q.id]) {
      qVal.textContent = fmtTime(spent);
      fill.style.width = '100%';
    } else if (rem <= 0) {
      qVal.textContent = fmtTime(rem) + ' ov';
      qBox.classList.add('danger');
      fill.style.width = '0%';
    } else {
      qVal.textContent = fmtTime(rem);
      fill.style.width = pct + '%';
      if (rem <= 10 || pct < 15) qBox.classList.add('danger');
      else if (rem <= 30 || pct < 30) qBox.classList.add('warn');
    }
    const isGK = q.section === 'GK';
    const partRem = isGK ? state.part2Remaining : state.part1Remaining;
    $('total-timer-lbl').textContent = isGK ? 'Part 2 · GK' : 'Part 1';
    $('total-timer-val').textContent = fmtTime(partRem);
    $('total-timer-box').classList.toggle('danger', partRem <= 60);
    $('btn-pause').textContent = state.paused ? 'Resume' : 'Pause';
  }

  // ======== Score Calculation ========
  function computeMetrics() {
    const qs = activeQuestions();
    const sections = {};
    for (const q of qs) {
      if (!sections[q.section]) {
        sections[q.section] = { total: 0, attempted: 0, correct: 0, wrong: 0, unattempted: 0, timeSpent: 0, targetTime: 0, rawScore: 0 };
      }
      const s = sections[q.section];
      s.total++;
      s.targetTime += q.timeLimit;
      s.timeSpent += (state.timeSpent[q.id] || 0);
      const a = state.answers[q.id];
      if (a === undefined || a === null) s.unattempted++;
      else {
        s.attempted++;
        if (a === q.correct) { s.correct++; s.rawScore += 1; }
        else { s.wrong++; if (q.section !== 'GK') s.rawScore -= 0.25; }
      }
    }
    const p1Qs = qs.filter((q) => q.section !== 'GK');
    const p1Unattempted = p1Qs.filter((q) => state.answers[q.id] === undefined || state.answers[q.id] === null).length;
    const p1Raw = p1Qs.reduce((sum, q) => {
      const a = state.answers[q.id];
      if (a === undefined || a === null) return sum;
      return sum + (a === q.correct ? 1 : -0.25);
    }, 0);
    const applySkip = p1Qs.length >= 20;
    const skipThreshold = p1Qs.length >= 70
      ? state.config.skipLimit
      : Math.round(state.config.skipLimit * (p1Qs.length / 75));
    const penalizedSkips = applySkip ? Math.max(0, p1Unattempted - skipThreshold) : 0;
    const skipPenalty = +(penalizedSkips * 0.10).toFixed(2);
    const p1Net = +(p1Raw - skipPenalty).toFixed(2);
    const gkScore = sections.GK ? sections.GK.correct : 0;
    return { sections, p1Count: p1Qs.length, p1Unattempted, skipThreshold, penalizedSkips, skipPenalty, p1Raw: +p1Raw.toFixed(2), p1Net, gkScore };
  }

  function estimatePercentile(p1Net, p1Count) {
    if (p1Count === 0) return null;
    const scaled = p1Count === 75 ? p1Net : (p1Net / p1Count) * 75;
    const pts = [
      [-10, 5], [0, 20], [8, 45], [14, 65], [19, 75], [23, 82],
      [27, 88], [30.4, 95], [33.5, 97.5], [36.8, 99], [41, 99.6], [44, 99.9], [52, 99.99], [75, 100]
    ];
    if (scaled <= pts[0][0]) return 5;
    if (scaled >= pts[pts.length - 1][0]) return 99.99;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      if (scaled >= x1 && scaled <= x2) return +((y1 + ((scaled - x1) / (x2 - x1)) * (y2 - y1)).toFixed(1));
    }
    return 50;
  }

  // ======== Rendering Exam ========
  function renderSectionTabs() {
    const qs = activeQuestions();
    const present = ['VALR', 'DM', 'QADI', 'GK'].filter((s) => qs.some((q) => q.section === s));
    const curSec = currentQ().section;
    let html = '', addedSep = false;
    present.forEach((sec) => {
      if (sec === 'GK' && !addedSep && html) { html += '<div class="part-sep"></div>'; addedSep = true; }
      const secQs = qs.filter((q) => q.section === sec);
      const ans = secQs.filter((q) => state.answers[q.id] !== undefined && state.answers[q.id] !== null).length;
      html += `<button type="button" class="sec-tab ${sec === curSec ? 'active' : ''}" data-jump-sec="${sec}">${sec}<span class="tab-cnt">${ans}/${secQs.length}</span></button>`;
    });
    $('sec-tabs').innerHTML = html;
    $('sec-tabs').querySelectorAll('[data-jump-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = qs.findIndex((q) => q.section === btn.dataset.jumpSec);
        if (idx >= 0) goToIndex(idx);
      });
    });
    const hasGK = qs.some((q) => q.section === 'GK');
    const hasP1 = qs.some((q) => q.section !== 'GK');
    const sw = $('btn-switch-part');
    if (hasGK && hasP1) {
      sw.classList.remove('hidden');
      sw.textContent = curSec === 'GK' ? '← Back to Part 1' : 'Go to Part 2 (GK) →';
    } else sw.classList.add('hidden');
  }

  function renderPalette() {
    const qs = activeQuestions();
    const cur = currentQ();
    const m = computeMetrics();
    const totalAns = qs.filter((q) => state.answers[q.id] !== undefined && state.answers[q.id] !== null).length;
    const totalFlag = qs.filter((q) => state.flagged[q.id]).length;
    const totalBlank = qs.length - totalAns;
    const wrongCnt = qs.filter((q) => state.revealed[q.id] && state.answers[q.id] !== undefined && state.answers[q.id] !== null && state.answers[q.id] !== q.correct).length;
    const rightCnt = qs.filter((q) => state.revealed[q.id] && state.answers[q.id] === q.correct).length;

    $('pal-stats').innerHTML = state.config.mode === 'guided'
      ? `<div class="pstat"><span class="pdot ok"></span>Correct: <strong>${rightCnt}</strong></div>
         <div class="pstat"><span class="pdot err"></span>Wrong: <strong>${wrongCnt}</strong></div>
         <div class="pstat"><span class="pdot"></span>Blank: <strong>${totalBlank}</strong></div>
         <div class="pstat"><span class="pdot flag"></span>Flagged: <strong>${totalFlag}</strong></div>`
      : `<div class="pstat"><span class="pdot ans"></span>Answered: <strong>${totalAns}</strong></div>
         <div class="pstat"><span class="pdot"></span>Blank: <strong>${totalBlank}</strong></div>
         <div class="pstat"><span class="pdot flag"></span>Flagged: <strong>${totalFlag}</strong></div>
         <div class="pstat"><span class="pdot"></span>Total: <strong>${qs.length}</strong></div>`;

    const penEl = $('pal-penalty');
    if (m.p1Count >= 20) {
      penEl.classList.toggle('active-pen', m.penalizedSkips > 0);
      penEl.innerHTML = m.penalizedSkips > 0
        ? `<strong>Skip Penalty Active:</strong> ${m.p1Unattempted} blank in Part 1 (${m.skipThreshold} free) → <strong>−${m.skipPenalty.toFixed(2)} marks</strong>`
        : `Part 1 blank: <strong>${m.p1Unattempted}/${m.skipThreshold} free skips</strong> (0 penalty yet)`;
    } else {
      penEl.classList.remove('active-pen');
      penEl.innerHTML = `GK Section: <strong>No negative marking</strong> (0 penalty for blanks or wrong answers).`;
    }

    const sections = ['VALR', 'DM', 'QADI', 'GK'].filter((s) => qs.some((q) => q.section === s));
    let html = '';
    for (const sec of sections) {
      const secItems = qs.map((q, idx) => ({ q, idx })).filter(({ q }) => {
        if (q.section !== sec) return false;
        const ans = state.answers[q.id];
        if (paletteFilter === 'unanswered') return ans === undefined || ans === null;
        if (paletteFilter === 'flagged') return !!state.flagged[q.id];
        if (paletteFilter === 'wrong') return !!state.revealed[q.id] && ans !== undefined && ans !== null && ans !== q.correct;
        return true;
      });
      if (!secItems.length) continue;
      html += `<div class="pal-sec-lbl">${sec} · ${secItems.length}</div><div class="pal-grid">`;
      for (const { q, idx } of secItems) {
        const ans = state.answers[q.id];
        const cls = ['pal-btn'];
        if (q.id === cur.id) cls.push('current');
        if (state.revealed[q.id] && ans !== undefined && ans !== null) cls.push(ans === q.correct ? 'correct' : 'wrong');
        else if (ans !== undefined && ans !== null) cls.push('answered');
        if (state.flagged[q.id]) cls.push('flagged');
        html += `<button type="button" class="${cls.join(' ')}" data-goto="${idx}" title="Q${idx + 1} (${q.type})">${idx + 1}</button>`;
      }
      html += '</div>';
    }
    $('pal-grid-wrap').innerHTML = html || '<div style="font-size:0.8rem;color:var(--text-faint);padding:0.5rem 0;">No questions match this filter.</div>';
    $('pal-grid-wrap').querySelectorAll('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => { goToIndex(Number(btn.dataset.goto)); $('palette-sidebar').classList.remove('open'); });
    });
  }

  function buildQuestionCardHTML(q, idx, total) {
    const selected = state.answers[q.id];
    const isRevealed = !!state.revealed[q.id];
    const isLocked = !!state.locked[q.id];
    const isFlagged = !!state.flagged[q.id];
    const diffClass = q.difficulty === 'Easy' ? 'badge-easy' : q.difficulty === 'Difficult' ? 'badge-diff' : 'badge-mod';
    const spent = state.timeSpent[q.id] || 0;

    let optsHTML = '';
    q.options.forEach((opt, i) => {
      const cls = ['opt-btn'];
      let tag = '';
      if (isRevealed) {
        if (i === q.correct) { cls.push('correct-show'); tag = '<span class="opt-tag" style="color:var(--success)">✓ Correct</span>'; }
        else if (selected === i) { cls.push('wrong-show'); tag = '<span class="opt-tag" style="color:var(--danger)">✗ Your pick</span>'; }
      } else if (selected === i) cls.push('selected');
      optsHTML += `<button type="button" class="${cls.join(' ')}" data-opt="${i}" ${isLocked ? 'disabled' : ''}>
        <span class="opt-key">${LETTERS[i]}</span>
        <span class="opt-text">${opt}</span>
        ${tag}
      </button>`;
    });

    let solHTML = '';
    if (isRevealed) {
      let statusCls = 'status-unattempted';
      let headline = 'Solution Revealed · Unattempted (0 marks)';
      if (selected !== undefined && selected !== null) {
        if (selected === q.correct) { statusCls = 'status-correct'; headline = '✓ Correct Answer! (+1.00 mark)'; }
        else {
          statusCls = 'status-wrong';
          headline = q.section === 'GK'
            ? `✗ Incorrect · Answer is ${LETTERS[q.correct]} (0 penalty in GK)`
            : `✗ Incorrect · Answer is ${LETTERS[q.correct]} (−0.25 mark)`;
        }
      } else if (isLocked && state.config.timerMode === 'strict') {
        headline = `⏱ Time Expired · Answer is ${LETTERS[q.correct]}`;
      }
      const diffSec = spent - q.timeLimit;
      const timeNote = spent === 0
        ? `Target: ${fmtSecShort(q.timeLimit)}`
        : diffSec <= 0
          ? `${fmtSecShort(spent)} taken (${fmtSecShort(Math.abs(diffSec))} under target)`
          : `${fmtSecShort(spent)} taken (${fmtSecShort(diffSec)} over target)`;
      solHTML = `<div class="solution-panel">
        <div class="sol-head ${statusCls}"><span>${headline}</span><span class="sol-time-stat">${timeNote}</span></div>
        <div class="sol-body">${q.solution}</div>
      </div>`;
    }

    const primaryBtn = state.config.mode === 'guided'
      ? (isRevealed
          ? `<button type="button" class="btn btn-primary" id="btn-next-q">${idx < total - 1 ? 'Next Question →' : 'Finish & Report'}</button>`
          : `<button type="button" class="btn btn-primary" id="btn-check-q">${selected !== undefined && selected !== null ? 'Check Answer & Solution' : 'Reveal Solution'}</button>`)
      : `<button type="button" class="btn btn-primary" id="btn-save-next">${idx < total - 1 ? 'Save & Next →' : 'Finish & Report'}</button>`;
    const peekBtn = (state.config.mode === 'sim' && !isRevealed)
      ? `<button type="button" class="btn btn-sm btn-ghost" id="btn-peek-sol">Peek Solution</button>` : '';

    return `<div class="q-card">
      <div class="q-header">
        <div class="q-num-wrap">
          <span class="q-num">Q${idx + 1} / ${total}</span>
          <span class="badge">${q.section} · ${q.type}</span>
          <span class="badge ${diffClass}">${q.difficulty}</span>
        </div>
        <span class="badge badge-target">Target ${fmtSecShort(q.timeLimit)}</span>
      </div>
      <div class="q-stem">${q.question}</div>
      <div class="options-list">${optsHTML}</div>
      <div class="q-actions">
        <div class="q-actions-left">
          <button type="button" class="btn btn-sm" id="btn-prev-q" ${idx === 0 ? 'disabled' : ''}>← Prev</button>
          <button type="button" class="btn btn-sm ${isFlagged ? 'btn-accent' : ''}" id="btn-flag-q">${isFlagged ? '★ Flagged' : '☆ Flag'}</button>
          <button type="button" class="btn btn-sm btn-ghost" id="btn-clear-q" ${(selected === undefined || selected === null || isLocked) ? 'disabled' : ''}>Clear</button>
          ${peekBtn}
        </div>
        <div class="q-actions-right">
          ${(state.config.mode === 'guided' && !isRevealed && idx < total - 1) ? '<button type="button" class="btn btn-sm" id="btn-skip-next">Skip →</button>' : ''}
          ${primaryBtn}
        </div>
      </div>
    </div>
    ${solHTML}
    <div class="kb-hint">
      <span><kbd>A</kbd>–<kbd>E</kbd> Select</span>
      <span><kbd>Enter</kbd> Check / Next</span>
      <span><kbd>←</kbd> <kbd>→</kbd> Navigate</span>
      <span><kbd>F</kbd> Flag</span>
      <span><kbd>Shift+C</kbd> Calculator</span>
    </div>`;
  }

  function renderWorkspace() {
    const qs = activeQuestions();
    const q = currentQ();
    const idx = state.currentIndex;
    const stim = getStimulus(q);
    const ws = $('workspace');
    if (stim) {
      ws.className = 'workspace split';
      ws.innerHTML = `<section class="split-left ${showMobilePassage ? '' : 'collapsed-mobile'}" id="stim-pane">
          <div class="stimulus-label">${stim.label || ''}</div>
          <h2 class="stimulus-title">${stim.title || ''}</h2>
          <div class="stimulus-body">${stim.text || ''}</div>
        </section>
        <section class="split-right">
          <button type="button" class="btn btn-sm mobile-passage-toggle" id="btn-toggle-stim">${showMobilePassage ? 'Hide Passage / Data' : 'Show Passage / Data'}</button>
          ${buildQuestionCardHTML(q, idx, qs.length)}
        </section>`;
      const tBtn = $('btn-toggle-stim');
      if (tBtn) tBtn.addEventListener('click', () => { showMobilePassage = !showMobilePassage; renderWorkspace(); });
    } else {
      ws.className = 'workspace';
      ws.innerHTML = `<div class="single-wrap">${buildQuestionCardHTML(q, idx, qs.length)}</div>`;
    }
    bindQuestionEvents(q, idx, qs.length);
  }

  function bindQuestionEvents(q, idx, total) {
    $('workspace').querySelectorAll('[data-opt]').forEach((btn) => btn.addEventListener('click', () => selectOption(Number(btn.dataset.opt))));
    if ($('btn-prev-q')) $('btn-prev-q').addEventListener('click', () => goToIndex(Math.max(0, idx - 1)));
    if ($('btn-flag-q')) $('btn-flag-q').addEventListener('click', toggleFlag);
    if ($('btn-clear-q')) $('btn-clear-q').addEventListener('click', () => { if (!state.locked[q.id]) { delete state.answers[q.id]; saveState(); renderExam(); } });
    if ($('btn-check-q')) $('btn-check-q').addEventListener('click', checkOrReveal);
    if ($('btn-peek-sol')) $('btn-peek-sol').addEventListener('click', () => { state.revealed[q.id] = true; state.locked[q.id] = true; saveState(); renderExam(); });
    if ($('btn-next-q')) $('btn-next-q').addEventListener('click', () => { if (idx < total - 1) goToIndex(idx + 1); else openSubmitModal(); });
    if ($('btn-save-next')) $('btn-save-next').addEventListener('click', () => { if (idx < total - 1) goToIndex(idx + 1); else openSubmitModal(); });
    if ($('btn-skip-next')) $('btn-skip-next').addEventListener('click', () => goToIndex(idx + 1));
  }

  function selectOption(optIdx) {
    const q = currentQ();
    if (state.locked[q.id]) return;
    state.answers[q.id] = optIdx;
    saveState(); renderExam();
  }
  function checkOrReveal() {
    const q = currentQ();
    state.locked[q.id] = true; state.revealed[q.id] = true;
    saveState(); renderExam();
    const sp = document.querySelector('.solution-panel');
    if (sp) sp.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function toggleFlag() {
    const q = currentQ();
    if (state.flagged[q.id]) delete state.flagged[q.id]; else state.flagged[q.id] = true;
    saveState(); renderExam();
  }
  function goToIndex(idx) {
    const qs = activeQuestions();
    if (idx < 0 || idx >= qs.length) return;
    state.currentIndex = idx; state.visited[qs[idx].id] = true;
    saveState(); renderExam();
    const sr = document.querySelector('.split-right'); if (sr) sr.scrollTop = 0;
    const ws = $('workspace'); if (ws) ws.scrollTop = 0;
  }
  function renderExam() { renderSectionTabs(); renderWorkspace(); renderPalette(); updateTimerUI(); }

  // ======== Submit & Results ========
  function openSubmitModal() {
    const m = computeMetrics();
    const qs = activeQuestions();
    const totAns = qs.filter((q) => state.answers[q.id] !== undefined && state.answers[q.id] !== null).length;
    const totFlag = qs.filter((q) => state.flagged[q.id]).length;
    $('submit-summary').innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.6rem;margin-bottom:0.85rem;">
        <div class="kpi"><div class="kv">${totAns}/${qs.length}</div><div class="kl">Attempted</div></div>
        <div class="kpi"><div class="kv">${qs.length - totAns}</div><div class="kl">Unattempted</div></div>
        <div class="kpi"><div class="kv">${totFlag}</div><div class="kl">Flagged</div></div>
        <div class="kpi"><div class="kv" style="color:${m.penalizedSkips > 0 ? 'var(--danger)' : 'var(--success)'}">−${m.skipPenalty.toFixed(2)}</div><div class="kl">Skip Penalty</div></div>
      </div>
      <div style="font-size:0.85rem;color:var(--text-muted);line-height:1.5;">
        Submitting will lock your attempt, reveal every step-by-step solution, and generate your XAT score &amp; percentile report.
      </div>`;
    $('submit-modal').classList.remove('hidden');
  }

  function finishExam() {
    stopTimer();
    state.submitted = true;
    activeQuestions().forEach((q) => { state.locked[q.id] = true; state.revealed[q.id] = true; });
    saveState();
    const m = computeMetrics();
    const pct = estimatePercentile(m.p1Net, m.p1Count);
    if (activeMock && activeQuestions().length >= activeMock.questions.length * 0.9) {
      recordHistory(activeMock.meta.id, { net: m.p1Count > 0 ? m.p1Net : m.gkScore, pct, totalQs: activeQuestions().length });
    }
    $('submit-modal').classList.add('hidden');
    $('calc-modal').classList.add('hidden');
    $('scratch-modal').classList.add('hidden');
    $('view-exam').classList.add('hidden');
    $('view-results').classList.remove('hidden');
    reviewFilter = 'all';
    renderResults();
  }

  function renderResults() {
    const m = computeMetrics();
    const qs = activeQuestions();
    const p1Pct = estimatePercentile(m.p1Net, m.p1Count);
    const totalCorrect = qs.filter((q) => state.answers[q.id] === q.correct).length;
    const totalWrong = qs.filter((q) => state.answers[q.id] !== undefined && state.answers[q.id] !== null && state.answers[q.id] !== q.correct).length;
    const totalAttempted = totalCorrect + totalWrong;
    const accuracy = totalAttempted ? ((totalCorrect / totalAttempted) * 100).toFixed(1) : '0.0';
    const totalTime = qs.reduce((s, q) => s + (state.timeSpent[q.id] || 0), 0);

    $('res-subtitle').textContent = `${state.scopeLabel} · ${state.config.mode === 'guided' ? 'Guided Mock' : 'Real CBT Sim'} · ${state.config.skipLimit}-skip rule`;
    const secOrder = ['VALR', 'DM', 'QADI', 'GK'].filter((s) => m.sections[s]);
    let rowsHTML = '', barsSVG = '';
    const barW = 54, gap = 44, baseY = 140;
    secOrder.forEach((sec, i) => {
      const s = m.sections[sec];
      const acc = s.attempted ? Math.round((s.correct / s.attempted) * 100) : 0;
      const x = 48 + i * (barW + gap);
      const h = (acc / 100) * 105;
      const col = sec === 'VALR' ? 'var(--chart-hydro)' : sec === 'DM' ? 'var(--chart-solar)' : sec === 'QADI' ? 'var(--chart-wind)' : 'var(--chart-cost)';
      barsSVG += `<rect x="${x}" y="${baseY - h}" width="${barW}" height="${h}" fill="${col}" rx="4"/>
        <text x="${x + barW/2}" y="${baseY - h - 6}" text-anchor="middle" class="svg-val">${acc}%</text>
        <text x="${x + barW/2}" y="${baseY + 18}" text-anchor="middle" class="svg-label">${sec}</text>`;
      rowsHTML += `<tr><td><strong>${sec}</strong></td><td class="mono">${s.attempted}/${s.total}</td><td class="mono" style="color:var(--success)">${s.correct}</td><td class="mono" style="color:var(--danger)">${s.wrong}</td><td class="mono">${acc}%</td><td class="mono"><strong>${s.rawScore.toFixed(2)}</strong></td><td class="mono">${fmtTime(s.timeSpent)}</td></tr>`;
    });

    const cutoffBench = (label, target, secKey) => {
      const cur = secKey ? (m.sections[secKey] ? m.sections[secKey].rawScore : null) : (m.p1Count >= 20 ? m.p1Net : null);
      if (cur === null) return '';
      const pass = cur >= target;
      return `<div class="cutoff-row"><span>${label}</span><span class="mono"><strong>${cur.toFixed(2)}</strong> / ${target} <span class="badge ${pass ? 'badge-easy' : 'badge-diff'}">${pass ? 'Safe' : 'Gap ' + (target - cur).toFixed(1)}</span></span></div>`;
    };

    const headlineScore = m.p1Count > 0 ? m.p1Net.toFixed(2) : `${m.gkScore}`;
    const headlineSub = m.p1Count > 0
      ? `Part 1 Net Score out of ${m.p1Count} (Raw ${m.p1Raw.toFixed(2)} − Skip Penalty ${m.skipPenalty.toFixed(2)})`
      : `GK Score out of ${qs.length} (0 negative marking)`;
    const overTime = qs.filter((q) => (state.timeSpent[q.id] || 0) > q.timeLimit * 1.25).length;

    $('results-content').innerHTML = `
      <div class="res-hero">
        <div>
          <div class="stimulus-label">${m.p1Count > 0 ? 'Estimated XAT Part 1 Net Score' : 'GK Sectional Score'}</div>
          <div class="res-score-big">${headlineScore}</div>
          <div class="res-score-sub">${headlineSub}</div>
          ${m.sections.GK && m.p1Count > 0 ? `<div style="margin-top:0.55rem;font-size:0.86rem;">Part 2 GK Score: <strong class="mono">${m.gkScore} / ${m.sections.GK.total}</strong> <span style="color:var(--text-faint)">(excluded from percentile; used in XLRI final call)</span></div>` : ''}
          ${activeMock && activeMock.meta.sourceNote ? `<div style="margin-top:0.4rem;font-size:0.76rem;color:var(--text-faint);">${activeMock.meta.sourceNote}</div>` : ''}
        </div>
        <div class="kpi-grid">
          <div class="kpi"><div class="kv">${p1Pct !== null ? p1Pct + '%ile' : '—'}</div><div class="kl">Est. XAT Percentile</div></div>
          <div class="kpi"><div class="kv">${accuracy}%</div><div class="kl">Overall Accuracy</div></div>
          <div class="kpi"><div class="kv">${fmtTime(totalTime)}</div><div class="kl">Total Active Time</div></div>
          <div class="kpi"><div class="kv" style="color:${overTime > 0 ? 'var(--warn)' : 'var(--success)'}">${overTime}</div><div class="kl">Over-time Qs (&gt;125%)</div></div>
        </div>
      </div>

      <div class="res-grid">
        <div class="panel">
          <h2>Section-Wise Performance</h2>
          <div class="table-scroll"><table class="dm-table"><thead><tr><th>Section</th><th>Att.</th><th>Right</th><th>Wrong</th><th>Acc.</th><th>Raw Score</th><th>Time</th></tr></thead><tbody>${rowsHTML}</tbody></table></div>
          <div class="di-chart-wrap" style="margin-top:1rem;"><svg viewBox="0 0 ${Math.max(400, 90 + secOrder.length * (barW + gap))} 172" class="di-svg" role="img" aria-label="Section-wise accuracy bar chart"><line x1="32" y1="${baseY}" x2="${60 + secOrder.length * (barW + gap)}" y2="${baseY}" stroke="var(--border)" stroke-width="1"/>${barsSVG}</svg></div>
        </div>
        <div class="panel">
          <h2>XLRI Safe Benchmarks (Est.)</h2>
          <p style="font-size:0.78rem;color:var(--text-muted);margin:0 0 0.7rem;">Indicative marks based on XAT 2025–2026 trends:</p>
          ${m.p1Count >= 70 ? cutoffBench('XLRI BM (~95%ile)', 30.4, null) : ''}
          ${m.p1Count >= 70 ? cutoffBench('99%ile Target', 36.8, null) : ''}
          ${cutoffBench('VALR Sectional (~80%ile)', 10.5, 'VALR')}
          ${cutoffBench('DM Sectional (~75%ile)', 8.5, 'DM')}
          ${cutoffBench('QADI Sectional (~80%ile)', 9.5, 'QADI')}
          ${m.sections.GK ? `<div class="cutoff-row"><span>GK (Final Selection)</span><span class="mono"><strong>${m.gkScore}</strong> / ${m.sections.GK.total}</span></div>` : ''}
        </div>
      </div>

      <div class="panel">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.75rem;margin-bottom:0.85rem;">
          <h2 style="margin:0;">Complete Question-by-Question Solution Review</h2>
          <div class="review-filters" style="margin:0;" id="rev-filters">
            <button class="pf-btn ${reviewFilter==='all'?'active':''}" data-rf="all">All (${qs.length})</button>
            <button class="pf-btn ${reviewFilter==='wrong'?'active':''}" data-rf="wrong">Wrong (${totalWrong})</button>
            <button class="pf-btn ${reviewFilter==='skipped'?'active':''}" data-rf="skipped">Skipped (${qs.length-totalAttempted})</button>
            <button class="pf-btn ${reviewFilter==='correct'?'active':''}" data-rf="correct">Correct (${totalCorrect})</button>
            <button class="pf-btn ${reviewFilter==='overtime'?'active':''}" data-rf="overtime">Over-Time (${overTime})</button>
          </div>
        </div>
        <div id="rev-list"></div>
      </div>`;

    $('rev-filters').querySelectorAll('[data-rf]').forEach((btn) => btn.addEventListener('click', () => { reviewFilter = btn.dataset.rf; renderResults(); }));
    const filtered = qs.map((q, idx) => ({ q, idx })).filter(({ q }) => {
      const a = state.answers[q.id];
      const spent = state.timeSpent[q.id] || 0;
      if (reviewFilter === 'wrong') return a !== undefined && a !== null && a !== q.correct;
      if (reviewFilter === 'skipped') return a === undefined || a === null;
      if (reviewFilter === 'correct') return a === q.correct;
      if (reviewFilter === 'overtime') return spent > q.timeLimit * 1.25;
      return true;
    });
    $('rev-list').innerHTML = filtered.map(({ q, idx }) => {
      const a = state.answers[q.id];
      const status = (a === undefined || a === null) ? 'Skipped' : (a === q.correct ? 'Correct' : 'Wrong');
      const bCls = status === 'Correct' ? 'badge-easy' : status === 'Wrong' ? 'badge-diff' : 'badge-mod';
      return `<div class="rev-item">
        <div class="rev-item-head">
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center;"><strong class="mono">Q${idx + 1}</strong><span class="badge">${q.section} · ${q.type}</span><span class="badge ${bCls}">${status}</span></div>
          <span class="mono" style="font-size:0.75rem;color:var(--text-muted);">${fmtTime(state.timeSpent[q.id] || 0)} / target ${fmtSecShort(q.timeLimit)}</span>
        </div>
        <div class="rev-q">${q.question.replace(/<div class="geom-wrap">[\s\S]*?<\/div>/g, '<em>[Geometry diagram shown in exam]</em>')}</div>
        <div class="rev-ans">Your answer: <strong>${(a === undefined || a === null) ? 'Unattempted' : `${LETTERS[a]}) ${q.options[a]}`}</strong><br>Correct answer: <strong style="color:var(--success)">${LETTERS[q.correct]}) ${q.options[q.correct]}</strong></div>
        <div class="rev-sol">${q.solution}</div>
      </div>`;
    }).join('') || '<p style="color:var(--text-faint);font-size:0.88rem;">No questions match this filter.</p>';
  }

  // ======== Calculator ========
  function evalCalc(expr) {
    const cleaned = expr.replace(/[^0-9+\-*/().%\s]/g, '').replace(/%/g, '/100');
    if (!cleaned.trim()) return 0;
    try {
      const res = new Function(`"use strict"; return (${cleaned});`)();
      return Number.isFinite(res) ? +res.toPrecision(10) : 'Error';
    } catch (_) { return 'Error'; }
  }
  function updateCalcUI(resText) {
    $('calc-expr').textContent = currentCalcExpr;
    $('calc-val').textContent = resText !== undefined ? resText : (currentCalcExpr || '0');
  }
  $('calc-keys').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-k]'); if (!btn) return;
    const k = btn.dataset.k;
    if (k === 'C') { currentCalcExpr = ''; updateCalcUI('0'); }
    else if (k === 'BS') { currentCalcExpr = currentCalcExpr.slice(0, -1); updateCalcUI(); }
    else if (k === '=') { const r = evalCalc(currentCalcExpr); $('calc-expr').textContent = currentCalcExpr + ' ='; $('calc-val').textContent = r; currentCalcExpr = r === 'Error' ? '' : String(r); }
    else if (k === 'SQRT') { const r = evalCalc(currentCalcExpr || $('calc-val').textContent); const v = (typeof r === 'number' && r >= 0) ? +Math.sqrt(r).toPrecision(10) : 'Error'; currentCalcExpr = v === 'Error' ? '' : String(v); updateCalcUI(v); }
    else if (k === 'POW2') { const r = evalCalc(currentCalcExpr || $('calc-val').textContent); const v = typeof r === 'number' ? +(r * r).toPrecision(10) : 'Error'; currentCalcExpr = v === 'Error' ? '' : String(v); updateCalcUI(v); }
    else if (k === 'INV') { const r = evalCalc(currentCalcExpr || $('calc-val').textContent); const v = (typeof r === 'number' && r !== 0) ? +(1 / r).toPrecision(10) : 'Error'; currentCalcExpr = v === 'Error' ? '' : String(v); updateCalcUI(v); }
    else { currentCalcExpr += k; updateCalcUI(); }
  });
  function makeDraggable(boxId, handleId) {
    const box = $(boxId), handle = $(handleId);
    let dragging = false, ox = 0, oy = 0;
    handle.addEventListener('mousedown', (e) => {
      if (e.target.tagName === 'BUTTON') return;
      dragging = true;
      const r = box.getBoundingClientRect(); ox = e.clientX - r.left; oy = e.clientY - r.top;
      box.style.right = 'auto'; box.style.left = r.left + 'px'; box.style.top = r.top + 'px';
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      box.style.left = Math.max(8, Math.min(window.innerWidth - 120, e.clientX - ox)) + 'px';
      box.style.top = Math.max(8, Math.min(window.innerHeight - 60, e.clientY - oy)) + 'px';
    });
    window.addEventListener('mouseup', () => { dragging = false; });
  }
  makeDraggable('calc-modal', 'calc-drag-head');
  makeDraggable('scratch-modal', 'scratch-drag-head');

  // ======== Wire Buttons & Shortcuts ========
  $('btn-theme-lobby').addEventListener('click', toggleTheme);
  $('btn-theme-exam').addEventListener('click', toggleTheme);
  $('btn-start-full').addEventListener('click', () => launchMock(selectedMockId));
  document.querySelectorAll('[data-start-sec]').forEach((btn) => {
    btn.addEventListener('click', () => launchMock(selectedMockId, btn.dataset.startSec));
  });
  $('mock-tabs').querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('mock-tabs').querySelectorAll('[data-cat]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      libFilter = btn.dataset.cat;
      renderMockGrid();
    });
  });

  $('btn-resume-save').addEventListener('click', () => launchMock(selectedMockId));
  $('btn-discard-save').addEventListener('click', () => {
    localStorage.removeItem(saveKey(selectedMockId));
    renderMockGrid(); checkSavedAttempt();
  });

  $('btn-back-lobby').addEventListener('click', () => { saveState(); showLobby(); });
  $('btn-pause').addEventListener('click', () => { state.paused = !state.paused; saveState(); updateTimerUI(); });
  $('btn-calc').addEventListener('click', () => $('calc-modal').classList.toggle('hidden'));
  $('btn-calc-close').addEventListener('click', () => $('calc-modal').classList.add('hidden'));
  $('btn-scratch').addEventListener('click', () => $('scratch-modal').classList.toggle('hidden'));
  $('btn-scratch-close').addEventListener('click', () => $('scratch-modal').classList.add('hidden'));
  $('btn-scratch-clear').addEventListener('click', () => { $('scratch-area').value = ''; localStorage.removeItem(SCRATCH_KEY); });
  $('scratch-area').value = localStorage.getItem(SCRATCH_KEY) || '';
  $('scratch-area').addEventListener('input', (e) => localStorage.setItem(SCRATCH_KEY, e.target.value));
  $('btn-sound').addEventListener('click', () => { soundOn = !soundOn; $('btn-sound').textContent = soundOn ? 'Beep' : 'Mute'; });
  $('btn-pal-toggle').addEventListener('click', () => $('palette-sidebar').classList.toggle('open'));
  $('btn-pal-close').addEventListener('click', () => $('palette-sidebar').classList.remove('open'));
  $('btn-submit-open').addEventListener('click', openSubmitModal);
  $('btn-submit-pal').addEventListener('click', openSubmitModal);
  $('btn-submit-cancel').addEventListener('click', () => $('submit-modal').classList.add('hidden'));
  $('btn-submit-continue').addEventListener('click', () => $('submit-modal').classList.add('hidden'));
  $('btn-submit-confirm').addEventListener('click', finishExam);
  $('btn-switch-part').addEventListener('click', () => {
    const qs = activeQuestions();
    const curSec = currentQ().section;
    const idx = curSec === 'GK' ? qs.findIndex((q) => q.section !== 'GK') : qs.findIndex((q) => q.section === 'GK');
    if (idx >= 0) goToIndex(idx);
  });
  $('pal-filters').querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('pal-filters').querySelectorAll('[data-filter]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      paletteFilter = btn.dataset.filter;
      renderPalette();
    });
  });
  $('btn-new-mock').addEventListener('click', () => {
    if (state) localStorage.removeItem(saveKey(state.mockId));
    state = null; showLobby();
  });
  $('btn-retake-wrong').addEventListener('click', () => {
    const retryIds = activeQuestions().filter((q) => state.answers[q.id] !== q.correct).map((q) => q.id);
    if (!retryIds.length) { alert('You got every question right!'); return; }
    startSession(activeMock, retryIds, `${activeMock.meta.title} — Retake (${retryIds.length} Qs)`);
  });

  window.addEventListener('keydown', (e) => {
    if ($('view-exam').classList.contains('hidden')) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
    if (!$('submit-modal').classList.contains('hidden')) return;
    const k = e.key.toLowerCase();
    const idx = state.currentIndex;
    const total = activeQuestions().length;
    if (['a', 'b', 'c', 'd', 'e'].includes(k) && !e.ctrlKey && !e.metaKey) {
      if (k === 'c' && e.shiftKey) { $('calc-modal').classList.toggle('hidden'); return; }
      selectOption(k.charCodeAt(0) - 97);
    } else if (e.key === 'ArrowRight') { if (idx < total - 1) goToIndex(idx + 1); }
    else if (e.key === 'ArrowLeft') { if (idx > 0) goToIndex(idx - 1); }
    else if (e.key === 'Enter') {
      const q = currentQ();
      if (state.config.mode === 'guided' && !state.revealed[q.id]) checkOrReveal();
      else if (idx < total - 1) goToIndex(idx + 1);
    } else if (k === 'f') toggleFlag();
  });

  // Init
  selectMock(selectedMockId);
})();
