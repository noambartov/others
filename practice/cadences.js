// תרגול קריאה: קדנצות בתווים.
// מהלך קצר בארבעה קולות על חמשה כפולה (סופרן ואלט במפתח סול, טנור ובס במפתח פה), עם סימני מפתח,
// ושואלים איזו קדנצה בסוף. ההובלה של הקולות מגיעה מ-HarmonyCore, כמו במהלכים בשמיעה.

const CAD_STAGE = 6; // עד הדרגה השישית: אותנטית, אתנח דומיננטי, פלגלית וסיום מדומה
const MAJOR_REL = [0, 2, 4, 5, 7, 9, 11];
const MINOR_REL = [0, 2, 3, 5, 7, 8, 10];

// הסולם של הטוניקה: האות והסימן של הטוניקה, ומפתח (KEYS) שמתאים לה
function keyForTonic(tonicPc, mode) {
  const key = T.KEYS.find(k => {
    const [l, a] = k[mode];
    return (((T.LETTERS[l].pc + a) % 12) + 12) % 12 === tonicPc;
  });
  return key ? { key, letter: key[mode][0], acc: key[mode][1] } : null;
}

// כתיב של צליל (MIDI) בסולם: דרגה דיאטונית, ואם הוא כרומטי - הגבהה של הדרגה שמתחתיו
// (צליל מוביל במינור, דומיננטות שניוניות), חוץ מהספטימה הקטנה במז׳ור (V/IV) שהיא הנמכה
function spell(midi, tonicPc, tonicLetter, mode) {
  const rel = ((midi - tonicPc) % 12 + 12) % 12;
  const scale = mode === 'major' ? MAJOR_REL : MINOR_REL;
  let deg = scale.indexOf(rel);
  if (deg < 0) {
    if (mode === 'major' && rel === 10) deg = 6;
    else deg = scale.findIndex((p, i) => p < rel && (i === 6 || scale[i + 1] > rel));
  }
  const letter = (tonicLetter + deg) % 7;
  let acc = midi - T.LETTERS[letter].pc;
  acc = ((acc % 12) + 18) % 12 - 6;          // הסטה קטנה ביותר: -6..5
  const natural = midi - acc;                 // הצליל הטבעי באותה אוקטבה
  const octave = Math.floor(natural / 12) - 1;
  return { letter, acc, octave, midi };
}

function cadenceReadExercise() {
  // כל סוג קדנצה באותו סיכוי (המחולל לבדו מעדיף חלק מהן)
  const endings = HarmonyCore.cadenceOptions(HarmonyCore.flagsFor(CAD_STAGE)).map(o => o.id);
  const want = endings[Math.floor(Math.random() * endings.length)];
  for (let i = 0; i < 200; i++) {
    const prog = HarmonyCore.generate({ stage: CAD_STAGE, kind: 'cad' });
    if (prog.ending !== want && i < 180) continue;
    const k = keyForTonic(prog.tonic, prog.mode);
    if (!k) continue;
    const chords = prog.voices.map(v => v.map(m => spell(m, prog.tonic, k.letter, prog.mode)));
    if (chords.some(ch => ch.some(n => Math.abs(n.acc) > 1))) continue;
    const keyAcc = keyAccidentals(k.key);
    const options = HarmonyCore.cadenceOptions(HarmonyCore.flagsFor(CAD_STAGE));
    const answer = HarmonyCore.CADENCES[prog.ending];
    const keyName = keyLabel(k.letter, k.acc, prog.mode);
    return {
      type: 'cadences', task: 'cadence', clef: 'sol', grand: true, chords, voices: prog.voices, degKey: k.key, keyAcc,
      notes: chords[chords.length - 1].map(n => ({ midiNum: n.midi })),
      question: 'איזו קדנצה בסוף המהלך?',
      answer, answerText: `${answer} (${keyName}: ${prog.chords.map(c => c.text || c.token).join(' ')})`,
      itemLabel: answer,
      // על הכפתור בלי המילה "קדנצה", כדי שייכנס גם בטלפון
      taskOptions: options.map(o => ({ label: o.name.replace(/^קדנצה /, ''), value: o.name })),
      optionsPool: [], inversionsPool: [], inversion: 0, category: null
    };
  }
  return null;
}

// מנגן את המהלך אקורד אחר אקורד, כמו במהלכים בשמיעה
function playVoiceChords(voices) {
  const ctx = getAudioContext();
  newPlayBus(ctx);
  playChords(voices, ctx.currentTime + 0.05, 1.05);
}

// ===== ציור החמשה הכפולה =====
// רווח של כשש רווחי חמשה בין החמשות, כדי שקווי עזר של טנור ואלט לא ייראו שייכים לחמשה השנייה
const GRAND = { trebleBottom: 74, bassBottom: 162, space: 8, height: 200 };

// השורה (absLine) של צליל במפתח: 0 = הקו התחתון, כל צעד דיאטוני = 1
function lineInClef(n, clef) {
  const ref = T.note(0, 0, clef);
  return (n.octave * 7 + n.letter) - (ref.octave * 7 + ref.letter);
}

function renderGrandStaff(ex, width) {
  const staffs = [
    { clef: 'sol', staff: { bottomY: GRAND.trebleBottom, space: GRAND.space }, voices: [3, 2] },
    { clef: 'fa', staff: { bottomY: GRAND.bassBottom, space: GRAND.space }, voices: [1, 0] }
  ];
  const sig = ex.degKey;
  const sigW = sig.accCount * 11;
  const x0 = 78 + sigW;
  const step = Math.min(78, (width - x0 - 40) / ex.chords.length);
  let out = '';
  staffs.forEach(({ clef, staff }) => {
    for (let i = 0; i < 5; i++) {
      const y = staff.bottomY - i * 8;
      out += `<line x1="20" y1="${y}" x2="${width - 20}" y2="${y}" class="staff-line" stroke-width="1.2"/>`;
    }
    out += T.svg.clef(clef, 35, staff);
    T.keySignatureLines(clef, sig.accType, sig.accCount).forEach((line, i) => {
      out += T.svg.accidental(sig.accType, 70 + i * 11, staff.bottomY - line * 4, GRAND.space);
    });
  });
  // קו המערכת משמאל וקו סיום מימין
  out += `<line x1="20" y1="${GRAND.trebleBottom - 32}" x2="20" y2="${GRAND.bassBottom}" class="staff-line strong" stroke-width="1.5"/>`;
  out += `<line x1="${width - 20}" y1="${GRAND.trebleBottom - 32}" x2="${width - 20}" y2="${GRAND.bassBottom}" class="staff-line strong" stroke-width="1.5"/>`;

  // סימן היתק מוצג כשהצליל שונה ממה שבמפתח, או ממה שכבר הופיע באותו צליל קודם במהלך
  const shown = new Map();
  ex.chords.forEach((chord, ci) => {
    const x = x0 + step * (ci + 0.5);
    staffs.forEach(({ clef, staff, voices }) => {
      const [upper, lower] = voices.map(v => chord[v]);
      const lu = lineInClef(upper, clef), ll = lineInClef(lower, clef);
      // שני קולות בצעד אחד או באותו צליל: הקול התחתון זז ימינה
      const close = lu - ll <= 1;
      [[upper, lu, -1, 0], [lower, ll, 1, close ? 11 : 0]].forEach(([n, line, dir, dx]) => {
        const y = staff.bottomY - line * 4;
        const hx = x + dx;
        out += T.svg.ledgerLines(hx, line, staff, 8);
        const key = clef + n.octave + ':' + n.letter;
        const expect = shown.has(key) ? shown.get(key) : ex.keyAcc[n.letter];
        if (n.acc !== expect) {
          out += T.svg.accidental(n.acc, x - 8, y, GRAND.space);
          shown.set(key, n.acc);
        }
        out += T.svg.notehead(hx, y, GRAND.space);
        // גבעול: קול עליון למעלה (מימין לראש התו), קול תחתון למטה (משמאל)
        const sx = dir === -1 ? hx + 4.6 : hx - 4.6;
        const sy2 = dir === -1 ? y - 26 : y + 26;
        out += `<line x1="${sx}" y1="${y}" x2="${sx}" y2="${sy2}" stroke="currentColor" stroke-width="1.1"/>`;
      });
    });
  });
  // ניתוח הרמוני: מספר המשבצת מתחת לכל אקורד (לקוורטסקסט קדנציאלי מספר אחד באמצע שני האקורדים)
  if (ex.slotOf) {
    const xs = {};
    ex.slotOf.forEach((s, ci) => { (xs[s] = xs[s] || []).push(x0 + step * (ci + 0.5)); });
    Object.keys(xs).forEach(s => {
      const x = xs[s].reduce((a, b) => a + b, 0) / xs[s].length;
      out += `<text class="slot-num" data-slot="${s}" x="${x}" y="${GRAND.height + 14}" text-anchor="middle">${Number(s) + 1}</text>`;
    });
  }
  return out;
}
