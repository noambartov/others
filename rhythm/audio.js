// תרגול קצב: השמעה: מטרונום, צלילי הקצב, ספירה וטמפו.

// ===== שמע =====
let audioCtx = null, audioStale = false, master = null;
let scheduled = [];
let timers = [];

function setPlaybackSession() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
}
function getAudioContext() {
  if (audioCtx && (audioStale || audioCtx.state === 'closed')) {
    const old = audioCtx;
    audioCtx = null; master = null;
    try { old.close(); } catch (e) {}
  }
  audioStale = false;
  if (!audioCtx) {
    setPlaybackSession();
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    master = audioCtx.createGain();
    master.gain.value = 0.9;
    master.connect(audioCtx.destination);
    // באייפון הקשר נפתח רק כשמשמיעים בו משהו בתוך לחיצה
    try {
      const src = audioCtx.createBufferSource();
      src.buffer = audioCtx.createBuffer(1, 1, 22050);
      src.connect(audioCtx.destination);
      src.start(0);
    } catch (e) {}
  }
  if (audioCtx.state !== 'running') {
    const p = audioCtx.resume();
    if (p && p.catch) p.catch(() => {});
  }
  return audioCtx;
}
setPlaybackSession();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopAll(); if (audioCtx) audioStale = true; }
  else setPlaybackSession();
});
window.addEventListener('pagehide', () => { stopAll(); if (audioCtx) audioStale = true; });

function stopAll() {
  scheduled.forEach(n => { try { n.stop(); } catch (e) {} });
  scheduled = [];
  timers.forEach(clearTimeout);
  timers = [];
  if (tapRun) tapRun = null;
}

function env(ctx, t, peak, attack, hold, release) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  if (hold > 0) g.gain.setValueAtTime(peak, t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  g.connect(master);
  return g;
}

// מקל מטרונום: צליל קצר, הפעמה הראשונה בתיבה גבוהה יותר
function click(t, kind, vol = 1) {
  const ctx = audioCtx;
  const freq = kind === 'accent' ? 1760 : kind === 'sub' ? 1180 : 1320;
  const peak = (kind === 'sub' ? 0.12 : kind === 'accent' ? 0.42 : 0.3) * vol;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.value = freq;
  o.connect(env(ctx, t, peak, 0.002, 0, 0.045));
  o.start(t); o.stop(t + 0.06);
  scheduled.push(o);
}

// צליל הקצב: מוחזק לאורך כל המשך, כדי שישמעו את ההבדל בין חצי לרבע והפסקה
function tone(t, dur, vol = 1, pitch = 1) {
  // צליל רך: סינוס על סול 4 עם שלוש הרמוניות חלשות, מוחזק לאורך המשך (נבחר מהדוגמאות, 12)
  const ctx = audioCtx;
  const len = Math.max(0.06, dur * 0.88 - 0.02);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.35 * vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.22 * vol, t + Math.min(0.15, len));
  g.gain.setValueAtTime(0.22 * vol, t + len);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.06);
  g.connect(master);
  [[392, 1], [784, 0.18], [1176, 0.07], [1568, 0.03]].forEach(([f, a]) => {
    const o = ctx.createOscillator();
    o.type = 'sine'; o.frequency.value = f * pitch;
    const og = ctx.createGain(); og.gain.value = a;
    o.connect(og); og.connect(g);
    o.start(t); o.stop(t + len + 0.08);
    scheduled.push(o);
  });
}

function tapSound(t) {
  const ctx = audioCtx;
  const o = ctx.createOscillator();
  o.type = 'triangle'; o.frequency.value = 880;
  o.connect(env(ctx, t, 0.25, 0.002, 0, 0.05));
  o.start(t); o.stop(t + 0.07);
}

// פעמות המטרונום מ-t0, לאורך bars תיבות. במשקל מורכב, או כשמבקשים חלוקה, גם צליל חלש בין הפעמות
// במשקל אי-זוגי (5/8, 7/8) הפעמות לא שוות, ותמיד נשמעות גם השמיניות
function metronome(ex, t0, bars, vol, tempo = curTempo(), subdivide = false) {
  const m = R.METERS[ex.meter];
  const bt = R.beatTimes(ex.meter, tempo);
  const bar = R.barSeconds(ex, tempo);
  for (let b = 0; b < bars; b++) {
    bt.forEach((off, i) => {
      const t = t0 + b * bar + off;
      const len = m.groups[i] * 60 / tempo / m.beatTicks;
      click(t, i === 0 ? 'accent' : 'beat', vol);
      if (m.groups[i] === 18) { click(t + len / 3, 'sub', vol); click(t + len * 2 / 3, 'sub', vol); }
      else if (subdivide || m.odd) click(t + len / 2, 'sub', vol * (subdivide ? 1.6 : 1));
    });
  }
}

// השמעת תרגיל: תיבת ספירה ואז הקצב. מחזיר את זמן ההתחלה של הקצב
function playExercise(ex, { countIn = true, metro = state.metro, onEnd, tempo = curTempo(), subdivide = false } = {}) {
  stopAll();
  const ctx = getAudioContext();
  const t0 = ctx.currentTime + 0.12;
  const bar = R.barSeconds(ex, tempo);
  const start = countIn ? t0 + bar : t0;
  if (countIn) metronome(ex, t0, 1, 1, tempo, subdivide);
  if (metro) metronome(ex, start, ex.bars.length, subdivide ? 0.7 : 0.45, tempo, subdivide);
  R.timeline(ex, tempo).forEach(n => { if (!n.rest) tone(start + n.start, n.dur); });
  const end = start + bar * ex.bars.length;
  if (countIn) countDisplay(ex, t0, tempo);
  if (onEnd) timers.push(setTimeout(onEnd, (end - ctx.currentTime) * 1000));
  return start;
}

// ספירה על המסך בזמן תיבת הספירה
function countDisplay(ex, t0, tempo = curTempo(), bars = 1) {
  const el = document.getElementById('count');
  if (!el) return;
  const one = R.beatTimes(ex.meter, tempo);
  const barLen = R.barSeconds(ex, tempo);
  const nb = one.length;
  const bt = [];
  for (let b = 0; b < bars; b++) one.forEach(t => bt.push(t + b * barLen));
  bt.push(bars * barLen);
  bt.forEach((t, i) => {
    const ms = (t0 + t - audioCtx.currentTime) * 1000;
    timers.push(setTimeout(() => {
      el.textContent = i < bt.length - 1 ? String(i % nb + 1) : '';
      el.classList.toggle('muted', false);
    }, Math.max(0, ms)));
  });
}

// הטמפו בפועל: מה שנבחר, אבל לא מהר יותר ממה שאפשר לבצע בתרגיל הזה (R.maxTempo)
function curTempo() { return Math.min(state.tempo, (cur && cur.maxTempo) || Infinity); }
function tempoText() {
  const t = curTempo();
  return t < state.tempo ? `${t} לדקה (הואט לתרגיל הזה)` : `${t} לדקה`;
}
function updateLevelLine() { const el = document.getElementById('tempoNow'); if (el) el.textContent = tempoText(); }

const SLOW = 0.75;          // רמז "לאט יותר": שלושה רבעים מהמהירות
const NEXT_DELAY = 1500;    // אחרי תשובה נכונה, כמו בתרגול השמיעה
