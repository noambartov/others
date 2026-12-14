// תרגול קצב: הכתבה רתמית: בחירה מארבע, וכתיבה לפי פעמות.

// --- הכתבה ---
function newDictation(autoplay) {
  if (state.answer === 'write') { newWriteDictation(autoplay); return; }
  const d = R.dictation(state.level, null, state.parts, stepMeter());
  cur = { kind: 'dictation', d, maxTempo: Math.min(...d.options.map(o => R.maxTempo(o, 'listen'))), answered: false, counted: false, hint: 0, helped: false, slow: false };
  const stage = document.getElementById('stage');
  stage.innerHTML = `
    <div class="big-play-wrap"><button class="big-play" id="bigPlay" aria-label="השמע">${PLAY_ICON}</button><div class="count muted" id="count"></div></div>
    <div class="prompt" id="prompt">מה שמעתם? אחרי תיבת ספירה אחת מתחיל הקצב</div>
    <div class="tiles" id="tiles">${sameScale(d.options, { counts: state.syllables }).map((svg, i) => `<button class="tile" data-i="${i}">${svg}</button>`).join('')}</div>`;
  document.getElementById('bigPlay').onclick = playDictation;
  stage.querySelectorAll('.tile').forEach(t => t.onclick = () => pickDictation(+t.dataset.i, t));
  dictationActions();
  if (autoplay) playDictation();
}

function playDictation() {
  const d = cur.d;
  if (cur.slow) playExercise(d.answer, { tempo: Math.round(curTempo() * SLOW), metro: true, subdivide: true });
  else playExercise(d.answer);
}

function dictationActions() {
  // ההשמעה בכפתור הגדול שמעל התשובות, בלי כפתור כפול כאן
  actions([helpAction(3), ['לתרגיל הבא', goNext, 'primary']]);
}

function dictationHint() {
  const d = cur.d;
  const tiles = [...document.querySelectorAll('#tiles .tile')];
  if (cur.hint === 1) {
    cur.slow = true;
    setPrompt('לאט יותר, והמטרונום מכה גם את החלוקה');
    playDictation();
  } else if (cur.hint === 2) {
    // נשארות שתי אפשרויות: הנכונה ועוד אחת
    const wrong = tiles.filter((t, i) => i !== d.correct && !t.classList.contains('wrong'));
    const keep = wrong[Math.floor(Math.random() * wrong.length)];
    tiles.forEach((t, i) => { if (i !== d.correct && t !== keep) t.classList.add('hint-out'); });
    setPrompt('נשארו שתי אפשרויות');
  } else {
    revealDictation();
  }
  dictationActions();
}

function revealDictation() {
  const d = cur.d;
  count(false);
  cur.answered = true;
  const tiles = [...document.querySelectorAll('#tiles .tile')];
  tiles.forEach(t => { t.classList.remove('hint-out'); t.classList.add('done', 'playable'); });
  tiles[d.correct].classList.add('correct');
  setPrompt('זו התשובה. אפשר ללחוץ על כל תיבה כדי לשמוע אותה');
  dictationActions();
  playDictation();
}

function pickDictation(i, el) {
  const d = cur.d;
  if (cur.answered) { playExercise(d.options[i], { countIn: false }); return; }
  if (el.classList.contains('wrong') || el.classList.contains('hint-out')) return;
  if (i === d.correct) {
    count(!cur.helped);
    cur.answered = true;
    el.classList.add('correct');
    document.querySelectorAll('#tiles .tile').forEach(t => { t.classList.remove('hint-out'); t.classList.add('done', 'playable'); });
    setPrompt('נכון');
    dictationActions();
    scheduleNext();
  } else {
    count(false);
    el.classList.add('wrong');
    setPrompt('לא זה. אפשר להשמיע שוב');
  }
}

// --- הכתבה בכתיבה: לכל פעמה בוחרים את הדמות שנשמעה בה ---
function newWriteDictation(autoplay) {
  const ex = R.generate(state.level, 'dictation', null, stepMeter(), state.parts);
  const cells = R.writeCells(ex.meter, state.level, state.parts);
  const hasTies = R.flatten(ex).some(e => e.tie);
  cur = { kind: 'dictation', mode: 'write', d: { answer: ex }, maxTempo: R.maxTempo(ex, 'listen'), cells, entries: [], tieOn: false, tieBtn: state.parts.includes('tie') || hasTies,
    wrong: null, answered: false, counted: false, hint: 0, helped: false, slow: false };
  const stage = document.getElementById('stage');
  stage.innerHTML = `
    <div class="big-play-wrap"><button class="big-play" id="bigPlay" aria-label="השמע">${PLAY_ICON}</button><div class="count muted" id="count"></div></div>
    <div class="prompt" id="prompt">מה שמעתם? בחרו מה נשמע בכל פעמה. אחרי תיבת ספירה אחת מתחיל הקצב</div>
    <div class="score-view" id="writeScore"></div>
    <div class="cell-pad" id="cellPad">${cells.map((c, i) => `<button class="cell-btn" data-i="${i}" aria-label="${c.str}">${R.cellSvg(c, { height: 50 })}${c.beats > 1 ? `<span>${c.beats} פעמות</span>` : ''}</button>`).join('')}</div>
    ${cur.tieBtn ? '<div class="tie-row"><button id="tieBtn" aria-pressed="false">קשת מהפעמה הקודמת</button></div>' : ''}`;
  document.getElementById('bigPlay').onclick = playDictation;
  stage.querySelectorAll('.cell-btn').forEach(b => b.onclick = () => writeCell(+b.dataset.i));
  if (cur.tieBtn) document.getElementById('tieBtn').onclick = () => { cur.tieOn = !cur.tieOn; drawWrite(); };
  drawWrite();
  if (autoplay) playDictation();
}

function writtenNow(slots) { return R.writtenExercise(cur.d.answer.meter, cur.d.answer.bars.length, cur.entries, slots); }

function drawWrite() {
  const w = writtenNow();
  const m = R.METERS[cur.d.answer.meter];
  const shade = cur.wrong ? cur.wrong : undefined;
  const score = document.getElementById('writeScore');
  if (cur.answered) {
    const mine = cur.entries.length ? `<div class="cmp-label">מה שכתבתם</div>${bigScore(w.ex, { shade, counts: false })}` : '';
    score.innerHTML = cur.right ? bigScore(w.ex, { counts: state.syllables })
      : `${mine}<div class="cmp-label">מה שהושמע</div>${bigScore(cur.d.answer)}`;
  } else {
    score.innerHTML = bigScore(w.ex, { shade, counts: false });
  }
  const lastCell = cur.entries.length ? cur.entries[cur.entries.length - 1].cell : null;
  const tieable = !!lastCell && R.canTieFrom(lastCell) && !w.done;
  if (!tieable) cur.tieOn = false;
  const tb = document.getElementById('tieBtn');
  if (tb) { tb.disabled = !tieable || cur.answered; tb.classList.toggle('on', cur.tieOn); tb.setAttribute('aria-pressed', String(cur.tieOn)); }
  document.querySelectorAll('#cellPad .cell-btn').forEach(b => {
    const c = cur.cells[+b.dataset.i];
    const ok = !cur.answered && !w.done && R.allowedStartFor(cur.d.answer.meter, c, w.at.beat) && (!cur.tieOn || R.canTieTo(c));
    b.classList.toggle('off', !ok);
    // במשקל אי-זוגי הפעמות לא שוות: מסתירים תאים באורך של הפעמה האחרת
    b.classList.toggle('away', !!m.odd && !w.done && c.ticks !== m.groups[w.at.beat]);
  });
  const padOff = cur.answered || w.done;
  document.getElementById('cellPad').style.display = padOff ? 'none' : '';
  const tr = document.querySelector('.tie-row');
  if (tr) tr.style.display = padOff ? 'none' : '';
  writeActions();
}

function writeActions() {
  const w = writtenNow();
  if (cur.answered) {
    actions([cur.entries.length && w.done && !cur.right ? ['השמע את שלי', () => playExercise(writtenNow(false).ex)] : [null],
      ['לתרגיל הבא', goNext, 'primary']]);
    return;
  }
  actions([
    cur.wrong ? ['תיקון', fixWrite] : cur.entries.length ? ['מחיקה', () => { cur.entries.pop(); cur.tieOn = false; cur.wrong = null; drawWrite(); }] : [null],
    helpAction(3),
    w.done && !cur.wrong ? ['בדיקה', checkWrite, 'primary'] : ['לתרגיל הבא', goNext]]);
}

function writeCell(i) {
  if (cur.answered) return;
  cur.entries.push({ cell: cur.cells[i], tie: cur.tieOn });
  cur.tieOn = false;
  cur.wrong = null;
  drawWrite();
}

function beatName(wb) {
  return `פעמה ${wb.beat + 1}` + (cur.d.answer.bars.length > 1 ? ` בתיבה ${wb.bar + 1}` : '');
}

function checkWrite() {
  const wrong = R.wrongBeats(cur.d.answer, writtenNow().ex);
  if (!wrong.length) {
    count(!cur.helped);
    cur.answered = true;
    cur.right = true;
    cur.wrong = null;
    setPrompt('נכון');
    drawWrite();
    scheduleNext();
    return;
  }
  count(false);
  cur.wrong = wrong;
  setPrompt(wrong.length === 1 ? `${beatName(wrong[0])} לא נכונה. אפשר להשמיע שוב ולתקן` : `${wrong.length} פעמות לא נכונות, מסומנות באפור. אפשר להשמיע שוב ולתקן`);
  drawWrite();
}

// תיקון: מוחקים מהפעמה השגויה הראשונה והלאה
function fixWrite() {
  const m = R.METERS[cur.d.answer.meter];
  const first = cur.wrong[0];
  const firstAbs = first.bar * m.beats + first.beat;
  let abs = 0, keep = 0;
  for (const en of cur.entries) {
    if (abs + en.cell.beats > firstAbs) break;
    abs += en.cell.beats;
    keep++;
  }
  cur.entries = cur.entries.slice(0, keep);
  cur.wrong = null;
  cur.tieOn = false;
  setPrompt('כתבו שוב מהפעמה המסומנת');
  drawWrite();
}

function writeHint() {
  if (cur.hint === 1) {
    cur.slow = true;
    setPrompt('לאט יותר, והמטרונום מכה גם את החלוקה');
    playDictation();
    writeActions();
  } else if (cur.hint === 2) {
    // רמז שני: אם יש טעות עד כאן, מסמנים אותה. אחרת כותבים את הפעמה הבאה
    const w = writtenNow();
    const wrong = R.wrongBeats(cur.d.answer, w.ex);
    if (wrong.length) {
      cur.wrong = wrong;
      setPrompt(`עד כאן יש טעות: ${beatName(wrong[0])}`);
    } else {
      const next = !w.done && R.answerCellAt(cur.d.answer, w.at.bar, w.at.beat);
      if (next) {
        cur.entries.push({ cell: next.cell, tie: next.tie });
        setPrompt(`עד כאן נכון. כתבנו לכם את ${beatName(w.at)}`);
      } else setPrompt('עד כאן נכון');
    }
    drawWrite();
  } else {
    count(false);
    cur.answered = true;
    setPrompt('זו התשובה');
    drawWrite();
    playDictation();
  }
}
