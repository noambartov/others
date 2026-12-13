// לוגיקת הקצב: משקלים, תאי קצב לפי שלבים, יצירת תיבות, הסחות להכתבה, השלמת תיבה,
// בדיקת הקשות וציור תיווי מדויק על קו אחד (SVG). סקריפט רגיל, window.RhythmCore, וגם מודול ל-node.
(function (root) {
  // ===== משכים =====
  // יחידת זמן: 12 יחידות לרבע, כדי שגם שש-עשריות (3) וגם טריולות של שמיניות (4) יהיו שלמות
  const TPQ = 12;
  const BASE = { w: 48, h: 24, q: 12, '8': 6, '16': 3 };

  // 'q. 8' / 'R8 8' / 'T8 8 8' (T = טריולה)
  function parseCell(str) {
    const triplet = str[0] === 'T';
    const s = triplet ? str.slice(1) : str;
    return s.split(' ').map(tok => {
      const rest = tok[0] === 'R';
      let t = rest ? tok.slice(1) : tok;
      const dots = t.endsWith('.') ? 1 : 0;
      if (dots) t = t.slice(0, -1);
      let ticks = BASE[t] * (dots ? 1.5 : 1);
      if (triplet) ticks = ticks * 2 / 3;
      return { type: t, dots, rest, ticks, tuplet: triplet ? 3 : 0 };
    });
  }

  // ===== משקלים =====
  // groups = אורך כל פעמה ביחידות. במשקלים אי-זוגיים הפעמות לא שוות (5/8 = 2+3, 7/8 = 2+2+3).
  // beatTicks = יחידת הטמפו (פעמה; במשקל מורכב רבע מנוקד, באי-זוגי רבע)
  const METERS = {
    '2/4': { num: 2, den: 4, beats: 2, beatTicks: 12, compound: false },
    '3/4': { num: 3, den: 4, beats: 3, beatTicks: 12, compound: false },
    '4/4': { num: 4, den: 4, beats: 4, beatTicks: 12, compound: false },
    '6/8': { num: 6, den: 8, beats: 2, beatTicks: 18, compound: true },
    '9/8': { num: 9, den: 8, beats: 3, beatTicks: 18, compound: true },
    '5/8': { num: 5, den: 8, beats: 2, beatTicks: 12, compound: false, odd: true, groups: [12, 18] },
    '7/8': { num: 7, den: 8, beats: 3, beatTicks: 12, compound: false, odd: true, groups: [12, 12, 18] }
  };
  Object.keys(METERS).forEach(k => {
    const m = METERS[k];
    if (!m.groups) m.groups = new Array(m.beats).fill(m.beatTicks);
    m.groupStarts = m.groups.map((g, i) => m.groups.slice(0, i).reduce((a, b) => a + b, 0));
    m.barTicks = m.groups.reduce((a, b) => a + b, 0);
  });

  // ===== מרכיבים =====
  // התלמיד בוחר אילו ערכים יופיעו. הפסקות של הערכים שנבחרו תמיד זמינות,
  // וערכים עם נקודה נכנסים לבד כשיש את שני הערכים שהם בנויים מהם.
  const PARTS = [
    { id: 'h', name: 'חצאים' }, { id: 'q', name: 'רבעים' }, { id: '8', name: 'שמיניות' },
    { id: '16', name: 'שש-עשריות' }, { id: 'T', name: 'טריולות' }, { id: 'tie', name: 'קשתות' }
  ];
  const DEFAULT_PARTS = ['h', 'q'];
  const BASIC = ['h', 'q', '8', '16'];
  function normParts(parts) {
    const ids = PARTS.map(p => p.id);
    const out = (parts || DEFAULT_PARTS).filter((p, i, a) => ids.includes(p) && a.indexOf(p) === i);
    // צריך לפחות ערך רגיל אחד (טריולות וקשתות לבד לא מספיקות)
    if (!out.some(p => BASIC.includes(p))) out.push(...(out.includes('T') ? ['q'] : DEFAULT_PARTS));
    return ids.filter(id => out.includes(id));
  }

  // ===== רמות =====
  // כל רמה: משקלים, אורך (תיבות), גיוון (כמה דמויות קצב שונות ומה חוזר), וטמפו התחלתי
  // form: מבנה התיבות. אות = דמות של תיבה, A' = A עם שינוי קטן
  const LEVELS = [
    { n: 1, name: 'פשוט וחוזר', meters: ['2/4', '4/4'], tap: 2, other: 1, palette: 2, form: ['A', 'A', "A'", 'A'], tempo: 60 },
    { n: 2, name: 'שלושה רבעים', meters: ['2/4', '3/4', '4/4'], focus: ['3/4'], tap: 2, other: 1, palette: 3, form: ['A', 'B', 'A', 'B'], tempo: 70 },
    { n: 3, name: 'ארבע תיבות', meters: ['2/4', '3/4', '4/4'], tap: 4, other: 2, palette: 4, form: ['A', "A'", 'A', 'B'], tempo: 80 },
    { n: 4, name: 'משקל מורכב', meters: ['2/4', '3/4', '4/4', '6/8', '9/8'], focus: ['6/8', '9/8'], tap: 4, other: 2, palette: 4, form: ['A', "A'", 'A', 'B'], tempo: 90 },
    { n: 5, name: 'גיוון וסינקופות', meters: ['2/4', '3/4', '4/4', '6/8', '9/8'], tap: 4, other: 2, palette: 6, form: ['A', 'B', "A'", 'C'], tempo: 100, sync: true },
    { n: 6, name: 'משקלים אי-זוגיים', meters: ['2/4', '3/4', '4/4', '6/8', '9/8', '5/8', '7/8'], focus: ['5/8', '7/8'], tap: 4, other: 2, palette: 99, form: ['A', 'B', 'C', 'D', 'E', 'F'], tempo: 110, sync: true }
  ];

  // תאי קצב: [תא, המרכיבים שהוא צריך, sync = סינקופה שחוצה פעמה (מרמה 5)]
  const SIMPLE_CELLS = [
    ['q', 'q'], ['Rq', 'q'], ['h', 'h'], ['Rh', 'h'], ['w', 'h'], ['h.', 'h'],
    ['8 8', '8'], ['R8 8', '8'], ['8 R8', '8'],
    ['q. 8', 'q 8'], ['8 q 8', 'q 8', 'sync'],
    ['16 16 16 16', '16'], ['R16 16 16 16', '16'],
    ['8 16 16', '8 16'], ['16 16 8', '8 16'], ['8. 16', '8 16'], ['16 8 16', '8 16'], ['R8 16 16', '8 16'],
    ['T8 8 8', 'T']
  ];
  const COMPOUND_CELLS = [
    ['q.', 'q'], ['Rq.', 'q'], ['q 8', 'q 8'], ['8 q', 'q 8'], ['q R8', 'q 8'], ['h.', 'h'],
    ['8 8 8', '8'], ['R8 8 8', '8'], ['8 8 R8', '8'],
    ['16 16 8 8', '8 16'], ['8 16 16 8', '8 16'], ['8 8 16 16', '8 16'], ['8. 16 8', '8 16'],
    ['16 16 16 16 16 16', '16']
  ];

  function makeCell(str, need, meter) {
    const events = parseCell(str);
    const ticks = events.reduce((a, e) => a + e.ticks, 0);
    const m = METERS[meter];
    let beats = null;
    if (m.odd) beats = ticks === 12 || ticks === 18 ? 1 : null; // תא אחד לכל פעמה
    else if (Number.isInteger(ticks / m.beatTicks)) beats = ticks / m.beatTicks;
    return { str, need: need || '', events, ticks, beats };
  }

  function cellsFor(meter, level, parts) {
    parts = normParts(parts);
    const m = METERS[meter];
    const L = LEVELS[(level || 6) - 1];
    const list = m.odd ? SIMPLE_CELLS.concat(COMPOUND_CELLS) : m.compound ? COMPOUND_CELLS : SIMPLE_CELLS;
    return list.filter(([, need, flag]) => need.split(' ').every(p => parts.includes(p)) && (flag !== 'sync' || L.sync))
      .map(([s, need]) => makeCell(s, need, meter))
      .filter(c => c.beats !== null && c.beats <= m.beats);
  }

  // איפה בתיבה מותר לתא להתחיל, כדי שהכתיבה תראה את הפעמות (כמו שכותבים באמת)
  function allowedStart(meter, cell, start) {
    const m = METERS[meter];
    const len = cell.beats;
    if (start + len > m.beats) return false;
    if (m.odd) return cell.ticks === m.groups[start];
    if (len === 1) return true;
    if (meter === '4/4') {
      if (len === 2) return start % 2 === 0;
      return start === 0;
    }
    if (meter === '3/4') {
      if (cell.str === 'Rh') return false; // בשלושה רבעים כותבים שתי הפסקות רבע
      if (len === 2) return start <= 1;
      return start === 0;
    }
    if (meter === '9/8') return len === 2 ? start <= 1 : start === 0;
    return start === 0;
  }

  const isRestCell = c => c.events.every(e => e.rest);
  const hasNote = c => c.events.some(e => !e.rest);

  function cellWeight(cell) {
    let w = 1;
    if (cell.str === 'w') w = 0.4;
    if (cell.events.some(e => e.rest)) w *= 0.6;
    if (isRestCell(cell)) w *= 0.6;
    if (cell.need.includes(' ')) w *= 1.3;
    return w;
  }

  function pick(list, weights, rnd) {
    const total = weights.reduce((a, b) => a + b, 0);
    let r = rnd() * total;
    for (let i = 0; i < list.length; i++) { r -= weights[i]; if (r <= 0) return list[i]; }
    return list[list.length - 1];
  }

  // כשאין תא מתאים: הפסקה באורך הפעמה
  function restFiller(meter, pos) {
    const c = makeCell(METERS[meter].groups[pos] === 18 ? 'Rq.' : 'Rq', '', meter);
    c.beats = 1;
    return c;
  }

  // ממלא פעמות [from, to) בתיבה בתאים מתוך cells (ואם אין, מתוך backup)
  function fillSpan(meter, cells, from, to, rnd, backup) {
    const out = [];
    let pos = from;
    const fits = c => pos + c.beats <= to && allowedStart(meter, c, pos);
    while (pos < to) {
      let ok = cells.filter(fits);
      if (!ok.length && backup) ok = backup.filter(fits);
      const c = ok.length ? pick(ok, ok.map(cellWeight), rnd) : restFiller(meter, pos);
      out.push(Object.assign({}, c, { start: pos }));
      pos += c.beats;
    }
    return out;
  }

  function restCells(bar) { return bar.filter(isRestCell).length; }
  function cloneBar(bar) { return bar.map(c => Object.assign({}, c, { events: c.events.map(e => Object.assign({}, e)) })); }

  // events בסדר, עם זמן התחלה ביחידות (מתחילת התרגיל)
  function flatten(ex) {
    const out = [];
    const barTicks = METERS[ex.meter].barTicks;
    ex.bars.forEach((bar, b) => {
      let t = b * barTicks;
      bar.forEach((cell, ci) => cell.events.forEach((e, ei) => {
        out.push(Object.assign({}, e, { at: t, bar: b, cell: ci, ev: ei }));
        t += e.ticks;
      }));
    });
    return out;
  }

  // תו שנמשך בקשת (tied) לא מושמע מחדש
  function onsets(ex) {
    return flatten(ex).filter(e => !e.rest && !e.tied).map(e => e.at);
  }
  function signature(ex) { return onsets(ex).join(','); }
  function writtenKey(ex) {
    return ex.bars.map(b => b.map(c => c.str + c.events.map(e => e.tie ? '~' : '').join('')).join('|')).join('||');
  }

  // ===== קשתות =====
  // קשת מחברת את התו האחרון של תא לתו הראשון של התא הבא: מעבר לפעמה או לקו התיבה
  function evSeq(ex) {
    const out = [];
    ex.bars.forEach(bar => bar.forEach(c => c.events.forEach(e => out.push(e))));
    return out;
  }
  function tieCandidates(ex) {
    const list = [];
    ex.bars.forEach((bar, b) => bar.forEach((cell, ci) => {
      let nb = b, nc = ci + 1;
      if (nc >= bar.length) { nb = b + 1; nc = 0; }
      if (nb >= ex.bars.length) return;
      const e = cell.events[cell.events.length - 1];
      const n = ex.bars[nb][nc].events[0];
      if (e.rest || n.rest || e.tuplet || n.tuplet || e.tied || e.tie || n.tie || n.tied) return;
      if (n.type === 'w') return;
      list.push([e, n]);
    }));
    return list;
  }
  function fixTies(ex) {
    const s = evSeq(ex);
    s.forEach((e, i) => {
      if (e.tie && !(s[i + 1] && s[i + 1].tied)) delete e.tie;
      if (e.tied && !(s[i - 1] && s[i - 1].tie)) delete e.tied;
    });
  }
  function addTies(ex, rnd, count) {
    for (let k = 0; k < count; k++) {
      const c = tieCandidates(ex);
      if (!c.length || onsets(ex).length <= 3) return;
      const [e, n] = c[Math.floor(rnd() * c.length)];
      e.tie = true; n.tied = true;
    }
  }

  // ===== גבולות ביצוע =====
  // כדי שכל תרגיל יהיה אפשרי: מרווח מינימלי בין שני צלילים (בשניות), רצף מהיר מוגבל, ואורך מוגבל בהקשה.
  // fast = מרווח של שש-עשרית או טריולה (עד 4 יחידות). fastRun = כמה מרווחים מהירים ברצף, כלומר 5 = שישה תווים מהירים.
  const LIMITS = {
    tap: { minGap: 0.2, fastRun: 5, maxNotes: 24, max16InCell: 4 },
    listen: { minGap: 0.125 },
    minTempo: 40
  };
  function gaps(ex) {
    const o = onsets(ex);
    return o.slice(1).map((t, i) => t - o[i]);
  }
  function fastRun(ex) {
    let run = 0, best = 0;
    gaps(ex).forEach(g => { run = g <= 4 ? run + 1 : 0; best = Math.max(best, run); });
    return best;
  }
  // הטמפו הכי מהיר שבו המרווח הקצר בתרגיל עוד לא קצר מ-minGap (בקפיצות של 5)
  function maxTempo(ex, kind) {
    const g = Math.min(...gaps(ex));
    if (!isFinite(g)) return Infinity;
    const lim = (kind === 'tap' ? LIMITS.tap : LIMITS.listen).minGap;
    const t = g * 60 / (METERS[ex.meter].beatTicks * lim);
    return Math.max(LIMITS.minTempo, Math.floor(t / 5 + 1e-9) * 5);
  }
  function playableTap(ex) {
    return fastRun(ex) <= LIMITS.tap.fastRun && onsets(ex).length <= LIMITS.tap.maxNotes;
  }

  // ===== יצירת תרגיל =====
  function viableMeter(meter, level, parts) {
    const m = METERS[meter];
    const cells = cellsFor(meter, level, parts).filter(hasNote);
    if (m.odd) return [...new Set(m.groups)].every(len => cells.some(c => c.ticks === len));
    return cells.some(c => allowedStart(meter, c, 0));
  }
  function chooseMeter(L, parts, rnd) {
    let list = L.meters.filter(mt => viableMeter(mt, L.n, parts));
    if (!list.length) list = L.meters;
    const focus = (L.focus || []).filter(mt => list.includes(mt));
    if (focus.length && rnd() < 0.5) list = focus;
    return list[Math.floor(rnd() * list.length)];
  }
  function barsFor(L, meter, kind, rnd) {
    let n = kind === 'tap' ? L.tap : L.other;
    if (Array.isArray(n)) n = n[0] + Math.floor(rnd() * (n[1] - n[0] + 1));
    if (METERS[meter].beats <= 2 && n < 4) n *= 2;
    return n;
  }

  // דמויות הקצב של התרגיל: קודם תא לכל מרכיב שנבחר (כדי שכולם יופיעו), ואז עוד עד הגודל של הרמה
  function choosePalette(pool, size, parts, rnd) {
    const notes = pool.filter(hasNote);
    const pal = [];
    const order = parts.filter(p => p !== 'tie').map(p => ({ p, r: rnd() })).sort((a, b) => a.r - b.r).map(x => x.p);
    order.forEach(p => {
      if (pal.length >= size) return;
      const cand = notes.filter(c => !pal.includes(c) && c.need.split(' ').includes(p));
      if (cand.length) pal.push(pick(cand, cand.map(cellWeight), rnd));
    });
    while (pal.length < size) {
      const cand = notes.filter(c => !pal.includes(c));
      if (!cand.length) break;
      pal.push(pick(cand, cand.map(cellWeight), rnd));
    }
    return pal;
  }

  // תיבה דומה עם שינוי של תא אחד
  function mutate(meter, bar, use, pool, rnd) {
    const key = b => b.map(x => x.str).join('|');
    for (const src of [use, pool]) {
      for (let t = 0; t < 20; t++) {
        const i = Math.floor(rnd() * bar.length);
        const c = bar[i];
        const repl = fillSpan(meter, src, c.start, c.start + c.beats, rnd, pool);
        const nb = bar.slice(0, i).concat(repl, bar.slice(i + 1));
        if (key(nb) !== key(bar)) return nb;
      }
    }
    return bar;
  }

  function partsUsed(ex) {
    const s = new Set();
    ex.bars.forEach(b => b.forEach(c => c.need.split(' ').forEach(p => p && hasNote(c) && s.add(p))));
    if (evSeq(ex).some(e => e.tie)) s.add('tie');
    return s.size;
  }

  // תרגיל חדש לפי הרמה (משקל, אורך, גיוון) והמרכיבים שנבחרו
  function generate(level, kind, rnd, meter, parts) {
    rnd = rnd || Math.random;
    parts = normParts(parts);
    const L = LEVELS[level - 1];
    meter = meter || chooseMeter(L, parts, rnd);
    let nBars = barsFor(L, meter, kind, rnd);
    let pool = cellsFor(meter, level, parts);
    // בהקשה אין תא של שש שש-עשריות ברצף (אם נשאר משהו אחר)
    if (kind === 'tap') {
      const calm = pool.filter(c => c.events.filter(e => e.type === '16' && !e.rest).length <= LIMITS.tap.max16InCell);
      if (calm.some(hasNote)) pool = calm;
    }
    const rests = pool.filter(isRestCell);
    const beats = METERS[meter].beats;
    const target = Math.min(L.palette, parts.length);
    let best = null, bestScore = -Infinity;
    for (let tries = 0; tries < 50; tries++) {
      // בהקשה, כשכל הדמויות צפופות ואין דרך להישאר בגבול התווים, מקצרים תיבה (לא פחות משתיים)
      if (kind === 'tap' && tries > 0 && tries % 10 === 0 && nBars > 2 && best && onsets(best).length > LIMITS.tap.maxNotes) {
        nBars--; best = null; bestScore = -Infinity;
      }
      const pal = choosePalette(pool, L.palette, parts, rnd);
      const use = pal.concat(rests.filter(c => !pal.includes(c)));
      const made = {};
      const bars = [];
      for (let b = 0; b < nBars; b++) {
        const f = L.form[b % L.form.length];
        if (made[f]) bars.push(made[f]);
        else if (f.length > 1 && made[f[0]]) { made[f] = mutate(meter, made[f[0]], use, pool, rnd); bars.push(made[f]); }
        else { made[f] = fillSpan(meter, use, 0, beats, rnd, pool); bars.push(made[f]); }
      }
      const ex = { meter, level, parts, bars: bars.map(cloneBar) };
      if (parts.includes('tie')) addTies(ex, rnd, Math.max(1, Math.round(nBars / 2)));
      const used = partsUsed(ex);
      const okNotes = onsets(ex).length >= Math.min(2 + nBars, 3 * nBars);
      const okRests = !ex.bars.some(b => restCells(b) > 1 || b.every(isRestCell));
      const okWhole = !ex.bars.some(b => b.length === 1 && b[0].str === 'w') || rnd() < 0.3;
      const okPlay = kind !== 'tap' || playableTap(ex);
      const score = (okPlay ? 200 : 0) + (okNotes ? 100 : 0) + (okRests ? 50 : 0) + (okWhole ? 20 : 0) + used * 5;
      if (score > bestScore) { best = ex; bestScore = score; }
      if (okPlay && okNotes && okRests && okWhole && used >= target) break;
    }
    return best;
  }

  // גרסה דומה עם שינוי קטן (תא אחד או שניים, או קשת), שנשמעת אחרת
  function variant(ex, rnd, avoid) {
    rnd = rnd || Math.random;
    const pool = cellsFor(ex.meter, ex.level, ex.parts);
    for (let tries = 0; tries < 80; tries++) {
      const v = { meter: ex.meter, level: ex.level, parts: ex.parts, bars: ex.bars.map(cloneBar) };
      if (normParts(ex.parts).includes('tie') && rnd() < 0.3) {
        // מוסיפים או מורידים קשת
        const s = evSeq(v);
        const ties = s.filter(e => e.tie);
        if (ties.length && rnd() < 0.5) {
          const e = ties[Math.floor(rnd() * ties.length)];
          delete e.tie; delete s[s.indexOf(e) + 1].tied;
        } else addTies(v, rnd, 1);
      } else {
        const b = Math.floor(rnd() * v.bars.length);
        const bar = v.bars[b];
        const i = Math.floor(rnd() * bar.length);
        let j = i;
        if (rnd() < 0.4 && j + 1 < bar.length) j++;
        const from = bar[i].start, to = bar[j].start + bar[j].beats;
        const repl = cloneBar(fillSpan(ex.meter, pool, from, to, rnd));
        const nb = bar.slice(0, i).concat(repl, bar.slice(j + 1));
        if (restCells(nb) > 1) continue;
        v.bars[b] = nb;
        fixTies(v);
      }
      const sig = signature(v);
      if (onsets(v).length < 2) continue;
      if (avoid.some(a => signature(a) === sig)) continue;
      return v;
    }
    return null;
  }

  // ארבע אפשרויות להכתבה: התשובה ועוד שלוש שנשמעות אחרת
  function dictation(level, rnd, parts, meter) {
    rnd = rnd || Math.random;
    for (let tries = 0; tries < 20; tries++) {
      const ex = generate(level, 'dictation', rnd, meter, parts);
      const opts = [ex];
      let guard = 0;
      while (opts.length < 4 && guard++ < 30) {
        const base = rnd() < 0.75 ? ex : opts[Math.floor(rnd() * opts.length)];
        const v = variant(base, rnd, opts);
        if (v) opts.push(v);
      }
      if (opts.length < 4) continue;
      const order = opts.map((o, k) => ({ o, k, r: rnd() })).sort((a, b) => a.r - b.r);
      return { answer: ex, options: order.map(x => x.o), correct: order.findIndex(x => x.k === 0) };
    }
    return null;
  }

  // ===== אימון לפי שלבים =====
  // כל שלב = רמה + מרכיבים (ולפעמים משקלים וטמפו משלו). אימון = 12 תרגילים מעורבים
  const STEPS = [
    { level: 1, parts: ['h', 'q'], desc: 'רבעים וחצאים' },
    { level: 1, parts: ['h', 'q', '8'], desc: 'נוספות שמיניות' },
    { level: 2, parts: ['h', 'q', '8'], desc: 'שלושה רבעים' },
    { level: 3, parts: ['h', 'q', '8'], desc: 'ארבע תיבות' },
    { level: 3, parts: ['h', 'q', '8', 'tie'], desc: 'קשתות' },
    { level: 3, parts: ['h', 'q', '8', '16', 'tie'], desc: 'שש-עשריות' },
    { level: 4, parts: ['q', '8'], meters: ['6/8', '9/8'], tempo: 60, desc: 'משקל מורכב' },
    { level: 4, parts: ['q', '8', '16'], meters: ['6/8', '9/8'], tempo: 60, desc: 'שש-עשריות במשקל מורכב' },
    { level: 4, parts: ['q', '8', 'T'], meters: ['2/4', '3/4', '4/4'], desc: 'טריולות' },
    { level: 5, parts: ['q', '8', '16', 'tie'], desc: 'גיוון וסינקופות' },
    { level: 6, parts: ['q', '8', '16'], meters: ['5/8', '7/8'], tempo: 100, desc: '5/8 ו-7/8' },
    { level: 6, parts: ['h', 'q', '8', '16', 'T', 'tie'], desc: 'הכל ביחד' }
  ].map((st, i) => Object.assign({ n: i + 1, tempo: LEVELS[st.level - 1].tempo }, st));
  const TRAINING_KINDS = ['dictation', 'dictation', 'dictation', 'dictation', 'dictation',
    'complete', 'complete', 'complete', 'complete', 'tap', 'tap', 'tap'];

  // סדר התרגילים באימון: מעורבב, בלי שתי הקשות ברצף
  function trainingPlan(rnd) {
    rnd = rnd || Math.random;
    for (let t = 0; t < 50; t++) {
      const plan = TRAINING_KINDS.map(k => ({ k, r: rnd() })).sort((a, b) => a.r - b.r).map(x => x.k);
      if (plan.every((k, i) => i === 0 || !(k === 'tap' && plan[i - 1] === 'tap'))) return plan;
    }
    return TRAINING_KINDS.slice();
  }

  // מרכיב של סימן בודד (להשלמת תיבה)
  function symbolPart(sym) {
    const t = (sym[0] === 'R' ? sym.slice(1) : sym).replace('.', '');
    return { w: 'h', h: 'h', q: 'q', '8': '8', '16': '16' }[t];
  }
  // מה יש בתרגיל, לדוח: המרכיבים, "מנוקדים" אם יש ערך עם נקודה
  function exerciseParts(ex) {
    const s = new Set();
    flatten(ex).forEach(e => {
      if (e.tuplet) s.add('T');
      else s.add(symbolPart(e.type));
      if (e.tie) s.add('tie');
      if (e.dots && !e.rest) s.add('dot');
    });
    return PARTS.map(p => p.id).concat(['dot']).filter(id => s.has(id));
  }

  // ===== הכתבה בכתיבה: התלמיד כותב פעמה אחר פעמה =====
  // התאים לבחירה: כל התאים של השלב והמרכיבים, ועוד הפסקה באורך כל סוג פעמה
  function writeCells(meter, level, parts) {
    const pool = cellsFor(meter, level, parts);
    [...new Set(METERS[meter].groups)].forEach(t => {
      const str = t === 18 ? 'Rq.' : 'Rq';
      if (!pool.some(c => c.str === str)) { const c = makeCell(str, '', meter); c.beats = 1; pool.push(c); }
    });
    return pool.map((c, i) => ({ c, i })).sort((a, b) => a.c.beats - b.c.beats || a.i - b.i).map(x => x.c);
  }
  const canTieFrom = c => { const e = c.events[c.events.length - 1]; return !e.rest && !e.tuplet; };
  const canTieTo = c => { const e = c.events[0]; return !e.rest && !e.tuplet && e.type !== 'w'; };

  // מה שנכתב עד עכשיו (entries = [{cell, tie}]) כתרגיל, עם משבצות ריקות בפעמות שנשארו.
  // at = הפעמה הבאה לכתיבה, done = הכל מלא
  function writtenExercise(meter, nBars, entries, slots) {
    const m = METERS[meter];
    const bars = [];
    let b = 0, pos = 0, prev = null;
    entries.forEach(en => {
      const c = Object.assign({}, en.cell, { events: en.cell.events.map(e => Object.assign({}, e)) });
      if (en.tie && prev && canTieFrom(prev) && canTieTo(c)) { prev.events[prev.events.length - 1].tie = true; c.events[0].tied = true; }
      (bars[b] = bars[b] || []).push(c);
      pos += c.beats;
      if (pos >= m.beats) { b++; pos = 0; }
      prev = c;
    });
    const at = { bar: b, beat: pos };
    const done = b >= nBars;
    if (slots !== false) {
      for (let bb = b; bb < nBars; bb++) {
        bars[bb] = bars[bb] || [];
        for (let k = bb === b ? pos : 0; k < m.beats; k++) {
          const t = m.groups[k];
          const ev = { type: 'q', dots: t === 18 ? 1 : 0, rest: true, ticks: t, tuplet: 0, slot: true, active: bb === b && k === pos };
          bars[bb].push({ str: '', slot: true, beats: 1, ticks: t, events: [ev] });
        }
      }
    }
    return { ex: { meter, bars: bars.filter(Boolean) }, at, done };
  }

  // מה שנשמע בכל יחידת זמן: N = תו מתחיל, H = תו נמשך (גם בקשת), R = הפסקה, S = משבצת ריקה
  function soundTicks(ex) {
    const out = [];
    flatten(ex).forEach(e => {
      const n = Math.round(e.ticks);
      for (let k = 0; k < n; k++) out.push(e.slot ? 'S' : e.rest ? 'R' : k === 0 && !e.tied ? 'N' : 'H');
    });
    return out;
  }
  // הפעמות שבהן מה שנכתב נשמע אחרת מהתשובה (פעמות שעוד לא נכתבו לא נבדקות)
  function wrongBeats(answer, written) {
    const m = METERS[answer.meter];
    const a = soundTicks(answer), w = soundTicks(written);
    const out = [];
    answer.bars.forEach((bar, b) => m.groups.forEach((g, k) => {
      const from = b * m.barTicks + m.groupStarts[k];
      const ws = w.slice(from, from + g), as = a.slice(from, from + g);
      if (ws.length < g || ws.includes('S')) return;
      if (ws.join('') !== as.join('')) out.push({ bar: b, beat: k, from: m.groupStarts[k], to: m.groupStarts[k] + g });
    }));
    return out;
  }
  // התא של התשובה שמתחיל בפעמה הזו (לרמז), או null אם שם ממשיך תא קודם
  function answerCellAt(answer, bar, beat) {
    let pos = 0;
    for (const c of answer.bars[bar] || []) {
      if (pos === beat) return { cell: c, tie: !!c.events[0].tied };
      pos += c.beats;
    }
    return null;
  }
  // תא בודד לכפתור הבחירה: בלי הקו ובלי קו התיבה
  function cellSvg(cell, opts) {
    opts = opts || {};
    const sp = opts.sp || 10;
    const R = render({ meter: '4/4', bars: [[cell]] }, { sp, timeSig: false, final: false });
    const body = R.svg.replace(/^<line[^>]*\/>/, '').replace(/<rect[^>]*height="[\d.]+" fill="[^"]*"\/>$/, '');
    const w = R.width - sp * 1.9;
    return `<svg viewBox="${r(sp * 0.1)} ${r(R.y - sp * 4.8)} ${r(w)} ${r(sp * 6.6)}" xmlns="http://www.w3.org/2000/svg" style="height:${opts.height || 52}px;width:auto;max-width:100%;display:block;margin:0 auto">${body}</svg>`;
  }

  // ===== השלמת תיבה =====
  const NOTE_POOL = ['w', 'h.', 'h', 'q.', 'q', '8.', '8', '16'];
  const REST_POOL = ['Rh', 'Rq.', 'Rq', 'R8', 'R16'];
  function symbolTicks(sym) { return parseCell(sym)[0].ticks; }
  function eventSymbol(e) { return (e.rest ? 'R' : '') + e.type + (e.dots ? '.' : ''); }

  // סימן אחד חסר בתיבה. מחפשים סימן שאינו מחובר בקורה ואינו טריולה
  function completion(level, rnd, parts, meter) {
    rnd = rnd || Math.random;
    for (let tries = 0; tries < 60; tries++) {
      const ex = generate(level, 'complete', rnd, meter, parts);
      const evs = flatten(ex).filter(e => e.tuplet === 0 && !isBeamed(ex, e) && !e.tie && !e.tied);
      if (evs.length === 0 || flatten(ex).length < 3) continue;
      const missing = evs[Math.floor(rnd() * evs.length)];
      const sym = eventSymbol(missing);
      const pool = (missing.rest ? REST_POOL : NOTE_POOL).filter(s => s !== sym);
      const target = missing.ticks;
      const near = pool.map(s => ({ s, d: Math.abs(Math.log2(symbolTicks(s) / target)) + rnd() * 0.6 }))
        .sort((a, b) => a.d - b.d).slice(0, 3).map(x => x.s);
      const opts = [sym].concat(near).map(s => ({ s, r: rnd() })).sort((a, b) => a.r - b.r).map(x => x.s);
      return { ex, missing: { bar: missing.bar, cell: missing.cell, ev: missing.ev }, answer: sym, options: opts, correct: opts.indexOf(sym) };
    }
    return null;
  }

  // ===== קורות =====
  function beamable(e) { return !e.rest && (e.type === '8' || e.type === '16'); }
  // בתוך תא, תווים קצרים צמודים מחוברים בקורה
  function beamGroups(cell) {
    const groups = [];
    let cur = [];
    cell.events.forEach((e, i) => {
      if (beamable(e)) cur.push(i);
      else { if (cur.length > 1) groups.push(cur); cur = []; }
    });
    if (cur.length > 1) groups.push(cur);
    return groups;
  }
  function isBeamed(ex, e) {
    const cell = ex.bars[e.bar][e.cell];
    return beamGroups(cell).some(g => g.includes(e.ev));
  }

  // ===== השמעה =====
  // זמני התווים בשניות; tempo = פעמות לדקה (בשש-שמיניות הפעמה היא רבע מנוקד)
  function timeline(ex, tempo) {
    const m = METERS[ex.meter];
    const sec = 60 / tempo / m.beatTicks;
    const out = [];
    flatten(ex).forEach(e => {
      // תו בקשת: מאריכים את התו שלפניו
      if (e.tied && out.length) { out[out.length - 1].dur += e.ticks * sec; return; }
      out.push({ rest: e.rest, start: e.at * sec, dur: e.ticks * sec });
    });
    return out;
  }
  function barSeconds(ex, tempo) { const m = METERS[ex.meter]; return m.barTicks * 60 / tempo / m.beatTicks; }
  // תחילת כל פעמה בתיבה, בשניות (במשקל אי-זוגי המרווחים לא שווים)
  function beatTimes(meter, tempo) { const m = METERS[meter]; return m.groupStarts.map(t => t * 60 / tempo / m.beatTicks); }

  // ===== בדיקת הקשות =====
  // expected: זמני התווים, taps: זמני ההקשות (שניות, אותו שעון)
  // מחזיר לכל תו את הסטייה (שלילי = מוקדם) או null אם לא הוקש, ואת מספר ההקשות המיותרות
  // expected: זמני התווים, taps: זמני ההקשות (שניות, אותו שעון)
  // הבדיקה סלחנית: "בזמן" = עד כחמישית פעמה (לפחות 0.14 שנ׳), הקשה כפולה מהירה נספרת כאחת,
  // ועיכוב קבוע (מסך מגע, רמקול בלוטות׳) עד 0.15 שנ׳ מקוזז.
  // מחזיר לכל תו את הסטייה (שלילי = מוקדם) או null אם לא הוקש, ואת מספר ההקשות המיותרות
  function scoreTaps(expected, taps, opts) {
    opts = opts || {};
    const beat = opts.beat || 0.75;
    const good = opts.good || Math.min(0.2, Math.max(0.14, beat * 0.2));
    const n = expected.length;
    const win = expected.map((t, i) => {
      const prev = i > 0 ? t - expected[i - 1] : Infinity;
      const next = i < n - 1 ? expected[i + 1] - t : Infinity;
      return Math.min(0.4, 0.6 * Math.min(prev, next));
    });
    const sorted = taps.slice().sort((a, b) => a - b).filter((t, i, arr) => i === 0 || t - arr[i - 1] > 0.06);

    function match(shift) {
      const errors = new Array(n).fill(null);
      let extra = 0;
      sorted.forEach(raw => {
        const tap = raw - shift;
        let bestI = -1, bestD = Infinity;
        for (let i = 0; i < n; i++) {
          if (errors[i] !== null) continue;
          const d = Math.abs(tap - expected[i]);
          if (d <= win[i] && d < bestD) { bestD = d; bestI = i; }
        }
        if (bestI >= 0) errors[bestI] = tap - expected[bestI];
        else extra++;
      });
      return { errors, extra };
    }

    // עיכוב קבוע של המכשיר: בודקים הזזות של עד 0.15 שנ׳ (או opts.maxShift) ובוחרים את זו שמתאימה הכי טוב.
    // בשוויון מעדיפים הזזה קטנה, כך שתלמיד שמקיש בזמן לא "מתוקן"
    const score = mm => mm.errors.filter(e => e !== null && Math.abs(e) <= good).length * 2
      - mm.errors.filter(e => e === null).length - mm.extra;
    let offset = 0;
    let m = match(0);
    let best = score(m);
    const maxK = Math.round((opts.maxShift || 0.15) * 100);
    for (let k = -maxK; k <= maxK; k++) {
      const shift = k / 100;
      if (!k) continue;
      const mm = match(shift);
      const sc = score(mm) - Math.abs(shift) * 2; // עונש קטן על הזזה
      if (sc > best + 1e-9) { best = sc; m = mm; offset = shift; }
    }
    // הזזה מתקבלת רק כשהיא מתקנת כמה תווים יחד (עיכוב קבוע), לא תו בודד שאיחר
    if (offset && best - score(match(0)) < 3.5) { offset = 0; m = match(0); }
    const { errors, extra } = m;
    const onTime = errors.filter(e => e !== null && Math.abs(e) <= good).length;
    const early = errors.filter(e => e !== null && e < -good).length;
    const late = errors.filter(e => e !== null && e > good).length;
    const missed = errors.filter(e => e === null).length;
    // עובר: כל התווים הוקשו, בלי הקשות מיותרות, ולכל היותר תו אחד מכל עשרה לא בזמן
    const passed = missed === 0 && extra === 0 && onTime >= n - Math.floor(n / 10);
    return { errors, extra, onTime, early, late, missed, passed, perfect: onTime === n && extra === 0, good, offset };
  }

  // ===== ספירה =====
  // הברות קונוקול לכל פעמה, לפי החלוקה הדקה ביותר שיש בה:
  // פעמה שלמה ta, לשניים ta ka, לשלושה ta ki ta, לארבעה ta ka di mi.
  // במשקל מורכב הפעמה מתחלקת לשלוש שמיניות (ta ki ta), ועם שש-עשריות לשש (ta ka di mi ta ka).
  // הפסקות לא מקבלות הברה. events: [{ at (בתוך התיבה), rest, tuplet }]
  const SYLLABLES = { 1: ['ta'], 2: ['ta', 'ka'], 3: ['ta', 'ki', 'ta'], 4: ['ta', 'ka', 'di', 'mi'], 6: ['ta', 'ka', 'di', 'mi', 'ta', 'ka'] };
  function countLabels(meter, events) {
    const m = METERS[meter];
    const gi = at => { let k = m.groups.length - 1; while (k > 0 && m.groupStarts[k] > at) k--; return k; };
    const grids = {};
    events.forEach(e => {
      const k = gi(e.at);
      const gl = m.groups[k];
      const f = e.at - m.groupStarts[k];
      let g;
      if (gl === 18) g = f === 0 ? 1 : f % 6 === 0 ? 3 : 6;
      else if (e.tuplet || f % 4 === 0 && f % 12 !== 0 && f % 6 !== 0) g = f === 0 ? 1 : 3;
      else g = f === 0 ? 1 : f % 6 === 0 ? 2 : 4;
      if (e.tuplet && gl !== 18) g = Math.max(g, 3);
      // טריולה ושש-עשריות לא נפגשות באותה פעמה בתרגילים, אז הגדול קובע
      grids[k] = Math.max(grids[k] || 1, g);
    });
    // הפסקות ותווים בקשת (שלא מקישים מחדש) לא מקבלים הברה
    return events.map(e => {
      if (e.rest || e.tied) return '';
      const k = gi(e.at);
      const g = grids[k];
      const idx = Math.round((e.at - m.groupStarts[k]) / (m.groups[k] / g));
      return SYLLABLES[g][idx] || '';
    });
  }

  // ===== ציור =====
  // צורות מתוך הגופן Bravura (SIL Open Font License, Steinberg Media Technologies).
  // 250 יחידות = רווח אחד. b = גבולות הצורה [x0, y0, x1, y1]
  const GLYPHS = {
    noteheadWhole: { w: 422, b: [0,-125,422,125], d: 'M216 125C83 125 0 70 0 2C0 -65 57 -125 206 -125C370 -125 422 -68 422 2C422 73 309 125 216 125ZM111 63C122 98 159 103 190 103C259 103 314 29 314 -31C314 -38 313 -44 312 -50C307 -75 293 -92 268 -98C258 -101 247 -102 237 -102C228 -102 220 -101 211 -98C194 -93 178 -84 164 -72C156 -65 149 -58 143 -50C123 -27 108 7 108 39C108 47 109 55 111 63Z' },
    noteheadHalf: { w: 295, b: [0,-125,295,125], d: 'M97 -125C262 -125 295 9 295 42C295 93 254 125 196 125C47 125 0 10 0 -42C0 -95 42 -125 97 -125ZM173 -46C128 -76 97 -87 75 -87C54 -87 42 -76 35 -64C32 -58 29 -51 29 -44C29 -22 51 5 120 45C170 74 201 84 221 84C240 84 251 75 258 63C261 57 264 51 264 44C264 24 243 0 173 -46Z' },
    noteheadBlack: { w: 295, b: [0,-125,295,125], d: 'M97 -125C186 -125 295 -43 295 42C295 93 255 125 198 125C88 125 0 44 0 -42C0 -94 43 -125 97 -125Z' },
    augmentationDot: { w: 100, b: [0,-50,100,50], d: 'M100 0C100 28 78 50 50 50C22 50 0 28 0 0C0 -28 22 -50 50 -50C78 -50 100 -28 100 0Z' },
    restWhole: { w: 283, b: [0,-135,282,9], d: 'M282 -109V-17C282 -2 270 9 256 9H26C11 9 0 -2 0 -17V-109C0 -123 11 -135 26 -135H256C270 -135 282 -123 282 -109Z' },
    restHalf: { w: 283, b: [0,-2,282,142], d: 'M282 24V116C282 131 270 142 256 142H26C11 142 0 131 0 116V24C0 10 11 -2 26 -2H256C270 -2 282 10 282 24Z' },
    restQuarter: { w: 270, b: [1,-375,270,373], d: 'M78 -38C94 -58 108 -77 121 -98C123 -102 127 -110 127 -112C127 -113 127 -115 126 -116C124 -120 120 -121 115 -121C111 -121 103 -119 99 -118C94 -118 88 -115 83 -115C40 -115 1 -158 1 -211C1 -261 44 -310 117 -366C125 -372 135 -375 143 -375C150 -375 157 -373 158 -369C159 -366 160 -364 160 -362C160 -353 152 -345 144 -338C131 -338 120 -311 118 -302C115 -294 114 -285 114 -276C114 -245 129 -210 161 -204C166 -203 171 -203 177 -203C206 -203 239 -214 255 -220C256 -220 257 -221 258 -221C261 -222 263 -222 265 -222C268 -222 270 -221 270 -218C270 -206 244 -173 233 -161C195 -115 164 -78 164 -22C164 -18 165 -13 165 -9C169 49 205 97 231 138C234 143 235 148 235 153C235 163 231 172 231 172C231 172 83 348 66 365C61 370 54 373 48 373C38 373 28 366 28 352C28 347 29 342 32 336C36 325 93 274 93 202C93 165 78 122 33 75C23 65 19 54 19 46C19 32 29 22 29 22Z' },
    rest8th: { w: 250, b: [0,-251,247,174], d: 'M134 107C134 144 104 174 67 174C30 174 0 144 0 107C0 86 12 68 27 56C36 50 45 45 55 43C63 41 72 39 81 39C95 39 109 42 120 46C134 50 143 54 156 61C158 62 160 62 161 62C165 62 166 58 166 53C166 50 166 46 165 42C162 27 90 -172 72 -238C72 -250 95 -251 101 -251C112 -251 126 -249 136 -241C139 -239 237 112 237 112C241 130 246 146 247 151C247 161 237 166 235 167C233 167 230 167 224 163C217 157 167 97 134 97Z' },
    rest16th: { w: 320, b: [0,-500,320,179], d: 'M208 111C208 149 178 179 140 179C103 179 72 149 72 111C72 91 84 72 100 60C108 54 118 49 128 46C135 44 143 43 152 43C166 43 182 46 194 50C208 54 217 58 230 65C233 66 235 67 237 67C240 67 242 65 242 60C242 57 241 52 239 45C237 37 193 -101 184 -120C176 -139 149 -151 135 -151C136 -147 136 -144 136 -141C136 -103 105 -73 68 -73C30 -73 0 -103 0 -141C0 -161 12 -180 28 -192C36 -198 45 -203 55 -206C63 -208 71 -209 80 -209C94 -209 110 -206 122 -202C136 -198 142 -195 155 -188C157 -188 159 -190 159 -193C159 -194 158 -195 158 -196L63 -479C63 -480 62 -481 62 -482C62 -490 71 -500 93 -500C122 -500 127 -488 131 -477L247 -96C273 -11 292 56 292 56C292 56 317 144 319 157C319 159 320 160 320 161C320 167 312 171 310 172C305 172 302 170 299 168C292 162 242 102 208 101Z' },
    flag8thUp: { w: 264, b: [0,-810,264,9], d: 'M238 -790C238 -790 264 -695 264 -617C264 -492 212 -374 149 -274C98 -195 56 -109 40 -13C37 3 29 9 19 9C8 9 0 6 0 -6V-245C66 -257 161 -393 197 -478C212 -512 221 -569 221 -628C221 -673 214 -720 197 -765C195 -771 194 -776 194 -780C194 -796 204 -805 210 -809C211 -810 213 -810 215 -810C222 -810 234 -804 238 -790Z' },
    flag16thUp: { w: 279, b: [0,-813,279,2], d: 'M272 -796C276 -791 279 -734 279 -686V-664C279 -622 268 -581 250 -544C250 -541 249 -539 249 -535C249 -533 249 -531 250 -528C253 -522 275 -462 275 -401C275 -388 274 -377 272 -365C262 -297 236 -269 164 -191C110 -133 54 -117 37 -11C35 0 23 2 17 2C11 2 0 -1 0 -8V-396H5C67 -398 138 -400 207 -540C230 -588 239 -637 239 -689C239 -718 236 -748 231 -778C230 -782 230 -784 230 -787C230 -801 237 -809 244 -811C247 -812 249 -813 252 -813C259 -813 266 -809 272 -796ZM209 -459C193 -434 176 -414 155 -390C108 -336 62 -312 41 -230C40 -229 40 -228 40 -227C40 -223 46 -217 54 -217H62C123 -217 177 -273 210 -322C228 -348 237 -379 237 -411C237 -418 237 -424 236 -431C234 -439 234 -449 229 -457C228 -460 221 -463 216 -463C213 -463 211 -462 209 -459Z' },
    tuplet3: { w: 296, b: [10,-8,306,375], d: 'M122 207C109 207 102 201 102 192C102 183 109 177 122 177H132C169 177 187 155 187 123C187 79 156 18 95 18C75 18 59 26 59 36C59 42 64 44 72 48C83 53 97 65 97 91C97 115 80 127 59 127C31 127 10 102 10 69C10 29 42 -8 113 -8C198 -8 268 43 268 122C268 147 255 171 229 184C222 187 218 188 218 193C218 196 222 198 230 202C272 219 306 251 306 291C306 343 256 375 195 375C132 375 80 342 78 288V286C78 261 94 245 116 245C141 245 161 265 161 292C161 303 157 311 152 317C145 323 140 327 140 330C140 337 152 344 173 344C212 344 225 320 225 298C225 245 191 207 133 207Z' },
    timeSig0: { w: 470, b: [20,-250,450,251], d: 'M450 0C450 139 354 251 235 251C116 251 20 139 20 0C20 -138 116 -250 235 -250C354 -250 450 -138 450 0ZM235 220C276 220 310 125 310 7C310 -110 276 -205 235 -205C193 -205 160 -110 160 7C160 125 193 220 235 220Z' },
    timeSig1: { w: 334, b: [20,-250,314,251], d: 'M24 13C24 13 20 7 20 0C20 -5 23 -11 31 -14C35 -15 39 -16 40 -16C50 -16 54 -7 54 -7C54 -7 97 62 108 81C112 88 116 91 118 91C122 91 124 83 124 77V-181C124 -204 101 -219 80 -219C73 -219 63 -222 63 -234C63 -245 72 -250 85 -250H298C314 -250 314 -234 314 -234C314 -234 314 -219 299 -219C285 -219 267 -201 267 -184V228C267 244 261 250 247 251C233 251 208 247 195 247C176 247 158 248 143 250C141 250 139 251 138 251C128 251 124 241 120 232Z' },
    timeSig2: { w: 446, b: [20,-257,426,254], d: 'M421 -91C421 -79 416 -77 409 -77C401 -77 398 -81 396 -87C396 -88 395 -89 395 -90C385 -114 377 -133 356 -133C351 -133 346 -132 339 -130C326 -125 319 -124 309 -119C289 -111 242 -95 201 -95C188 -95 175 -97 164 -101C186 -65 271 -35 293 -29C308 -25 350 -17 383 10C407 29 426 58 426 102C426 149 406 183 380 205C329 248 251 254 229 254C202 254 168 253 142 247C107 240 72 219 48 191C31 170 20 145 20 118C20 104 23 90 29 75C44 44 75 20 111 20C172 20 181 83 181 108C181 168 112 171 112 191C114 205 132 229 191 229C280 229 281 162 281 133C281 95 269 60 247 31C211 -17 183 -41 134 -71C79 -106 40 -155 23 -218C23 -220 22 -222 22 -224C22 -235 29 -248 40 -255C43 -257 46 -257 48 -257C70 -257 82 -196 141 -196C181 -196 196 -250 285 -250C328 -250 405 -246 421 -91Z' },
    timeSig3: { w: 421, b: [20,-251,401,249], d: 'M213 248C208 248 203 249 198 249C112 249 26 192 26 139C26 106 45 62 107 58H112C156 58 178 90 178 123V131C175 168 150 170 145 172C140 174 125 172 125 186V190C127 207 158 215 167 215C252 215 260 162 260 138V131C260 57 201 28 138 25C128 24 114 19 114 8C114 -4 131 -4 139 -4C254 -4 263 -82 263 -95C263 -201 209 -213 187 -213C183 -213 179 -212 178 -212C170 -211 151 -211 150 -196V-191C150 -169 172 -154 173 -125C173 -115 172 -104 168 -94C157 -69 128 -53 101 -53C97 -53 94 -53 90 -54C73 -57 54 -67 42 -80C25 -95 20 -119 20 -141C22 -219 93 -249 191 -251H200C299 -251 401 -200 401 -112V-105C400 -91 398 -77 392 -64C388 -54 381 -44 373 -35C367 -27 359 -20 349 -14L328 -2L295 7C290 8 287 8 285 12C284 14 284 15 284 17C284 21 285 25 288 26C299 29 310 30 319 35C334 42 347 49 358 62C374 80 380 103 380 126C380 218 255 245 213 248Z' },
    timeSig4: { w: 470, b: [20,-250,450,251], d: 'M362 -74V140C362 148 361 157 350 157C341 157 336 155 330 148L235 33C231 28 226 22 226 10V-74H91C171 -6 331 221 334 232C334 234 335 235 335 237C335 245 328 251 320 251C311 251 270 249 252 249C234 249 189 251 181 251C172 251 158 248 158 232C158 108 60 -31 30 -73L24 -81C24 -82 23 -83 23 -84C21 -88 20 -92 20 -95C20 -105 28 -112 40 -112H226V-175C226 -202 204 -210 186 -210C170 -210 163 -219 163 -229C163 -239 167 -250 182 -250H395C405 -250 415 -243 415 -229C415 -215 403 -209 393 -209C383 -209 362 -203 362 -171V-112H435C445 -112 450 -105 450 -93C450 -81 446 -74 435 -74Z' },
    timeSig5: { w: 403, b: [20,-251,383,246], d: 'M76 59C76 59 80 115 81 124C82 132 87 137 96 137H100C110 135 157 128 198 128C337 128 342 208 342 224C342 237 339 245 328 245C315 245 237 236 205 236C173 236 87 244 70 246C52 246 47 237 46 229L35 7V5C35 -8 45 -10 55 -10C65 -10 66 -1 77 10C87 20 111 43 145 43C179 43 248 24 248 -87C248 -197 189 -211 163 -211C155 -211 147 -211 140 -208C135 -205 129 -201 128 -194C128 -187 135 -183 140 -180C163 -166 178 -141 178 -113C178 -69 143 -35 100 -35C46 -35 24 -74 21 -109C20 -115 20 -121 20 -127C20 -210 74 -251 197 -251C317 -251 383 -177 383 -87C383 4 309 78 218 78C160 78 117 68 85 49C83 48 81 48 80 48C76 48 76 52 76 55Z' },
    timeSig6: { w: 434, b: [20,-249,414,251], d: 'M260 100C272 88 289 83 305 83C313 83 322 85 330 87C361 95 385 127 385 159C385 163 385 166 384 170C379 203 351 227 321 238C297 248 268 251 242 251C166 250 95 213 59 145C37 103 20 50 20 3V-1C21 -47 29 -99 51 -139C72 -177 106 -218 145 -235C170 -246 200 -249 225 -249C270 -249 320 -242 356 -213C391 -185 414 -140 414 -95C414 -39 384 -5 352 19C325 39 294 50 263 50C231 50 198 38 172 15C170 13 168 13 166 13C160 13 157 21 157 37C160 222 219 227 240 227C260 227 273 222 273 212C273 198 254 186 248 174C243 165 241 155 241 145C241 130 246 115 256 104C257 102 259 101 260 100ZM222 2C254 2 281 -48 281 -110C281 -172 254 -222 222 -222C190 -222 164 -172 164 -110C164 -48 190 2 222 2Z' },
    timeSig7: { w: 441, b: [20,-250,421,249], d: 'M421 204C421 231 421 244 404 244C403 244 387 240 383 233C376 221 362 164 337 164C312 164 265 249 182 249C124 249 109 226 95 213C81 200 75 196 68 195C60 195 47 209 42 219C40 223 35 226 30 226C25 226 20 223 20 214V49C20 49 21 33 31 33C39 33 42 42 46 53C56 78 69 136 114 136C154 136 202 61 260 61C288 61 302 76 310 82C313 84 317 86 319 86C323 86 325 83 326 77C326 49 249 -7 189 -78C151 -122 120 -180 120 -219C120 -240 120 -250 139 -250C157 -250 179 -241 204 -241C229 -241 276 -250 286 -250C296 -250 302 -242 302 -213C302 -46 421 97 421 200Z' },
    timeSig8: { w: 436, b: [20,-259,416,259], d: 'M334 36C370 59 394 92 394 142C394 244 247 259 220 259C104 259 25 206 25 122C25 53 64 16 112 -11C60 -36 20 -69 20 -132C20 -219 110 -259 209 -259C309 -259 416 -216 416 -81C416 -21 381 12 334 36ZM282 59C202 87 117 104 117 167C117 209 174 230 218 230C250 230 335 214 335 144C335 104 315 78 282 59ZM205 -226C138 -226 77 -192 77 -127C77 -87 112 -50 156 -33C229 -65 303 -86 303 -152C303 -192 272 -226 205 -226Z' },
    timeSig9: { w: 434, b: [20,-249,414,251], d: 'M174 -98C162 -86 145 -81 129 -81C121 -81 112 -83 104 -85C73 -93 49 -125 49 -157C49 -161 49 -164 50 -168C55 -201 83 -225 113 -236C137 -246 166 -249 192 -249C268 -248 339 -211 375 -143C397 -101 414 -48 414 -1V3C413 49 405 101 383 141C362 179 328 220 289 237C264 248 234 251 209 251C164 251 114 244 78 215C43 187 20 142 20 97C20 41 50 7 82 -17C109 -37 140 -48 171 -48C203 -48 236 -36 262 -13C264 -11 266 -11 268 -11C274 -11 277 -19 277 -35C274 -220 215 -225 194 -225C174 -225 161 -220 161 -210C161 -196 180 -184 186 -172C191 -163 193 -153 193 -143C193 -128 188 -113 178 -102C177 -100 175 -99 174 -98ZM212 0C180 0 153 50 153 112C153 174 180 224 212 224C244 224 270 174 270 112C270 50 244 0 212 0Z' }
  };

  function glyph(name, x, y, sp, fill) {
    const s = (sp / 250).toFixed(5);
    return `<path d="${GLYPHS[name].d}" transform="translate(${r(x)} ${r(y)}) scale(${s} -${s})"${fill ? ` fill="${fill}"` : ''}/>`;
  }
  // קשת מתחת לראשי התווים (הגבעולים למעלה): חרמש מלא, עבה באמצע ודק בקצוות
  function tieArc(x1, x2, y, sp, col) {
    const a = x1 + sp * 0.5, b = x2 - sp * 0.5;
    const mid = (a + b) / 2;
    const y0 = y + sp * 0.75;
    const h = Math.min(sp * 1.1, sp * 0.45 + (b - a) * 0.1);
    const t = sp * 0.22;
    return `<path d="M${r(a)} ${r(y0)} Q${r(mid)} ${r(y0 + h * 2)} ${r(b)} ${r(y0)} Q${r(mid)} ${r(y0 + h * 2 - t * 2)} ${r(a)} ${r(y0)}Z" fill="${col}"/>`;
  }
  function gw(name, sp) { return GLYPHS[name].w * sp / 250; }
  function r(v) { return Math.round(v * 100) / 100; }

  const HEAD = { w: 'noteheadWhole', h: 'noteheadHalf', q: 'noteheadBlack', '8': 'noteheadBlack', '16': 'noteheadBlack' };
  const REST = { w: 'restWhole', h: 'restHalf', q: 'restQuarter', '8': 'rest8th', '16': 'rest16th' };

  // רוחב שתופס סימן לפי המשך שלו (כמו בדפוס: משך כפול = קצת יותר מקום, לא כפול)
  function advance(e, sp) {
    const base = e.tuplet ? e.ticks * 1.5 : e.ticks;
    return sp * (2.4 + 1.5 * Math.log2(base / 3 + 1)) + (e.dots ? sp * (e.type === '8' || e.type === '16' ? 1.6 : 0.9) : 0);
  }

  // ex: התרגיל. opts: { sp, missing, marks: [{x?, err, good}], ink, faint }
  // מחזיר { svg, width, height, notes: [{x}] } — notes = התווים המושמעים, לפי הסדר
  function render(ex, opts) {
    opts = opts || {};
    const sp = opts.sp || 10;
    const ink = opts.ink || 'currentColor';
    const faint = opts.faint || '#bbbbbb';
    const lineCol = opts.line || '#8c8c8c';
    const m = METERS[ex.meter];
    const y = sp * 5.5; // הקו
    const stemLen = sp * 3.5;
    const stemW = sp * 0.12;
    let svg = '';
    let x = sp * 0.6;
    const notes = [];
    const noteStyle = opts.noteStyle || [];

    // משקל
    if (opts.timeSig !== false) {
      const tw = Math.max(...[String(m.num), String(m.den)].map(s => [...s].reduce((a, ch) => a + gw('timeSig' + ch, sp), 0)));
      [[String(m.num), y - sp], [String(m.den), y + sp]].forEach(([s, yy]) => {
        const w = [...s].reduce((a, ch) => a + gw('timeSig' + ch, sp), 0);
        let xx = x + (tw - w) / 2;
        [...s].forEach(ch => { svg += glyph('timeSig' + ch, xx, yy, sp, ink); xx += gw('timeSig' + ch, sp); });
      });
      x += tw + sp * 1.6;
    }
    // שורה שמתחילה בתו בקשת מהשורה הקודמת: מקום לתחילת הקשת
    const firstEv = ex.bars[0] && ex.bars[0][0] && ex.bars[0][0].events[0];
    if (opts.timeSig === false && firstEv && firstEv.tied) x += sp * 2.2;
    const startX = x;
    let noteIdx = 0;
    let pendingTie = null;
    const evList = []; // כל הסימנים: מיקום, רוחב וזמן בתוך התיבה (לספירה ולמספרי הפעמות)

    ex.bars.forEach((bar, b) => {
      const barStart = x;
      let tIn = 0;
      const isWholeRest = bar.length === 1 && bar[0].events.length === 1 && bar[0].events[0].rest && bar[0].ticks === m.barTicks;
      bar.forEach((cell, ci) => {
        const groups = beamGroups(cell);
        const pos = []; // לכל סימן: x של ראש התו, וקצה הגבעול
        cell.events.forEach((e, ei) => {
          const isMissing = e.slot || (opts.missing && opts.missing.bar === b && opts.missing.cell === ci && opts.missing.ev === ei);
          const adv = advance(e, sp) * (opts.spread || 1);
          evList.push({ x, adv, at: tIn, ticks: e.ticks, e, bar: b, barStart });
          tIn += e.ticks;
          if (isMissing) {
            const w = Math.max(adv - sp * 0.8, sp * 2.4);
            svg += `<rect x="${r(x - sp * 0.3)}" y="${r(y - sp * 2.2)}" width="${r(w)}" height="${r(sp * 4.4)}" rx="${r(sp * 0.4)}" fill="${e.active ? '#ececec' : 'none'}" stroke="${e.active ? '#555555' : faint}" stroke-width="${r(sp * 0.12)}" stroke-dasharray="${r(sp * 0.45)} ${r(sp * 0.35)}"/>`;
            svg += `<text x="${r(x - sp * 0.3 + w / 2)}" y="${r(y + sp * 0.55)}" text-anchor="middle" font-family="Assistant, sans-serif" font-size="${r(sp * 1.8)}" fill="${faint}">${e.slot ? '' : '?'}</text>`;
            pos.push(null);
            if (!e.rest) noteIdx++;
            x += adv;
            return;
          }
          if (e.rest) {
            const name = REST[e.type];
            let rx = x;
            if (isWholeRest) rx = barStart + (adv - gw(name, sp)) / 2;
            svg += glyph(name, rx, y, sp, ink);
            if (e.dots) svg += glyph('augmentationDot', rx + gw(name, sp) + sp * 0.35, y - sp * 0.5, sp, ink);
            pos.push(null);
          } else {
            const st = e.tied ? {} : noteStyle[noteIdx] || {};
            const col = st.color || ink;
            const head = HEAD[e.type];
            svg += glyph(head, x, y, sp, col);
            const hw = gw(head, sp);
            // קשת: מהתו הקודם (או מתחילת השורה, אם הוא בשורה הקודמת) אל התו הזה
            if (e.tied) {
              svg += tieArc(pendingTie !== null ? pendingTie : startX - sp * 2.4, x + hw / 2, y, sp, ink);
              pendingTie = null;
            }
            if (e.tie) pendingTie = x + hw / 2;
            // בתו עם דגל הנקודה באה אחרי הדגל, כדי שלא תיגע בו
            const flagged = (e.type === '8' || e.type === '16') && !groups.some(g => g.includes(ei));
            const dotX = flagged ? x + hw - stemW + gw(e.type === '8' ? 'flag8thUp' : 'flag16thUp', sp) + sp * 0.25 : x + hw + sp * 0.35;
            if (e.dots) svg += glyph('augmentationDot', dotX, y - sp * 0.5, sp, col);
            if (!e.tied) notes.push({ x: x + hw / 2 });
            let stem = null;
            if (e.type !== 'w') {
              const sx = x + hw - stemW;
              stem = { x: sx, top: y - stemLen, col };
              const inBeam = groups.some(g => g.includes(ei));
              svg += `<rect x="${r(sx)}" y="${r(y - stemLen)}" width="${r(stemW)}" height="${r(stemLen - sp * 0.17)}" fill="${col}"/>`;
              if (!inBeam && (e.type === '8' || e.type === '16')) {
                svg += glyph(e.type === '8' ? 'flag8thUp' : 'flag16thUp', sx, y - stemLen, sp, col);
              }
            }
            pos.push(stem);
            if (!e.tied) noteIdx++;
          }
          x += adv;
        });
        // קורות: ראשית לכל הקבוצה, שנייה בין שש-עשריות צמודות, וקורה קצרה לשש-עשרית בודדת
        const bt = sp * 0.5, gap = sp * 0.25;
        groups.forEach(g => {
          const a = pos[g[0]], z = pos[g[g.length - 1]];
          if (!a || !z) return;
          svg += `<rect x="${r(a.x)}" y="${r(a.top)}" width="${r(z.x + stemW - a.x)}" height="${r(bt)}" fill="${ink}"/>`;
          const y2 = a.top + bt + gap;
          for (let k = 0; k < g.length; k++) {
            const e = cell.events[g[k]];
            if (e.type !== '16') continue;
            const p = pos[g[k]];
            const nextIs16 = k + 1 < g.length && cell.events[g[k + 1]].type === '16';
            const prevIs16 = k > 0 && cell.events[g[k - 1]].type === '16';
            if (nextIs16) {
              const q = pos[g[k + 1]];
              svg += `<rect x="${r(p.x)}" y="${r(y2)}" width="${r(q.x + stemW - p.x)}" height="${r(bt)}" fill="${ink}"/>`;
            } else if (!prevIs16) {
              // קורה קצרה: לכיוון התו שלפני אם זה סוף הקבוצה, אחרת קדימה
              const len = sp * 1.1;
              const toLeft = k === g.length - 1 || (k > 0 && cell.events[g[k - 1]].dots);
              const bx = toLeft ? p.x + stemW - len : p.x;
              svg += `<rect x="${r(bx)}" y="${r(y2)}" width="${r(len)}" height="${r(bt)}" fill="${ink}"/>`;
            }
          }
          if (cell.events[g[0]].tuplet) {
            const mid = (a.x + z.x + stemW) / 2;
            svg += glyph('tuplet3', mid - gw('tuplet3', sp * 0.8) / 2, a.top - sp * 0.6, sp * 0.8, ink);
          }
        });
      });
      // קו תיבה
      x += sp * 0.2;
      const last = b === ex.bars.length - 1;
      if (last && opts.final !== false) {
        svg += `<rect x="${r(x)}" y="${r(y - sp * 2)}" width="${r(sp * 0.16)}" height="${r(sp * 4)}" fill="${ink}"/>`;
        svg += `<rect x="${r(x + sp * 0.5)}" y="${r(y - sp * 2)}" width="${r(sp * 0.5)}" height="${r(sp * 4)}" fill="${ink}"/>`;
        x += sp * 1.0;
      } else {
        svg += `<rect x="${r(x)}" y="${r(y - sp * 2)}" width="${r(sp * 0.16)}" height="${r(sp * 4)}" fill="${ink}"/>`;
        x += sp * 1.6;
      }
    });
    const width = x + sp * 0.4;
    // קשת שממשיכה לשורה הבאה
    if (pendingTie !== null) svg += tieArc(pendingTie, width + sp * 0.2, y, sp, ink);
    // רקע אפור מאחורי פעמות מסוימות (בהכתבה: הפעמות שנכתבו לא נכון)
    let shade = '';
    (opts.shade || []).forEach(sh => {
      const xAt = t => {
        const inBar = evList.filter(v => v.bar === sh.bar);
        const v = inBar.find(v => v.at <= t && t < v.at + v.ticks);
        if (v) return v.x + (t - v.at) / v.ticks * v.adv;
        const z = inBar[inBar.length - 1];
        return z ? z.x + z.adv : null;
      };
      const x1 = xAt(sh.from), x2 = xAt(sh.to);
      if (x1 == null || x2 == null) return;
      shade += `<rect x="${r(x1 - sp * 0.5)}" y="${r(y - sp * 4.4)}" width="${r(x2 - x1)}" height="${r(sp * 7)}" rx="${r(sp * 0.6)}" fill="#ececec"/>`;
    });
    // הקו עצמו, מתחת לכל השאר
    svg = shade + `<line x1="0" x2="${r(width - (opts.final === false ? 0 : sp * 0.4))}" y1="${r(y)}" y2="${r(y)}" stroke="${lineCol}" stroke-width="${r(sp * 0.13)}"/>` + svg;

    // סימוני דיוק מתחת לתווים: קו קצר, ונקודה שזזה שמאלה (מוקדם) או ימינה (מאוחר)
    // ספירה מתחת לתווים ("1 ו 2 ו") או מספרי הפעמות בלבד
    const hasText = !!(opts.counts || opts.beatNumbers);
    const extra = opts.counts && opts.beatNumbers ? sp * 1.7 : 0;
    const ty = y + sp * 3.4;
    const txt = (tx, s, yy = ty) => `<text direction="ltr" x="${r(tx)}" y="${r(yy)}" text-anchor="middle" font-family="Assistant, sans-serif" font-size="${r(sp * 1.35)}" fill="#8a8a8a">${s}</text>`;
    if (opts.counts) {
      for (let b = 0; b < ex.bars.length; b++) {
        const inBar = evList.filter(v => v.bar === b);
        const labels = countLabels(ex.meter, inBar.map(v => ({ at: v.at, rest: v.e.rest, tuplet: v.e.tuplet, tied: v.e.tied })));
        inBar.forEach((v, i) => { if (labels[i]) svg += txt(v.x + sp * 0.6, labels[i]); });
      }
    }
    if (opts.beatNumbers) {
      const nb = ex.bars.length;
      for (let b = 0; b < nb; b++) {
        for (let k = 0; k < m.groups.length; k++) {
          const at = m.groupStarts[k];
          const v = evList.find(v => v.bar === b && v.at <= at && at < v.at + v.ticks);
          if (!v) continue;
          svg += txt(v.x + sp * 0.6 + (at - v.at) / v.ticks * v.adv, String(k + 1), opts.counts ? ty + sp * 1.7 : ty);
        }
      }
    }
    if (opts.marks) {
      const my = y + sp * (hasText ? 5.2 : 3.6) + extra;
      opts.marks.forEach((mk, i) => {
        const nx = notes[i] && notes[i].x;
        if (nx == null) return;
        svg += `<line x1="${r(nx - sp * 1.2)}" x2="${r(nx + sp * 1.2)}" y1="${r(my)}" y2="${r(my)}" stroke="#dddddd" stroke-width="${r(sp * 0.12)}"/>`;
        svg += `<line x1="${r(nx)}" x2="${r(nx)}" y1="${r(my - sp * 0.45)}" y2="${r(my + sp * 0.45)}" stroke="#cccccc" stroke-width="${r(sp * 0.1)}"/>`;
        if (mk.err === null) {
          svg += `<circle cx="${r(nx)}" cy="${r(my)}" r="${r(sp * 0.42)}" fill="#ffffff" stroke="#aaaaaa" stroke-width="${r(sp * 0.12)}"/>`;
        } else {
          const off = Math.max(-1.6, Math.min(1.6, mk.err / 0.04 * 0.4)) * sp;
          const ok = Math.abs(mk.err) <= mk.good;
          svg += `<circle cx="${r(nx + off)}" cy="${r(my)}" r="${r(sp * 0.42)}" fill="${ok ? ink : '#999999'}"/>`;
        }
      });
    }
    const height = (opts.marks ? y + sp * (hasText ? 6.2 : 4.6) : hasText ? y + sp * 4.2 : y + sp * 3) + extra;
    return { svg, width, height, notes, y };
  }

  function svgWrap(R, opts) {
    opts = opts || {};
    const W = Math.max(R.width, opts.boxWidth || 0);
    const dx = (W - R.width) / 2;
    // px: גודל קבוע לכל יחידה, כך שכל התרגילים באותו גודל תווים, קצרים כארוכים
    const size = opts.px ? `width:${r(W * opts.px)}px;max-width:100%` : `width:100%;max-width:${r(W * (opts.scale || 1.6))}px`;
    return `<svg viewBox="${r(-dx)} 0 ${r(W)} ${r(R.height)}" xmlns="http://www.w3.org/2000/svg" style="${size};height:auto;display:block;margin:0 auto">${R.svg}</svg>`;
  }

  function svgFor(ex, opts) { return svgWrap(render(ex, opts), opts); }

  function naturalWidth(ex, opts) { return render(ex, opts).width; }

  // שורות: תיבות נארזות לשורה כל עוד הרוחב הטבעי לא עובר את maxWidth.
  // המשקל רק בשורה הראשונה, קו הסיום רק באחרונה. כל השורות באותו קנה מידה.
  function svgLines(ex, opts, maxWidth) {
    opts = opts || {};
    const lines = [];
    let cur = [];
    ex.bars.forEach((bar, b) => {
      // perLine: מספר תיבות קבוע בשורה (כדי שכמה אפשרויות ייראו אותו דבר)
      if (opts.perLine) { if (cur.length === opts.perLine) { lines.push(cur); cur = []; } cur.push(b); return; }
      const tryBars = cur.concat([b]);
      const sub = { meter: ex.meter, level: ex.level, bars: tryBars.map(i => ex.bars[i]) };
      const w = naturalWidth(sub, { sp: opts.sp, timeSig: lines.length === 0 });
      if (cur.length && w > maxWidth) { lines.push(cur); cur = [b]; } else cur = tryBars;
    });
    if (cur.length) lines.push(cur);
    let noteOffset = 0;
    const rendered = lines.map((idx, li) => {
      const sub = { meter: ex.meter, level: ex.level, bars: idx.map(i => ex.bars[i]) };
      const n = onsets(sub).length;
      const o = Object.assign({}, opts, {
        timeSig: li === 0, final: li === lines.length - 1 && opts.final !== false,
        marks: opts.marks ? opts.marks.slice(noteOffset, noteOffset + n) : undefined,
        noteStyle: opts.noteStyle ? opts.noteStyle.slice(noteOffset, noteOffset + n) : undefined,
        shade: opts.shade ? opts.shade.filter(sh => idx.includes(sh.bar)).map(sh => Object.assign({}, sh, { bar: idx.indexOf(sh.bar) })) : undefined,
        missing: opts.missing && idx.includes(opts.missing.bar) ? Object.assign({}, opts.missing, { bar: idx.indexOf(opts.missing.bar) }) : undefined
      });
      // תו חסר לא נספר בסימונים, אבל נספר ב-onsets; זה בסדר כי אין סימונים בהשלמה
      noteOffset += n;
      let R = render(sub, o);
      // גודל קבוע (opts.px): תיבה שלא נכנסת בשורה לא מוקטנת, אלא המרווחים בין התווים מתכווצים (עד חצי)
      if (opts.px && R.width > maxWidth) {
        const half = render(sub, Object.assign({}, o, { spread: 0.5 })).width;
        const spread = Math.max(0.5, 1 - 0.5 * (R.width - maxWidth) / (R.width - half));
        o.spread = spread;
        R = render(sub, o);
      }
      // שורות מלאות ברוחב אחיד, כמו בדפוס: מרווחים בין התווים נמתחים עד הרוחב של השורה הארוכה
      if (lines.length > 1) R.sub = sub, R.o = o;
      return R;
    });
    const W = Math.max(...rendered.map(x => x.width), opts.boxWidth || 0);
    rendered.forEach((x, i) => {
      if (!x.sub || x.o.spread || x.width >= W - 0.5 || W / x.width > 1.7) return;
      const w2 = render(x.sub, Object.assign({}, x.o, { spread: 2 })).width;
      const spread = 1 + (W - x.width) / (w2 - x.width);
      rendered[i] = render(x.sub, Object.assign({}, x.o, { spread }));
    });
    return rendered.map((x, i) => {
      // שורה שאינה האחרונה: הקו ממשיך עד הקצה, כמו בדפוס
      return svgWrap(x, Object.assign({}, opts, { boxWidth: W })).replace('<svg ', `<svg data-bar="${lines[i][0]}" `);
    }).join('');
  }

  // סימן בודד (לאפשרויות בהשלמת תיבה)
  function symbolSvg(sym, opts) {
    opts = opts || {};
    const sp = opts.sp || 10;
    const e = parseCell(sym)[0];
    const ex = { meter: '4/4', bars: [[{ str: sym, events: [e], ticks: e.ticks, beats: 0 }]] };
    const R = render(ex, { sp, timeSig: false, final: false });
    // בלי קו ובלי קו תיבה: רק הסימן
    const body = R.svg.replace(/^<line[^>]*\/>/, '').replace(/<rect[^>]*height="[\d.]+" fill="[^"]*"\/>$/, '');
    const x0 = sp * 0.3, w = (e.dots ? sp * 3.6 : sp * 2.6), y0 = R.y - sp * 4.2;
    return `<svg viewBox="${r(x0)} ${r(y0)} ${r(w)} ${r(sp * 6.4)}" xmlns="http://www.w3.org/2000/svg" style="height:${opts.height || 64}px;width:auto;display:block;margin:0 auto">${body}</svg>`;
  }

  // ===== זיהוי משקל בשמיעה =====
  // מנגנים ארבע תיבות בלי מטרונום ובלי תיבת ספירה, וההדגשה החזקה בתחילת כל תיבה מגלה את המשקל.
  // כמו באימון ההשוואות: ברמה 1 רק שניים מול שלושה, ומשם מוסיפים אפשרויות
  function meterOptions(level) {
    if (level <= 1) return ['2/4', '3/4'];
    if (level <= 3) return ['2/4', '3/4', '4/4'];
    return ['2/4', '3/4', '4/4', '6/8'];
  }
  function meterQuiz(level, parts, rnd) {
    rnd = rnd || Math.random;
    const options = meterOptions(level);
    const meter = options[Math.floor(rnd() * options.length)];
    // ברמה הראשונה מספיקים ערכים פשוטים; 6/8 צריך את המרכיבים של משקל מורכב
    const lv = meter === '6/8' ? Math.max(level, 4) : Math.max(level, 2);
    for (let tries = 0; tries < 60; tries++) {
      let bars = [];
      while (bars.length < 4) bars = bars.concat(generate(lv, 'listen', rnd, meter, parts).bars);
      const ex = { meter, bars: bars.slice(0, 4) };
      // בכל תיבה מתחיל צליל בפעמה הראשונה, אחרת אין הדגשה לשמוע
      const starts = new Set(onsets(ex));
      const bt = METERS[meter].barTicks;
      if (ex.bars.every((b, i) => starts.has(i * bt))) return { ex, options, answer: meter };
    }
    return null;
  }
  // עוצמה וגובה לכל צליל: פעמה ראשונה בתיבה חזקה ונמוכה (כמו בס), שאר הפעמות בינוניות, השאר חלש
  function meterAccents(ex) {
    const m = METERS[ex.meter];
    return flatten(ex).filter(e => !e.rest && !e.tied).map(e => {
      const pos = e.at % m.barTicks;
      if (pos === 0) return { at: e.at, vol: 1.5, low: true };
      if (m.groupStarts.includes(pos)) return { at: e.at, vol: 0.85, low: false };
      return { at: e.at, vol: 0.6, low: false };
    });
  }

  const RhythmCore = {
    TPQ, METERS, LEVELS, STEPS, LIMITS, maxTempo, fastRun, playableTap, trainingPlan, exerciseParts, symbolPart, PARTS, DEFAULT_PARTS, normParts, beatTimes, parseCell, cellsFor, allowedStart, fillSpan, generate, variant, dictation, completion, meterOptions, meterQuiz, meterAccents,
    lineCount: (ex, opts, maxWidth) => (svgLines(ex, opts, maxWidth).match(/<svg/g) || []).length,
    flatten, onsets, signature, writtenKey, beamGroups, timeline, barSeconds, scoreTaps, countLabels, render, svgFor, svgLines, naturalWidth, symbolSvg,
    symbolTicks, eventSymbol, GLYPHS, writeCells, writtenExercise, soundTicks, wrongBeats, answerCellAt, allowedStartFor: allowedStart, canTieFrom, canTieTo, cellSvg
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = RhythmCore;
  else root.RhythmCore = RhythmCore;
})(typeof window !== 'undefined' ? window : this);
