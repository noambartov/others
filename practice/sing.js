// תרגול: שירה עם המיקרופון. שומעים צליל ושרים אותו, או שרים מרווח מעליו או מתחתיו.
// הגובה נמדד בדפדפן (sing-core.js), בלי לשלוח קול לשום מקום. כל אוקטבה נחשבת, כך שכל קול יכול לשיר.
// עובד טוב לקול אחד בחדר שקט. בכיתה רועשת או כשכמה שרים יחד הזיהוי לא אמין, ואומרים את זה בעדינות.

const SING_INTERVALS_EASY = ['M2', 'm3', 'M3', 'P4', 'P5', 'P8'];
const SING_STAGES = [null,
  { kind: 'note' },
  { kind: 'interval', ids: SING_INTERVALS_EASY, dirs: ['up'] },
  { kind: 'interval', ids: ['m2', 'M2', 'm3', 'M3', 'P4', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'], dirs: ['up', 'down'] }
];
const PC_NAMES = ['דו', 'דו♯', 'רה', 'מי♭', 'מי', 'פה', 'פה♯', 'סול', 'סול♯', 'לה', 'סי♭', 'סי'];
const SEMI_INTERVALS = { 1: 'm2', 2: 'M2', 3: 'm3', 4: 'M3', 5: 'P4', 6: 'A4', 7: 'P5', 8: 'm6', 9: 'M6', 10: 'm7', 11: 'M7', 12: 'P8' };

// צליל במפתח סול, בין דו האמצעי לרה שמעליו, בלי צלילים כמו מי דיאז
function singNote(lo, hi) {
  for (let i = 0; i < 50; i++) {
    const line = lo + Math.floor(Math.random() * (hi - lo + 1));
    const acc = Math.random() < 0.2 ? (Math.random() < 0.5 ? -1 : 1) : 0;
    const n = T.note(line, acc, 'sol');
    const letter = T.LETTERS[n.nameIndex].en;
    if ((acc === 1 && 'EB'.includes(letter)) || (acc === -1 && 'CF'.includes(letter))) continue;
    return n;
  }
  return T.note(lo, 0, 'sol');
}

function singExercise(cfg) {
  const stage = (cfg && cfg.stage) || Number(document.getElementById('singStageSelect').value);
  const st = SING_STAGES[stage] || SING_STAGES[1];
  const ex = { type: 'sing', clef: 'sol', inversion: 0, optionsPool: [], inversionsPool: [], category: cfg ? cfg.label : null };
  if (st.kind === 'note') {
    const n = singNote(-2, 5);
    Object.assign(ex, { given: n, target: n, notes: [n], question: 'שרים את הצליל',
      itemLabel: noteLabel(n), answerText: noteLabel(n), uid: 'sing:' + n.midiNum });
    ex.hints = [{ key: 'oct', text: 'אפשר לשיר בכל אוקטבה שנוחה לקול' }];
  } else {
    const structs = earStructures('intervals');
    for (let i = 0; i < 100; i++) {
      const id = pickFrom(st.ids);
      const struct = structs.find(s => s.id === id);
      const dir = pickFrom(st.dirs);
      const base = singNote(dir === 'up' ? -3 : -4, dir === 'up' ? 2 : 1);
      const notes = buildNotes(base.absLine, base.acc, struct, 'sol');
      if (notes.some(n => Math.abs(n.acc) > 1)) continue;
      const [low, high] = notes;
      const given = dir === 'up' ? low : high, target = dir === 'up' ? high : low;
      const name = getStructureLabel(struct, 'intervals');
      Object.assign(ex, { given, target, struct, dir, notes: [given],
        question: `שרים ${struct.name} ${dir === 'up' ? 'מעל הצליל' : 'מתחת לצליל'}`,
        itemLabel: struct.name + (dir === 'up' ? ' עולה' : ' יורדת'),
        answerText: `${noteLabel(target)} (${name} ${dir === 'up' ? 'מעל ' : 'מתחת ל'}${noteLabel(given)})`,
        uid: 'sing:' + given.midiNum + ':' + struct.id + ':' + dir });
      break;
    }
    ex.hints = [{ key: 'both', text: 'מעכשיו: הצליל, ואחריו הצליל שצריך לשיר', play: () => singPlay(ex, [ex.given, ex.target]) }];
  }
  ex.playFn = () => singPlay(ex, [ex.given]);
  return ex;
}

// השמעה. בזמן ההשמעה ורגע אחריה המיקרופון לא נמדד, כדי שלא ישמע את הרמקול
function singPlay(ex, notes) {
  const ctx = getAudioContext();
  newPlayBus(ctx);
  const now = ctx.currentTime + 0.05;
  const step = 0.9;
  notes.forEach((n, i) => playInstrumentNote(midiToFreq(n.midiNum), now + i * step, now + i * step + 0.8, 0.15));
  sing.muteUntil = performance.now() + 1000 * (notes.length * step + 1.5);
}

// ---------- המיקרופון ----------
const sing = { stream: null, ctx: null, analyser: null, buf: null, timer: null, ex: null, tracker: null,
  muteUntil: 0, lastVoice: 0, noisySince: null, starting: false };

function singActive() { return !!sing.timer || sing.starting; }

async function toggleSinging() {
  if (singActive()) { stopSinging(); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    singStatus('בדפדפן הזה אין גישה למיקרופון');
    return;
  }
  sing.starting = true;
  singRender();
  // הקשר השמע נפתח בתוך הלחיצה (באייפון אחרי המתנה הוא נשאר מושהה)
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume().catch(() => {});
  try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch (e) {}
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
  } catch (e) {
    sing.starting = false;
    ctx.close().catch(() => {});
    setPlaybackSession();
    singRender();
    singStatus(e && e.name === 'NotFoundError' ? 'לא נמצא מיקרופון' : 'אין גישה למיקרופון. אפשר לאשר אותו בהגדרות הדפדפן');
    return;
  }
  if (!sing.starting) { stream.getTracks().forEach(t => t.stop()); ctx.close().catch(() => {}); return; }
  sing.starting = false;
  sing.stream = stream;
  sing.ctx = ctx;
  sing.analyser = ctx.createAnalyser();
  sing.analyser.fftSize = 2048;
  ctx.createMediaStreamSource(stream).connect(sing.analyser);
  sing.buf = new Float32Array(sing.analyser.fftSize);
  sing.ex = null;
  sing.lastVoice = performance.now();
  sing.noisySince = null;
  sing.timer = setInterval(singTick, 50);
  singRender();
}

function stopSinging(message) {
  sing.starting = false;
  clearInterval(sing.timer);
  sing.timer = null;
  if (sing.stream) sing.stream.getTracks().forEach(t => t.stop());
  if (sing.ctx) sing.ctx.close().catch(() => {});
  sing.stream = sing.ctx = sing.analyser = null;
  setPlaybackSession();
  singRender();
  if (message) singStatus(message);
}

document.addEventListener('visibilitychange', () => { if (document.hidden && singActive()) stopSinging(); });

function singTick() {
  const ex = currentExercise;
  // יצאו מהתרגול (סוג אחר, רשימת השלבים, הדוח): המיקרופון נסגר
  if (!ex || ex.type !== 'sing' || document.getElementById('practiceArea').style.display === 'none') { stopSinging(); return; }
  if (sing.ex !== ex) {
    sing.ex = ex;
    sing.tracker = SingCore.tracker(ex.target.midiNum);
    singRender();
  }
  if (exerciseSolved) return;
  const now = performance.now();
  if (now < sing.muteUntil) { sing.lastVoice = Math.max(sing.lastVoice, now); return; }
  sing.analyser.getFloatTimeDomainData(sing.buf);
  const p = SingCore.detectPitch(sing.buf, sing.ctx.sampleRate);
  if (p) { sing.lastVoice = now; sing.noisySince = null; }
  else if (SingCore.rms(sing.buf) >= SingCore.MIN_RMS) sing.noisySince = sing.noisySince || now;
  else sing.noisySince = null;
  // הרבה זמן בלי שירה: סוגרים את המיקרופון
  if (now - sing.lastVoice > 20000) { stopSinging('המיקרופון נסגר. לוחצים שוב כדי לשיר'); return; }
  const r = sing.tracker.feed(now, p && p.freq);
  singMeter(r);
  if (r.state === 'right') singRight();
  else if (r.state === 'wrong') singWrong(r.semis, p.freq);
  else if (r.state === 'singing') singStatus(singHint(r.cents, p.freq));
  else if (sing.noisySince && now - sing.noisySince > 4000) singStatus('יש הרבה רעש מסביב. הכי טוב בשקט, קול אחד');
  else singStatus('מקשיבים…');
}

function singHint(cents, freq) {
  if (Math.abs(cents) <= 45) return 'בדיוק. ממשיכים להחזיק';
  if (Math.abs(cents) <= 150) return cents < 0 ? 'קצת נמוך' : 'קצת גבוה';
  return 'שומעים ' + PC_NAMES[((Math.round(SingCore.freqToMidi(freq)) % 12) + 12) % 12];
}

function singRight() {
  const ex = currentExercise;
  ex.notes = ex.given === ex.target ? [ex.target] : [ex.given, ex.target];
  renderStaff(ex);
  currentScore += 1;
  updateTopbarProgress();
  const fb = document.getElementById('feedback');
  fb.textContent = 'נכון';
  fb.className = 'feedback success';
  singStatus('');
  triggerSuccessAndNext();
}

// צליל יציב אחר: אומרים מה יצא, וממשיכים לנסות
function singWrong(semis, freq) {
  const ex = currentExercise;
  let text;
  if (ex.struct) {
    const sign = ex.dir === 'up' ? 1 : -1;
    const sung = ((ex.struct.semitones[1] + sign * semis) % 12 + 12) % 12 || 12;
    // אוקטבה ופרימה נשמעות כאן אותו דבר: זה הצליל ששמעו
    const st = sung === 12 ? null : earStructures('intervals').find(s => s.id === SEMI_INTERVALS[sung]);
    text = st ? `${st.id === 'A4' ? 'יצא' : 'יצאה'} ${st.name}. נסו שוב` : 'יצא הצליל ששמעתם. נסו שוב';
    noteWrong(st ? st.name : 'הצליל ששמעו', 'task');
  } else {
    const name = PC_NAMES[((Math.round(SingCore.freqToMidi(freq)) % 12) + 12) % 12];
    text = `יצא ${name}. נסו שוב`;
    noteWrong(name, 'task');
  }
  const fb = document.getElementById('feedback');
  fb.className = 'feedback error';
  fb.textContent = text;
}

// מחוג קטן: למעלה כשגבוה, למטה כשנמוך, באמצע כשמדויק
function singMeter(r) {
  const meter = document.getElementById('singMeter');
  const needle = document.getElementById('singNeedle');
  if (!meter) return;
  const on = r.state !== 'silent';
  meter.classList.toggle('on', on);
  if (!on) return;
  const c = Math.max(-150, Math.min(150, r.cents));
  needle.style.bottom = (50 + c / 3) + '%';
  meter.classList.toggle('in-tune', Math.abs(r.cents) <= 45);
}

function singStatus(text) {
  const el = document.getElementById('singStatus');
  if (el && el.textContent !== text) el.textContent = text;
}

function singRender() {
  const btn = document.getElementById('singMicBtn');
  if (!btn) return;
  const on = singActive();
  btn.classList.toggle('listening', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  document.getElementById('singLabel').textContent = on ? 'עצירה' : 'לשיר';
  document.getElementById('singTip').hidden = on;
  const meter = document.getElementById('singMeter');
  meter.hidden = !on;
  meter.classList.remove('on', 'in-tune');
  if (!on) singStatus('');
}

function setupSingUI() {
  const ex = currentExercise;
  document.getElementById('singQuestion').textContent = ex.question;
  if (sing.ex !== ex) singStatus(singActive() ? 'מקשיבים…' : '');
  singRender();
}
