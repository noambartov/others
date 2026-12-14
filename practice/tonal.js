// תרגול: שמיעה בתוך סולם, וסימני מפתח.
//   melody            - הכתבה מלודית: קדנצה שקובעת את הסולם ואז מנגינה קצרה. הצליל הראשון כתוב, ובוחרים את השאר לפי הסדר
//   degrees (בשמיעה)  - קדנצה ואז צליל אחד: איזו דרגה בסולם
//   keysigs (בקריאה) - מסימני המפתח לשם הסולם, או משם הסולם למספר הסימנים
// השלבים (stage) מהקל לקשה: בהכתבה צעדים, ואז קפיצות בתוך המשולש, ואז גם מינור. בדרגות 1, 3, 5, ואז הכל, ואז גם מינור.

const DEGREE_TERMS = ['טוניקה', 'סופרטוניקה', 'מדיאנטה', 'סובדומיננטה', 'דומיננטה', 'סובמדיאנטה', 'צליל מוביל'];
const MELODY_STAGES = [null,
  { len: [3, 4], lo: 0, hi: 4, leaps: false, modes: ['major'], item: 'מנגינה בצעדים' },
  { len: [4, 5], lo: 0, hi: 7, leaps: true, modes: ['major'], item: 'מנגינה עם קפיצות' },
  { len: [5, 6], lo: -1, hi: 7, leaps: true, modes: ['major', 'minor'] },
  { len: [7, 8], lo: -1, hi: 7, leaps: true, modes: ['major', 'minor'], item: 'מנגינה ארוכה' },
  { len: [5, 7], lo: 0, hi: 7, arp: true, modes: ['major', 'minor'], item: 'מנגינת ארפז׳' },
  { len: [5, 7], lo: -1, hi: 7, leaps: true, anyLeaps: true, modes: ['major', 'minor'], item: 'מנגינה עם קפיצות בסולם' },
  { len: [5, 6], lo: 0, hi: 7, chrom: true, modes: ['major'], item: 'מנגינה כרומטית' }
];
// הכתבה כרומטית: צלילי הסולם ובין הדרגות גם הצליל המוגבה (d + 0.5), כל צעד הוא חצי טון
const CHROM_STEPS = [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6, 7];
const TONE_STAGES = [null,
  { degs: [0, 2, 4], modes: ['major'] },
  { degs: [0, 1, 2, 3, 4, 5, 6], modes: ['major'] },
  { degs: [0, 1, 2, 3, 4, 5, 6], modes: ['major', 'minor'] }
];
const TRIAD_DEGREES = [0, 2, 4, 7];
const mod7 = d => ((d % 7) + 7) % 7;

// סולם נוח לשמיעה ולקריאה: עד ארבעה סימנים, והטוניקה במפתח סול בין דו האמצעי לסי שמעליו
function tonalKey(modes) {
  const key = pickFrom(T.KEYS.filter(k => k.accCount <= 4));
  const mode = pickFrom(modes);
  const [tonic, tonicAcc] = key[mode];
  let line = -2;
  while (T.note(line, 0, 'sol').nameIndex !== tonic) line++;
  return { key, mode, tonic, tonicAcc, line, keyAcc: keyAccidentals(key), name: keyLabel(tonic, tonicAcc, mode),
    pc: (T.LETTERS[tonic].pc + tonicAcc + 12) % 12 };
}

// הצליל בדרגה d: 0 טוניקה, 7 אוקטבה, -1 הצליל המוביל מתחת. במינור הצליל המוביל מוגבה (כמו בדומיננטה של הקדנצה)
function degreeNote(k, d) {
  const base = Math.floor(d);
  let acc = k.keyAcc[mod7(k.tonic + base)] + (d > base ? 1 : 0);
  if (k.mode === 'minor' && mod7(base) === 6) acc += 1;
  return T.note(k.line + base, acc, 'sol');
}

function degreeName(k, d) {
  return noteLabel(degreeNote(k, d)) + (d >= 7 ? '׳' : d < 0 ? 'ˌ' : '');
}

function cadenceVoices(k) {
  return HC.voice(['I', 'IV', 'V', 'I'].map(t => HC.chordInfo(t, k.mode)), k.pc).voices;
}

// קדנצה (אם יש), הפסקה קצרה, ואז הצלילים
function playTonal(ex, notes, opts = {}) {
  const ctx = getAudioContext();
  newPlayBus(ctx);
  let t = ctx.currentTime + 0.05;
  if (!opts.noCadence) {
    const dur = 0.75;
    ex.cadence.forEach((v, i) => v.forEach(m => playInstrumentNote(midiToFreq(m), t + i * dur, t + (i + 1) * dur - 0.02 + (i === 3 ? 0.4 : 0), 0.1)));
    t += ex.cadence.length * dur + 0.9;
  }
  const step = opts.slow ? 0.95 : 0.65;
  notes.forEach((n, i) => {
    const f = midiToFreq(n.midiNum);
    if (i < notes.length - 1) playInstrumentNote(f, t + i * step, t + (i + 1) * step - 0.03, 0.06);
    else playScaleLastNote(f, t + i * step, step);
  });
}

// ---------- הכתבה מלודית ----------
function melodyDegrees(st, mode) {
  if (st.chrom) return chromaticDegrees(st);
  for (let tries = 0; tries < 300; tries++) {
    const len = st.len[0] + Math.floor(Math.random() * (st.len[1] - st.len[0] + 1));
    const seq = [st.leaps || st.arp ? pickFrom([0, 0, 2, 4]) : 0];
    while (seq.length < len) {
      const cur = seq[seq.length - 1];
      // ארפז׳: רק צלילי המשולש. קפיצות בסולם: קפיצה לכל דרגה, עד סקסטה
      const moves = st.arp ? TRIAD_DEGREES.filter(x => x !== cur) : [cur - 1, cur + 1];
      if (st.anyLeaps) {
        for (let x = cur - 5; x <= cur + 5; x++) if (Math.abs(x - cur) >= 2) moves.push(x);
      } else if (st.leaps && TRIAD_DEGREES.includes(cur)) {
        TRIAD_DEGREES.filter(x => Math.abs(x - cur) >= 2 && Math.abs(x - cur) <= 4).forEach(x => moves.push(x));
      }
      // במינור בלי סקונדה מוגדלת (בין הדרגה השישית לצליל המוביל המוגבה)
      const ok = moves.filter(x => x >= st.lo && x <= st.hi && !(mode === 'minor' && Math.abs(x - cur) === 1 && [5, 6].includes(mod7(x)) && [5, 6].includes(mod7(cur))));
      seq.push(pickFrom(ok));
    }
    const end = seq[seq.length - 1];
    if (!(st.leaps || st.arp ? TRIAD_DEGREES.includes(end) : end === 0)) continue;
    if (st.leaps && !seq.some((x, i) => i && Math.abs(x - seq[i - 1]) > 1)) continue;
    // קפיצות בסולם: לפחות קפיצה אחת שנוחתת על צליל שאינו במשולש
    if (st.anyLeaps && !seq.some((x, i) => i && Math.abs(x - seq[i - 1]) > 1 && !TRIAD_DEGREES.includes(x))) continue;
    return seq;
  }
  return [0, 1, 2, 1, 0].slice(0, st.len[0]);
}

function chromaticDegrees(st) {
  for (let tries = 0; tries < 300; tries++) {
    const len = st.len[0] + Math.floor(Math.random() * (st.len[1] - st.len[0] + 1));
    let i = CHROM_STEPS.indexOf(pickFrom([0, 4, 7]));
    const seq = [CHROM_STEPS[i]];
    while (seq.length < len) {
      i = pickFrom([i - 1, i + 1].filter(j => j >= 0 && j < CHROM_STEPS.length));
      seq.push(CHROM_STEPS[i]);
    }
    if (!TRIAD_DEGREES.includes(seq[seq.length - 1])) continue;
    // חייבים לפחות שני צלילים כרומטיים
    if (seq.filter(d => d % 1).length < 2) continue;
    return seq;
  }
  return [0, 0.5, 1, 1.5, 2];
}

function melodyExercise(cfg) {
  const stage = (cfg && cfg.stage) || Number(document.getElementById('melodyStageSelect').value);
  const st = MELODY_STAGES[stage] || MELODY_STAGES[1];
  let k = tonalKey(st.modes), degs = melodyDegrees(st, k.mode);
  // כרומטי: בלי סולמות שבהם צליל מוגבה הופך לדיאז כפול
  for (let tries = 0; st.chrom && tries < 50 && degs.some(d => Math.abs(degreeNote(k, d).acc) > 1); tries++) { k = tonalKey(st.modes); }
  const ex = {
    type: 'melody', clef: 'sol', tkey: k, degKey: k.key, keyAcc: k.keyAcc, degs, entered: [degs[0]], wrongAt: null,
    choices: st.chrom ? CHROM_STEPS.slice() : st.arp ? TRIAD_DEGREES.slice() : Array.from({ length: st.hi - st.lo + 1 }, (_, i) => st.lo + i),
    cadence: cadenceVoices(k), uid: 'mel:' + k.name + ':' + degs.join(','),
    itemLabel: st.item || (k.mode === 'major' ? 'מנגינה במז׳ור' : 'מנגינה במינור'),
    answerText: k.name + ': ' + degs.map(d => degreeName(k, d)).join(' '),
    notes: [], inversion: 0, optionsPool: [], inversionsPool: [], category: cfg ? cfg.label : null
  };
  ex.notes = [degreeNote(k, degs[0])];
  ex.playFn = () => playTonal(ex, degs.map(d => degreeNote(k, d)));
  ex.hints = [
    { key: 'slow', text: 'מעכשיו: רק המנגינה, לאט', play: () => playTonal(ex, degs.map(d => degreeNote(k, d)), { noCadence: true, slow: true }) },
    { key: 'next', text: 'הצליל הבא נכתב', apply: () => melodyWriteNext() }
  ];
  return ex;
}

function setupMelodyUI() {
  const ex = currentExercise;
  const box = document.getElementById('melodyButtons');
  box.innerHTML = '';
  ex.choices.forEach(d => {
    const b = document.createElement('button');
    b.className = 'opt-btn';
    b.dataset.deg = d;
    b.dir = 'rtl';
    b.textContent = degreeName(ex.tkey, d);
    b.onclick = () => melodyPick(d);
    box.appendChild(b);
  });
}

function melodyRedraw() {
  const ex = currentExercise;
  ex.notes = ex.entered.map(d => degreeNote(ex.tkey, d));
  renderStaff(ex);
}

function melodyPick(d) {
  const ex = currentExercise;
  if (exerciseSolved || ex.type !== 'melody') return;
  if (ex.wrongAt !== null) { ex.entered = ex.entered.slice(0, ex.wrongAt); ex.wrongAt = null; }
  if (ex.entered.length >= ex.degs.length) return;
  ex.entered.push(d);
  playNotesAs([degreeNote(ex.tkey, d)], 'ascending');
  const fb = document.getElementById('feedback');
  fb.textContent = '';
  fb.className = 'feedback';
  if (ex.entered.length === ex.degs.length) melodyCheck();
  melodyRedraw();
}

function melodyErase() {
  const ex = currentExercise;
  if (exerciseSolved || ex.type !== 'melody' || ex.entered.length < 2) return;
  ex.entered.pop();
  ex.wrongAt = null;
  melodyRedraw();
}

function melodyCheck() {
  const ex = currentExercise;
  const fb = document.getElementById('feedback');
  const bad = ex.entered.findIndex((d, i) => d !== ex.degs[i]);
  if (bad < 0) {
    currentScore += 1;
    updateTopbarProgress();
    fb.textContent = 'נכון';
    fb.className = 'feedback success';
    triggerSuccessAndNext();
    return;
  }
  ex.wrongAt = bad;
  noteWrong('צליל ' + (bad + 1), 'task');
  fb.className = 'feedback error';
  fb.textContent = `הצליל ה-${bad + 1} לא נכון. ממשיכים ממנו`;
}

// עזרה: כותבת את הצליל הנכון הבא (ומתקנת מה שלפניו)
function melodyWriteNext() {
  const ex = currentExercise;
  const right = ex.entered.findIndex((d, i) => d !== ex.degs[i]);
  const upTo = right < 0 ? ex.entered.length : right;
  ex.entered = ex.degs.slice(0, Math.min(upTo + 1, ex.degs.length - 1));
  ex.wrongAt = null;
  melodyRedraw();
}

// ---------- דרגות בשמיעה ----------
function toneExercise(cfg) {
  const stage = (cfg && cfg.stage) || Number(document.getElementById('toneStageSelect').value);
  const st = TONE_STAGES[stage] || TONE_STAGES[2];
  const k = tonalKey(st.modes);
  const focus = cfg && cfg.focus && /^דרגה (\d)$/.exec(cfg.focus);
  const d = focus && st.degs.includes(focus[1] - 1) ? focus[1] - 1 : pickFrom(st.degs);
  const tone = degreeNote(k, d);
  const ex = {
    type: 'degrees', task: 'tone', tkey: k, notes: [tone], clef: 'sol', cadence: cadenceVoices(k), uid: 'tone:' + k.name + ':' + d,
    question: 'איזו דרגה?', answer: String(d + 1), itemLabel: 'דרגה ' + (d + 1),
    answerText: `דרגה ${d + 1}, ${DEGREE_TERMS[d]} (${noteLabel(tone)} ב${k.name})`,
    wrongText: 'נסה שוב',
    taskOptions: st.degs.map(x => ({ label: String(x + 1), value: String(x + 1) })),
    inversion: 0, optionsPool: [], inversionsPool: [], category: cfg ? cfg.label : null
  };
  const tonic = degreeNote(k, 0);
  ex.playFn = () => playTonal(ex, [tone]);
  // טעות: הטוניקה ואז הדרגה שנבחרה, ואחר כך הטוניקה והצליל ששמעו
  ex.hearChoice = v => {
    playTonal(ex, [tonic, degreeNote(k, Number(v) - 1)], { noCadence: true });
    setTimeout(() => { if (currentExercise === ex) playTonal(ex, [tonic, tone], { noCadence: true }); }, 2600);
  };
  ex.hints = [
    { key: 'tonic', text: 'מעכשיו: אחרי הקדנצה הטוניקה, ואז הצליל', play: () => playTonal(ex, [tonic, tone]) },
    { key: 'walk', text: 'מעכשיו: מהטוניקה בצעדים עד הצליל', play: () => playTonal(ex, Array.from({ length: d + 1 }, (_, i) => degreeNote(k, i)), { noCadence: true, slow: true }) }
  ];
  if (d === 0) ex.hints.pop();
  return ex;
}

// ---------- סימני מפתח ----------
const SIG_VALUES = ['0', '1♯', '2♯', '3♯', '4♯', '5♯', '6♯', '1♭', '2♭', '3♭', '4♭', '5♭', '6♭'];
const sigValue = key => key.accCount ? key.accCount + (key.accType === 1 ? '♯' : '♭') : '0';
const sigText = v => v === '0' ? 'בלי סימנים' : v[0] + (v[1] === '♯' ? (v[0] === '1' ? ' דיאז' : ' דיאזים') : (v[0] === '1' ? ' במול' : ' במולים'));

function keySigTypeExercise(clef) {
  if (Math.random() < 0.5) {
    const ex = keySigExercise(clef);
    ex.type = 'keysigs';
    ex.itemLabel = ex.keySig.name.split(' / ')[0];
    return ex;
  }
  const key = pickFrom(T.KEYS);
  const mode = Math.random() < 0.5 ? 'major' : 'minor';
  const name = keyLabel(key[mode][0], key[mode][1], mode);
  const v = sigValue(key);
  const rel = keyLabel(key.major[0], key.major[1], 'major');
  // על החמשה הטוניקה בלי סימני מפתח, כדי לראות מאיזה צליל הסולם מתחיל
  let line = -1;
  while (T.note(line, 0, clef).nameIndex !== key[mode][0]) line++;
  const ex = {
    type: 'keysigs', task: 'sigcount', clef, notes: [T.note(line, key[mode][1], clef)], uid: 'sig:' + name,
    question: `כמה סימנים ב${name}?`, answer: v, itemLabel: name, wrongText: 'נסה שוב',
    answerText: `${name}: ${sigText(v)}`,
    taskOptions: SIG_VALUES.map(x => ({ label: x === '0' ? 'בלי' : x, value: x })),
    inversion: 0, optionsPool: [], inversionsPool: [], category: null
  };
  ex.hints = [];
  if (mode === 'minor') ex.hints.push({ key: 'rel', text: `המז׳ור המקביל: ${rel}. לשניהם אותם סימנים` });
  if (key.accCount) {
    const sharps = key.accType === 1;
    ex.hints.push({ key: 'kind', text: sharps ? 'בסולם הזה יש דיאזים' : 'בסולם הזה יש במולים', keepValue: x => x !== '0' && x.endsWith(sharps ? '♯' : '♭') });
  }
  return ex;
}
