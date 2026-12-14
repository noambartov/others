// ספריית מסלולים: רשימת רמות קיימות, בסדר שבו התלמיד עובר אותן. המורה שולח קישור, וההתקדמות נשמרת במכשיר של התלמיד.
// כל רמה בקוד קצר: r = אימון קריאה, e = אימון שמיעה, k = אימון קצב, ואחריו המיקום ברשימת הרמות (מ-0).
// רמות חדשות נוספות רק בסוף הרשימות, אז המיקום של רמה לא משתנה.
(function (root) {
  const range = (p, from, to) => Array.from({ length: to - from + 1 }, (_, i) => p + (from + i));

  const LIST = [
    { id: 'reading', name: 'קריאה למתחילים', who: 'שנה ראשונה, ילדים',
      steps: ['r0', 'r1', 'r2'].concat(range('k', 0, 2)) },
    { id: 'intervals', name: 'מרווחים בלבד', who: 'כל גיל, נושא ממוקד',
      steps: range('e', 16, 25).concat(['e0', 'e1', 'r3', 'r17', 'r11']) },
    { id: 'chords', name: 'אקורדים וסולמות', who: 'אחרי מרווחים',
      steps: range('e', 26, 36).concat(range('e', 2, 4), range('r', 4, 6), ['r12']) },
    { id: 'bagrut', name: 'הרמוניה לבגרות 5 יח״ל', who: 'תיכון, מגמה',
      steps: range('r', 8, 10).concat(range('r', 14, 16), range('e', 7, 15)) },
    { id: 'choir', name: 'שמיעה למקהלה', who: 'זמרים',
      steps: range('e', 16, 20).concat(['e0', 'e43'], range('e', 37, 42), ['e44', 'e45'], range('k', 0, 2)) },
    { id: 'rhythm', name: 'קצב', who: 'כל גיל',
      steps: range('k', 0, 11) },
    { id: 'advanced', name: 'מתקדמים', who: 'תלמידים חזקים',
      steps: ['r7', 'r13', 'e5', 'e6'].concat(range('e', 33, 36)) }
  ];

  const STEP_RE = /^[rek]\d{1,3}$/;
  const parseStep = code => ({ code, kind: code[0], index: +code.slice(1) });

  // המסלול מהקישור: ?route=<id>, ואם המורה הוריד רמות גם &steps=r0.r1.k2
  function fromQuery(search) {
    const q = new URLSearchParams(search);
    const base = LIST.find(r => r.id === q.get('route'));
    if (!base) return null;
    const custom = (q.get('steps') || '').split('.').filter(s => STEP_RE.test(s));
    return { id: base.id, name: base.name, steps: custom.length ? custom : base.steps.slice() };
  }

  function query(route) {
    const base = LIST.find(r => r.id === route.id);
    const same = base && base.steps.join('.') === route.steps.join('.');
    return 'route=' + route.id + (same ? '' : '&steps=' + route.steps.join('.'));
  }

  // המסלול האחרון שנפתח במכשיר הזה, כדי לחזור אליו גם בלי הקישור
  const SAVED_KEY = 'mt_route';
  function save(route) { try { localStorage.setItem(SAVED_KEY, query(route)); } catch (e) {} }
  function saved() {
    try { return fromQuery(localStorage.getItem(SAVED_KEY) || ''); } catch (e) { return null; }
  }

  root.Routes = { LIST, parseStep, fromQuery, query, save, saved };
})(window);
