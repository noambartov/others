// בדיקות ממשק בדפדפן אמיתי (Chromium דרך Playwright), במסך מחשב ובמסך טלפון.
// הרצה: node --test tests/ui.test.js   (או: npm test)
// כל בדיקה נכשלת אם בדף נזרקה שגיאת JavaScript.
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json',
  '.css': 'text/css', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf' };

let server, base, browser;
// השהיה של כל תשובה מהשרת, כדי לבדוק רשת חלשה
let serverDelayMs = 0;

before(async () => {
  server = http.createServer(async (req, res) => {
    if (serverDelayMs) await new Promise(r => setTimeout(r, serverDelayMs));
    const url = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, url === '/' ? 'index.html' : url);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end(); return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
});

after(async () => {
  if (browser) await browser.close();
  if (server) server.close();
});

// בדיקות באותה קבוצה רצות כמה במקביל, כל אחת בהקשר דפדפן נפרד (בלי אחסון משותף).
// בדיקות האופליין משנות את השרת המשותף, ולכן רצות לבד בסוף.
const PARALLEL = { concurrency: Number(process.env.UI_CONCURRENCY) || 4 };

const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 } },
  mobile: { ...devices['iPhone 13'], defaultBrowserType: undefined },
};

// דף חדש עם רישום שגיאות. האתר לא אמור לטעון שום דבר מאתר אחר (גופנים וספריות PDF מאוחסנים באתר),
// ולכן כל בקשה החוצה נחסמת ונרשמת כשגיאה. ה-service worker כבוי כאן ונבדק בנפרד למטה.
// quickTimers: ההמתנה לפני התרגיל הבא אחרי תשובה נכונה מתקצרת פי 10,
// לבדיקות שעוברות על עשרות תרגילים ולא בודקות את התזמון עצמו.
// mic: מיקרופון מדומה. 'voice' = מתנד ששר את הצליל של window.__voice(midi) (null = שקט), 'denied' = אין הרשאה
async function openPage(viewport, file, storage = {}, { serviceWorkers = 'block', quickTimers = false, mic = null } = {}) {
  const { defaultBrowserType, ...opts } = VIEWPORTS[viewport];
  const context = await browser.newContext({ ...opts, locale: 'he-IL', serviceWorkers });
  if (mic) await context.addInitScript(mode => {
    navigator.mediaDevices.getUserMedia = async () => {
      if (mode === 'denied') throw new DOMException('denied', 'NotAllowedError');
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const dest = ctx.createMediaStreamDestination();
      osc.connect(gain);
      gain.connect(dest);
      osc.start();
      window.__voice = midi => {
        if (midi === null) { gain.gain.value = 0; return; }
        osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
        gain.gain.value = 0.3;
      };
      return dest.stream;
    };
  }, mic);
  if (quickTimers) await context.addInitScript(() => {
    const later = window.setTimeout;
    window.setTimeout = (fn, ms, ...args) => later(fn, fn === window.goToNextExercise ? ms / 10 : ms, ...args);
  });
  const errors = [];
  await context.route(url => !url.href.startsWith(base), route => {
    errors.push('request outside the site: ' + route.request().url());
    route.abort();
  });
  await context.addInitScript(items => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v);
  }, storage);
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => { errors.push('unexpected dialog: ' + d.message()); d.dismiss(); });
  page.on('console', m => {
    if (m.type() !== 'error') return;
    errors.push('console: ' + m.text() + (m.location().url ? ' @ ' + m.location().url : ''));
  });
  await page.goto(base + file);
  return { page, context, errors, close: () => context.close() };
}

function noErrors(errors) {
  assert.deepStrictEqual(errors, [], 'errors in page:\n' + errors.join('\n'));
}

// ---------- דפי האתר נטענים ----------
for (const vp of Object.keys(VIEWPORTS)) {
  describe(`pages load (${vp})`, PARALLEL, () => {
    test('home page links to every section', async () => {
      const { page, errors, close } = await openPage(vp, 'index.html');
      for (const href of ['music_theory_exercise_tool.html', 'music_theory_worksheets_generator.html', 'rhythm_practice.html', 'personal.html']) {
        assert.ok(await page.locator(`a[href*="${href}"]`).count() > 0, 'missing link to ' + href);
      }
      noErrors(errors);
      await close();
    });

    test('five quick taps on the footer mark this device as the owner, and five more undo it', async () => {
      for (const file of ['index.html', 'music_theory_exercise_tool.html', 'rhythm_practice.html']) {
        const { page, errors, close } = await openPage(vp, file);
        const footer = page.locator('footer');
        const owner = () => page.evaluate(() => localStorage.getItem('visit-counter-owner'));
        // הקשה על הקישור לא נספרת
        await page.evaluate(() => document.querySelector('footer a').addEventListener('click', e => e.preventDefault()));
        for (let i = 0; i < 5; i++) await footer.locator('a').click();
        assert.strictEqual(await owner(), null, file + ': taps on the link do not count');
        for (let i = 0; i < 4; i++) await footer.click({ position: { x: 3, y: 3 } });
        assert.strictEqual(await owner(), null, file + ': four taps are not enough');
        await footer.click({ position: { x: 3, y: 3 } });
        assert.strictEqual(await owner(), '1', file + ': marked');
        await page.locator('.owner-note', { hasText: 'סומן כשלך' }).waitFor();
        for (let i = 0; i < 5; i++) await footer.click({ position: { x: 3, y: 3 } });
        assert.strictEqual(await owner(), null, file + ': unmarked');
        await page.locator('.owner-note', { hasText: 'הסימון בוטל' }).waitFor();
        noErrors(errors);
        await close();
      }
    });

    test('worksheets: generate a sheet and the answers page', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_worksheets_generator.html');
      await page.locator('.btn-generate').click();
      await page.waitForFunction(() => document.getElementById('stavesContainer').children.length > 0
        && document.getElementById('answersStavesContainer').children.length > 0);
      await page.locator('.btn-answers').click();
      const download = page.waitForEvent('download', { timeout: 30000 });
      await page.locator('.btn-pdf').click();
      const file = await (await download).path();
      assert.ok(fs.readFileSync(file).subarray(0, 5).toString() === '%PDF-', 'a PDF was downloaded');
      noErrors(errors);
      await close();
    });

    test('worksheets: every ready-made sheet builds its staves and answers', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_worksheets_generator.html');
      const cards = page.locator('.preset-card');
      const n = await page.evaluate(() => PRESETS.length);
      assert.ok(n >= 6, 'there are ready-made sheets');
      for (let i = 0; i < n; i++) {
        await cards.nth(i).click();
        const r = await page.evaluate(i => ({
          rows: document.querySelectorAll('.row-control').length,
          collapsed: document.querySelectorAll('.row-control.collapsed').length,
          staves: document.getElementById('stavesContainer').children.length,
          answers: document.getElementById('answersStavesContainer').children.length,
          expected: PRESETS[i].rows.length,
          title: document.querySelector('#worksheet-a4 .sheet-title').textContent === PRESETS[i].name
        }), i);
        assert.deepStrictEqual(r, { rows: r.expected, collapsed: r.expected, staves: r.expected, answers: r.expected, expected: r.expected, title: true });
      }
      // דף מוכן נשאר עריך: הסולמות במפתח סול ופה עד 4 היתקים
      await cards.nth(4).click();
      const scales = await page.evaluate(() => [...document.querySelectorAll('[id^="scales_"] input:checked')].map(c => c.value));
      assert.deepStrictEqual(scales, ['מז׳ור', 'מינור טבעי', 'מז׳ור', 'מינור טבעי', 'מינור הרמוני', 'מינור מלודי']);
      await page.locator('.row-sum').first().click();
      await page.locator('.row-control:not(.collapsed) .seg button', { hasText: 'כתיבה' }).click();
      await page.locator('.btn-generate').click();
      assert.match(await page.locator('#stavesContainer .exercise-title').first().innerText(), /כתוב/);
      noErrors(errors);
      await close();
    });

    test('worksheets: a sheet from my mistakes, and 3 versions for a class', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_worksheets_generator.html');
      const mine = page.locator('.preset-card.mine');
      assert.ok(await mine.isDisabled(), 'no practice yet, so no sheet from mistakes');
      // טעויות מהתרגול: טרצה קטנה (קריאה), מינור (שמיעה), וכתיבת סולם מינור הרמוני. קווינטה זכה תוקנה שלוש פעמים ברצף
      await page.evaluate(() => {
        const hist = [
          { k: 'read:intervals', i: 'טרצה קטנה', ok: false, c: 'טרצה גדולה' },
          { k: 'ear:chords', i: 'מינור', ok: false },
          { k: 'read:write', i: 'סולמות: מינור הרמוני', ok: false },
          { k: 'read:intervals', i: 'קווינטה זכה', ok: false },
          ...[1, 2, 3].map(() => ({ k: 'read:intervals', i: 'קווינטה זכה', ok: true })),
          { k: 'rhythm:tap', i: 'משהו', ok: false }
        ];
        localStorage.setItem('mt_rewards', JSON.stringify({ hist }));
        renderPresets();
      });
      assert.match(await mine.innerText(), /3 דברים/);
      await mine.click();
      const r = await page.evaluate(() => ({
        rows: [...document.querySelectorAll('.row-control')].map(row => {
          const id = row.id.split('_')[1];
          const type = document.getElementById('type_' + id).value;
          return type + ':' + document.getElementById('skill_' + id).value + ':' +
            [...document.querySelectorAll(`#${type}_${id} input:checked`)].map(c => c.value).join('+');
        }),
        staves: document.getElementById('stavesContainer').children.length
      }));
      assert.deepStrictEqual(r.rows, ['intervals:id:טרצה קטנה', 'intervals:write:טרצה קטנה',
        'chords:id:מינור יסודי+מינור היפוך ראשון+מינור היפוך שני', 'chords:write:מינור יסודי+מינור היפוך ראשון+מינור היפוך שני',
        'scales:write:מינור הרמוני']);
      assert.strictEqual(r.staves, 5);

      // 3 גרסאות: שישה עמודים ב-PDF, והדף על המסך חוזר לכותרת הרגילה
      const download = page.waitForEvent('download', { timeout: 60000 });
      await page.locator('.btn-versions').click();
      const file = await (await download).path();
      const pdf = fs.readFileSync(file).toString('latin1');
      assert.strictEqual((pdf.match(/\/Type \/Page[^s]/g) || []).length, 6, 'six pages');
      assert.strictEqual(await page.locator('#sheetEyebrow').innerText(), 'דף תרגול');
      noErrors(errors);
      await close();
    });

    test('calculator: every tab calculates', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_algorythm.html');
      const tabs = page.locator('.tab-btn');
      for (let i = 0; i < await tabs.count(); i++) {
        await tabs.nth(i).click();
        await page.locator('.calc-btn:visible').first().click();
      }
      noErrors(errors);
      await close();
    });
  });
}

// ---------- תרגול: כל סוג תרגיל נטען, מנגן ומקבל תשובה נכונה ----------

// לוחץ על התשובה הנכונה כמו משתמש, לפי התרגיל שעל המסך
async function answerCorrectly(page) {
  // התרגיל הנוכחי נשמר בצד: אם הוא נפתר והתרגיל הבא כבר הגיע, לא עונים על החדש בטעות
  const ex = await page.evaluate(() => (window.__answering = currentExercise, {
    type: currentExercise.type,
    name: currentExercise.keySig ? currentExercise.answers[0].struct.name : currentExercise.struct ? currentExercise.struct.name : null,
    inversion: currentExercise.inversion,
    keySig: !!currentExercise.keySig,
    root: currentExercise.keySig ? { nameIndex: currentExercise.answers[0].nameIndex, acc: currentExercise.answers[0].acc }
      : currentExercise.notes[0] && { nameIndex: currentExercise.notes[0].nameIndex, acc: currentExercise.notes[0].acc },
    note: currentExercise.correctNote && { nameIndex: currentExercise.correctNote.nameIndex, acc: currentExercise.correctNote.acc },
    task: currentExercise.task || null,
    answer: currentExercise.answer,
    write: currentExercise.write || null,
  }));
  const click = sel => page.locator(sel).click();
  const acc = (prefix, a) => a < 0 ? click(`#${prefix}Flat`) : a > 0 ? click(`#${prefix}Sharp`) : null;

  if (ex.type === 'melody') {
    // מוחקים צלילים שגויים, ואז כותבים את השאר לפי הסדר
    const rest = await page.evaluate(() => {
      const e = currentExercise;
      const ok = e.entered.findIndex((d, i) => d !== e.degs[i]);
      if (ok >= 0) e.entered = e.entered.slice(0, ok);
      return e.degs.slice(e.entered.length);
    });
    for (const d of rest) await click(`#melodyButtons .opt-btn[data-deg="${d}"]`);
  } else if (ex.task) {
    await click(`#optionsButtons .opt-btn[data-value="${ex.answer}"]`);
  } else if (ex.write) {
    await writeCorrectly(page);
  } else if (ex.type === 'progressions') {
    const q = await page.evaluate(() => ({ kind: currentExercise.kind, tokens: currentExercise.prog.tokens, ending: currentExercise.prog.ending }));
    if (q.kind === 'cad') await click(`#progButtons .opt-btn[data-name="${await page.evaluate(e => HarmonyCore.CADENCES[e], q.ending)}"]`);
    else {
      // כותבים בכל משבצת פתוחה את האקורד הנכון, ואז "בדיקה"
      for (let i = await page.evaluate(() => progIndex); i >= 0; i = await page.evaluate(() => progIndex)) {
        await click(`#progButtons .opt-btn[data-token="${q.tokens[i]}"]`);
      }
      await click('#progSub .prog-check');
    }
  } else if (ex.type === 'note_id') {
    await acc('acc', ex.note.acc);
    await page.locator('#noteNameButtons .opt-btn').nth(ex.note.nameIndex).click();
  } else if (ex.type === 'chords' || ex.type === 'septachords') {
    const type = page.locator(`#chordTypeButtons .opt-btn[data-name="${ex.name}"]`);
    if (await type.isVisible()) await type.click();
    const inv = page.locator(`#chordInvButtons .opt-btn[data-inv="${ex.inversion}"]`);
    const open = await page.evaluate(() => currentExercise === window.__answering && !exerciseSolved);
    if (open && await inv.isVisible()) await inv.click();
  } else if (ex.type === 'scales' || ex.type === 'modes' || ex.keySig) {
    if (await page.locator('#modeNoteNameButtons').isVisible()) {
      await acc('modeAcc', ex.root.acc);
      await page.locator('#modeNoteNameButtons .opt-btn').nth(ex.root.nameIndex).click();
    }
    await click(`#modeTypeButtons .opt-btn[data-name="${ex.name}"]`);
  } else {
    await click(`#optionsButtons .opt-btn[data-name="${ex.name}"]`);
  }
  await page.waitForFunction(() => (document.getElementById('feedback').classList.contains('success') && exerciseSolved)
    || currentExercise !== window.__answering);
}

// כתיבה על החמשה: נקודה במסך לשורה בחמשה (x ביחידות של ה-SVG)
async function staffPoint(page, x, line) {
  return page.evaluate(([x, line]) => {
    const svg = document.getElementById('staffSvg');
    const p = svg.createSVGPoint();
    p.x = x;
    p.y = 66 - line * 4;
    const s = p.matrixTransform(svg.getScreenCTM());
    return { x: s.x, y: s.y };
  }, [x, line]);
}

async function tapStaff(page, x, line) {
  const pt = await staffPoint(page, x, line);
  await page.mouse.click(pt.x, pt.y);
}

const ACC_BTN = acc => `#writeAccBtns [data-acc="${acc}"]`;

async function writeCorrectly(page) {
  const t = await page.evaluate(() => ({ kind: currentExercise.write, target: currentExercise.target.map(n => ({ line: n.absLine, acc: n.acc })) }));
  if (t.kind === 'scales') {
    for (let k = 1; k < t.target.length; k++) {
      const col = await page.evaluate(() => writeCols);
      await tapStaff(page, col.x + k * col.step, t.target[k].line);
      await page.locator(ACC_BTN(t.target[k].acc)).click();
    }
  } else {
    // מוחקים מה שכבר נכתב, וכותבים מהצליל העליון למטה (כך לחיצה לא נופלת על צליל קיים)
    while (await page.evaluate(() => writeNotes.length)) await page.locator('#writeMoveBtns button', { hasText: 'מחיקה' }).click();
    for (const n of t.target.slice(1).reverse()) {
      await tapStaff(page, 100, n.line);
      await page.locator(ACC_BTN(n.acc)).click();
    }
  }
  await page.locator('#writeSub .prog-check').click();
}

// אחרי תשובה נכונה מגיע תרגיל חדש (ואם נפתח שיר חדש באוסף, ממשיכים ממנו)
async function waitForNextExercise(page) {
  await page.waitForFunction(() => {
    const dlg = document.getElementById('rewardDialog');
    return !exerciseSolved || (dlg && !dlg.hidden);
  }, null, { timeout: 8000 });
  if (await page.locator('#rewardDialog:not([hidden])').count()) {
    await page.locator('#rewardDialog .primary').click();
    await page.waitForFunction(() => !exerciseSolved, null, { timeout: 8000 });
  }
}

// דילוג לסוף השלב והצגת הדוח. אם נפתח שיר חדש באוסף, מחכים לחלון שלו וסוגרים אותו
// (בבדיקות המהירות התרגיל הבא היה מגיע לפני החלון, והחלון היה מסתיר אותו).
async function skipToReport(page) {
  const count = () => page.evaluate(() => Object.keys(Rewards._load().unlocked).length);
  const before = await count();
  await page.evaluate(() => { training.index = training.plan.length; goToNextExercise(); });
  if (await count() > before) {
    await page.locator('#rewardDialog:not([hidden]) .primary').click();
  }
}

async function audioWorks(page) {
  return page.evaluate(async () => {
    const ctx = getAudioContext();
    if (ctx.state !== 'running') await ctx.resume();
    return ctx.state;
  });
}

const READ_TYPES = ['note_id', 'intervals', 'chords', 'septachords', 'scales', 'modes', 'degrees', 'cadences', 'keysigs', 'write', 'progressions'];
const EAR_TYPES = ['intervals', 'chords', 'septachords', 'scales', 'modes', 'progressions', 'degrees', 'melody'];

for (const vp of Object.keys(VIEWPORTS)) {
  describe(`practice (${vp})`, PARALLEL, () => {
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

    test('reading step-by-step training: tabs, every level, report by clef', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html?mode=read', {}, { quickTimers: true });
      assert.ok(await page.locator('#modeTabs button[data-mode="read"]').isVisible(), 'read free tab');
      assert.ok(!(await page.locator('#modeTabs button[data-mode="train"]').isVisible()), 'ear tabs hidden in reading');
      await page.locator('#modeTabs button[data-mode="rtrain"]').click();
      const levels = page.locator('#trainingPanel .level-item');
      const n = await levels.count();
      assert.strictEqual(n, 18);
      assert.match(await page.locator('#trainingPanel h2').textContent(), /אימון קריאה/);
      for (let i = 0; i < n; i++) {
        await page.evaluate(lv => startTraining(lv), i);
        // כל תרגיל ברמה מוצג על החמשה ונענה
        for (let k = 0; k < 3; k++) {
          assert.strictEqual(await page.evaluate(() => document.getElementById('displayMode').value), 'both');
          await answerCorrectly(page);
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
      assert.strictEqual(hist.length, 18);
      assert.strictEqual(await page.evaluate(() => localStorage.getItem('mt_training_history')), null, 'ear history untouched');
      assert.ok(await page.evaluate(() => Rewards._load().passed.includes('read:0')));
      // לוח השלבים מראה את השיא
      await page.locator('#trainingPanel button', { hasText: 'כל הרמות' }).click();
      assert.match(await levels.first().textContent(), /שיא 100%/);
      noErrors(errors);
      await close();
    });

    test('melodic dictation: first note given, a wrong note is marked and fixed from there, help writes the next note', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html', { mt_app_mode: 'ear' });
      await page.locator('#exTypeRow button[data-type="melody"]').click();
      for (const stage of ['1', '2', '3']) {
        await page.evaluate(v => { setSettingValue('melodyStageSelect', v); goToNextExercise(); }, stage);
        const ex = await page.evaluate(() => ({ degs: currentExercise.degs, choices: currentExercise.choices, minor: currentExercise.tkey.mode === 'minor' }));
        assert.ok(ex.degs.length >= 3 && ex.degs.length <= 6, 'length');
        assert.ok(ex.degs.every(d => ex.choices.includes(d)), 'every note has a button');
        assert.ok(ex.degs.every((d, i) => !i || Math.abs(d - ex.degs[i - 1]) <= 4 && d !== ex.degs[i - 1]), 'steps and small leaps');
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
      assert.ok(names.every(n => /מנגינה/.test(n)), 'only dictation stages');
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
      const student = await openPage(vp, link.replace(base, ''));
      assert.strictEqual(await student.page.evaluate(() => currentExercise.type), 'chords');
      noErrors(student.errors);
      await student.close();
    });
  });
}

// ---------- תרגול מקצב ----------
for (const vp of Object.keys(VIEWPORTS)) {
  describe(`rhythm practice (${vp})`, PARALLEL, () => {
    test('dictation: play and pick the right bar', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html?answer=choose');
      await page.locator('#kindRow button[data-kind="dictation"]').click();
      await page.locator('#bigPlay').click();
      const i = await page.evaluate(() => cur.d.correct);
      await page.locator(`#tiles .tile[data-i="${i}"]`).click();
      assert.ok(await page.locator('#tiles .tile.correct').count() === 1, 'marked correct');
      noErrors(errors);
      await close();
    });

    // לוחצים על התאים של התשובה, פעמה אחר פעמה (עם קשת כשצריך)
    async function writeAnswer(page, upto) {
      const plan = await page.evaluate(() => {
        const out = [];
        cur.d.answer.bars.forEach(bar => bar.forEach(c => out.push({ i: cur.cells.findIndex(x => x.str === c.str), tie: !!c.events[0].tied })));
        return out;
      });
      for (const step of plan.slice(0, upto)) {
        assert.ok(step.i >= 0, 'cell in the pad');
        if (step.tie) await page.locator('#tieBtn').click();
        await page.locator(`#cellPad .cell-btn[data-i="${step.i}"]`).click();
      }
      return plan.length;
    }

    test('dictation by writing: write the beats, check, right', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html?ex=dictation&level=3');
      assert.ok(await page.locator('#cellPad .cell-btn').count() >= 4, 'cells to pick');
      assert.strictEqual(await page.locator('#writeScore svg rect[stroke-dasharray]').count() > 0, true, 'empty beats shown');
      await writeAnswer(page);
      await page.locator('#actions button', { hasText: 'בדיקה' }).click();
      assert.strictEqual(await page.locator('#prompt').textContent(), 'נכון');
      assert.match(await page.locator('#score').textContent(), /^1 מתוך 1/);
      noErrors(errors);
      await close();
    });

    test('dictation by writing: a wrong beat is marked and can be fixed', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html?ex=dictation&level=2&parts=q,8');
      // כותבים הכל הפסקות רבע: לפחות פעמה אחת לא נכונה
      const rest = await page.evaluate(() => cur.cells.findIndex(c => c.str === 'Rq'));
      const beats = await page.evaluate(() => cur.d.answer.bars.length * R.METERS[cur.d.answer.meter].beats);
      for (let k = 0; k < beats; k++) await page.locator(`#cellPad .cell-btn[data-i="${rest}"]`).click();
      await page.locator('#actions button', { hasText: 'בדיקה' }).click();
      assert.match(await page.locator('#prompt').textContent(), /לא נכונ/);
      assert.ok(await page.locator('#writeScore svg rect[fill="#ececec"]').count() >= 1, 'wrong beat shaded');
      assert.strictEqual(await page.locator('#score').textContent(), '0 מתוך 1');
      await page.locator('#actions button', { hasText: 'תיקון' }).click();
      assert.ok(await page.evaluate(() => cur.entries.length) < beats, 'entries removed from the wrong beat');
      noErrors(errors);
      await close();
    });

    test('dictation by writing: help writes the next beat, then shows the answer', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html?ex=dictation&level=1');
      await page.locator('#actions button', { hasText: 'עזרה' }).click();
      await page.locator('#actions button', { hasText: 'רמז נוסף' }).click();
      assert.strictEqual(await page.evaluate(() => cur.entries.length), 1, 'one beat written');
      await page.locator('#actions button', { hasText: 'תשובה' }).click();
      assert.ok(await page.locator('.cmp-label', { hasText: 'מה שהושמע' }).isVisible());
      assert.strictEqual(await page.locator('#score').textContent(), '0 מתוך 1');
      noErrors(errors);
      await close();
    });

    test('dictation by writing: ties from the previous beat', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html?ex=dictation&level=3&parts=q,8,tie');
      for (let k = 0; k < 20; k++) {
        if (await page.evaluate(() => R.flatten(cur.d.answer).some(e => e.tie))) break;
        await page.evaluate(() => newExercise(false));
      }
      await writeAnswer(page);
      await page.locator('#actions button', { hasText: 'בדיקה' }).click();
      assert.strictEqual(await page.locator('#prompt').textContent(), 'נכון');
      noErrors(errors);
      await close();
    });

    test('complete the bar: pick the missing symbol', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html');
      await page.locator('#kindRow button[data-kind="complete"]').click();
      const i = await page.evaluate(() => cur.c.correct);
      await page.locator(`#tiles .tile[data-i="${i}"]`).click();
      assert.ok(await page.locator('#tiles .tile.correct').count() === 1, 'marked correct');
      noErrors(errors);
      await close();
    });

    test('meter by ear: no metronome, a wrong pick, then the right one', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html');
      await page.locator('#kindRow button[data-kind="meter"]').click();
      assert.ok(!(await page.locator('#metroSetting').isVisible()), 'metronome setting hidden');
      await page.locator('#bigPlay').click();
      const q = await page.evaluate(() => ({ answer: cur.q.answer, options: cur.q.options }));
      const wrong = q.options.find(m => m !== q.answer);
      await page.locator(`#tiles .tile[data-m="${wrong}"]`).click();
      assert.ok(await page.locator('#tiles .tile.wrong').count() === 1, 'marked wrong');
      await page.locator(`#tiles .tile[data-m="${q.answer}"]`).click();
      assert.ok(await page.locator('#tiles .tile.correct').count() === 1, 'marked correct');
      assert.match(await page.locator('#prompt').textContent(), /נכון/);
      noErrors(errors);
      await close();
    });

    test('dictation: a right answer moves on by itself', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html?answer=choose');
      await page.locator('#kindRow button[data-kind="dictation"]').click();
      await page.evaluate(() => { window.__firstEx = cur.d; });
      const i = await page.evaluate(() => cur.d.correct);
      await page.locator(`#tiles .tile[data-i="${i}"]`).click();
      // התשובה הראשונה פותחת שיר באוסף: סוגרים אותו, והתרגול ממשיך לבד
      await page.locator('#rewardDialog').waitFor({ state: 'visible', timeout: 3000 });
      await page.evaluate(() => Rewards.closeUnlock());
      await page.waitForFunction(() => cur.d !== window.__firstEx, null, { timeout: 4000 });
      assert.strictEqual(await page.locator('#score').textContent(), '1 מתוך 1');
      noErrors(errors);
      await close();
    });

    test('dictation: stepped help, then the answer, not counted as right', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html?answer=choose');
      await page.locator('#kindRow button[data-kind="dictation"]').click();
      await page.locator('#actions button', { hasText: 'עזרה' }).click();
      await page.locator('#actions button', { hasText: 'רמז נוסף' }).click();
      assert.strictEqual(await page.locator('#tiles .tile.hint-out').count(), 2, 'two options left');
      await page.locator('#actions button', { hasText: 'תשובה' }).click();
      assert.strictEqual(await page.locator('#tiles .tile.correct').count(), 1);
      assert.strictEqual(await page.locator('#score').textContent(), '0 מתוך 1');
      noErrors(errors);
      await close();
    });

    test('complete the bar: help shows beat numbers and what is missing', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html');
      await page.locator('#kindRow button[data-kind="complete"]').click();
      await page.locator('#actions button', { hasText: 'עזרה' }).click();
      assert.ok(await page.locator('#bar svg text', { hasText: '1' }).count() >= 1, 'beat numbers');
      await page.locator('#actions button', { hasText: 'רמז נוסף' }).click();
      assert.match(await page.locator('#prompt').textContent(), /חסר/);
      noErrors(errors);
      await close();
    });

    test('read and tap: help adds counting under the notes', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html');
      await page.locator('#kindRow button[data-kind="tap"]').click();
      await page.locator('#actions button', { hasText: 'עזרה' }).click();
      assert.ok(await page.locator('.score-view svg text').count() >= 2, 'counting shown');
      await page.locator('#actions button', { hasText: 'ניסיון איטי' }).click();
      assert.equal(await page.locator('#actions button', { hasText: 'ניסיון איטי' }).count(), 0, 'last help step used');
      await page.locator('#tapPad').click();
      await page.evaluate(() => finishTap());
      assert.ok(await page.locator('.summary').isVisible());
      noErrors(errors);
      await close();
    });

    test('no duplicate play buttons: dictation plays only from the big button', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html?ex=dictation');
      for (const answer of ['choose', 'write']) {
        await page.goto(page.url().split('?')[0] + '?ex=dictation&answer=' + answer);
        await page.locator('#bigPlay').waitFor();
        assert.equal(await page.locator('#actions button', { hasText: 'השמע' }).count(), 0, answer);
      }
      noErrors(errors);
      await close();
    });

    test('syllables switch shows konnakol under the notes in every exercise', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html?answer=choose');
      await page.locator('#settingsBox summary').click();
      await page.locator('#sylSeg button', { hasText: 'להציג' }).first().click();
      assert.ok(await page.locator('#tiles svg text', { hasText: 'ta' }).count() >= 4, 'dictation options');
      await page.locator('#kindRow button[data-kind="complete"]').click();
      assert.ok(await page.locator('#bar svg text', { hasText: 'ta' }).count() >= 1, 'complete the bar');
      await page.locator('#kindRow button[data-kind="tap"]').click();
      assert.ok(await page.locator('.score-view svg text', { hasText: 'ta' }).count() >= 1, 'read and tap');
      noErrors(errors);
      await close();
    });

    test('levels and components: level sets its tempo, components toggle, one basic value stays', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html');
      await page.locator('#settingsBox summary').click();
      await page.locator('#levelSeg button[data-v="4"]').click();
      assert.ok((await page.locator('#tempoSeg button.active').textContent()).includes('90'));
      await page.locator('#partsSeg button[data-v="8"]').click();
      await page.locator('#partsSeg button[data-v="tie"]').click();
      assert.match(await page.locator('#levelLine').textContent(), /שמיניות, קשתות/);
      // מורידים חצאים ורבעים: השמיניות נשארות, ואי אפשר להוריד את הערך הרגיל האחרון
      await page.locator('#partsSeg button[data-v="h"]').click();
      await page.locator('#partsSeg button[data-v="q"]').click();
      await page.locator('#partsSeg button[data-v="8"]').click();
      assert.strictEqual(await page.locator('#partsSeg button.active').count(), 2);
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('mt_rhythm_settings')).parts);
      assert.deepStrictEqual(saved, ['8', 'tie']);
      noErrors(errors);
      await close();
    });

    test('rhythm step-by-step training: pick a step, 12 mixed exercises, report, free settings kept', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html?answer=choose');
      await page.locator('#modeTabs button[data-mode="train"]').click();
      const steps = page.locator('#trainingPanel .level-item');
      assert.strictEqual(await steps.count(), 12);
      await steps.nth(1).click();
      assert.match(await page.locator('#score').textContent(), /1 מתוך 12/);
      assert.match(await page.locator('#levelLine').textContent(), /שלב 2/);
      for (let i = 0; i < 12; i++) {
        // הכתבה: עונים נכון; השאר: מדלגים (נספר כטעות)
        const isDict = await page.evaluate(() => cur.kind === 'dictation');
        if (isDict) await page.locator(`#tiles .tile[data-i="${await page.evaluate(() => cur.d.correct)}"]`).click();
        await page.evaluate(() => trainingNext(false));
      }
      assert.ok(await page.locator('.report-score').isVisible(), 'report shown');
      assert.match(await page.locator('#trainingPanel').textContent(), /לפי סוג תרגיל[\s\S]*לפי מרכיב/);
      assert.match(await page.locator('#trainingPanel').textContent(), /42%/);
      assert.deepStrictEqual(await page.evaluate(() => [state.level, state.parts.join(), state.tempo]), [1, 'h,q', 60], 'free settings back');
      const hist = await page.evaluate(() => JSON.parse(localStorage.getItem('mt_rhythm_training_history')));
      assert.strictEqual(hist.length, 1);
      await page.locator('#modeTabs button[data-mode="free"]').click();
      assert.ok(await page.locator('#kindRow').isVisible());
      noErrors(errors);
      await close();
    });

    test('read and tap: start, tap, get a summary', async () => {
      const { page, errors, close } = await openPage(vp, 'rhythm_practice.html');
      await page.locator('#kindRow button[data-kind="tap"]').click();
      await page.locator('#tapPad').click();
      await page.locator('#tapPad').click();
      await page.evaluate(() => finishTap());
      assert.ok(await page.locator('.summary').isVisible(), 'summary shown');
      noErrors(errors);
      await close();
    });
  });
}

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
      await page.goto(base + 'personal.html');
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
      const teacher = await openPage(vp, url.replace(base, ''));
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

// ---------- "על מה לוחצים?" ----------
for (const vp of Object.keys(VIEWPORTS)) {
  describe(`what to tap panel (${vp})`, PARALLEL, () => {
    test('every page: opens, shows more, closes, and stays quiet after the first look', async () => {
      const pages = [['music_theory_exercise_tool.html?mode=read', 'read:intervals'], ['music_theory_exercise_tool.html?mode=ear', 'ear:intervals'],
        ['rhythm_practice.html', 'rhythm:write'], ['music_theory_worksheets_generator.html', 'print']];
      for (const [file, key] of pages) {
        const { page, errors, close } = await openPage(vp, file);
        const link = page.locator('.hp-link');
        await link.waitFor();
        assert.ok(await link.evaluate(el => el.classList.contains('fresh')), file + ': dark before the first look');
        await link.click();
        const card = page.locator('.hp-card');
        assert.ok(await card.isVisible(), file + ': card opens');
        const short = await page.evaluate(k => HelpPanel.TOPICS[k].short, key);
        assert.strictEqual(await card.locator('.hp-short').textContent(), short, file + ': text for this screen');
        await card.locator('.hp-more').click();
        assert.ok(await card.locator('.hp-sec').count() > 0, file + ': more details');
        await card.locator('.hp-close').click();
        assert.ok(await card.isHidden(), file + ': closes');
        assert.ok(!(await link.evaluate(el => el.classList.contains('fresh'))), file + ': grey after the first look');
        noErrors(errors);
        await close();
      }
    });

    test('practice: the text follows the exercise type and the training screen', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_exercise_tool.html?mode=read');
      await page.locator('#exTypeRow button[data-type="chords"]').click();
      await page.locator('.hp-link').click();
      assert.strictEqual(await page.locator('.hp-short').textContent(), await page.evaluate(() => HelpPanel.TOPICS['read:chords'].short));
      await page.keyboard.press('Escape');
      assert.ok(await page.locator('.hp-card').isHidden());
      await page.evaluate(() => setAppMode('train'));
      await page.locator('.hp-link').click();
      assert.strictEqual(await page.locator('.hp-short').textContent(), await page.evaluate(() => HelpPanel.TOPICS['ear:train'].short));
      await page.keyboard.press('Escape');
      await page.evaluate(() => setAppMode('rtrain'));
      assert.ok(await page.locator('.hp-link').isVisible(), 'shown in reading training');
      await page.locator('.hp-link').click();
      assert.strictEqual(await page.locator('.hp-short').textContent(), await page.evaluate(() => HelpPanel.TOPICS['read:train'].short));
      noErrors(errors);
      await close();
    });
  });
}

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
      await page.goto(base + f);
      assert.ok(await page.locator('body').isVisible(), f);
    }
    await page.goto(base + 'music_theory_exercise_tool.html');
    assert.ok(await page.evaluate(() => document.fonts.check('16px Assistant')), 'font available offline');
    await page.locator('#exTypeRow button[data-type="intervals"]').click();
    await page.locator('#playAudioBtn').click();
    assert.ok(await page.evaluate(() => Object.keys(sampleBuffers).length > 0 || sampleLoads.harp), 'harp samples load offline');
    await page.evaluate(() => sampleLoads.harp);
    assert.ok(await page.evaluate(() => !!sampleBuffers.harp), 'harp samples decoded offline');
    await answerCorrectly(page);
    await waitForNextExercise(page);
    // ספריות ה-PDF נטענו גם הן מהעותק השמור
    await page.goto(base + 'music_theory_worksheets_generator.html');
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
    serverDelayMs = 20000;
    try {
      const t0 = Date.now();
      await page.goto(base + 'music_theory_exercise_tool.html', { timeout: 15000 });
      await page.waitForFunction(() => typeof sampleBuffers !== 'undefined' && !!sampleBuffers.harp, null, { timeout: 15000 });
      const ms = Date.now() - t0;
      assert.ok(ms < 7000, 'page and sounds ready in ' + ms + 'ms');
    } finally {
      serverDelayMs = 0;
    }
    noErrors(errors.filter(e => !/version\.json/.test(e)));
    await close();
  });
});
