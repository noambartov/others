// התאמה אישית: מסלולים, קישור התקדמות, טופס מורה
// הרצה: node --test tests/ui/personal.test.js
const h = require('./helpers');
const { test, describe, assert, PARALLEL, VIEWPORTS, openPage, noErrors, skipToReport } = h;

// ---------- התאמה אישית: מסלולים ----------
for (const vp of Object.keys(VIEWPORTS)) {
  describe(`personal routes (${vp})`, PARALLEL, () => {
    test('teacher: every route lists only existing levels, removing a level changes the link', async () => {
      const { page, errors, close } = await openPage(vp, 'personal.html');
      await page.locator('.choice button', { hasText: 'אני מורה' }).click();
      const cards = page.locator('.route-card');
      assert.strictEqual(await cards.count(), 7);
      // כל קוד במסלולים מצביע על רמה שקיימת
      const missing = await page.evaluate(() => Routes.LIST.filter(r => routeSteps(r).length !== r.steps.length).map(r => r.id));
      assert.deepStrictEqual(missing, []);
      const card = cards.filter({ hasText: 'מרווחים בלבד' });
      await card.locator('summary').click();
      const url = card.locator('.route-url');
      assert.match(await url.inputValue(), /personal\.html\?route=intervals$/);
      await card.locator('input[type=checkbox]').first().uncheck();
      assert.match(await url.inputValue(), /route=intervals&steps=e17\./);
      await card.locator('button', { hasText: 'פתיחה' }).click();
      await page.waitForURL(/steps=/);
      assert.strictEqual(await page.locator('.level-item').count(), 14);
      noErrors(errors);
      await close();
    });

    test('student: a route link shows progress, a level opens in training and the report leads back', async () => {
      const passedFirst = JSON.stringify([{ t: 1, level: 16, correct: 19, total: 20 }]);
      const { page, errors, close } = await openPage(vp, 'personal.html?route=intervals', { mt_training_history: passedFirst });
      assert.match(await page.locator('h1').textContent(), /מרווחים בלבד/);
      assert.match(await page.locator('.sub').first().textContent(), /1 מתוך 15/);
      assert.match(await page.locator('.level-item').first().textContent(), /✓/);
      // המשך: הרמה הראשונה שלא עברה
      await page.locator('.actions .primary', { hasText: 'המשך' }).click();
      await page.waitForURL(/music_theory_exercise_tool\.html\?mode=train&level=18&route=intervals/);
      assert.ok(await page.evaluate(() => training && training.level === 17), 'training started on the level');
      await skipToReport(page);
      await page.locator('#trainingPanel button', { hasText: 'חזרה למסלול' }).click();
      await page.waitForURL(/personal\.html\?route=intervals/);
      // הקישור נשמר: גם בלי הקישור, "אני מתרגל" פותח את המסלול
      await page.goto(h.base + 'personal.html');
      await page.locator('.choice button', { hasText: 'אני מתרגל' }).click();
      assert.match(await page.locator('h1').textContent(), /מרווחים בלבד/);
      noErrors(errors);
      await close();
    });

    test('student: a rhythm level opens the rhythm step, and the report leads back to the route', async () => {
      const { page, errors, close } = await openPage(vp, 'personal.html?route=rhythm');
      await page.locator('.level-item').nth(1).click();
      await page.waitForURL(/rhythm_practice\.html\?mode=train&step=2&route=rhythm/);
      assert.match(await page.locator('#levelLine').textContent(), /שלב 2/);
      for (let i = 0; i < 12; i++) await page.evaluate(() => trainingNext(false));
      await page.locator('#trainingPanel button', { hasText: 'חזרה למסלול' }).click();
      await page.waitForURL(/personal\.html\?route=rhythm/);
      assert.match(await page.locator('.level-item').nth(1).textContent(), /שיא 0%/);
      noErrors(errors);
      await close();
    });

    test('progress link: the student sends scores, the teacher sees them without the route being saved', async () => {
      const hist = JSON.stringify([{ t: 1, level: 16, correct: 19, total: 20 }, { t: 2, level: 17, correct: 10, total: 20 }]);
      const { page, errors, close } = await openPage(vp, 'personal.html?route=intervals', { mt_training_history: hist });
      await page.evaluate(() => { navigator.share = undefined; });
      await page.locator('.actions button', { hasText: 'שליחה למורה' }).click();
      await page.locator('#studentName').fill('דנה <b>');
      const url = await page.locator('#shareUrl').inputValue();
      assert.match(url, /personal\.html\?route=intervals&n=[^&]+&p=95\.50\.-\.-/);
      assert.match(url, /&d=\d{4}-\d{2}-\d{2}$/);
      // המורה פותח את הקישור במכשיר אחר
      const teacher = await openPage(vp, url.replace(h.base, ''));
      assert.match(await teacher.page.locator('h1').textContent(), /ההתקדמות של דנה <b>/);
      assert.strictEqual(await teacher.page.locator('h1 b').count(), 0, 'name is shown as text');
      assert.match(await teacher.page.locator('.sub').first().textContent(), /1 מתוך 15/);
      const rows = teacher.page.locator('.level-item');
      assert.match(await rows.nth(0).textContent(), /✓[\s\S]*95%/);
      assert.match(await rows.nth(1).textContent(), /50%/);
      assert.match(await rows.nth(2).textContent(), /עוד לא/);
      assert.strictEqual(await teacher.page.evaluate(() => localStorage.getItem('mt_route')), null, 'not saved on the teacher device');
      noErrors(errors);
      noErrors(teacher.errors);
      await teacher.close();
      await close();
    });

    test('teacher form: a pre-filled form link goes into the student link, and each training sends a row to it', async () => {
      const FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSdTestFormId_abcdefghij/viewform?usp=pp_url&entry.1001=a&entry.1002=b&entry.1003=c&entry.1004=d&entry.1005=e';
      const { page, errors, close } = await openPage(vp, 'personal.html');
      const sent = [];
      await page.route('https://docs.google.com/**', route => { sent.push({ url: route.request().url(), body: route.request().postData() }); route.fulfill({ status: 200, body: '' }); });
      await page.locator('.choice button', { hasText: 'אני מורה' }).click();
      await page.locator('#teacherStudent').fill('יואב');
      await page.locator('.form-setup summary').click();
      await page.locator('#teacherForm').fill('https://example.com/not-a-form');
      assert.match(await page.locator('#formStatus').textContent(), /לא מתאים/);
      await page.locator('#teacherForm').fill(FORM);
      assert.match(await page.locator('#formStatus').textContent(), /✓/);
      const card = page.locator('.route-card').filter({ hasText: 'מרווחים בלבד' });
      await card.locator('summary').click();
      const url = await card.locator('.route-url').inputValue();
      assert.match(url, /route=intervals&n=%D7%99%D7%95%D7%90%D7%91&f=1FAIpQLSdTestFormId_abcdefghij~1001\.1002\.1003\.1004\.1005$/);
      // התלמיד פותח את הקישור
      await page.goto(url);
      assert.match(await page.locator('.sub').first().textContent(), /המסלול של יואב[\s\S]*נשלחת למורה/);
      await page.locator('.actions .primary', { hasText: 'המשך' }).click();
      await page.waitForURL(/music_theory_exercise_tool\.html/);
      await skipToReport(page);
      for (let i = 0; i < 50 && !sent.length; i++) await page.waitForTimeout(100);
      assert.strictEqual(sent.length, 1, 'one row sent');
      assert.match(sent[0].url, /forms\/d\/e\/1FAIpQLSdTestFormId_abcdefghij\/formResponse$/);
      const row = new URLSearchParams(sent[0].body);
      assert.deepStrictEqual(['1001', '1002', '1003', '1004', '1005'].map(k => row.get('entry.' + k)),
        ['יואב', 'מרווחים בלבד', 'שמיעה, השוואה 1', '0%', '']);
      noErrors(errors);
      await close();
    });

    test('reading: the intervals-only level shows right after level 4', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html?mode=rtrain');
      const names = await page.locator('#trainingPanel .level-item .lv-name').allTextContents();
      assert.deepStrictEqual(names.slice(3, 6), ['רמה 4', 'מרווחים בלבד', 'רמה 5']);
      noErrors(errors);
      await close();
    });
  });
}
