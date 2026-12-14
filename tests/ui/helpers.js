// עזרים משותפים לבדיקות הממשק: שרת מקומי, דפדפן, פתיחת דף עם רישום שגיאות, ומענה נכון בתרגול.
// כל קובץ בדיקות בתיקייה הזאת מקבל שרת ודפדפן משלו (before/after נרשמים כשהקובץ הזה נטען).
// כל בדיקה נכשלת אם בדף נזרקה שגיאת JavaScript.
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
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
// בדיקות האופליין משנות את השרת, ולכן הן בקובץ משלהן (לכל קובץ שרת משלו).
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

module.exports = {
  test, describe, assert, fs, path, ROOT, PARALLEL, VIEWPORTS, openPage, noErrors,
  answerCorrectly, staffPoint, tapStaff, ACC_BTN, writeCorrectly, waitForNextExercise, skipToReport, audioWorks,
  READ_TYPES, EAR_TYPES,
  get base() { return base; },
  setServerDelay(ms) { serverDelayMs = ms; },
};
