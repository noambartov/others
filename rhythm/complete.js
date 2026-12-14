// תרגול קצב: השלמת תיבה.

// --- השלמת תיבה ---
function newComplete() {
  const c = R.completion(state.level, null, state.parts, stepMeter());
  cur = { kind: 'complete', c, maxTempo: R.maxTempo(c.ex, 'listen'), answered: false, counted: false, hint: 0, helped: false };
  const stage = document.getElementById('stage');
  stage.innerHTML = `
    <div class="score-view" id="bar">${bigScore(c.ex, { missing: c.missing })}</div>
    <div class="count muted" id="count"></div>
    <div class="prompt" id="prompt">איזה סימן משלים את התיבה?</div>
    <div class="tiles symbols" id="tiles">${c.options.map((s, i) => `<button class="tile" data-i="${i}" aria-label="${s}">${R.symbolSvg(s, { height: 62 })}</button>`).join('')}</div>`;
  stage.querySelectorAll('.tile').forEach(t => t.onclick = () => pickComplete(+t.dataset.i, t));
  completeActions();
}

function completeActions() {
  const c = cur.c;
  actions([cur.answered ? ['השמע', () => playExercise(c.ex)] : [null], helpAction(3), ['לתרגיל הבא', goNext, 'primary']]);
}

// כמה חסר, במילים: בפעמות, ובמשקל מורכב בשמיניות
function missingText(c) {
  const m = R.METERS[c.ex.meter];
  const ticks = R.symbolTicks(c.answer);
  const words = { 0.25: 'רבע פעמה', 0.5: 'חצי פעמה', 0.75: 'שלושה רבעים של פעמה', 1: 'פעמה אחת', 1.5: 'פעמה וחצי', 2: 'שתי פעמות', 3: 'שלוש פעמות', 4: 'ארבע פעמות' };
  if (m.compound || m.odd) {
    const e = ticks / 6;
    const w = { 0.5: 'חצי שמינית', 1: 'שמינית אחת', 1.5: 'שמינית וחצי', 2: 'שתי שמיניות', 3: 'שלוש שמיניות', 6: 'שש שמיניות' }[e];
    return w ? `חסרות ${w}`.replace('חסרות שמינית אחת', 'חסרה שמינית אחת').replace('חסרות חצי', 'חסרה חצי').replace('חסרות שמינית וחצי', 'חסרה שמינית וחצי') : '';
  }
  const w = words[ticks / m.beatTicks];
  if (!w) return '';
  return (/^(שתי|שלוש|ארבע)/.test(w) ? 'חסרות ' : 'חסרה ') + w;
}

function completeHint() {
  const c = cur.c;
  if (cur.hint === 1) {
    document.getElementById('bar').innerHTML = bigScore(c.ex, { missing: c.missing, beatNumbers: true });
    setPrompt('מספרי הפעמות מתחת לתיבה. איזו פעמה לא מלאה?');
  } else if (cur.hint === 2) {
    setPrompt(missingText(c) || 'כמה חסר כדי למלא את התיבה?');
  } else {
    count(false);
    showCompleteAnswer(false);
    return;
  }
  completeActions();
}

function showCompleteAnswer(right) {
  const c = cur.c;
  cur.answered = true;
  const tiles = [...document.querySelectorAll('#tiles .tile')];
  tiles.forEach(t => t.classList.add('done'));
  tiles[c.correct].classList.add('correct');
  document.getElementById('bar').innerHTML = bigScore(c.ex, cur.hint ? { beatNumbers: true } : {});
  setPrompt(`${right ? 'נכון: ' : 'התשובה: '}${symbolName(c.answer)}`);
  completeActions();
  // התיבה המלאה מתנגנת, ואחרי תשובה נכונה עוברים לתרגיל הבא
  if (right) cur.nextOnResume = goNext;
  playExercise(c.ex, { countIn: true, onEnd: right ? () => scheduleNext(600) : null });
}

function pickComplete(i, el) {
  const c = cur.c;
  if (cur.answered || el.classList.contains('wrong')) return;
  if (i === c.correct) {
    count(!cur.helped);
    showCompleteAnswer(true);
  } else {
    count(false);
    el.classList.add('wrong');
    setPrompt('הסימן הזה לא משלים את התיבה. כמה פעמות חסרות?');
  }
}

function symbolName(sym) {
  const rest = sym[0] === 'R';
  const t = rest ? sym.slice(1) : sym;
  const dotted = t.endsWith('.');
  const base = { w: 'שלם', h: 'חצי', q: 'רבע', '8': 'שמינית', '16': 'שש-עשרית' }[dotted ? t.slice(0, -1) : t];
  const fem = base === 'שמינית' || base === 'שש-עשרית';
  return (rest ? 'הפסקת ' + base : base) + (dotted ? (rest || fem ? ' מנוקדת' : ' מנוקד') : '');
}
