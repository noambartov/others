// תרגול: ציור התרגיל על החמשה.

function renderStaff(ex) {
  const container = document.getElementById('staffContainer');
  const dispMode = document.getElementById('displayMode').value;

  // במצב מושמע בלבד: כפתור השמעה גדול במקום החמשה
  document.getElementById('bigPlayWrap').style.display = dispMode === 'audio_only' ? 'flex' : 'none';
  // בשמיעה יש כפתור גדול, אז הכפתור הקטן בשורה נחוץ רק בקריאה
  // בסימני מפתח בלבד אין מה להשמיע: זה היה מסגיר אם זה מז׳ור או מינור
  document.getElementById('playAudioBtn').style.display = dispMode === 'audio_only' || ex.keySig ? 'none' : '';
  // בהכתבה כותבים על החמשה גם בשמיעה
  const melodic = ex.type === 'melody';
  // בשירה רואים את הצליל ששרים ממנו
  if (dispMode === 'audio_only' && !melodic && ex.type !== 'sing') {
    container.style.display = 'none';
    return;
  }
  container.style.display = 'block';

  const svg = document.getElementById('staffSvg');
  // כתיבה: החמשה היא גם מקום הכתיבה
  if (ex.write) {
    renderWriteStaff(ex, container, svg);
    return;
  }
  // קדנצות וניתוח הרמוני: חמשה כפולה בארבעה קולות
  if (ex.grand) {
    const w = container.clientWidth < 560 ? 380 : 520;
    // בניתוח הרמוני יש מתחת לחמשה שורה של מספרי האקורדים
    svg.setAttribute('viewBox', `0 0 ${w} ${GRAND.height + (ex.slotOf ? 22 : 0)}`);
    svg.innerHTML = renderGrandStaff(ex, w);
    return;
  }
  
  let svgContent = '';

  const isScaleOrMode = (ex.type === 'scales' || ex.type === 'modes' || melodic || ex.horizontal);
  const sigWidth = melodic ? ex.degKey.accCount * 11 : 0;
  // במסך צר חמשה קצרה לצליל/מרווח/אקורד, כדי שהתווים לא יתכווצו
  const width = melodic ? 130 + sigWidth + ex.degs.length * 50 : ex.degKey ? 300 : ex.keySig || (!isScaleOrMode && container.clientWidth < 560) ? 240 : 520;
  svg.setAttribute('viewBox', `0 0 ${width} 110`);
  const startX = melodic ? 100 + sigWidth : isScaleOrMode ? 85 : ex.degKey ? 200 : (width === 520 ? 260 : 140);
  const spacing = melodic ? 50 : isScaleOrMode ? 48 : 0;

  for (let i = 0; i < 5; i++) {
    let y = 66 - i * 8;
    svgContent += `<line x1="20" y1="${y}" x2="${width - 20}" y2="${y}" class="staff-line" stroke-width="1.2"/>`;
  }
  svgContent += `<line x1="20" y1="34" x2="20" y2="66" class="staff-line strong" stroke-width="1.5"/>`;

  svgContent += T.svg.clef(ex.clef, 35, STAFF);

  const sig = ex.keySig || ex.degKey;
  if (sig) {
    T.keySignatureLines(ex.clef, sig.accType, sig.accCount).forEach((line, i) => {
      svgContent += T.svg.accidental(sig.accType, 70 + i * 11, 66 - line * 4, STAFF.space);
    });
  }

  const layout = isScaleOrMode ? null : T.chordLayout(ex.notes);

  ex.notes.forEach((n, idx) => {
    let y = 66 - n.absLine * 4;
    let baseX = startX + (idx * spacing);
    let noteX = baseX;

    if (layout && layout[idx].shifted) noteX += 10;
    // פרימה: סימן ההיתק של התו הימני בין שני ראשי התווים
    const accBeside = layout && layout[idx].accBeside;
    if (accBeside) noteX += T.svg.accidentalWidth(n.acc, STAFF.space) + 4;

    svgContent += T.svg.ledgerLines(noteX, n.absLine, STAFF, 8);

    // עם סימני מפתח: סימן היתק רק כשהצליל שונה ממה שבמפתח (כולל בקר)
    const shownAcc = ex.keyAcc ? (n.acc === ex.keyAcc[n.nameIndex] ? null : n.acc) : (n.acc !== 0 ? n.acc : null);
    if (shownAcc !== null) {
      let accRightX = accBeside ? noteX - 7 : baseX - 7 - (layout ? layout[idx].accColumn * 11 : 0);
      svgContent += T.svg.accidental(shownAcc, accRightX, y, STAFF.space);
    }

    // הכתבה: צליל שגוי באדום
    svgContent += T.svg.notehead(noteX, y, STAFF.space, melodic && idx === ex.wrongAt ? '#c0392b' : undefined);
  });

  // הכתבה: סימן קטן מתחת לחמשה לכל צליל שעוד לא נכתב
  if (melodic) {
    for (let i = ex.notes.length; i < ex.degs.length; i++) {
      const x = startX + i * spacing;
      svgContent += `<line x1="${x - 7}" y1="96" x2="${x + 7}" y2="96" class="staff-line" stroke-width="1.5"/>`;
    }
  }

  svg.innerHTML = svgContent;
}

window.addEventListener('resize', () => { if (currentExercise) renderStaff(currentExercise); });

function updateFirstNoteButtonUI() {
  const btn = document.getElementById('playFirstNoteBtn');
  if (!currentExercise || currentExercise.type === 'note_id' || currentExercise.type === 'melody' || currentExercise.type === 'sing' || currentExercise.keySig || currentExercise.prog || currentExercise.task || currentExercise.write) {
    btn.style.display = 'none';
    return;
  }
  btn.style.display = 'inline-flex';

  if (currentPlayDirection === 'descending') {
    btn.innerText = 'צליל ראשון (סופרן)';
  } else {
    btn.innerText = 'צליל ראשון (בס)';
  }
}

// ---------- הצצה לתרגיל הקודם ----------
// חלון קטן מעל התרגיל הנוכחי: החמשה (אם הייתה), התשובה והשמעה. התרגיל הנוכחי נשאר כמו שהוא מאחור.
let prevSaved = null;

function updatePrevButton() {
  const btn = document.getElementById('prevBtn');
  if (btn) btn.hidden = !previousExercise;
}

function showPreviousExercise() {
  if (!previousExercise || prevSaved) return;
  const prev = previousExercise;
  const display = document.getElementById('displayMode');
  prevSaved = { ex: currentExercise, display: display.value };
  silenceAll(0.1);
  currentExercise = prev;
  display.value = prev.display;
  // בהכתבה מציגים את המנגינה המלאה
  if (prev.type === 'melody') prev.notes = prev.degs.map(d => degreeNote(prev.tkey, d));
  const staff = document.getElementById('prevStaff');
  const hasStaff = prev.grand || prev.type === 'melody' || prev.display !== 'audio_only';
  staff.hidden = !hasStaff;
  if (hasStaff) {
    renderStaff(prev);
    const main = document.getElementById('staffSvg');
    staff.setAttribute('viewBox', main.getAttribute('viewBox'));
    staff.innerHTML = main.innerHTML;
    staff.style.height = prev.grand ? '190px' : '';
    // מאחורי החלון נשאר התרגיל הנוכחי
    display.value = prevSaved.display;
    if (prevSaved.ex) renderStaff(prevSaved.ex);
    display.value = prev.display;
  }
  const a = answerContent();
  const box = document.getElementById('prevAnswer');
  if (a.html) box.innerHTML = a.html; else box.textContent = a.text;
  document.getElementById('prevDialog').hidden = false;
}

function closePreviousExercise() {
  if (!prevSaved) return;
  silenceAll(0.1);
  document.getElementById('prevDialog').hidden = true;
  currentExercise = prevSaved.ex;
  document.getElementById('displayMode').value = prevSaved.display;
  prevSaved = null;
  if (currentExercise) { renderStaff(currentExercise); updateFirstNoteButtonUI(); }
}

document.addEventListener('keydown', e => { if (e.key === 'Escape' && prevSaved) closePreviousExercise(); });
