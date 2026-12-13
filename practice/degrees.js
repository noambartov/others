// תרגול קריאה: דרגות בסולם.
// על החמשה סימני מפתח ומשולש במצב יסודי, ושואלים איזו דרגה זו בסולם הנתון (כמו בבגרות: ספרות רומיות).
// במינור: מינור הרמוני לדומיננטה ולדרגה השביעית (צליל מוביל מוגבה), ו-III טבעי.

const DEGREE_NAMES = {
  major: ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'],
  minor: ['i', 'ii°', 'III', 'iv', 'V', 'VI', 'vii°']
};
// סדר הדיאזים והבמולים לפי אות (דו=0 ... סי=6)
const DEG_SHARP_LETTERS = [3, 0, 4, 1, 5, 2, 6];
const DEG_FLAT_LETTERS = [6, 2, 5, 1, 4, 0, 3];

function keyAccidentals(key) {
  const acc = [0, 0, 0, 0, 0, 0, 0];
  const order = key.accType === 1 ? DEG_SHARP_LETTERS : DEG_FLAT_LETTERS;
  order.slice(0, key.accCount).forEach(l => { acc[l] = key.accType; });
  return acc;
}

function keyLabel(nameIndex, acc, mode) {
  return T.noteName(nameIndex, acc, 'word') + (mode === 'major' ? ' מז׳ור' : ' מינור');
}

function degreeExercise(clef) {
  const key = T.KEYS[Math.floor(Math.random() * T.KEYS.length)];
  const mode = Math.random() < 0.5 ? 'major' : 'minor';
  const [tonic, tonicAcc] = key[mode];
  const degree = Math.floor(Math.random() * 7);
  const keyAcc = keyAccidentals(key);
  const rootLetter = (tonic + degree) % 7;
  const leading = (tonic + 6) % 7;

  // השורה של צליל היסוד: הנמוכה ביותר בתחום נוח של החמשה
  let line = null;
  for (let l = -1; l <= 5 && line === null; l++) {
    if (T.note(l, 0, clef).nameIndex === rootLetter) line = l;
  }
  const notes = [0, 2, 4].map(step => {
    const letter = (rootLetter + step) % 7;
    let acc = keyAcc[letter];
    // מינור הרמוני: הצליל המוביל מוגבה בדומיננטה ובדרגה השביעית
    if (mode === 'minor' && letter === leading && (degree === 4 || degree === 6)) acc += 1;
    return T.note(line + step, acc, clef);
  });
  if (notes.some(n => Math.abs(n.acc) > 1)) return degreeExercise(clef);

  const names = DEGREE_NAMES[mode];
  const keyName = keyLabel(tonic, tonicAcc, mode);
  return {
    type: 'degrees', task: 'degree', clef, notes, degKey: key, keyAcc,
    question: `איזו דרגה ב${keyName}?`,
    answer: names[degree], answerText: `${names[degree]} ב${keyName}`,
    itemLabel: names[degree].replace('°', ''),
    taskOptions: names.map(n => ({ label: n, value: n })),
    optionsPool: [], inversionsPool: [], inversion: 0, playMode: 'harmonic', category: null
  };
}
