// תרגול קריאה: כתיבה על החמשה (write).
// מרווח, משולש או ספטאקורד: הצליל הנתון כבר על החמשה, ולוחצים על החמשה כדי להוסיף צלילים מעליו.
// לחיצה על צליל שכבר נכתב בוחרת אותו, וגרירה מזיזה אותו. ♭ ♮ ♯ ו-▲▼ משנים את הצליל הנבחר.
// סולם: התווים כבר כתובים בלי סימנים, ומוסיפים את סימני ההיתק.
// כשהכול כתוב מופיע "בדיקה", ו"השמע" משמיע את מה שכתבתי.

const WRITE_KINDS = {
  intervals: { name: 'מרווחים', ids: T.CATALOG.intervals.filter(s => s.id !== 'P1').map(s => s.id) },
  chords: { name: 'משולשים', ids: ['major', 'minor', 'diminished', 'augmented'] },
  septachords: { name: 'ספטאקורדים', ids: ['major7', 'dominant7', 'minor7', 'half_diminished', 'diminished7'] },
  scales: { name: 'סולמות', ids: ['major', 'minor_natural', 'minor_harmonic', 'minor_melodic'] }
};
const WRITE_LINES = { min: -5, max: 14 };

let writeNotes = [];      // מה שנכתב: { line, acc }
let writeSel = -1;        // הצליל הנבחר
let writeDrag = null;     // גרירה: { idx, moved } או { ghost: line }
let writeOwner = null;    // התרגיל שהכתיבה שייכת לו (תרגיל קודם בחלון ההצצה מוצג עם התשובה)
let writeCols = { x: 85, step: 48 }; // בסולם: מקום הצליל הראשון והמרחק בין הצלילים

function writeExercise(cfg) {
  const spec = cfg && cfg.spec ? cfg.spec : {};
  const kind = spec.what || document.getElementById('writeWhatSelect').value;
  const ids = spec.items || WRITE_KINDS[kind].ids;
  const clefVal = (cfg && cfg.clef) || document.getElementById('clefSelect').value;
  for (let tries = 0; tries < 200; tries++) {
    const clef = clefVal === 'rand' ? (Math.random() < 0.5 ? 'sol' : 'fa') : clefVal;
    const id = ids[Math.floor(Math.random() * ids.length)];
    const struct = BASE_STRUCTURES[kind].find(s => s.id === id);
    const scale = kind === 'scales';
    const baseLine = scale ? Math.floor(Math.random() * 3) - 2 : Math.floor(Math.random() * 5) - 2;
    const baseAcc = Math.random() < 0.3 ? (Math.random() < 0.5 ? -1 : 1) : 0;
    const target = buildNotes(baseLine, baseAcc, struct, clef, 0);
    if (target.some(n => Math.abs(n.acc) > 1 || n.absLine > 13)) continue;
    const given = target[0];
    const name = getStructureLabel(struct, kind);
    const root = T.noteName(given.letter, given.acc);
    const question = kind === 'intervals' ? `כתבו ${struct.name} מעל ${root}`
      : scale ? `הוסיפו סימני היתק: ${root} ${struct.name}`
      : `כתבו ${kind === 'chords' ? 'משולש' : 'ספטאקורד'} ${name} על ${root}`;
    const ex = {
      type: 'write', write: kind, clef, struct, given, target, notes: target,
      question, optionsPool: [], inversionsPool: [], inversion: 0, category: cfg ? cfg.label : null,
      uid: 'w:' + clef + ':' + struct.id + ':' + given.absLine + '/' + given.acc,
      itemLabel: kind === 'intervals' ? struct.name : `${WRITE_KINDS[kind].name}: ${struct.name}`,
      answerText: target.map(n => T.noteName(n.letter, n.acc)).join(' – '),
      playFn: playWritten
    };
    ex.hints = writeHintSteps(ex);
    return ex;
  }
  return null;
}

function setupWriteUI() {
  const ex = currentExercise;
  ex.wrongIdx = null;
  // בסולם: כל התווים כבר על החמשה (הראשון עם הסימן שלו), ורק סימני ההיתק חסרים
  writeNotes = ex.write === 'scales' ? ex.target.slice(1).map(n => ({ line: n.absLine, acc: 0 })) : [];
  writeSel = ex.write === 'scales' ? 0 : -1;
  writeOwner = ex;
  document.getElementById('writeQuestion').textContent = ex.question;
  document.getElementById('writeMoveBtns').style.display = ex.write === 'scales' ? 'none' : '';
  renderWriteState();
}

const writeNeeded = ex => ex.target.length - 1;

function writtenNote(w) { return T.note(w.line, w.acc, currentExercise.clef); }

function renderWriteState() {
  renderStaff(currentExercise);
  const ex = currentExercise;
  const sel = writeNotes[writeSel];
  ['-1', '0', '1'].forEach(a => {
    const b = document.querySelector(`#writeAccBtns [data-acc="${a}"]`);
    b.classList.toggle('selected', !!sel && String(sel.acc) === a);
    b.disabled = !sel;
  });
  document.querySelectorAll('#writeMoveBtns button').forEach(b => { b.disabled = !sel; });
  const sub = document.getElementById('writeSub');
  sub.innerHTML = '';
  if (exerciseSolved) return;
  if (writeNotes.length === writeNeeded(ex)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'prog-check';
    btn.textContent = 'בדיקה';
    btn.onclick = checkWrite;
    sub.appendChild(btn);
  } else if (!writeNotes.length) {
    sub.textContent = 'לוחצים על החמשה כדי לכתוב';
  } else {
    sub.textContent = `עוד ${writeNeeded(ex) - writeNotes.length}`;
  }
  if (sel) {
    const s = document.createElement('span');
    s.className = 'write-sel';
    s.textContent = T.noteName(writtenNote(sel).letter, sel.acc);
    sub.prepend(s);
  }
}

// ציור: הצליל הנתון, מה שנכתב (הנבחר מודגש, שגוי באדום אחרי בדיקה), וצליל רפאים בזמן לחיצה
function renderWriteStaff(ex, container, svg) {
  const scale = ex.write === 'scales';
  const narrow = container.clientWidth < 560;
  writeCols = narrow ? { x: 72, step: 42 } : { x: 85, step: 48 };
  const width = scale ? (narrow ? 420 : 520) : narrow ? 200 : 300;
  svg.setAttribute('viewBox', `0 0 ${width} 110`);
  let out = '';
  for (let i = 0; i < 5; i++) {
    const y = 66 - i * 8;
    out += `<line x1="20" y1="${y}" x2="${width - 20}" y2="${y}" class="staff-line" stroke-width="1.2"/>`;
  }
  out += `<line x1="20" y1="34" x2="20" y2="66" class="staff-line strong" stroke-width="1.5"/>`;
  out += T.svg.clef(ex.clef, 35, STAFF);
  // אזור הלחיצה: כל גובה החמשה וקווי העזר
  out += `<rect x="0" y="0" width="${width}" height="110" fill="transparent" class="write-hit"/>`;

  // תרגיל אחר (ההצצה לתרגיל הקודם): התשובה הנכונה, בלי בחירה
  const own = ex === writeOwner;
  const notes = own ? writeNotes : ex.target.slice(1).map(n => ({ line: n.absLine, acc: n.acc }));
  const all = [{ n: ex.given, idx: -1 }].concat(notes.map((w, idx) => ({ n: T.note(w.line, w.acc, ex.clef), idx: own ? idx : -1 })));
  if (scale) {
    all.forEach(({ n, idx }, k) => { out += writeNoteSvg(ex, n, idx, writeCols.x + k * writeCols.step, 0, null); });
  } else {
    const sorted = all.slice().sort((a, b) => a.n.absLine - b.n.absLine || a.n.acc - b.n.acc);
    const layout = T.chordLayout(sorted.map(e => e.n));
    const cx = width / 2 + 10;
    sorted.forEach((e, k) => { out += writeNoteSvg(ex, e.n, e.idx, cx, layout[k].shifted ? 10 : 0, layout[k]); });
    if (own && writeDrag && writeDrag.ghost !== undefined) {
      const y = 66 - writeDrag.ghost * 4;
      out += `<g class="write-ghost">${T.svg.ledgerLines(cx, writeDrag.ghost, STAFF, 8)}${T.svg.notehead(cx, y, STAFF.space)}</g>`;
    }
  }
  svg.innerHTML = out;
}

function writeNoteSvg(ex, n, idx, x, shift, layout) {
  const y = 66 - n.absLine * 4;
  const nx = x + shift;
  const cls = idx < 0 ? 'write-given' : ['write-note', idx === writeSel ? 'sel' : '', ex.wrongIdx && ex.wrongIdx.has(idx) ? 'wrong' : ''].join(' ');
  let out = `<g class="${cls}">`;
  if (idx === writeSel) out += `<circle cx="${nx}" cy="${y}" r="8.5" class="write-halo"/>`;
  out += T.svg.ledgerLines(nx, n.absLine, STAFF, 8);
  if (n.acc !== 0) out += T.svg.accidental(n.acc, x - 7 - (layout && layout.accColumn ? layout.accColumn * 11 : 0), y, STAFF.space);
  out += T.svg.notehead(nx, y, STAFF.space);
  return out + '</g>';
}

// ---------- לחיצה וגרירה על החמשה ----------
function svgLineAt(evt) {
  const svg = document.getElementById('staffSvg');
  const pt = svg.createSVGPoint();
  pt.x = evt.clientX;
  pt.y = evt.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  const line = Math.round((66 - p.y) / 4) || 0; // בלי -0
  return { x: p.x, line: Math.max(WRITE_LINES.min, Math.min(WRITE_LINES.max, line)) };
}

function writeActive() {
  return currentExercise && currentExercise.write && currentExercise === writeOwner && !exerciseSolved && document.body.classList.contains('ex-write');
}

(function initWriteInput() {
  const svg = document.getElementById('staffSvg');
  svg.addEventListener('pointerdown', e => {
    if (!writeActive()) return;
    e.preventDefault();
    const ex = currentExercise;
    const { x, line } = svgLineAt(e);
    hideLevelIntro();
    if (ex.write === 'scales') {
      // הצליל הקרוב ביותר לנקודת הלחיצה (העמודה)
      const k = Math.round((x - writeCols.x) / writeCols.step);
      if (k >= 1 && k <= writeNotes.length) writeSel = k - 1;
      renderWriteState();
      return;
    }
    const hit = writeNotes.findIndex(w => w.line === line);
    svg.setPointerCapture(e.pointerId);
    if (hit >= 0) {
      writeSel = hit;
      writeDrag = { idx: hit, moved: false };
    } else {
      writeDrag = { ghost: line };
    }
    renderWriteState();
  });
  svg.addEventListener('pointermove', e => {
    if (!writeDrag || !writeActive()) return;
    const { line } = svgLineAt(e);
    if (writeDrag.ghost !== undefined) {
      if (line !== writeDrag.ghost) { writeDrag.ghost = line; renderStaff(currentExercise); }
      return;
    }
    const w = writeNotes[writeDrag.idx];
    if (w && line !== w.line && !writeNotes.some((o, i) => i !== writeDrag.idx && o.line === line)) {
      w.line = line;
      writeDrag.moved = true;
      clearWriteWrong(writeDrag.idx);
      renderWriteState();
    }
  });
  const end = e => {
    if (!writeDrag) return;
    const d = writeDrag;
    writeDrag = null;
    if (!writeActive()) return;
    if (d.ghost !== undefined) placeWriteNote(d.ghost);
    else renderWriteState();
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', () => { writeDrag = null; if (writeActive()) renderWriteState(); });
})();

// צליל חדש בשורה הזו. אם כבר נכתבו כל הצלילים, הצליל הנבחר עובר לשם
function placeWriteNote(line) {
  const ex = currentExercise;
  if (writeNotes.some(w => w.line === line)) return renderWriteState();
  if (writeNotes.length < writeNeeded(ex)) {
    writeNotes.push({ line, acc: 0 });
    writeSel = writeNotes.length - 1;
  } else {
    if (writeSel < 0) writeSel = writeNotes.length - 1;
    writeNotes[writeSel].line = line;
    clearWriteWrong(writeSel);
  }
  renderWriteState();
}

function clearWriteWrong(idx) {
  const ex = currentExercise;
  if (ex.wrongIdx) ex.wrongIdx.delete(idx);
}

function setWriteAcc(acc) {
  const w = writeNotes[writeSel];
  if (!w || exerciseSolved) return;
  w.acc = Number(acc);
  clearWriteWrong(writeSel);
  renderWriteState();
}

function moveWriteNote(dir) {
  const w = writeNotes[writeSel];
  if (!w || exerciseSolved) return;
  const line = w.line + dir;
  if (line < WRITE_LINES.min || line > WRITE_LINES.max || writeNotes.some(o => o !== w && o.line === line)) return;
  w.line = line;
  clearWriteWrong(writeSel);
  renderWriteState();
}

function deleteWriteNote() {
  const ex = currentExercise;
  if (exerciseSolved || writeSel < 0) return;
  if (ex.write === 'scales') { setWriteAcc(0); return; }
  writeNotes.splice(writeSel, 1);
  ex.wrongIdx = null;
  writeSel = writeNotes.length - 1;
  renderWriteState();
}

// ---------- בדיקה ----------
function checkWrite() {
  if (exerciseSolved) return;
  const ex = currentExercise;
  const want = ex.target.slice(1).map(n => n.absLine + '/' + n.acc);
  const wrong = new Set();
  writeNotes.forEach((w, i) => { if (!want.includes(w.line + '/' + w.acc)) wrong.add(i); });
  const fb = document.getElementById('feedback');
  if (!wrong.size) {
    currentScore += 1;
    updateTopbarProgress();
    fb.textContent = 'נכון';
    fb.className = 'feedback success';
    writeSel = -1;
    triggerSuccessAndNext();
    renderWriteState();
    return;
  }
  // לדוח: מה ביקשו, ואיזה צליל נכתב במקום (הראשון השגוי)
  const first = writeNotes[[...wrong][0]];
  noteWrong(T.noteName(writtenNote(first).letter, first.acc), 'write');
  ex.wrongIdx = wrong;
  writeSel = [...wrong][0];
  renderWriteState();
  fb.className = 'feedback error';
  const sameLetters = writeNotes.every(w => ex.target.slice(1).some(n => n.absLine === w.line));
  fb.textContent = (wrong.size === 1 ? 'צליל אחד לא נכון' : `${wrong.size} צלילים לא נכונים`) +
    (sameLetters ? '. התווים במקום, בודקים את סימני ההיתק' : '. מתקנים את המסומן');
}

// "השמע": מה שכתוב עכשיו על החמשה
function playWritten() {
  const ex = currentExercise;
  const notes = [ex.given].concat(writeNotes.map(writtenNote));
  if (ex.write === 'scales') { playNotesAs(notes, 'ascending'); return; }
  notes.sort((a, b) => a.midiNum - b.midiNum);
  playNotesAs(notes, 'harmonic');
}

// ---------- עזרה ----------
const STEP_WORDS = { 2: 'שלושה', 3: 'ארבעה', 4: 'חמישה', 5: 'שישה', 6: 'שבעה', 7: 'שמונה' };

function writeHintSteps(ex) {
  const steps = [];
  if (ex.write === 'intervals') {
    const num = ex.struct.stepOffsets[1];
    const letter = T.LETTERS[ex.target[1].letter].he;
    steps.push({ key: 'count', text: num === 1 ? 'סקונדה: הקו או הרווח הצמוד מעל' : `סופרים ${STEP_WORDS[num]} קווים ורווחים, כולל הצליל הנתון` });
    steps.push({ key: 'letter', text: `התו: ${letter}. עכשיו בודקים את סימן ההיתק` });
  } else if (ex.write === 'scales') {
    const pattern = ex.struct.semitones.slice(1).map((s, i) => ({ 1: '½', 2: '1', 3: '1½' })[s - ex.struct.semitones[i]]);
    steps.push({ key: 'pattern', text: 'המרחקים בטונים: ⁦' + pattern.join(' ') + '⁩' });
    const count = ex.target.slice(1).filter(n => n.acc !== 0).length;
    steps.push({ key: 'count', text: count ? `צריך ${count === 1 ? 'סימן אחד' : count + ' סימנים'} בסך הכול` : 'אין צורך בסימנים' });
  } else {
    steps.push({ key: 'stack', text: 'במצב יסודי הצלילים צמודים בטרצות: קו-קו-קו או רווח-רווח-רווח' });
    const third = ex.struct.semitones[1];
    steps.push({ key: 'third', text: `הטרצה מעל היסוד ${third === 4 ? 'גדולה' : 'קטנה'}, והקווינטה ${{ 6: 'מוקטנת', 7: 'זכה', 8: 'מוגדלת' }[ex.struct.semitones[2]]}` });
  }
  return steps;
}
