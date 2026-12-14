// תרגול שמיעה: כל סוג תרגיל, טעות והשוואה, מהלכים הרמוניים, הכתבה, דרגות, שלבי אימון
// הרצה: node --test tests/ui/ear.test.js
const h = require('./helpers');
const { test, describe, assert, path, PARALLEL, VIEWPORTS, openPage, noErrors, answerCorrectly, waitForNextExercise, skipToReport, audioWorks, EAR_TYPES } = h;

for (const vp of Object.keys(VIEWPORTS)) {
  describe(`practice ear (${vp})`, PARALLEL, () => {
    for (const type of EAR_TYPES) {
      test(`ear: ${type}`, async () => {
        const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'ear' });
        await page.locator(`#exTypeRow button[data-type="${type}"]`).click();
        assert.strictEqual(await page.evaluate(() => currentExercise.type), type);
        assert.ok(await page.locator('.big-play').isVisible(), 'big play button visible');
        // בהכתבה כותבים על החמשה, ובשאר הסוגים בשמיעה אין חמשה
        assert.strictEqual(await page.locator('#staffContainer').isVisible(), type === 'melody', 'staff only for dictation');
        await page.locator('.big-play').click();
        assert.strictEqual(await audioWorks(page), 'running');
        await page.locator('#helpBtn').click();
        assert.ok(await page.locator('#helpPopover.visible').count() || await page.evaluate(() => helpUsed), 'help gives a hint');
        for (let i = 0; i < 2; i++) {
          await answerCorrectly(page);
          await waitForNextExercise(page);
        }
        noErrors(errors);
        await close();
      });
    }

    test('ear: a wrong answer offers to hear the choice, and the collection lists what is confusing', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'ear' });
      await page.locator('#exTypeRow button[data-type="intervals"]').click();
      await page.locator('.big-play').click();
      for (let i = 0; i < 2; i++) {
        const right = await page.evaluate(() => currentExercise.struct.name);
        await page.locator(`#optionsButtons .opt-btn:not([data-name="${right}"])`).first().click();
        await page.locator('#feedback .hear-choice', { hasText: 'לשמוע מה שבחרתי' }).click();
        await page.locator('#feedback .hear-choice', { hasText: 'להשוות ביניהם' }).click();
        await answerCorrectly(page);
        await waitForNextExercise(page);
      }
      const hist = await page.evaluate(() => Rewards._load().hist);
      assert.strictEqual(hist.length, 2);
      assert.ok(hist.every(e => e.k === 'ear:intervals' && !e.ok && e.c), 'first wrong choice kept');
      await page.locator('#rewardChip').click();
      assert.ok(await page.locator('.report-section', { hasText: 'איפה קשה לי' }).isVisible());
      noErrors(errors);
      await close();
    });

    test('harmonic progressions: chord by chord, hear a wrong choice, cadences, all stages fit the screen', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'ear' });
      await page.locator('#exTypeRow button[data-type="progressions"]').click();
      assert.strictEqual(await page.locator('#progSlots .prog-slot.given').count(), 0, 'no chord is given at first');
      // הרמז הראשון בעזרה הוא האקורד הראשון
      await page.locator('#helpBtn').click();
      const first = await page.evaluate(() => currentExercise.prog.chords[0].text);
      assert.match(await page.locator('#helpPopover').textContent(), new RegExp(first));
      assert.strictEqual(await page.locator('#progSlots .prog-slot.given').count(), 1, 'first chord filled by help');
      assert.strictEqual(await page.evaluate(() => progIndex), 1);
      // כותבים הכול, עם טעות במשבצת השנייה, ובודקים: הטעות מסומנת, אפשר לשמוע מה שנכתב, והמשבצת פתוחה לתיקון
      const tokens = await page.evaluate(() => currentExercise.prog.tokens);
      const wrong = await page.evaluate(r => [...document.querySelectorAll('#progButtons .opt-btn')].map(b => b.dataset.token).find(t => t !== r), tokens[1]);
      await page.locator(`#progButtons .opt-btn[data-token="${wrong}"]`).click();
      for (let i = 2; i < tokens.length; i++) await page.locator(`#progButtons .opt-btn[data-token="${tokens[i]}"]`).click();
      assert.strictEqual(await page.evaluate(() => exerciseSolved), false, 'nothing is checked before "בדיקה"');
      await page.locator('#progSub .prog-check').click();
      assert.ok(await page.locator('#progSlots .prog-slot.wrong').count() === 1, 'the wrong chord is marked');
      assert.strictEqual(await page.evaluate(() => progIndex), 1, 'the wrong slot is open again');
      await page.locator('#feedback .hear-choice').click();
      await page.locator(`#progButtons .opt-btn[data-token="${tokens[1]}"]`).click();
      // עזרה: לאט, קו הבס, משפחה, ואז התשובה בספרות רומיות
      for (let i = 0; i < 4; i++) await page.locator('#helpBtn').click();
      assert.match(await page.locator('#helpPopover').textContent(), /–/);
      await page.locator('#progSub .prog-check').click();
      await waitForNextExercise(page);
      await page.locator('#settingsCollapse summary').click();
      for (const id of ['progStageGroup', 'progModeGroup', 'progAskGroup']) assert.ok(await page.locator('#' + id).isVisible(), id);
      assert.ok(!(await page.locator('#optionsGroup').isVisible()), 'no options list for progressions');
      await page.locator('#progStageGroup .seg button[data-value="9"]').click();
      await page.locator('#settingsCollapse summary').click();
      await page.waitForFunction(() => currentExercise.stage === 9);
      const bar = await page.locator('.action-bar').boundingBox();
      const vh = page.viewportSize().height;
      assert.ok(bar.y + bar.height <= vh, `action bar visible with all stage 9 chords (${bar.y + bar.height} > ${vh})`);
      await answerCorrectly(page);
      await waitForNextExercise(page);
      await page.locator('#settingsCollapse summary').click();
      await page.locator('#progAskGroup .seg button[data-value="cad"]').click();
      await page.locator('#settingsCollapse summary').click();
      await page.waitForFunction(() => currentExercise.kind === 'cad');
      assert.ok(await page.locator('#progQuestion').isVisible(), 'cadence question');
      assert.ok(await page.locator('#progButtons .opt-btn', { hasText: 'סיום מדומה' }).count(), 'deceptive cadence offered at stage 9');
      await answerCorrectly(page);
      await waitForNextExercise(page);
      noErrors(errors);
      await close();
    });

    test('harmonic progressions in step-by-step training: own group of stages, confusions in the report', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'train' });
      assert.ok(await page.locator('#trainingPanel .level-group', { hasText: 'מהלכים הרמוניים' }).count(), 'progressions group');
      const stage = await page.evaluate(() => EAR_LEVELS.findIndex(l => l.group === 'מהלכים הרמוניים') + 3);
      await page.evaluate(lv => startTraining(lv), stage);
      assert.strictEqual(await page.evaluate(() => currentExercise.type), 'progressions');
      const q = await page.evaluate(() => ({ kind: currentExercise.kind, tokens: currentExercise.prog.tokens }));
      if (q.kind === 'prog') {
        const wrong = await page.evaluate(r => [...document.querySelectorAll('#progButtons .opt-btn')].map(b => b.dataset.token).find(t => t !== r), q.tokens[1]);
        await page.locator(`#progButtons .opt-btn[data-token="${q.tokens[0]}"]`).click();
        await page.locator(`#progButtons .opt-btn[data-token="${wrong}"]`).click();
        for (let i = 2; i < q.tokens.length; i++) await page.locator(`#progButtons .opt-btn[data-token="${q.tokens[i]}"]`).click();
        await page.locator('#progSub .prog-check').click();
      }
      await answerCorrectly(page);
      await waitForNextExercise(page);
      await page.evaluate(() => { training.index = training.plan.length; goToNextExercise(); });
      assert.ok(await page.locator('.report-score').isVisible(), 'report shown');
      if (q.kind === 'prog') assert.match(await page.locator('#trainingPanel').textContent(), /שמעת .+ וענית/);
      noErrors(errors);
      await close();
    });

    test('comparison stages: listed first, every stage plays and takes answers, wrong answers count', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'train' }, { quickTimers: true });
      assert.match(await page.locator('#trainingPanel .level-group').first().textContent(), /השוואות/);
      assert.match(await page.locator('#trainingPanel .level-item').first().textContent(), /טרצה גדולה מול אוקטבה/);
      const stages = await page.evaluate(() => EAR_LEVELS.map((l, i) => l.pass ? i : -1).filter(i => i >= 0));
      assert.ok(stages.length >= 20, 'comparison stages');
      const tasks = new Set();
      for (const lv of stages) {
        await page.evaluate(i => startTraining(i), lv);
        assert.ok(await page.locator('#levelIntro').isVisible(), 'intro line on a new stage');
        for (let k = 0; k < 5; k++) {
          tasks.add(await page.evaluate(() => currentExercise.task || 'id'));
          await page.evaluate(() => playCurrentExercise());
          await answerCorrectly(page);
          await waitForNextExercise(page);
        }
        assert.ok(!(await page.locator('#levelIntro').isVisible()), 'intro gone after answering');
        await skipToReport(page);
        assert.ok(await page.locator('.report-score').isVisible(), 'report shown');
      }
      for (const t of ['id', 'which', 'same', 'changed', 'bass']) assert.ok(tasks.has(t), 'task seen: ' + t);

      // טעות בשאלת השוואה נספרת, והתשובה בעזרה מסבירה
      await page.evaluate(i => {
        startTraining(i);
        training.plan = training.plan.map(c => Object.assign({}, c, { task: 'changed' }));
        training.index = 0; goToNextExercise();
      }, await page.evaluate(() => EAR_LEVELS.findIndex(l => l.pass && l.desc.includes('מז׳ור מול מינור'))));
      const wrong = await page.evaluate(() => currentExercise.taskOptions.find(o => o.value !== currentExercise.answer).value);
      await page.locator(`#optionsButtons .opt-btn[data-value="${wrong}"]`).click();
      assert.ok(await page.locator('#feedback.error').isVisible());
      await page.locator('#helpBtn').click();
      assert.match(await page.locator('#helpPopover').textContent(), /הצליל .+ (עלה|ירד)/);
      await answerCorrectly(page);
      await waitForNextExercise(page);
      assert.strictEqual(await page.evaluate(() => training.results[0].correct), false);
      noErrors(errors);
      await close();
    });

    test('melodic dictation: first note given, a wrong note is marked and fixed from there, help writes the next note', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'ear' });
      await page.locator('#exTypeRow button[data-type="melody"]').click();
      for (const stage of ['1', '2', '3', '4', '5', '6', '7']) {
        await page.evaluate(v => { setSettingValue('melodyStageSelect', v); goToNextExercise(); }, stage);
        const ex = await page.evaluate(() => ({ degs: currentExercise.degs, choices: currentExercise.choices, minor: currentExercise.tkey.mode === 'minor' }));
        assert.ok(ex.degs.length >= 3 && ex.degs.length <= 8, 'length');
        assert.ok(ex.degs.every(d => ex.choices.includes(d)), 'every note has a button');
        assert.ok(ex.degs.every((d, i) => !i || Math.abs(d - ex.degs[i - 1]) <= 7 && d !== ex.degs[i - 1]), 'steps and small leaps');
        if (stage === '5') assert.ok(ex.degs.every(d => [0, 2, 4, 7].includes(d)), 'stage 5: triad notes only');
        if (stage === '7') assert.ok(ex.degs.filter(d => d % 1).length >= 2 && ex.degs.every((d, i) => !i || Math.abs(ex.choices.indexOf(d) - ex.choices.indexOf(ex.degs[i - 1])) === 1), 'stage 7: chromatic, one semitone at a time');
        if (stage === '1') assert.ok(ex.degs.every((d, i) => !i || Math.abs(d - ex.degs[i - 1]) === 1), 'stage 1: steps only');
        assert.strictEqual(await page.locator('#staffSvg path').count() >= 2, true, 'clef and the first note are drawn');
        await answerCorrectly(page);
        await waitForNextExercise(page);
      }
      // טעות בצליל השני: נצבע באדום, ומה שנכתב אחריו מתחיל ממנו
      const ex = await page.evaluate(() => ({ degs: currentExercise.degs, wrong: currentExercise.choices.find(d => d !== currentExercise.degs[1]) }));
      await page.locator(`#melodyButtons .opt-btn[data-deg="${ex.wrong}"]`).click();
      for (let i = 2; i < ex.degs.length; i++) await page.locator(`#melodyButtons .opt-btn[data-deg="${ex.degs[i]}"]`).click();
      assert.match(await page.locator('#feedback').textContent(), /הצליל ה-2/);
      assert.ok(await page.locator('#staffSvg path[fill="#c0392b"]').count() === 1, 'wrong note in red');
      await page.locator(`#melodyButtons .opt-btn[data-deg="${ex.degs[1]}"]`).click();
      assert.deepStrictEqual(await page.evaluate(() => currentExercise.entered), ex.degs.slice(0, 2));
      await page.locator('.melody-tools button').click();
      assert.strictEqual(await page.evaluate(() => currentExercise.entered.length), 1, 'erase');
      await page.locator('#helpBtn').click();
      await page.locator('#helpBtn').click();
      assert.deepStrictEqual(await page.evaluate(() => currentExercise.entered), ex.degs.slice(0, 2), 'help wrote the next note');
      await answerCorrectly(page);
      noErrors(errors);
      await close();
    });

    test('degrees by ear: cadence then a tone, compare a wrong choice, stages limit the choices', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'ear' });
      await page.locator('#exTypeRow button[data-type="degrees"]').click();
      await page.evaluate(() => { setSettingValue('toneStageSelect', '1'); goToNextExercise(); });
      assert.deepStrictEqual(await page.evaluate(() => currentExercise.taskOptions.map(o => o.value)), ['1', '3', '5']);
      assert.strictEqual(await page.evaluate(() => currentExercise.cadence.length), 4);
      const wrong = await page.evaluate(() => currentExercise.taskOptions.find(o => o.value !== currentExercise.answer).value);
      await page.locator(`#optionsButtons .opt-btn[data-value="${wrong}"]`).click();
      await page.locator('#feedback .hear-choice').click();
      await page.locator('#helpBtn').click();
      assert.match(await page.locator('#helpPopover').textContent(), /טוניקה/);
      await answerCorrectly(page);
      await waitForNextExercise(page);
      // מינור: הצליל המוביל מוגבה
      for (let i = 0; i < 30; i++) {
        const t = await page.evaluate(() => { const k = tonalKey(['minor']); return degreeNote(k, 6).midiNum - degreeNote(k, 0).midiNum; });
        assert.strictEqual(t, 11);
      }
      noErrors(errors);
      await close();
    });

    test('ear training: degree and dictation stages in their own group, and the report', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'train' }, { quickTimers: true });
      assert.ok(await page.locator('#trainingPanel .level-group', { hasText: 'מנגינה ודרגות' }).count(), 'group listed');
      const stages = await page.evaluate(() => EAR_LEVELS.map((l, i) => l.chain === 'tonal' ? i : -1).filter(i => i >= 0));
      assert.strictEqual(stages.length, 6);
      for (const lv of stages) {
        await page.evaluate(i => startTraining(i), lv);
        for (let k = 0; k < 3; k++) {
          await answerCorrectly(page);
          await waitForNextExercise(page);
        }
        await skipToReport(page);
        assert.ok(await page.locator('.report-score').isVisible(), 'report shown');
      }
      // מהשלב האחרון לא מוצע "לרמה הבאה" לקבוצה אחרת
      assert.strictEqual(await page.locator('#trainingPanel button', { hasText: 'לרמה הבאה' }).count(), 0);
      noErrors(errors);
      await close();
    });
  });
}
