// תרגול קצב: הגדרות, סוג תרגיל וניקוד.

// ===== הגדרות =====
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    if (KINDS.includes(s.kind)) state.kind = s.kind;
    if (s.level >= 1 && s.level <= R.LEVELS.length) state.level = s.level;
    if (TEMPOS.includes(s.tempo)) state.tempo = s.tempo;
    if (Array.isArray(s.parts)) state.parts = R.normParts(s.parts);
    if (typeof s.metro === 'boolean') state.metro = s.metro;
    if (typeof s.syllables === 'boolean') state.syllables = s.syllables;
    if (s.countIn === 1 || s.countIn === 2) state.countIn = s.countIn;
    if (typeof s.tapClick === 'boolean') state.tapClick = s.tapClick;
    if (ANSWERS.includes(s.answer)) state.answer = s.answer;
  } catch (e) {}
  const q = new URLSearchParams(location.search);
  if (KINDS.includes(q.get('ex'))) state.kind = q.get('ex');
  const lv = parseInt(q.get('level'), 10);
  if (lv >= 1 && lv <= R.LEVELS.length) { state.level = lv; state.tempo = R.LEVELS[lv - 1].tempo; }
  if (q.get('parts')) state.parts = R.normParts(q.get('parts').split(','));
  if (ANSWERS.includes(q.get('answer'))) state.answer = q.get('answer');
  const tp = parseInt(q.get('tempo'), 10);
  if (TEMPOS.includes(tp)) state.tempo = tp;
}
function saveSettings() {
  // באימון השלב קובע רמה, מרכיבים, טמפו וסוג; נשמרות ההגדרות של התרגול החופשי
  const b = training ? training.saved : state;
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ kind: b.kind, level: b.level, tempo: b.tempo, parts: b.parts, metro: state.metro, syllables: state.syllables, countIn: state.countIn, tapClick: state.tapClick, answer: state.answer })); } catch (e) {}
}

function seg(id, items, current, onPick) {
  const el = document.getElementById(id);
  el.innerHTML = items.map(([v, label]) => `<button data-v="${v}" class="${String(v) === String(current) ? 'active' : ''}">${label}</button>`).join('');
  el.querySelectorAll('button').forEach(b => b.onclick = () => onPick(b.dataset.v));
}

function renderSettings() {
  // שינוי רמה מחזיר את הטמפו ההתחלתי שלה (ואפשר לשנות אחר כך)
  seg('levelSeg', R.LEVELS.map(l => [l.n, `${l.n}. ${l.name}`]), state.level, v => { state.level = +v; state.tempo = R.LEVELS[state.level - 1].tempo; changed(); });
  // מרכיבים: בחירה מרובה. חייב להישאר לפחות ערך רגיל אחד (טריולות או קשתות לבד לא מספיקות)
  const pEl = document.getElementById('partsSeg');
  pEl.innerHTML = R.PARTS.map(p => `<button data-v="${p.id}" class="${state.parts.includes(p.id) ? 'active' : ''}" aria-pressed="${state.parts.includes(p.id)}">${p.name}</button>`).join('');
  pEl.querySelectorAll('button').forEach(b => b.onclick = () => {
    const id = b.dataset.v;
    const next = state.parts.includes(id) ? state.parts.filter(p => p !== id) : state.parts.concat([id]);
    if (!next.some(p => ['h', 'q', '8', '16'].includes(p))) return;
    state.parts = R.normParts(next);
    changed();
  });
  seg('tempoSeg', TEMPOS.map(t => [t, t]), state.tempo, v => { state.tempo = +v; changed(false); });
  seg('metroSeg', [['1', 'עם'], ['0', 'בלי']], state.metro ? '1' : '0', v => { state.metro = v === '1'; changed(false); });
  seg('sylSeg', [['1', 'להציג'], ['0', 'לא להציג']], state.syllables ? '1' : '0', v => { state.syllables = v === '1'; changed(false); rerender(); });
  seg('answerSeg', [['write', 'כתיבת התווים'], ['choose', 'בחירה מארבע']], state.answer, v => { state.answer = v; changed(state.kind === 'dictation'); });
  document.getElementById('answerSetting').style.display = state.kind === 'dictation' ? '' : 'none';
  seg('countInSeg', [['1', 'תיבה אחת'], ['2', 'שתי תיבות']], String(state.countIn), v => { state.countIn = +v; changed(false); if (cur && cur.kind === 'tap' && !tapRun) renderTap(cur.result || undefined); });
  document.getElementById('countInSetting').style.display = state.kind === 'tap' ? '' : 'none';
  seg('tapClickSeg', [['1', 'עם'], ['0', 'בלי']], state.tapClick ? '1' : '0', v => { state.tapClick = v === '1'; changed(false); });
  document.getElementById('tapClickSetting').style.display = state.kind === 'tap' ? '' : 'none';
  document.getElementById('metroSetting').style.display = state.kind === 'tap' || state.kind === 'meter' ? 'none' : '';
  document.querySelectorAll('#kindRow button').forEach(b => b.classList.toggle('active', b.dataset.kind === state.kind));
  const L = R.LEVELS[state.level - 1];
  const names = R.PARTS.filter(p => state.parts.includes(p.id)).map(p => p.name).join(', ');
  document.getElementById('levelLine').innerHTML = training
    ? `שלב ${training.step + 1}: ${R.STEPS[training.step].desc} · ${KIND_NAMES[state.kind]} · <span id="tempoNow">${tempoText()}</span>`
    : `רמה ${L.n}: ${L.name} · ${names} · <span id="tempoNow">${tempoText()}</span>`;
  document.querySelectorAll('#modeTabs button').forEach(b => b.classList.toggle('active', b.dataset.mode === appMode));
}

// מתג ההברות: מציירים מחדש את התרגיל הנוכחי בלי להחליף אותו
function rerender() {
  if (!cur) return;
  if (cur.kind === 'tap') { if (!tapRun) renderTap(cur.result || undefined); return; }
  if (cur.kind === 'complete') {
    const bar = document.getElementById('bar');
    if (bar) bar.innerHTML = cur.answered ? bigScore(cur.c.ex, cur.hint ? { beatNumbers: true } : {})
      : bigScore(cur.c.ex, Object.assign({ missing: cur.c.missing }, cur.hint ? { beatNumbers: true } : {}));
    return;
  }
  if (cur.mode === 'write') { drawWrite(); return; }
  const svgs = sameScale(cur.d.options, { counts: state.syllables });
  document.querySelectorAll('#tiles .tile').forEach((t, i) => { t.innerHTML = svgs[i]; });
}

function changed(regenerate = true) {
  saveSettings();
  renderSettings();
  if (regenerate) newExercise(false);
}

function openSettings() {
  const d = document.getElementById('settingsBox');
  d.open = true;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.querySelectorAll('#kindRow button').forEach(b => b.onclick = () => {
  if (state.kind === b.dataset.kind) return;
  state.kind = b.dataset.kind;
  changed();
});

function updateScore() {
  document.getElementById('score').textContent = training
    ? `${Math.min(training.index + 1, training.plan.length)} מתוך ${training.plan.length}`
    : `${state.right} מתוך ${state.total}`;
}
function count(ok) {
  if (cur.counted) return;
  // מערכת התגמולים: התשובה הראשונה בכל תרגיל נספרת במיומנות הקצב (rewards.js)
  if (window.Rewards) {
    const unlocked = Rewards.solved(ok, 'rhythm:' + cur.kind);
    if (unlocked.length) {
      // שיר חדש נפתח: עוצרים, מציגים אותו, ואחרי הסגירה ממשיכים לתרגיל הבא אם היה אמור לעבור
      const ex = cur;
      setTimeout(() => {
        if (cur !== ex) return;
        stopAll();
        Rewards.showUnlock(unlocked, () => { if (cur === ex && ex.nextOnResume) ex.nextOnResume(); });
      }, 1200);
    }
  }
  cur.counted = true;
  if (training) recordResult(ok);
  state.total++;
  if (ok) state.right++;
  updateScore();
}
