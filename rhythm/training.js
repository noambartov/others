// תרגול קצב: אימון לפי שלבים ודוח.

// ===== אימון לפי שלבים =====
const KIND_NAMES = { dictation: 'הכתבה', tap: 'קריאה והקשה', complete: 'השלמת תיבה', meter: 'זיהוי משקל' };
const TRAIN_HISTORY_KEY = 'mt_rhythm_training_history';
const PASS_PCT = 80;
let appMode = 'free';
let training = null;
// המסלול שממנו הגיעו (מהקישור של המורה), אם יש
const route = Routes.fromQuery(location.search);

function loadTrainHistory() {
  try { return JSON.parse(localStorage.getItem(TRAIN_HISTORY_KEY)) || []; } catch (e) { return []; }
}
function saveTrainHistory(entry) {
  try {
    const h = loadTrainHistory();
    h.push(entry);
    localStorage.setItem(TRAIN_HISTORY_KEY, JSON.stringify(h.slice(-200)));
  } catch (e) {}
}

// במשקלים של השלב (אם יש לו), אחרת לפי הרמה
function stepMeter() {
  const st = training && R.STEPS[training.step];
  return st && st.meters ? st.meters[Math.floor(Math.random() * st.meters.length)] : null;
}

function setMode(mode, initial = false) {
  if (window.Rewards && document.body.classList.contains('in-rewards')) Rewards.close();
  stopAll();
  tapRun = null;
  if (training) leaveTraining();
  appMode = mode;
  try { localStorage.setItem('mt_rhythm_mode', mode); } catch (e) {}
  document.body.classList.toggle('mode-train', mode === 'train');
  document.getElementById('settingsBox').open = false;
  renderSettings();
  updateScore();
  if (mode === 'train') { showStepPicker(); return; }
  document.getElementById('trainingPanel').hidden = true;
  if (!initial) newExercise(false);
}

function showStepPicker() {
  const panel = document.getElementById('trainingPanel');
  const history = loadTrainHistory();
  const items = R.STEPS.map((st, i) => {
    const runs = history.filter(h => h.step === i);
    const best = runs.length ? Math.max(...runs.map(h => Math.round(100 * h.correct / h.total))) : null;
    const meters = st.meters || R.LEVELS[st.level - 1].meters;
    return `<button class="level-item" data-step="${i}">
      <div><div class="lv-name">שלב ${st.n}: ${st.desc}</div><div class="lv-desc"><span dir="ltr">${meters.join(' ')}</span> · ${R.PARTS.filter(p => st.parts.includes(p.id)).map(p => p.name).join(', ')}</div></div>
      <div class="lv-best">${best === null ? '' : 'שיא ' + best + '%'}</div>
    </button>`;
  }).join('');
  panel.innerHTML = `<h2>אימון קצב</h2>
    <p class="sub">בוחרים שלב ומקבלים ${R.trainingPlan().length} תרגילים מעורבים: הכתבה, השלמת תיבה וקריאה והקשה. נספרת רק התשובה הראשונה, ובסוף מקבלים דוח.</p>
    <div class="level-list">${items}</div>`;
  panel.querySelectorAll('.level-item').forEach(b => b.onclick = () => startTraining(+b.dataset.step));
  panel.hidden = false;
  window.scrollTo(0, 0);
}

function startTraining(i) {
  stopAll();
  if (training) leaveTraining();
  const st = R.STEPS[i];
  training = {
    step: i, plan: R.trainingPlan(), index: 0, results: [],
    saved: { kind: state.kind, level: state.level, parts: state.parts.slice(), tempo: state.tempo }
  };
  state.level = st.level;
  state.parts = R.normParts(st.parts);
  state.tempo = st.tempo;
  state.kind = training.plan[0];
  document.body.classList.add('in-session');
  document.getElementById('trainingPanel').hidden = true;
  renderSettings();
  updateScore();
  newExercise(false);
  window.scrollTo(0, 0);
}

// מחזירים את ההגדרות של התרגול החופשי
function leaveTraining() {
  Object.assign(state, training.saved);
  training = null;
  document.body.classList.remove('in-session');
}

function recordResult(ok) {
  const c = cur;
  const r = { kind: c.kind, ok };
  if (c.kind === 'dictation') { r.parts = R.exerciseParts(c.d.answer); r.meter = c.d.answer.meter; }
  else if (c.kind === 'complete') {
    r.parts = [R.symbolPart(c.c.answer)].concat(c.c.answer.endsWith('.') ? ['dot'] : []);
    r.meter = c.c.ex.meter;
  } else {
    r.parts = R.exerciseParts(c.ex);
    r.meter = c.ex.meter;
    if (c.tapRes) r.tap = { errors: c.tapRes.errors, good: c.tapRes.good };
  }
  training.results.push(r);
}

function trainingNext(autoplay) {
  if (!training) return;
  stopAll();
  // דילוג נספר באימון כטעות (במערכת התגמולים לא נרשם כלום)
  if (cur && !cur.counted) { cur.counted = true; recordResult(false); }
  training.index++;
  if (training.index >= training.plan.length) { showTrainingReport(); return; }
  state.kind = training.plan[training.index];
  renderSettings();
  updateScore();
  newExercise(autoplay && state.kind === 'dictation');
}

function endTraining() {
  stopAll();
  tapRun = null;
  if (training && training.results.length) showTrainingReport();
  else setMode('train');
}

const PART_NAMES = Object.assign({ dot: 'ערכים מנוקדים' }, Object.fromEntries(R.PARTS.map(p => [p.id, p.name])));

function statRow(g) {
  const pct = Math.round(100 * g.correct / g.total);
  return `<div class="report-row"><div>${g.key}</div><div class="report-bar"><span style="width:${pct}%"></span></div><div class="num">${g.correct}/${g.total}</div></div>`;
}
function groupBy(results, keysFn) {
  const map = new Map();
  results.forEach(r => keysFn(r).forEach(k => {
    if (!map.has(k)) map.set(k, { key: k, total: 0, correct: 0 });
    const g = map.get(k);
    g.total++;
    if (r.ok) g.correct++;
  }));
  return [...map.values()];
}

// הקשה: כמה תווים בזמן, ונטייה להקדים או לאחר
function tapSummary(results) {
  const errs = [];
  let notes = 0, onTime = 0;
  results.forEach(r => {
    if (!r.tap) return;
    r.tap.errors.forEach(e => {
      notes++;
      if (e !== null) { errs.push(e); if (Math.abs(e) <= r.tap.good) onTime++; }
    });
  });
  if (!notes) return '';
  let lean = '';
  if (errs.length >= 4) {
    const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
    if (mean < -0.03) lean = ` · נטייה להקדים (בממוצע ${Math.round(-mean * 1000)} אלפיות שנייה)`;
    else if (mean > 0.03) lean = ` · נטייה לאחר (בממוצע ${Math.round(mean * 1000)} אלפיות שנייה)`;
    else lean = ' · בלי נטייה להקדים או לאחר';
  }
  return `<p class="report-advice">${onTime} מתוך ${notes} תווים בזמן${lean}</p>`;
}

function showTrainingReport() {
  const t = training;
  const results = t.results;
  const total = results.length;
  const correct = results.filter(r => r.ok).length;
  const pct = total ? Math.round(100 * correct / total) : 0;
  const st = R.STEPS[t.step];
  saveTrainHistory({ t: Date.now(), step: t.step, correct, total });
  // במערכת התגמולים "עברת שלב" נספר מ-85%; כאן ההמלצה להתקדם היא מ-80%, אז שלב שעבר נרשם כעובר
  if (window.Rewards) Rewards.trainingDone('rhythm:' + t.step, pct >= PASS_PCT ? Math.max(pct, 85) : pct);

  const byKind = groupBy(results, r => [KIND_NAMES[r.kind]]);
  const order = R.PARTS.map(p => p.id).concat(['dot']);
  const byPart = groupBy(results, r => r.parts)
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
    .map(g => Object.assign(g, { key: PART_NAMES[g.key] }));
  const byMeter = groupBy(results, r => [r.meter]);
  const weak = byPart.filter(g => g.correct / g.total < 0.7).map(g => g.key);
  // מסלול עם טופס של מורה: שורה אחת לגיליון של המורה
  Routes.report(route, { level: 'קצב, שלב ' + st.n, score: pct, mistakes: weak.join(', ') });
  const hasNext = t.step < R.STEPS.length - 1;
  const passed = pct >= PASS_PCT;
  let advice;
  if (passed) advice = hasNext ? 'מצוין. אפשר לעבור לשלב הבא.' : 'מצוין. סיימת את השלב האחרון.';
  else if (weak.length) advice = `כדאי לחזור על השלב הזה, עם דגש על ${weak.join(', ')}.`;
  else advice = 'כמעט שם. עוד סבב אחד בשלב הזה ואפשר להתקדם.';
  const tapHtml = tapSummary(results);

  leaveTraining();
  renderSettings();
  updateScore();
  const panel = document.getElementById('trainingPanel');
  panel.innerHTML = `<h2>שלב ${st.n}: ${st.desc} · סיכום</h2>
    <div class="report-score">${pct}%</div>
    <p class="sub">${correct} נכונות מתוך ${total} בניסיון הראשון</p>
    <div class="report-section"><p class="report-advice">${advice}</p></div>
    <div class="report-section"><h3>לפי סוג תרגיל</h3>${byKind.map(statRow).join('')}</div>
    <div class="report-section"><h3>לפי מרכיב</h3>${byPart.map(statRow).join('')}</div>
    ${byMeter.length > 1 ? `<div class="report-section"><h3>לפי משקל</h3>${byMeter.map(g => statRow(Object.assign({}, g, { key: `<span dir="ltr">${g.key}</span>` }))).join('')}</div>` : ''}
    ${tapHtml ? `<div class="report-section"><h3>הקשה</h3>${tapHtml}</div>` : ''}
    <div class="report-actions">
      ${route ? `<button class="${passed ? 'primary' : ''}" onclick="location.href='personal.html?${Routes.query(route)}'">חזרה למסלול</button>`
        : hasNext && passed ? `<button class="primary" onclick="startTraining(${t.step + 1})">לשלב הבא</button>` : ''}
      <button class="${(route || hasNext) && passed ? '' : 'primary'}" onclick="startTraining(${t.step})">שוב בשלב הזה</button>
      ${route ? '' : '<button onclick="showStepPicker()">כל השלבים</button>'}
    </div>`;
  panel.hidden = false;
  window.scrollTo(0, 0);
}
