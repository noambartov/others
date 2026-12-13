// תרגול: השוואה בשמיעה.
// תרגילים שמנגנים שני דברים ומבקשים להשוות ביניהם, ושלבי "השוואות" באימון לפי שלבים:
// קודם זוג קרוב (טרצה גדולה וקטנה, קוורטה וקווינטה), אחר כך ארבעה יחד, ואז הכל.
// הרעיון מהמחקר על למידת קטגוריות בשמיעה: השוואה צמודה של שני דברים דומים, ערבוב עם מה שכבר נלמד,
// התקדמות מהקל אל הקשה ומשוב מיד אחרי כל תשובה.
//
// סוגי תרגיל (task):
//   id      - זיהוי רגיל (התרגיל הקיים)
//   which   - שני מרווחים/אקורדים ברצף: "מה נשמע קודם?"
//   same    - שניים ברצף, מצלילים שונים: "אותו דבר או שונה?"
//   changed - אקורד, ואז אותו אקורד עם צליל אחד שזז: "איזה צליל זז?"
//   bass    - אקורד, ואז הבס לבד: "מה בבס? היסוד, הטרצה או הקווינטה"

const TASK_LABELS = { cadence: 'איזו קדנצה?', degree: 'איזו דרגה?', id: 'זיהוי', which: 'מה נשמע קודם?', same: 'אותו דבר או שונה?', changed: 'איזה צליל זז?', bass: 'מה בבס?' };
const CHORD_TONES = ['היסוד', 'הטרצה', 'הקווינטה', 'הספטימה'];
const VOICE_NAMES = { 3: ['התחתון', 'האמצעי', 'העליון'], 4: ['התחתון', 'השני מלמטה', 'השלישי מלמטה', 'העליון'] };

function audioNotesOk(notes, type) {
  const low = type === 'intervals' ? AUDIO_RANGE.low : AUDIO_CHORD_LOW;
  return notes.every(n => Math.abs(n.acc) <= 1 && n.midiNum >= low && n.midiNum <= AUDIO_RANGE.high);
}

function pickFrom(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function pairLabel(a, b, type) {
  return [a, b].map(s => getStructureLabel(s, type)).sort().join(' מול ');
}

// נקרא מ-generateExercise כשבקטגוריה של האימון יש task שאינו זיהוי רגיל
function compareExercise(cfg) {
  for (let i = 0; i < 60; i++) {
    const ex = tryCompareExercise(cfg);
    if (ex) return ex;
  }
  return generateExercise(Object.assign({}, cfg, { task: null }));
}

function tryCompareExercise(cfg) {
  const pool = cfg.pool;
  const a = pickFrom(pool);
  const base = generateExercise(Object.assign({}, cfg, { task: null, pool: [a] }));
  if (!base || !base.notes) return null;
  const ex = Object.assign(base, { task: cfg.task, optionsPool: pool });
  const others = pool.filter(s => s !== a);
  const t = cfg.type;

  if (cfg.task === 'which') {
    if (!others.length) return null;
    const b = pickFrom(others);
    const second = buildNotes(base.baseLine, base.baseAcc, b, base.clef, base.inversion);
    if (!audioNotesOk(second, t)) return null;
    return Object.assign(ex, {
      second, answer: a.name, answerText: `קודם ${getStructureLabel(a, t)}, אחר כך ${getStructureLabel(b, t)}`,
      itemLabel: pairLabel(a, b, t),
      taskOptions: pool.map(s => ({ label: getStructureLabel(s, t), value: s.name }))
    });
  }

  if (cfg.task === 'same') {
    if (!others.length) return null;
    const same = Math.random() < 0.5;
    const b = same ? a : pickFrom(others);
    // מצליל אחר, כדי שמשווים את המרווח ולא את הצלילים עצמם
    const shift = pickFrom([-3, -2, -1, 1, 2, 3]);
    const second = buildNotes(base.baseLine + shift, base.baseAcc, b, base.clef, base.inversion);
    if (!audioNotesOk(second, t)) return null;
    return Object.assign(ex, {
      second, answer: same ? 'same' : 'diff',
      answerText: same ? `אותו דבר: ${getStructureLabel(a, t)} פעמיים` : `שונה: ${getStructureLabel(a, t)} ואחר כך ${getStructureLabel(b, t)}`,
      itemLabel: pool.map(s => getStructureLabel(s, t)).sort().join(' / '),
      taskOptions: [{ label: 'אותו דבר', value: 'same' }, { label: 'שונה', value: 'diff' }]
    });
  }

  if (cfg.task === 'changed') {
    if (!others.length) return null;
    const b = pickFrom(others);
    const second = buildNotes(base.baseLine, base.baseAcc, b, base.clef, base.inversion);
    if (!audioNotesOk(second, t)) return null;
    const m1 = base.notes.map(n => n.midiNum).sort((x, y) => x - y);
    const m2 = second.map(n => n.midiNum).sort((x, y) => x - y);
    const moved = m1.map((m, i) => m !== m2[i] ? i : -1).filter(i => i >= 0);
    if (moved.length !== 1) return null;
    const names = VOICE_NAMES[m1.length];
    const dir = m2[moved[0]] > m1[moved[0]] ? 'עלה' : 'ירד';
    return Object.assign(ex, {
      second, answer: String(moved[0]),
      answerText: `הצליל ${names[moved[0]]} ${dir}: ${getStructureLabel(a, t)} הפך ל${getStructureLabel(b, t)}`,
      itemLabel: pairLabel(a, b, t),
      taskOptions: names.map((n, i) => ({ label: 'הצליל ' + n, value: String(i) }))
    });
  }

  if (cfg.task === 'bass') {
    const low = base.notes.reduce((x, y) => (y.midiNum < x.midiNum ? y : x));
    const tones = CHORD_TONES.slice(0, base.notes.length);
    const allowed = (cfg.inversions || [0, 1, 2]).map(i => tones[i]);
    return Object.assign(ex, {
      second: [low], answer: tones[base.inversion],
      answerText: `בבס ${tones[base.inversion]} (${INVERSIONS_DATA[t].find(i => i.id === base.inversion).name})`,
      itemLabel: 'מה בבס',
      taskOptions: allowed.map(x => ({ label: x, value: x }))
    });
  }
  return null;
}

// ---------- השמעה ----------
let taskTimer = null;

function playTask() {
  const ex = currentExercise;
  clearTimeout(taskTimer);
  if (ex.grand) { playVoiceChords(ex.voices); return; }
  if (!ex.second) { playExerciseNotes(ex.notes); return; }
  if (ex.task === 'bass') {
    playNotesAs(ex.notes, 'harmonic');
    taskTimer = setTimeout(() => { if (currentExercise === ex) playNotesAs(ex.second, 'ascending'); }, 1900);
    return;
  }
  playExerciseNotes(ex.notes);
  const harmonic = currentPlayDirection === 'harmonic';
  const gap = harmonic ? 1900 : ex.notes.length * 350 + 1300;
  taskTimer = setTimeout(() => { if (currentExercise === ex) playExerciseNotes(ex.second); }, gap);
}

// מנגן צלילים בדרך נגינה נתונה, בלי לגעת בתרגיל הנוכחי (להאזנה בפתיחת שלב ולבס לבד)
function playNotesAs(notes, mode) {
  const ctx = getAudioContext();
  newPlayBus(ctx);
  const freqs = notes.map(n => midiToFreq(n.midiNum));
  const now = ctx.currentTime + 0.05;
  if (mode === 'harmonic') {
    freqs.forEach(f => playInstrumentNote(f, now, now, 0, ending().harmonic));
  } else {
    const lastStart = now + (freqs.length - 1) * 0.35;
    freqs.forEach((f, i) => playInstrumentNote(f, now + i * 0.35, lastStart, 0, ending().melodic));
  }
}

// ---------- כפתורי התשובה ----------
function setupTaskUI() {
  const ex = currentExercise;
  const q = document.getElementById('taskQuestion');
  q.textContent = ex.question || TASK_LABELS[ex.task];
  q.hidden = false;
  const container = document.getElementById('optionsButtons');
  container.innerHTML = '';
  // שמות ארוכים (קדנצות): שני כפתורים בשורה בטלפון, כדי שלא ייחתכו
  container.classList.toggle('wide-opts', ex.task === 'cadence');
  container.classList.toggle('tight-grid', ex.task === 'tone' || ex.task === 'sigcount');
  ex.taskOptions.forEach(opt => {
    const btn = document.createElement('button');
    btn.className = 'opt-btn';
    btn.dataset.value = opt.value;
    btn.textContent = opt.label;
    // ספרות רומיות (vii°) נכתבות משמאל לימין
    if (ex.task === 'degree' || ex.task === 'sigcount') btn.dir = 'ltr';
    btn.onclick = () => {
      if (exerciseSolved) return;
      clearWrongButtons();
      hideLevelIntro();
      if (opt.value === ex.answer) {
        btn.classList.add('correct');
        currentScore += 1;
        updateTopbarProgress();
        const fb = document.getElementById('feedback');
        fb.textContent = 'נכון';
        fb.className = 'feedback success';
        triggerSuccessAndNext();
      } else {
        btn.classList.add('wrong');
        noteWrong(opt.label, 'task');
        const fb = document.getElementById('feedback');
        fb.className = 'feedback error';
        fb.textContent = ex.wrongText || 'נסה שוב. אפשר לשמוע שוב את שניהם';
        if (ex.hearChoice) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'hear-choice';
          b.textContent = 'להשוות למה שבחרתי';
          b.onclick = () => ex.hearChoice(opt.value);
          fb.append(' ', b);
        }
      }
    };
    container.appendChild(btn);
  });
}

// ---------- פתיחת שלב: שורת הכוונה אחת והאזנה לשני הצדדים ----------
// מופיעה רק בתרגיל הראשון של שלב השוואה, ונעלמת עם התשובה הראשונה
function showLevelIntro(lv) {
  const box = document.getElementById('levelIntro');
  if (!box) return;
  if (!lv || !lv.tip) { box.hidden = true; return; }
  box.innerHTML = '';
  const text = document.createElement('span');
  text.textContent = lv.tip;
  box.append(text);
  const cat = lv.cats.find(c => c.ids) || lv.cats[0];
  if (cat && cat.ids && cat.ids.length <= 4 && cat.task !== 'bass') {
    const type = cat.type;
    const mode = cat.play === 'harmonic' ? 'harmonic' : 'ascending';
    structsById(type, cat.ids).forEach(st => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hear-choice';
      b.textContent = '▶ ' + getStructureLabel(st, type);
      b.onclick = () => playNotesAs(buildNotes(-2, 0, st, 'sol', 0), mode);
      box.append(b);
    });
  }
  box.hidden = false;
}

function hideLevelIntro() {
  const box = document.getElementById('levelIntro');
  if (box) box.hidden = true;
}

// ---------- שלבי ההשוואה באימון השמיעה ----------
function compareLevels() {
  const G = 'השוואות: צעד אחר צעד';
  const iv = (ids, task = 'id', play = 'ascending') => ({ label: TASK_LABELS[task], type: 'intervals', ids, play, task });
  const ch = (ids, task = 'id', play = UP_PLAY, inversions = [0]) => ({ label: TASK_LABELS[task], type: 'chords', ids, play, task, inversions });
  const s7 = (ids, task = 'id', play = UP_PLAY) => ({ label: TASK_LABELS[task], type: 'septachords', ids, play, task, inversions: [0] });
  const pair = (mk, ids, review) => [mk(ids, 'same'), mk(ids), mk(ids), mk(ids, 'which')].concat(review ? [mk(review)] : []);
  const L = (name, desc, tip, cats, pass = 85) => ({ name, desc, tip, cats, group: G, pass });

  return [
    L('השוואה 1', 'טרצה גדולה מול אוקטבה', 'עכשיו: טרצה גדולה מול אוקטבה. האוקטבה נשמעת כמו אותו צליל, רק גבוה',
      pair(iv, ['M3', 'P8']), 90),
    L('השוואה 2', 'טרצה גדולה מול קווינטה', 'עכשיו: טרצה גדולה מול קווינטה. הקווינטה רחבה וחלולה יותר',
      pair(iv, ['M3', 'P5'], ['M3', 'P8']), 90),
    L('השוואה 3', 'טרצה קטנה מול גדולה', 'עכשיו: טרצה קטנה מול גדולה. הגדולה בהירה, הקטנה כהה יותר',
      pair(iv, ['m3', 'M3']), 90),
    L('השוואה 4', 'קוורטה מול קווינטה', 'עכשיו: קוורטה מול קווינטה. הקווינטה פתוחה ויציבה, הקוורטה נשמעת כמו "עוד לא הגענו"',
      pair(iv, ['P4', 'P5']), 90),
    L('השוואה 5', 'ארבעה יחד: טרצות, קוורטה וקווינטה', 'עכשיו: ארבעה יחד. כשמתלבטים, משווים לזוג שכבר מכירים',
      [iv(['m3', 'M3', 'P4', 'P5']), iv(['m3', 'M3', 'P4', 'P5']), iv(['m3', 'M3', 'P4', 'P5', 'P8']), iv(['m3', 'M3', 'P4', 'P5'], 'which')]),
    L('השוואה 6', 'סקסטה קטנה מול גדולה', 'עכשיו: סקסטה קטנה מול גדולה. כמו בטרצות: הגדולה בהירה יותר',
      pair(iv, ['m6', 'M6'], ['m3', 'M3', 'P4', 'P5']), 90),
    L('השוואה 7', 'סקונדות וספטימות', 'עכשיו: הקטנים והגדולים ביותר. סקונדה קטנה צורמת יותר מגדולה, וכך גם ספטימה גדולה מול קטנה',
      [iv(['m2', 'M2']), iv(['m7', 'M7']), iv(['m2', 'M2'], 'which'), iv(['m7', 'M7'], 'which'), iv(['m2', 'M2'], 'same')], 90),
    L('השוואה 8', 'טריטון מול קוורטה וקווינטה', 'עכשיו: הטריטון, בדיוק באמצע בין הקוורטה לקווינטה. הוא נשמע מתוח ולא יציב',
      [iv(['P4', 'A4', 'P5'], 'same'), iv(['P4', 'A4', 'P5']), iv(['P4', 'A4', 'P5']), iv(['P4', 'A4', 'P5'], 'which')]),
    L('השוואה 9', 'שש אפשרויות', 'עכשיו: שש אפשרויות. מכאן אפשר לעבור לרמה 2, כל המרווחים',
      [iv(['m3', 'M3', 'P4', 'P5', 'm6', 'M6']), iv(['m3', 'M3', 'P4', 'P5', 'm6', 'M6']), iv(['m3', 'M3', 'P4', 'P5', 'm6', 'M6']), iv(['m3', 'M3', 'm6', 'M6'], 'which')]),
    L('השוואה 10', 'אותם זוגות, יחד (הרמוני)', 'עכשיו: שני הצלילים יחד. מקשיבים לצבע של הצליל המשותף',
      [iv(['m3', 'M3'], 'id', 'harmonic'), iv(['P4', 'P5'], 'id', 'harmonic'), iv(['m6', 'M6'], 'id', 'harmonic'), iv(['m3', 'M3'], 'same', 'harmonic')], 90),
    L('השוואה 11', 'משולש מז׳ור מול מינור', 'עכשיו: מז׳ור מול מינור. ההבדל הוא צליל אחד: הטרצה',
      pair(ch, ['major', 'minor']).concat([ch(['major', 'minor'], 'changed')]), 90),
    L('השוואה 12', 'מז׳ור מול מוגדל, מינור מול מוקטן', 'עכשיו: רק הקווינטה זזה. מוגדל נשמע "נמתח", מוקטן "נלחץ"',
      [ch(['major', 'augmented']), ch(['minor', 'diminished']), ch(['major', 'augmented'], 'changed'), ch(['minor', 'diminished'], 'changed'), ch(['major', 'minor'])], 90),
    L('השוואה 13', 'מוקטן מול מוגדל', 'עכשיו: שני האקורדים הלא יציבים. המוקטן קטן וצפוף, המוגדל רחב',
      pair(ch, ['diminished', 'augmented'], ['major', 'minor']), 90),
    L('השוואה 14', 'ארבעת המשולשים', 'עכשיו: כל ארבעת המשולשים. אם מתלבטים, שואלים: מה קרה לטרצה? ומה לקווינטה?',
      [ch(['major', 'minor', 'diminished', 'augmented']), ch(['major', 'minor', 'diminished', 'augmented']), ch(['major', 'minor', 'diminished', 'augmented']), ch(['major', 'minor', 'diminished', 'augmented'], 'changed')]),
    L('השוואה 15', 'גדול שבע מול דומיננטי', 'עכשיו: ספטאקורדים. ההבדל הוא רק בספטימה: גדולה (רכה ופתוחה) מול קטנה (רוצה להיפתר)',
      pair(s7, ['major7', 'dominant7']).concat([s7(['major7', 'dominant7'], 'changed')]), 90),
    L('השוואה 16', 'מינור שבע מול חצי מוקטן', 'עכשיו: ההבדל הוא רק בקווינטה. חצי מוקטן נשמע קודר ומתוח יותר',
      pair(s7, ['minor7', 'half_diminished']).concat([s7(['minor7', 'half_diminished'], 'changed')]), 90),
    L('השוואה 17', 'ארבעת הספטאקורדים העיקריים', 'עכשיו: ארבעה ספטאקורדים. משווים בזוגות שכבר מכירים',
      [s7(['major7', 'dominant7', 'minor7', 'half_diminished']), s7(['major7', 'dominant7', 'minor7', 'half_diminished']), s7(['major7', 'dominant7', 'minor7', 'half_diminished']), s7(['major7', 'dominant7', 'minor7', 'half_diminished'], 'changed')]),
    L('השוואה 18', 'היפוכים: מה בבס?', 'עכשיו: היפוכים. קודם מקשיבים רק לצליל הנמוך: האם הוא היסוד, הטרצה או הקווינטה?',
      [ch(['major'], 'bass', 'harmonic', [0, 1, 2]), ch(['minor'], 'bass', 'harmonic', [0, 1, 2]), ch(['major'], 'bass', 'harmonic', [0, 1])], 90),
    L('השוואה 19', 'מצב יסודי מול היפוך ראשון', 'עכשיו: מצב יסודי מול היפוך ראשון, באקורד מז׳ור. ההיפוך הראשון נשמע קל ופחות "סגור"',
      [ch(['major'], 'id', UP_PLAY, [0, 1]), ch(['major'], 'id', UP_PLAY, [0, 1]), ch(['major'], 'bass', 'harmonic', [0, 1])], 90),
    L('השוואה 20', 'היפוך ראשון מול שני', 'עכשיו: היפוך ראשון מול שני. בהיפוך השני הקווינטה בבס, והוא נשמע "תלוי באוויר"',
      [ch(['major'], 'id', UP_PLAY, [1, 2]), ch(['major'], 'id', UP_PLAY, [1, 2]), ch(['major'], 'bass', 'harmonic', [1, 2])], 90),
    L('השוואה 21', 'שלושת המצבים, מז׳ור ומינור', 'עכשיו: כל שלושת המצבים. מתחילים מהבס, ואחר כך כל האקורד',
      [ch(['major'], 'id', UP_PLAY, [0, 1, 2]), ch(['minor'], 'id', UP_PLAY, [0, 1, 2]), ch(['major', 'minor'], 'id', UP_PLAY, [0, 1, 2]), ch(['major', 'minor'], 'bass', 'harmonic', [0, 1, 2])])
  ];
}
