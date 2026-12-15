// תרגול קריאה: כל סוג תרגיל, מפתח אלט, כתיבה על החמשה, ניתוח הרמוני, אימון לפי שלבים, סימני היתק
// הרצה: node --test tests/ui/reading.test.js
const h = require('./helpers');
const { test, describe, assert, path, PARALLEL, VIEWPORTS, openPage, noErrors, answerCorrectly, staffPoint, tapStaff, ACC_BTN, waitForNextExercise, skipToReport, audioWorks, READ_TYPES } = h;

for (const vp of Object.keys(VIEWPORTS)) {
  describe(`practice reading (${vp})`, PARALLEL, () => {
    for (const type of READ_TYPES) {
      test(`reading: ${type}`, async () => {
        const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'read' });
        await page.locator(`#exTypeRow button[data-type="${type}"]`).click();
        assert.strictEqual(await page.evaluate(() => currentExercise.type), type);
        assert.ok(await page.locator('#staffSvg').isVisible(), 'staff is visible');
        assert.ok(await page.locator('#staffSvg *').count() > 5, 'staff has notes drawn');
        if (type !== 'note_id' && await page.locator('#playAudioBtn').isVisible()) {
          await page.locator('#playAudioBtn').click();
          assert.strictEqual(await audioWorks(page), 'running');
        }
        for (let i = 0; i < 3; i++) {
          await answerCorrectly(page);
          await waitForNextExercise(page);
        }
        noErrors(errors);
        await close();
      });
    }

    test('alto clef in reading: notes, intervals and the C clef glyph', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'read' });
      for (const type of ['note_id', 'intervals']) {
        await page.locator(`#exTypeRow button[data-type="${type}"]`).click();
        await page.locator('#settingsCollapse summary').click();
        await page.locator('#clefSelect + .seg button[data-value="alto"]').click();
        await page.locator('#settingsCollapse summary').click();
        await page.waitForFunction(() => currentExercise && currentExercise.clef === 'alto');
        const usesCClef = await page.evaluate(() => document.getElementById('staffSvg').innerHTML.includes(TheoryCore.svg.GLYPHS.cClef.d.slice(0, 40)));
        assert.ok(usesCClef, 'C clef drawn');
        await answerCorrectly(page);
        await waitForNextExercise(page);
        assert.strictEqual(await page.evaluate(() => currentExercise.clef), 'alto');
      }
      noErrors(errors);
      await close();
    });

    test('reading scales: accidental limit setting keeps scales and key signatures within it', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'read' });
      await page.locator('#exTypeRow button[data-type="scales"]').click();
      await page.locator('#settingsCollapse summary').click();
      await page.locator('#scaleAccGroup .seg button[data-value="2"]').click();
      for (let i = 0; i < 25; i++) {
        const n = await page.evaluate(() => { return new Set(generateExercise().notes.filter(x => x.acc).map(x => x.nameIndex)).size; });
        assert.ok(n <= 2, 'scale has at most 2 accidentals');
      }
      await page.locator('#scaleShowGroup .seg button[data-value="keysig"]').click();
      for (let i = 0; i < 25; i++) assert.ok(await page.evaluate(() => generateExercise().keySig.accCount) <= 2);
      noErrors(errors);
      await close();
    });

    test('reading scales by key signature only: major or relative minor both count', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'read' });
      await page.locator('#exTypeRow button[data-type="scales"]').click();
      await page.locator('#settingsCollapse summary').click();
      await page.locator('#scaleShowGroup .seg button[data-value="keysig"]').click();
      assert.ok(!(await page.locator('#optionsGroup').isVisible()), 'scale list hidden');
      await page.locator('#settingsCollapse summary').click();
      await page.waitForFunction(() => currentExercise && currentExercise.keySig);
      assert.ok(!(await page.locator('#playAudioBtn').isVisible()), 'no play button');
      for (const pick of [0, 1, 1, 0]) {
        const a = await page.evaluate(i => {
          const x = currentExercise.answers[i];
          return { nameIndex: x.nameIndex, acc: x.acc, name: x.struct.name, count: currentExercise.keySig.accCount };
        }, pick);
        const drawn = await page.locator('#staffSvg path').count();
        assert.strictEqual(drawn, 1 + a.count, 'clef plus key signature, no notes');
        // סדר הפוך בפעם השנייה: קודם הסוג ואז הצליל
        if (pick === 1) await page.locator(`#modeTypeButtons .opt-btn[data-name="${a.name}"]`).click();
        if (a.acc) await page.locator(a.acc < 0 ? '#modeAccFlat' : '#modeAccSharp').click();
        await page.locator('#modeNoteNameButtons .opt-btn').nth(a.nameIndex).click();
        if (pick === 0) await page.locator(`#modeTypeButtons .opt-btn[data-name="${a.name}"]`).click();
        await page.waitForFunction(() => document.getElementById('feedback').classList.contains('success') && exerciseSolved);
        await waitForNextExercise(page);
      }
      noErrors(errors);
      await close();
    });

    test('writing on the staff: tap, drag and arrows, accidentals, a wrong note is marked; scales get accidentals', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'read' });
      await page.locator('#exTypeRow button[data-type="write"]').click();
      await page.waitForFunction(() => currentExercise.write === 'intervals');
      assert.match(await page.locator('#writeQuestion').textContent(), /^כתבו .* מעל /);
      assert.ok(await page.locator(ACC_BTN(1)).isDisabled(), 'accidentals wait for a note');
      const t = await page.evaluate(() => currentExercise.target.map(n => ({ line: n.absLine, acc: n.acc })));
      const want = t[1];
      // כותבים צליל אחד מתחת למקום, ובודקים: מסומן כשגוי
      const off = want.line - 1 === t[0].line ? want.line + 1 : want.line - 1;
      await tapStaff(page, 100, off);
      assert.strictEqual(await page.evaluate(() => writeNotes.length), 1);
      assert.ok(await page.locator('#writeSub .prog-check').isVisible(), 'check appears when all is written');
      await page.locator('#writeSub .prog-check').click();
      assert.strictEqual(await page.locator('#staffSvg .write-note.wrong').count(), 1, 'the wrong note is marked');
      assert.strictEqual(await page.evaluate(() => exerciseSolved), false);
      // גרירה למקום הנכון, ואז סימן ההיתק
      const from = await staffPoint(page, 100, off);
      const to = await staffPoint(page, 100, want.line);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 4 });
      await page.mouse.up();
      assert.strictEqual(await page.evaluate(() => writeNotes[0].line), want.line, 'dragged to the right line');
      // חץ למעלה ולמטה
      await page.locator('#writeMoveBtns button').nth(1).click();
      assert.strictEqual(await page.evaluate(() => writeNotes[0].line), want.line + 1);
      await page.locator('#writeMoveBtns button').nth(0).click();
      await page.locator(ACC_BTN(want.acc)).click();
      assert.ok(await page.locator(ACC_BTN(want.acc)).evaluate(b => b.classList.contains('selected')));
      await page.locator('#playAudioBtn').click();
      await page.locator('#writeSub .prog-check').click();
      await page.waitForFunction(() => document.getElementById('feedback').classList.contains('success') && exerciseSolved);
      await waitForNextExercise(page);
      // התרגיל הקודם: בחלון ההצצה התשובה כתובה על החמשה, והכתיבה בתרגיל הנוכחי לא נפגעת
      await tapStaff(page, 100, await page.evaluate(() => currentExercise.target[1].absLine));
      await page.locator('#prevBtn').click();
      assert.ok(await page.locator('#prevStaff path').count() >= 3, 'previous answer on the staff');
      assert.ok((await page.locator('#prevAnswer').textContent()).includes('–'), 'answer notes shown');
      await page.locator('#prevDialog button', { hasText: 'חזרה' }).click();
      assert.strictEqual(await page.evaluate(() => writeNotes.length), 1, 'current writing kept');
      // משולשים, ספטאקורדים וסולמות
      for (const what of ['chords', 'septachords', 'scales']) {
        await page.locator('#settingsCollapse summary').click();
        assert.ok(await page.locator('#writeWhatGroup').isVisible(), 'what to write');
        await page.locator(`#writeWhatGroup .seg button[data-value="${what}"]`).click();
        await page.locator('#settingsCollapse summary').click();
        await page.waitForFunction(w => currentExercise.write === w, what);
        if (what === 'scales') {
          assert.strictEqual(await page.evaluate(() => writeNotes.length), 7, 'scale notes already written');
          assert.ok(!(await page.locator('#writeMoveBtns').isVisible()), 'no moving in scales');
          assert.ok(await page.locator('#writeSub .prog-check').isVisible());
        }
        await page.locator('#helpBtn').click();
        assert.ok(await page.locator('#helpPopover.visible').count(), 'help gives a hint');
        await answerCorrectly(page);
        await waitForNextExercise(page);
      }
      noErrors(errors);
      await close();
    });

    test('harmonic analysis in reading: grand staff with numbered chords, key as a hint, own group of stages', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'read' });
      await page.locator('#exTypeRow button[data-type="progressions"]').click();
      const ex = await page.evaluate(() => ({ grand: currentExercise.grand, kind: currentExercise.kind, tokens: currentExercise.prog.tokens,
        raw: currentExercise.chords.length, acc: currentExercise.chords.flat().every(n => Math.abs(n.acc) <= 1) }));
      assert.ok(ex.grand && ex.kind === 'prog', 'a progression on a grand staff, chords to write');
      assert.ok(ex.acc, 'no double accidentals');
      // מספר לכל משבצת מתחת לחמשה, והמספר של המשבצת הפעילה מודגש
      assert.strictEqual(await page.locator('#staffSvg .slot-num').count(), ex.tokens.length);
      assert.strictEqual(await page.locator('#staffSvg .slot-num.active').getAttribute('data-slot'), '0');
      await page.locator(`#progButtons .opt-btn[data-token="${ex.tokens[0]}"]`).click();
      assert.strictEqual(await page.locator('#staffSvg .slot-num.active').getAttribute('data-slot'), '1');
      // בקריאה אין שאלת קדנצה ואין רמזי השמעה: האקורד הראשון, ואז הסולם
      await page.locator('#settingsCollapse summary').click();
      assert.ok(await page.locator('#progStageGroup').isVisible() && await page.locator('#progModeGroup').isVisible(), 'stage and key settings');
      assert.ok(!(await page.locator('#progAskGroup').isVisible()), 'no cadence question in reading');
      await page.locator('#settingsCollapse summary').click();
      await page.locator('#helpBtn').click();
      await page.locator('#helpBtn').click();
      const keyName = await page.evaluate(() => currentExercise.keyName);
      assert.match(await page.locator('#helpPopover').textContent(), new RegExp('הסולם: ' + keyName));
      await answerCorrectly(page);
      await waitForNextExercise(page);
      // כל השלבים נכנסים במסך, עם החמשה הכפולה ושורת המספרים
      await page.locator('#settingsCollapse summary').click();
      await page.locator('#progStageGroup .seg button[data-value="9"]').click();
      await page.locator('#settingsCollapse summary').click();
      await page.waitForFunction(() => currentExercise.stage === 9);
      const bar = await page.locator('.action-bar').boundingBox();
      const vh = page.viewportSize().height;
      assert.ok(bar.y + bar.height <= vh, `action bar visible at stage 9 (${bar.y + bar.height} > ${vh})`);
      await answerCorrectly(page);
      await waitForNextExercise(page);
      // אימון לפי שלבים: קבוצה משלו, וכל שלב מתחיל
      await page.evaluate(() => setAppMode('rtrain'));
      assert.ok(await page.locator('#trainingPanel .level-group', { hasText: 'ניתוח הרמוני' }).count(), 'analysis group');
      const levels = await page.evaluate(() => READ_LEVELS.map((l, i) => l.group === 'ניתוח הרמוני' ? i : -1).filter(i => i >= 0));
      assert.strictEqual(levels.length, 3);
      for (const lv of levels) {
        await page.evaluate(i => startTraining(i), lv);
        assert.ok(await page.evaluate(() => currentExercise.grand && currentExercise.type === 'progressions'));
        await answerCorrectly(page);
        await waitForNextExercise(page);
      }
      noErrors(errors);
      await close();
    });

    test('reading step-by-step training: tabs, every level, report by clef', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html?mode=read', {}, { quickTimers: true });
      assert.ok(await page.locator('#modeTabs button[data-mode="read"]').isVisible(), 'read free tab');
      assert.ok(!(await page.locator('#modeTabs button[data-mode="train"]').isVisible()), 'ear tabs hidden in reading');
      await page.locator('#modeTabs button[data-mode="rtrain"]').click();
      const levels = page.locator('#trainingPanel .level-item');
      const n = await levels.count();
      assert.strictEqual(n, 19);
      assert.match(await page.locator('#trainingPanel h2').textContent(), /אימון קריאה/);
      for (let i = 0; i < n; i++) {
        await page.evaluate(lv => startTraining(lv), i);
        // כל תרגיל ברמה מוצג על החמשה ונענה
        for (let k = 0; k < 3; k++) {
          assert.strictEqual(await page.evaluate(() => document.getElementById('displayMode').value), 'both');
          // סולפז׳ נענה בשירה במיקרופון: כאן מדמים שירה נכונה של כל הצלילים
          if (await page.evaluate(() => currentExercise.type === 'sing')) await page.evaluate(() => { sing.ex = currentExercise; sing.idx = currentExercise.targets.length - 1; singRight(); });
          else await answerCorrectly(page);
          await waitForNextExercise(page);
        }
        assert.strictEqual(await page.evaluate(() => training.results.length), 3);
        const clefs = await page.evaluate(() => training.results.map(r => r.clef));
        if (i === 0) assert.ok(clefs.every(c => c === 'sol'), 'level 1 is treble clef');
        if (i === 1) assert.ok(clefs.every(c => c === 'fa'), 'level 2 is bass clef');
        await skipToReport(page);
        assert.ok(await page.locator('#trainingPanel .report-score').isVisible(), 'report shown');
      }
      const hist = await page.evaluate(() => JSON.parse(localStorage.getItem('mt_read_training_history')));
      assert.strictEqual(hist.length, 19);
      assert.strictEqual(await page.evaluate(() => localStorage.getItem('mt_training_history')), null, 'ear history untouched');
      assert.ok(await page.evaluate(() => Rewards._load().passed.includes('read:0')));
      // לוח השלבים מראה את השיא
      await page.locator('#trainingPanel button', { hasText: 'כל הרמות' }).click();
      assert.match(await levels.first().textContent(), /שיא 100%/);
      noErrors(errors);
      await close();
    });

    test('key signatures: both directions, hints narrow sharps or flats', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'read' });
      await page.locator('#exTypeRow button[data-type="keysigs"]').click();
      const seen = new Set();
      for (let i = 0; i < 30 && seen.size < 2; i++) {
        seen.add(await page.evaluate(() => currentExercise.task || 'name'));
        await page.locator('.next-btn').first().click();
      }
      assert.deepStrictEqual([...seen].sort(), ['name', 'sigcount']);
      while (await page.evaluate(() => currentExercise.task !== 'sigcount' || currentExercise.answer === '0')) await page.locator('.next-btn').first().click();
      await page.locator('#helpBtn').click();
      if (await page.evaluate(() => currentExercise.hints[0].key === 'rel')) await page.locator('#helpBtn').click();
      const out = await page.locator('#optionsButtons .opt-btn.hint-out').count();
      assert.strictEqual(out, 7, 'the other kind and "none" are greyed out');
      await answerCorrectly(page);
      noErrors(errors);
      await close();
    });
  });
}
