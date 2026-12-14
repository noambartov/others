// תרגול כללי: הגדרות, אימון לפי שלבים, חזרה על טעויות, תוכנית יומית, תרגיל קודם, שיתוף ואוסף
// הרצה: node --test tests/ui/practice.test.js
const h = require('./helpers');
const { test, describe, assert, path, PARALLEL, VIEWPORTS, openPage, noErrors, answerCorrectly, waitForNextExercise, audioWorks } = h;

for (const vp of Object.keys(VIEWPORTS)) {
  describe(`practice general (${vp})`, PARALLEL, () => {
    test('settings apply at once: reading changes right away, listening on the next play', async () => {
      // קריאה: שינוי מפתח מחליף את התרגיל בלי לסגור את ההגדרות
      let { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'read' });
      await page.locator('#exTypeRow button[data-type="note_id"]').click();
      await page.locator('#settingsCollapse summary').click();
      await page.locator('#clefSelect + .seg button[data-value="fa"]').click();
      await page.waitForFunction(() => currentExercise && currentExercise.clef === 'fa');
      assert.ok(await page.evaluate(() => document.getElementById('settingsCollapse').open), 'settings stay open');
      noErrors(errors);
      await close();

      // שמיעה: השינוי נכנס לתוקף בלחיצה על "השמע", שמתחילה תרגיל חדש וסוגרת את ההגדרות
      ({ page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'ear' }));
      await page.locator('#exTypeRow button[data-type="chords"]').click();
      await page.locator('#settingsCollapse summary').click();
      await page.locator('#playModeGroup .seg button').last().click();
      await page.evaluate(() => { window.__ex = currentExercise; });
      await page.locator('.big-play').click();
      await page.waitForFunction(() => currentExercise !== window.__ex);
      assert.ok(!(await page.evaluate(() => document.getElementById('settingsCollapse').open)), 'settings closed');
      // בלי שינוי, "השמע" רק משמיע שוב את אותו תרגיל
      await page.evaluate(() => { window.__ex = currentExercise; });
      await page.locator('.big-play').click();
      await page.waitForTimeout(300);
      assert.ok(await page.evaluate(() => currentExercise === window.__ex), 'same exercise replayed');
      noErrors(errors);
      await close();
    });

    test('step-by-step training: pick a level, answer, see the report', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'train' });
      const levels = page.locator('#trainingPanel .level-item');
      assert.ok(await levels.count() > 0, 'levels listed');
      await levels.first().click();
      await page.locator('.big-play').click();
      await answerCorrectly(page);
      await waitForNextExercise(page);
      assert.strictEqual(await page.evaluate(() => training.results.length), 1);
      // דילוג עד הסוף מביא לדוח
      await page.evaluate(() => { training.index = training.plan.length; goToNextExercise(); });
      assert.ok(await page.locator('#trainingPanel').isVisible(), 'report shown');
      noErrors(errors);
      await close();
    });

    test('review mistakes: the collection offers what was wrong, the review asks it again, three right answers clear it', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'read' });
      await page.evaluate(() => {
        const s = Rewards._load();
        Rewards.ACHIEVEMENTS.forEach(a => { s.unlocked[a.id] = true; });
        s.hist = [{ k: 'read:intervals', i: 'טרצה גדולה', ok: false, c: 'טרצה קטנה' }, { k: 'read:intervals', i: 'קווינטה זכה', ok: true },
          { k: 'ear:degrees', i: 'דרגה 6', ok: false }, { k: 'rhythm:tap', i: 'x', ok: false }];
        Rewards._save(s);
      });
      assert.deepStrictEqual(await page.evaluate(() => Rewards.reviewItems().map(r => r.i)), ['דרגה 6', 'טרצה גדולה']);
      await page.locator('#rewardChip').click();
      await page.locator('.rw-review button').click();
      assert.ok(await page.evaluate(() => training && training.review), 'review session started');
      assert.strictEqual(await page.evaluate(() => training.plan.length), 6);
      for (let k = 0; k < 6; k++) {
        const ex = await page.evaluate(() => ({ type: currentExercise.type, name: currentExercise.struct && currentExercise.struct.name, item: currentExercise.itemLabel }));
        if (ex.type === 'intervals') assert.strictEqual(ex.name, 'טרצה גדולה');
        else assert.strictEqual(ex.item, 'דרגה 6');
        await answerCorrectly(page);
        if (k < 5) await waitForNextExercise(page);
      }
      await page.locator('#trainingPanel h2').waitFor();
      assert.match(await page.locator('#trainingPanel h2').textContent(), /חזרה על טעויות/);
      assert.deepStrictEqual(await page.evaluate(() => Rewards.reviewItems()), [], 'three right answers clear the list');
      noErrors(errors);
      await close();
    });

    test('daily plan rounds to exactly 20 with many chosen skills', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'read' });
      const n = await page.evaluate(() => {
        const s = Rewards._load();
        s.chosen = Rewards.SKILLS.filter(sk => sk.mode !== 'rhythm').map(sk => sk.key);
        Rewards._save(s);
        return Rewards.dailyPlan(20).length;
      });
      assert.strictEqual(n, 20);
      noErrors(errors);
      await close();
    });

    test('previous exercise: the arrow shows it with the answer, plays it, and returns to the current one untouched', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'read' });
      await page.locator('#exTypeRow button[data-type="chords"]').click();
      const first = await page.evaluate(() => currentExercise);
      await answerCorrectly(page);
      await waitForNextExercise(page);
      // מתחילים לענות על התרגיל הנוכחי, ואז מציצים לקודם
      const cur = await page.evaluate(() => { const n = currentExercise.optionsPool.find(o => o.name !== currentExercise.struct.name); return { key: exerciseKey(currentExercise), wrong: n && n.name }; });
      if (cur.wrong) await page.locator(`#chordTypeButtons .opt-btn[data-name="${cur.wrong}"]`).click();
      await page.locator('#prevBtn').click();
      assert.ok(await page.locator('#prevDialog').isVisible());
      assert.ok(await page.locator('#prevStaff path').count() > 1, 'staff of the previous exercise');
      assert.ok((await page.locator('#prevAnswer').textContent()).includes(first.struct.name), 'answer shown');
      await page.locator('#prevDialog button.primary').click();
      assert.strictEqual(await audioWorks(page), 'running');
      await page.locator('#prevDialog button', { hasText: 'חזרה' }).click();
      assert.ok(await page.locator('#prevDialog').isHidden());
      assert.strictEqual(await page.evaluate(() => exerciseKey(currentExercise)), cur.key, 'back to the same exercise');
      if (cur.wrong) assert.strictEqual(await page.locator('#chordTypeButtons .opt-btn.wrong').count(), 1, 'its answers kept');
      await answerCorrectly(page);
      // החלפת מצב מתחילה מחדש
      await page.evaluate(() => setAppMode('ear'));
      assert.ok(await page.locator('#prevBtn').isHidden());
      noErrors(errors);
      await close();
    });

    test('training levels filter by category, and the choice is kept', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'train' });
      const all = await page.locator('#trainingPanel .level-item').count();
      await page.locator('.level-filter button[data-type="melody"]').click();
      const names = await page.locator('#trainingPanel .lv-name').allTextContents();
      assert.ok(names.length > 0 && names.length < all, 'fewer levels');
      assert.ok(names.every(n => /מנגינה|הכתבה/.test(n)), 'only dictation stages');
      await page.evaluate(() => setAppMode('ear'));
      await page.evaluate(() => setAppMode('train'));
      assert.match(await page.locator('.level-filter button.active').textContent(), /הכתבה/);
      await page.locator('.level-filter button[data-type="all"]').click();
      assert.strictEqual(await page.locator('#trainingPanel .level-item').count(), all);
      await page.evaluate(() => setAppMode('rtrain'));
      assert.match(await page.locator('.level-filter button.active').textContent(), /הכל/, 'reading has its own filter');
      assert.ok(await page.locator('.level-filter button[data-type="keysigs"]').count(), 'reading categories');
      noErrors(errors);
      await close();
    });

    test('settings, share link and rewards collection open without errors', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'read' });
      await page.locator('#exTypeRow button[data-type="chords"]').click();
      await page.locator('#settingsCollapse summary').click();
      assert.ok(await page.evaluate(() => document.getElementById('settingsCollapse').open));
      await page.locator('#settingsCollapse summary').click();
      await page.locator('.share-btn').click();
      const link = await page.evaluate(() => location.origin + location.pathname + '?' + buildShareParams());
      await page.locator('#shareDialog button', { hasText: 'סגירה' }).click();
      await page.locator('#rewardChip').click();
      assert.ok(await page.locator('#rewardsPanel').isVisible(), 'collection open');
      noErrors(errors);
      await close();

      // התלמיד שפותח את הקישור מקבל את אותו סוג תרגיל
      const student = await openPage(vp, link.replace(h.base, ''));
      assert.strictEqual(await student.page.evaluate(() => currentExercise.type), 'chords');
      noErrors(student.errors);
      await student.close();
    });
  });
}
