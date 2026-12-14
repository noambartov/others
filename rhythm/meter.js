// תרגול קצב: זיהוי משקל בשמיעה.

// --- זיהוי משקל ---
// ארבע תיבות בלי מטרונום ובלי ספירה. הפעמה הראשונה בכל תיבה חזקה ונמוכה, וממנה שומעים את המשקל
function newMeter() {
  const q = R.meterQuiz(state.level, state.parts);
  cur = { kind: 'meter', q, maxTempo: R.maxTempo(q.ex, 'listen'), answered: false, counted: false, hint: 0, helped: false };
  const stage = document.getElementById('stage');
  stage.innerHTML = `
    <div class="big-play-wrap"><button class="big-play" id="bigPlay" aria-label="השמע">${PLAY_ICON}</button><div class="count muted" id="count"></div></div>
    <div class="prompt" id="prompt">באיזה משקל? הקשיבו איפה חוזרת ההדגשה החזקה</div>
    <div class="tiles meters" id="tiles">${q.options.map(m => `<button class="tile meter-tile" data-m="${m}" dir="ltr">${m}</button>`).join('')}</div>`;
  document.getElementById('bigPlay').onclick = () => playMeter();
  stage.querySelectorAll('.tile').forEach(t => t.onclick = () => pickMeter(t.dataset.m, t));
  meterActions();
}

function playMeter(withBeats = false) {
  const ex = cur.q.ex;
  stopAll();
  const ctx = getAudioContext();
  const tempo = curTempo();
  const start = ctx.currentTime + 0.12;
  const sec = 60 / tempo / R.METERS[ex.meter].beatTicks;
  const acc = new Map(R.meterAccents(ex).map(a => [a.at, a]));
  R.timeline(ex, tempo).forEach(n => {
    if (n.rest) return;
    const a = acc.get(Math.round(n.start / sec)) || { vol: 0.6, low: false };
    tone(start + n.start, n.dur, a.vol, a.low ? 0.5 : 1);
  });
  // רמז: מטרונום חלש עם הפעמה הראשונה מודגשת
  if (withBeats) metronome(ex, start, ex.bars.length, 0.5, tempo);
  if (withBeats) countDisplay(ex, start, tempo, ex.bars.length);
}

function meterActions() {
  actions([cur.answered ? ['השמע עם פעמות', () => playMeter(true)] : [null], helpAction(3), ['לתרגיל הבא', goNext, 'primary']]);
}

function meterHint() {
  if (cur.hint === 1) setPrompt('ספרו את הפעמות מהדגשה חזקה אחת עד הבאה: 2, 3 או 4?');
  else if (cur.hint === 2) { setPrompt('עכשיו עם מטרונום וספירה על המסך'); playMeter(true); }
  else { count(false); showMeterAnswer(false); return; }
  meterActions();
}

function showMeterAnswer(right) {
  cur.answered = true;
  document.querySelectorAll('#tiles .tile').forEach(t => {
    t.classList.add('done');
    if (t.dataset.m === cur.q.answer) t.classList.add('correct');
  });
  setPrompt(`${right ? 'נכון: ' : 'התשובה: '}${cur.q.answer}. שומעים שוב, עם הפעמות`);
  meterActions();
  if (right) cur.nextOnResume = goNext;
  playMeter(true);
  if (right) timers.push(setTimeout(() => scheduleNext(600), R.barSeconds(cur.q.ex, curTempo()) * cur.q.ex.bars.length * 1000 + 300));
}

function pickMeter(m, el) {
  if (cur.answered || el.classList.contains('wrong')) return;
  if (m === cur.q.answer) {
    count(!cur.helped);
    showMeterAnswer(true);
  } else {
    count(false);
    el.classList.add('wrong');
    setPrompt(m === '2/4' || m === '4/4' ? 'לא זה. ספרו שוב בין שתי הדגשות חזקות' : 'לא זה. האם ההדגשה חוזרת כל שתיים, שלוש או ארבע פעמות?');
  }
}
