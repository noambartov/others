// בלי אינטרנט (service worker). משנה את השרת של הקובץ, ולכן בקובץ נפרד
// הרצה: node --test tests/ui/offline.test.js
const h = require('./helpers');
const { test, describe, assert, fs, path, ROOT, openPage, noErrors, answerCorrectly, waitForNextExercise } = h;

// ---------- בלי אינטרנט ----------
describe('offline', () => {
  test('every file the service worker saves ahead exists', () => {
    const src = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const list = JSON.parse(src.match(/const PRECACHE = (\[[\s\S]*?\]);/)[1].replace(/\/\/.*$/gm, '').replace(/'/g, '"').replace(/,\s*\]/, ']'));
    for (const f of list) if (f !== './') assert.ok(fs.existsSync(path.join(ROOT, f)), 'missing ' + f);
    // וכל דף וקובץ JS באתר נמצא ברשימה
    const pages = fs.readdirSync(ROOT).filter(f => /\.html$/.test(f));
    const scripts = ['practice', 'rhythm'].flatMap(d => fs.readdirSync(path.join(ROOT, d)).map(f => d + '/' + f));
    for (const f of [...pages, ...scripts]) assert.ok(list.includes(f), f + ' is not saved for offline use');
  });

  test('after one visit, every page opens and works with no network', async () => {
    const { page, context, errors, close } = await openPage('mobile', 'index.html', { mt_app_mode: 'read' }, { serviceWorkers: 'allow' });
    await page.evaluate(() => Promise.race([navigator.serviceWorker.ready,
      new Promise((_, reject) => setTimeout(() => reject(new Error('no service worker registered')), 10000))]));
    // מחכים שההתקנה תשמור את כל הקבצים, וגם את הכבדים שנשמרים כשהדף רגוע
    const saved = () => page.evaluate(async () => {
      const keys = (await (await caches.open('site-v1')).keys()).map(r => r.url);
      return keys.length >= 45 && keys.some(u => u.endsWith('sounds/harp/D6.mp3')) && keys.some(u => u.endsWith('html2canvas.min.js'));
    });
    for (const t0 = Date.now(); !(await saved());) {
      assert.ok(Date.now() - t0 < 30000, 'files saved for offline use');
      await page.waitForTimeout(250);
    }
    await context.setOffline(true);

    for (const f of ['index.html', 'rhythm_practice.html', 'music_theory_worksheets_generator.html', 'music_theory_algorythm.html']) {
      await page.goto(h.base + f);
      assert.ok(await page.locator('body').isVisible(), f);
    }
    await page.goto(h.base + 'music_theory_exercise_tool.html');
    assert.ok(await page.evaluate(() => document.fonts.check('16px Assistant')), 'font available offline');
    await page.locator('#exTypeRow button[data-type="intervals"]').click();
    await page.locator('#playAudioBtn').click();
    assert.ok(await page.evaluate(() => Object.keys(sampleBuffers).length > 0 || sampleLoads.harp), 'harp samples load offline');
    await page.evaluate(() => sampleLoads.harp);
    assert.ok(await page.evaluate(() => !!sampleBuffers.harp), 'harp samples decoded offline');
    await answerCorrectly(page);
    await waitForNextExercise(page);
    // ספריות ה-PDF נטענו גם הן מהעותק השמור
    await page.goto(h.base + 'music_theory_worksheets_generator.html');
    await page.evaluate(() => loadPdfLibs());
    assert.ok(await page.evaluate(() => !!(window.jspdf && window.html2canvas)), 'PDF libraries offline');
    noErrors(errors.filter(e => !/version\.json/.test(e)));
    await close();
  });

  test('on a very weak network, a visited page opens quickly from the saved copy', async () => {
    const { page, context, errors, close } = await openPage('mobile', 'music_theory_exercise_tool.html', {}, { serviceWorkers: 'allow' });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.evaluate(() => sampleLoads.harp);
    h.setServerDelay(20000);
    try {
      const t0 = Date.now();
      await page.goto(h.base + 'music_theory_exercise_tool.html', { timeout: 15000 });
      await page.waitForFunction(() => typeof sampleBuffers !== 'undefined' && !!sampleBuffers.harp, null, { timeout: 15000 });
      const ms = Date.now() - t0;
      assert.ok(ms < 7000, 'page and sounds ready in ' + ms + 'ms');
    } finally {
      h.setServerDelay(0);
    }
    noErrors(errors.filter(e => !/version\.json/.test(e)));
    await close();
  });
});
