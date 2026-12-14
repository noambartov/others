// תרגול קצב: קריאה והקשה.

// --- קריאה והקשה ---
let tapRun = null;

function newTap() {
  const ex = R.generate(state.level, 'tap', null, stepMeter(), state.parts);
  cur = { kind: 'tap', ex, maxTempo: R.maxTempo(ex, 'tap'), counted: false, hint: 0, helped: false, counts: false, guided: false };
  renderTap();
}

function padIdleLabel() { return matchMedia('(hover: none)').matches ? 'לחצו כאן כדי להתחיל' : 'לחצו כאן או על רווח כדי להתחיל'; }
// לחיצה על המשטח: לפני התרגיל מתחילה אותו, ובזמן התרגיל היא הקשה
function padDown(e) {
  if (tapRun) onTap(e);
  else startTap();
}

function tapTempo() { return cur.guided ? Math.round(curTempo() * SLOW) : curTempo(); }
function playTapExample() { playExercise(cur.ex, { metro: true, tempo: tapTempo() }); }

function renderTap(result) {
  const ex = cur.ex;
  const stage = document.getElementById('stage');
  const marks = result ? result.errors.map(err => ({ err, good: result.good })) : null;
  const noteStyle = result ? result.errors.map(err => ({ color: err !== null && Math.abs(err) <= result.good ? null : '#a8a8a8' })) : null;
  const intro = cur.guided
    ? 'ניסיון איטי: הקצב מתנגן חלש, ומקישים יחד איתו'
    : `אחרי ${state.countIn === 2 ? 'שתי תיבות ספירה' : 'תיבת ספירה אחת'} מקישים את הקצב עם המטרונום`;
  stage.innerHTML = `
    <div class="score-view">${bigScore(ex, { marks, noteStyle, counts: cur.counts || state.syllables })}</div>
    ${result ? summaryHtml(result) : `<div class="prompt" id="prompt">${intro}</div>`}
    ${result ? '' : `<div class="tap-dock"><button class="tap-pad" id="tapPad"><span class="pad-count" id="count"></span><span class="pad-label" id="padLabel">${padIdleLabel()}</span></button></div>`}`;
  if (!result) {
    const pad = document.getElementById('tapPad');
    // במגע מקשיבים ל-touchstart: באייפון זה האירוע הראשון שמגיע, בלי המתנה לזיהוי גלילה או הגדלה
    pad.addEventListener('touchstart', e => { e.preventDefault(); padDown(e); }, { passive: false });
    pad.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') return; e.preventDefault(); padDown(e); });
  }
  cur.result = result || null;
  tapActions();
}

// עזרה בהקשה: קודם הספירה מתחת לתווים (אם היא עוד לא מוצגת), ואז ניסיון איטי.
// השמעת הקצב לא נכללת כאן, כי יש לה כפתור משלה
function tapHintSteps() { return state.syllables ? ['guided'] : ['counts', 'guided']; }
function tapActions() {
  if (tapRun) { actions([['מההתחלה', restartTap, 'primary'], ['עצור', stopTap]]); return; }
  const steps = tapHintSteps();
  const next = steps[cur.hint];
  const help = next ? [next === 'guided' && cur.hint > 0 ? 'ניסיון איטי' : 'עזרה', () => { cur.helped = true; cur.hint++; applyHint(); }] : [null];
  actions(cur.result
    ? [['נסו שוב', () => { renderTap(); startTap(); }, 'primary'], ['השמע איך זה נשמע', playTapExample], help, ['לתרגיל הבא', goNextQuiet]]
    : [['השמע איך זה נשמע', playTapExample], help, ['לתרגיל הבא', goNextQuiet]]);
}

function tapHint() {
  stopAll();
  if (tapHintSteps()[cur.hint - 1] === 'counts') {
    cur.counts = true;
    renderTap();
    setPrompt('הספירה מתחת לתווים. ספרו בקול והקישו על התווים');
  } else {
    cur.guided = true;
    renderTap();
  }
}

function summaryHtml(res) {
  const n = res.errors.length;
  const parts = [];
  if (res.early) parts.push(`מוקדם: ${res.early}`);
  if (res.late) parts.push(`מאוחר: ${res.late}`);
  if (res.missed) parts.push(`לא הוקשו: ${res.missed}`);
  if (res.extra) parts.push(`הקשות מיותרות: ${res.extra}`);
  const head = res.perfect ? '<strong>מדויק. כל התווים בזמן</strong>' : res.passed ? `<strong>טוב מאוד: ${res.onTime} מתוך ${n} בזמן</strong>` : `<strong>${res.onTime} מתוך ${n} בזמן</strong>`;
  return `<div class="summary">${head}${parts.length ? '<br>' + parts.join(' · ') : ''}</div>
    <div class="legend">הנקודה מתחת לתו: משמאל לקו = מוקדם, מימין = מאוחר. עיגול ריק = לא הוקש</div>`;
}

function startTap() {
  stopAll();
  const ex = cur.ex;
  const tempo = tapTempo();
  const ctx = getAudioContext();
  const t0 = ctx.currentTime + 0.15;
  const bar = R.barSeconds(ex, tempo);
  const start = t0 + state.countIn * bar;
  metronome(ex, t0, state.countIn + ex.bars.length, 1, tempo);
  // בניסיון האיטי הקצב עצמו מתנגן חלש, להקיש יחד איתו
  if (cur.guided) R.timeline(ex, tempo).forEach(n => { if (!n.rest) tone(start + n.start, n.dur, 0.45); });
  countDisplay(ex, t0, tempo, state.countIn);
  const latency = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
  const expected = R.timeline(ex, tempo).filter(n => !n.rest).map(n => start + n.start);
  tapRun = { start, expected, taps: [], latency, latencyKnown: ctx.outputLatency !== undefined, ex, tempo };
  const pad = document.getElementById('tapPad');
  const label = document.getElementById('padLabel');
  if (pad) pad.classList.add('live');
  if (label) label.textContent = 'הקישו כאן';
  const end = start + bar * ex.bars.length + 0.35;
  timers.push(setTimeout(() => {
    if (label) label.textContent = '';
  }, (start - ctx.currentTime) * 1000));
  followScore(ex, start, bar);
  timers.push(setTimeout(finishTap, (end - ctx.currentTime) * 1000));
  tapActions();
}

// בזמן ההקשה: אפשר לעצור, או להתחיל מחדש מתחילת הספירה
function stopTap() {
  stopAll();
  renderTap();
}
function restartTap() {
  stopAll();
  renderTap();
  startTap();
}

// תרגיל ארוך מהמסך: לפני שמתחילה שורה שלא רואים, גוללים כך שהשורה הנוכחית למעלה והבאה מתחתיה, מעל משטח ההקשה
function followScore(ex, start, bar) {
  const lines = [...document.querySelectorAll('#stage .score-view svg[data-bar]')];
  const dock = document.querySelector('.tap-dock');
  if (lines.length < 2 || !dock) return;
  const visible = el => {
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= dock.getBoundingClientRect().top;
  };
  const show = i => {
    if (visible(lines[i]) && (i + 1 >= lines.length || visible(lines[i + 1]))) return;
    window.scrollBy({ top: lines[i].getBoundingClientRect().top - 12, behavior: 'smooth' });
  };
  show(0);
  lines.forEach((el, i) => {
    if (!i) return;
    // חצי תיבה לפני שהשורה מתחילה, כדי שאפשר יהיה לקרוא קדימה
    const at = start + Number(el.dataset.bar) * bar - bar / 2;
    timers.push(setTimeout(() => { if (tapRun) show(i - 1); }, Math.max(0, (at - audioCtx.currentTime) * 1000)));
  });
}

// זמן ההקשה בשעון השמע, כפי שהיא נשמעת: מה שהרמקול השמיע בדיוק ברגע הנגיעה.
// getOutputTimestamp נותן את הזמן שיוצא עכשיו מהרמקול (כולל העיכוב שלו, גם בספארי שלא מדווח outputLatency),
// ו-timeStamp של האירוע נותן את רגע הנגיעה עצמו, לפני העיכוב של הדפדפן
function tapTime(e) {
  const now = performance.now();
  const at = e && e.timeStamp > 0 && now - e.timeStamp >= 0 && now - e.timeStamp < 150 ? e.timeStamp : now;
  const fallback = audioCtx.currentTime - (now - at) / 1000 - tapRun.latency;
  try {
    const ts = audioCtx.getOutputTimestamp && audioCtx.getOutputTimestamp();
    if (ts && ts.contextTime > 0 && ts.performanceTime > 0) {
      const t = ts.contextTime + (at - ts.performanceTime) / 1000;
      if (Math.abs(t - fallback) < 0.5) return t;
    }
  } catch (err) {}
  return fallback;
}

function onTap(e) {
  if (!tapRun || !audioCtx) return;
  const t = tapTime(e);
  if (t < tapRun.start - 0.3) return; // הקשות בזמן תיבת הספירה לא נספרות
  tapRun.taps.push(t);
  if (state.tapClick) tapSound(audioCtx.currentTime);
  const pad = document.getElementById('tapPad');
  if (pad) { pad.classList.add('hit'); setTimeout(() => pad.classList.remove('hit'), 80); }
}

function finishTap() {
  if (!tapRun) return;
  const run = tapRun;
  tapRun = null;
  // ספארי לא מדווח על עיכוב הרמקול (ובאוזניות בלוטות' הוא גדול), אז שם מתקנים עיכוב קבוע גדול יותר
  const res = R.scoreTaps(run.expected, run.taps, { beat: 60 / run.tempo, maxShift: run.latencyKnown ? 0.15 : 0.25 });
  cur.tapRes = res;
  count(res.passed && !cur.helped);
  renderTap(res);
  // בתרגיל ארוך: מראים את התוצאה ואת הכפתורים שמתחת לתווים
  const actionsEl = document.getElementById('actions');
  if (actionsEl && actionsEl.getBoundingClientRect().bottom > window.innerHeight) actionsEl.scrollIntoView({ block: 'end', behavior: 'smooth' });
  // הכול בזמן: עוברים לבד לתרגיל הבא
  if (res.passed) scheduleNext(1800, goNextQuiet);
}

document.addEventListener('keydown', e => {
  if (state.kind !== 'tap' || e.repeat) return;
  if (e.code === 'Space' || e.key === ' ') {
    e.preventDefault();
    if (tapRun) onTap(e);
    else if (document.getElementById('tapPad')) startTap();
  }
});
