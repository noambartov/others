// תרגול קצב: תרגיל חדש, כפתורים, עזרה מדורגת וגודל התווים.

// ===== תרגילים =====
function newExercise(autoplay) {
  stopAll();
  if (state.kind === 'dictation') newDictation(autoplay);
  else if (state.kind === 'tap') newTap();
  else if (state.kind === 'meter') newMeter();
  else newComplete();
  updateLevelLine();
}

function goNext() { if (training) trainingNext(true); else newExercise(true); }
function goNextQuiet() { if (training) trainingNext(false); else newExercise(false); }
function scheduleNext(ms = NEXT_DELAY, fn = goNext) {
  cur.nextOnResume = fn;
  timers.push(setTimeout(fn, ms));
}

function actions(list) {
  const el = document.getElementById('actions');
  el.innerHTML = '';
  list.forEach(([label, fn, cls]) => {
    if (!label) return;
    const b = document.createElement('button');
    b.textContent = label;
    if (cls) b.className = cls;
    b.onclick = fn;
    el.appendChild(b);
  });
}

// עזרה מדורגת: עזרה ← רמז נוסף ← תשובה. תרגיל שנעזרו בו לא נספר כנכון
const HELP_LABELS = ['עזרה', 'רמז נוסף', 'תשובה'];
function helpAction(steps) {
  if (cur.answered || cur.hint >= steps) return [null];
  return [HELP_LABELS[Math.min(cur.hint, 2)], () => { cur.helped = true; cur.hint++; applyHint(); }];
}
function applyHint() {
  if (cur.kind === 'dictation') cur.mode === 'write' ? writeHint() : dictationHint();
  else if (cur.kind === 'tap') tapHint();
  else if (cur.kind === 'meter') meterHint();
  else completeHint();
}

function scoreSvg(ex, opts) {
  return R.svgFor(ex, Object.assign({ line: '#9a9a9a' }, opts));
}

// גודל התווים קבוע בכל התרגילים (לפי המסך, לא לפי כמה תווים יש):
// תרגיל ארוך נשבר לעוד שורות, ותיבה צפופה מקבלת מרווחים קטנים יותר במקום תווים קטנים
const SCORE_PX = { phone: 1.1, wide: 1.6 };   // פיקסלים ליחידה בתווים הגדולים
const TILE_PX = { phone: 0.7, wide: 0.95 };  // באפשרויות ההכתבה
function containerWidth() { return Math.min(820, document.querySelector('.container').clientWidth || 820); }
function isPhone() { return containerWidth() < 600; }
function bigScore(ex, opts) {
  // fitScale: הקטנה שנקבעה לשלב הזה כדי שהתרגיל ייכנס בגובה החלון (ואז נכנסות יותר תיבות בשורה)
  const px = (isPhone() ? SCORE_PX.phone : SCORE_PX.wide) * fitScale();
  return R.svgLines(ex, Object.assign({ line: '#9a9a9a', px, counts: state.syllables }, opts), containerWidth() / px);
}

// אפשרויות ההכתבה: כולן באותו גודל, ואפשרות ארוכה נשברת לשתי שורות בתוך האריח
function sameScale(list, opts) {
  const avail = containerWidth();
  const tile = (isPhone() ? avail : (avail - 8) / 2) - 24;
  const px = (isPhone() ? TILE_PX.phone : TILE_PX.wide) * fitScale();
  const o = Object.assign({ line: '#9a9a9a', px }, opts);
  // כל האפשרויות באותו מספר שורות: לפי האפשרות שצריכה הכי הרבה
  // בטלפון כל אפשרות בשורה אחת (מוקטנת לרוחב), כדי שארבע האפשרויות ייכנסו במסך
  const lines = isPhone() ? 1 : Math.max(...list.map(ex => R.lineCount(ex, o, tile / px)));
  const perLine = Math.ceil(list[0].bars.length / lines);
  return list.map(ex => R.svgLines(ex, Object.assign({ perLine }, o), tile / px));
}

function setPrompt(s) { const el = document.getElementById('prompt'); if (el) el.textContent = s; }
