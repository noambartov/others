// שירה עם מיקרופון (מדומה בבדיקות)
// הרצה: node --test tests/ui/sing.test.js
const { test, describe, assert, path, PARALLEL, VIEWPORTS, openPage, noErrors, waitForNextExercise, skipToReport } = require('./helpers');

for (const vp of Object.keys(VIEWPORTS)) {
  describe(`practice singing (${vp})`, PARALLEL, () => {
    test('singing: sing the note heard (any octave), a held wrong note is named, intervals up and down', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'ear' }, { mic: 'voice' });
      await page.locator('#exTypeRow button[data-type="sing"]').click();
      assert.strictEqual(await page.evaluate(() => currentExercise.type), 'sing');
      assert.ok(await page.locator('#staffSvg').isVisible(), 'the note to sing is on the staff');
      assert.match(await page.locator('#singQuestion').textContent(), /שרים את הצליל/);
      assert.ok(await page.locator('#singTip').isVisible(), 'short tip before the mic is on');
      await page.locator('#singMicBtn').click();
      await page.locator('#singMicBtn.listening').waitFor();
      assert.ok(await page.locator('#singTip').isHidden());
      const target = () => page.evaluate(() => (window.__singing = currentExercise, currentExercise.target.midiNum));
      const solved = () => page.waitForFunction(() => exerciseSolved && currentExercise === window.__singing
        && document.getElementById('feedback').classList.contains('success'), null, { timeout: 8000 });
      // אוקטבה מתחת נחשבת
      await page.evaluate(m => __voice(m), (await target()) - 12);
      await solved();
      await page.evaluate(() => __voice(null));
      await waitForNextExercise(page);
      // צליל אחר שמחזיקים: נאמר מה יצא, וממשיכים לנסות
      const t = await target();
      await page.evaluate(m => __voice(m), t + 2);
      await page.waitForFunction(() => document.getElementById('feedback').classList.contains('error'), null, { timeout: 8000 });
      assert.match(await page.locator('#feedback').textContent(), /^יצא .+\. נסו שוב$/);
      await page.evaluate(m => __voice(m), t);
      await solved();
      await page.evaluate(() => __voice(null));
      await waitForNextExercise(page);
      for (const stage of ['2', '3']) {
        await page.evaluate(v => { setSettingValue('singStageSelect', v); goToNextExercise(); }, stage);
        const ex = await page.evaluate(() => ({ id: currentExercise.struct.id, dir: currentExercise.dir, semis: currentExercise.target.midiNum - currentExercise.given.midiNum }));
        assert.match(await page.locator('#singQuestion').textContent(), ex.dir === 'up' ? /מעל הצליל/ : /מתחת לצליל/);
        if (stage === '2') assert.ok(ex.dir === 'up' && ex.semis > 0, 'stage 2 goes up');
        else assert.ok(ex.dir === 'up' ? ex.semis > 0 : ex.semis < 0, 'direction matches');
        await page.evaluate(m => __voice(m), await target());
        await solved();
        await page.evaluate(() => __voice(null));
        assert.strictEqual(await page.locator('#staffSvg path').count() >= 3, true, 'both notes shown after singing');
        await waitForNextExercise(page);
      }
      // עצירה: המיקרופון נסגר
      await page.locator('#singMicBtn').click();
      assert.strictEqual(await page.evaluate(() => sing.stream), null);
      assert.ok(await page.locator('#singMicBtn:not(.listening)').count());
      noErrors(errors);
      await close();
    });

    test('singing without microphone permission: a short message, and skipping still works', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'ear' }, { mic: 'denied' });
      await page.locator('#exTypeRow button[data-type="sing"]').click();
      await page.locator('#singMicBtn').click();
      await page.locator('#singStatus', { hasText: 'אין גישה למיקרופון' }).waitFor();
      assert.ok(await page.locator('#singMicBtn:not(.listening)').count());
      await page.evaluate(() => { window.__before = currentExercise; });
      await page.locator('.next-btn', { hasText: 'לתרגיל הבא' }).click();
      assert.ok(await page.evaluate(() => currentExercise !== window.__before && currentExercise.type === 'sing'), 'a new singing exercise');
      noErrors(errors);
      await close();
    });

    test('singing stages in their own group at the end of ear training, and the mic closes on the report', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'train' }, { quickTimers: true, mic: 'voice' });
      assert.ok(await page.locator('#trainingPanel .level-group', { hasText: 'שירה' }).count(), 'group listed');
      const stages = await page.evaluate(() => EAR_LEVELS.map((l, i) => l.chain === 'sing' ? i : -1).filter(i => i >= 0));
      assert.deepStrictEqual(stages, [0, 1, 2].map(k => stages[0] + k));
      assert.strictEqual(stages[2], await page.evaluate(() => EAR_LEVELS.length - 1), 'appended at the end');
      assert.deepStrictEqual(stages, [43, 44, 45], 'the choir route points at these levels');
      await page.evaluate(i => startTraining(i), stages[1]);
      await page.locator('#singMicBtn').click();
      await page.locator('#singMicBtn.listening').waitFor();
      for (let k = 0; k < 2; k++) {
        const m = await page.evaluate(() => (window.__singing = currentExercise, currentExercise.target.midiNum));
        await page.evaluate(m => __voice(m), m);
        await page.waitForFunction(() => exerciseSolved && currentExercise === window.__singing, null, { timeout: 8000 });
        await page.evaluate(() => __voice(null));
        await waitForNextExercise(page);
      }
      await skipToReport(page);
      assert.ok(await page.locator('.report-score').isVisible(), 'report shown');
      await page.waitForFunction(() => sing.stream === null, null, { timeout: 2000 });
      assert.strictEqual(await page.locator('#trainingPanel button', { hasText: 'לרמה הבאה' }).count(), 1, 'next singing stage offered');
      noErrors(errors);
      await close();
    });
  });
}
