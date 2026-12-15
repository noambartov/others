// דפי האתר נטענים, במחשב ובטלפון
// הרצה: node --test tests/ui/pages.test.js
const { test, describe, assert, fs, PARALLEL, VIEWPORTS, openPage, noErrors } = require('./helpers');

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

    test('worksheets: edit opens settings that fit the exercise and rebuilds both pages', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_worksheets_generator.html');
      await page.locator('.btn-generate').click();
      assert.strictEqual(await page.locator('.edit-bar').count(), 0);
      assert.strictEqual(await page.locator('#answersStavesContainer .edit-btn').count(), 0, 'edit only on the student page');
      // מרווחים: תו התחלה ומרווח. שינוי המרווח משנה את הפתרון בדף התשובות
      await page.locator('#stavesContainer .edit-btn').first().click();
      assert.strictEqual(await page.locator('.edit-bar select').count(), 2);
      await page.locator('.edit-bar select[data-k="name"]').selectOption('קווינטה זכה');
      await page.locator('.edit-bar select[data-k="tonic"]').selectOption('0,0');
      const got = await page.evaluate(() => sheetModel[0].ex[0].solutionText + '|' + sheetModel[0].ex[0].groups[0].notes.map(n => n.name).join('-'));
      assert.strictEqual(got, 'קווינטה זכה|דו-סול');
      assert.ok((await page.locator('#answersStavesContainer .solution-text').first().textContent()).includes('קווינטה זכה'));
      // בחירת תרגיל אחר בשורה
      await page.locator('.edit-chip').nth(1).click();
      assert.ok(await page.locator('.edit-chip.on').nth(0).textContent() === '2');
      // כל נושא מקבל שורת הגדרה משלו, ושינוי הגדרה לא שובר את התרגיל
      const res = await page.evaluate(() => {
        const out = {};
        for (const type of ['chords', 'septachords', 'scales', 'notenames', 'modes', 'degrees', 'cadences']) {
          document.getElementById('type_1').value = type;
          onSkillOrTypeChange(1);
          generateSheet();
          setEdit({ row: 0, e: 0, msg: '' });
          const bar = document.querySelector('#stavesContainer .edit-bar');
          const sels = [...bar.querySelectorAll('select')];
          // משנים כל הגדרה לאפשרות הבאה, אחת אחת
          let changed = 0;
          for (const sel of sels) {
            const live = [...document.querySelectorAll('#stavesContainer .edit-bar select')].find(x => x.dataset.k === sel.dataset.k);
            live.selectedIndex = (live.selectedIndex + 1) % live.options.length;
            live.dispatchEvent(new Event('change', { bubbles: true }));
            changed++;
          }
          out[type] = { fields: sels.length, changed, notes: sheetModel[0].ex[0].groups.flatMap(g => g.notes).length, keySig: !!sheetModel[0].ex[0].keySig };
        }
        return out;
      });
      for (const [t, v] of Object.entries(res)) assert.ok(v.keySig || (v.fields >= 2 && v.notes > 0), t + ' ' + JSON.stringify(v));
      await page.locator('#stavesContainer .edit-btn').first().click();
      assert.strictEqual(await page.locator('.edit-bar').count(), 0);
      noErrors(errors);
      await close();
    });

    test('worksheets: every ready-made sheet builds its staves and answers', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_worksheets_generator.html');
      const cards = page.locator('.preset-card');
      const n = await page.evaluate(() => PRESETS.length);
      assert.strictEqual(n, 26, 'there are 26 ready-made sheets in 5 levels');
      assert.strictEqual(await page.locator('.preset-level').count(), 5);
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
      await page.locator('.preset-card', { hasText: 'סולמות מז׳ור ומינור' }).click();
      const scales = await page.evaluate(() => [...document.querySelectorAll('[id^="scales_"] input:checked')].map(c => c.value));
      assert.deepStrictEqual(scales, ['מז׳ור', 'מינור טבעי', 'מז׳ור', 'מינור טבעי', 'מינור הרמוני', 'מינור מלודי']);
      // אפשרויות מיוחדות של דפים מוכנים: בלי היתקים, צליל סופרן, סימני היתק בלבד
      await page.locator('.preset-card', { hasText: 'מרווחים זכים' }).click();
      assert.match(await page.locator('.sum-rest').first().innerText(), /בלי היתקים/);
      await page.locator('.preset-card', { hasText: 'כתיבה מצליל סופרן' }).click();
      assert.strictEqual(await page.evaluate(() => document.getElementById('given_voice_' + document.querySelector('.row-control').id.split('_')[1]).value), 'soprano');
      await page.locator('.preset-card', { hasText: 'סימני היתק ראשונים' }).click();
      assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('[id^="scales_"] input:checked')].map(c => c.value)), Array(4).fill('לפי סימני היתק בלבד'));
      await page.locator('.preset-card', { hasText: 'סולמות מז׳ור ומינור' }).click();
      await page.locator('.row-sum').first().click();
      await page.locator('.row-control:not(.collapsed) .seg button', { hasText: 'כתיבה' }).click();
      await page.locator('.btn-generate').click();
      assert.match(await page.locator('#stavesContainer .exercise-title').first().innerText(), /כתוב/);
      noErrors(errors);
      await close();
    });

    test('worksheets: note names, modes, degrees and cadences are built correctly', async () => {
      const { page, errors, close } = await openPage(vp, 'music_theory_worksheets_generator.html');
      const r = await page.evaluate(() => {
        const key = (quality, letter, acc) => ({ quality, letter, acc, name: '' });
        const out = {};
        out.cV = degreeChord(key('major', 0, 0), 4, 'sol');        // סול מז׳ור
        out.aV = degreeChord(key('minor', 5, 0), 4, 'sol');        // מי מז׳ור (מההרמוני)
        out.aVII = degreeChord(key('minor', 5, 0), 6, 'sol');      // סול# מוקטן
        out.aII = degreeChord(key('minor', 5, 0), 1, 'sol');       // סי מוקטן
        out.cii = degreeChord(key('major', 0, 0), 1, 'fa');
        return {
          cV: [out.cV.numeral, out.cV.notes.map(n => n.name).join()],
          aV: [out.aV.numeral, out.aV.notes.map(n => n.name).join()],
          aVII: [out.aVII.numeral, out.aVII.notes.map(n => n.name).join()],
          aII: out.aII.numeral,
          cii: out.cii.numeral
        };
      });
      assert.deepStrictEqual(r, { cV: ['V', 'סול,סי,רה'], aV: ['V', 'מי,סול♯,סי'], aVII: ['vii°', 'סול♯,סי,רה'], aII: 'ii°', cii: 'ii' });
      for (const name of ['שמות התווים', 'מודוסים', 'דרגות בסולם', 'קדנצות']) {
        await page.locator('.preset-card', { hasText: name }).click();
        for (let k = 0; k < 25; k++) {
          await page.locator('.btn-generate').click();
          const bad = await page.evaluate(() => [...document.querySelectorAll('#stavesContainer .staff-system')].map((sys, i) => {
            const ans = document.querySelectorAll('#answersStavesContainer .staff-system')[i];
            const cells = sys.querySelectorAll('.answer-cell').length;
            const sols = [...ans.querySelectorAll('.solution-text')].filter(e => e.textContent.trim()).length;
            const heads = ans.querySelectorAll('svg path, svg use, svg ellipse').length;
            return cells > 0 && sols === cells && heads > 0 ? null : { i, cells, sols, heads };
          }).filter(Boolean));
          assert.deepStrictEqual(bad, [], name);
        }
      }
      // כתיבה: התלמיד מקבל את השאלה בטקסט, וקדנצה נכתבת בשני אקורדים
      await page.locator('.preset-card', { hasText: 'קדנצות' }).click();
      const prompts = await page.locator('#stavesContainer .staff-system').nth(2).locator('.answer-cell').allInnerTexts();
      assert.ok(prompts.every(t => /^קדנצה (מלאה|חצי|פלגלית|מתעתעת) ב/.test(t.trim())), prompts.join('|'));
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
