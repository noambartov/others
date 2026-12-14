// התאמה אישית: קודם בוחרים מורה או מתרגל.
// מורה: בוחר מסלול מהספרייה, מוריד רמות שלא צריך, ומעתיק קישור לתלמיד.
// מתרגל: רואה את רמות המסלול לפי הסדר ומה כבר עבר. ההתקדמות נשמרת במכשיר (אותה היסטוריה של האימון).
// המסלולים עצמם ב-routes.js. שמות הרמות נלקחים מ-practice/training.js ומ-rhythm-core.js.

const view = document.getElementById('view');
const RHYTHM_PASS = 80;
let activeRoute = null;

const bestOf = runs => runs.length ? Math.max(...runs.map(h => Math.round(100 * h.correct / h.total))) : null;
function loadList(key) {
  try { return JSON.parse(localStorage.getItem(key)) || []; } catch (e) { return []; }
}

// שם, תיאור ושיא של כל רמה במסלול. רמה שלא קיימת יוצאת מהרשימה
function routeSteps(route) {
  const history = { r: loadList('mt_read_training_history'), e: loadList('mt_training_history'), k: loadList('mt_rhythm_training_history') };
  return route.steps.map(code => {
    const s = Routes.parseStep(code);
    if (s.kind === 'k') {
      const st = RhythmCore.STEPS[s.index];
      return st && Object.assign(s, { name: 'קצב, שלב ' + st.n, desc: st.desc, pass: RHYTHM_PASS,
        best: bestOf(history.k.filter(h => h.step === s.index)) });
    }
    const read = s.kind === 'r';
    const lv = trainLevels(read)[s.index];
    return lv && Object.assign(s, { name: (read ? 'קריאה, ' : 'שמיעה, ') + lv.name, desc: lv.desc, pass: lv.pass || 85,
      best: bestOf(history[s.kind].filter(h => h.level === s.index)) });
  }).filter(Boolean);
}
const passed = s => s.best !== null && s.best >= s.pass;

function render(html) {
  view.innerHTML = html;
  window.scrollTo(0, 0);
}
const backTo = (fn, label = 'חזרה') => `<button class="back" onclick="${fn}()">→ ${label}</button>`;

function showHome() {
  render(`<h1>התאמה אישית</h1>
    <p class="sub">מסלולי תרגול לפי נושא ורמה.</p>
    <div class="choice">
      <button onclick="showTeacher()"><span class="lv-name">אני מורה</span><span class="lv-desc">בוחרים מסלול לתלמיד ושולחים לו קישור</span></button>
      <button onclick="showStudent()"><span class="lv-name">אני מתרגל</span><span class="lv-desc">ממשיכים במסלול, רמה אחרי רמה</span></button>
    </div>`);
}

// ---------- מתרגל ----------
function showStudent() {
  activeRoute = activeRoute || Routes.saved();
  if (activeRoute) return showRoute();
  showRoutePicker();
}

function showRoutePicker() {
  const items = Routes.LIST.map(r => `<button class="level-item" onclick="pickRoute('${r.id}')">
      <div><div class="lv-name">${r.name}</div><div class="lv-desc">${r.who}</div></div>
      <div class="lv-best">${routeSteps(r).length} רמות</div>
    </button>`).join('');
  render(`${backTo('showHome')}<h1>בחירת מסלול</h1>
    <p class="sub">אם המורה שלח לך קישור, פשוט פותחים אותו.</p>
    <div class="level-list">${items}</div>`);
}

function pickRoute(id) {
  activeRoute = Routes.fromQuery('route=' + id);
  Routes.save(activeRoute);
  showRoute();
}

function showRoute() {
  const steps = routeSteps(activeRoute);
  const done = steps.filter(passed).length;
  const next = steps.find(s => !passed(s));
  const items = steps.map(s => `<button class="level-item${passed(s) ? ' done' : ''}" onclick="startStep('${s.code}')">
      <div><div class="lv-name">${s.name}</div><div class="lv-desc">${s.desc}</div></div>
      <div class="lv-best">${passed(s) ? '✓ ' : ''}${s.best === null ? '' : 'שיא ' + s.best + '%'}</div>
    </button>`).join('');
  render(`${backTo('showHome')}<h1>${activeRoute.name}</h1>
    <p class="sub">${done} מתוך ${steps.length} רמות הושלמו. רמה עוברת מ-85% (בקצב מ-${RHYTHM_PASS}%).</p>
    <div class="actions">
      ${next ? `<button class="primary" onclick="startStep('${next.code}')">המשך: ${next.name}</button>` : ''}
      <button onclick="showRoutePicker()">מסלול אחר</button>
    </div>
    ${next ? '' : '<p class="sub">מצוין. סיימת את כל המסלול.</p>'}
    <div class="level-list">${items}</div>`);
}

function startStep(code) {
  const s = Routes.parseStep(code);
  const back = Routes.query(activeRoute);
  location.href = s.kind === 'k'
    ? `rhythm_practice.html?mode=train&step=${s.index + 1}&${back}`
    : `music_theory_exercise_tool.html?mode=${s.kind === 'r' ? 'rtrain' : 'train'}&level=${s.index + 1}&${back}`;
}

// ---------- מורה ----------
const card = id => document.querySelector(`.route-card[data-route="${id}"]`);
function routeUrl(id) {
  const steps = [...card(id).querySelectorAll('input[type=checkbox]:checked')].map(c => c.value);
  return new URL('personal.html?' + Routes.query({ id, steps }), location.href).href;
}

function updateRouteUrl(id) {
  const any = card(id).querySelector('input[type=checkbox]:checked');
  card(id).querySelector('.route-url').value = any ? routeUrl(id) : '';
  card(id).querySelectorAll('.actions button').forEach(b => { b.disabled = !any; });
}

function copyRouteLink(id, btn) {
  const input = card(id).querySelector('.route-url');
  const done = () => { btn.textContent = 'הקישור הועתק'; setTimeout(() => { btn.textContent = 'העתקת קישור'; }, 2000); };
  if (navigator.clipboard) navigator.clipboard.writeText(input.value).then(done, () => input.select());
  else input.select();
}

function showTeacher() {
  const cards = Routes.LIST.map(r => {
    const steps = routeSteps({ steps: r.steps });
    return `<details class="route-card" data-route="${r.id}">
      <summary><span class="lv-name">${r.name}</span><span class="lv-desc">${r.who} · ${steps.length} רמות</span></summary>
      <div class="route-steps">${steps.map(s => `<label><input type="checkbox" value="${s.code}" checked onchange="updateRouteUrl('${r.id}')">
        <span>${s.name}<span class="lv-desc"> · ${s.desc}</span></span></label>`).join('')}</div>
      <input class="route-url" readonly dir="ltr" aria-label="קישור לתלמיד" onfocus="this.select()">
      <div class="actions">
        <button class="primary" onclick="copyRouteLink('${r.id}', this)">העתקת קישור</button>
        <button onclick="location.href = routeUrl('${r.id}')">פתיחה</button>
      </div>
    </details>`;
  }).join('');
  render(`${backTo('showHome')}<h1>מסלולים למורה</h1>
    <p class="sub">פותחים מסלול, מורידים רמות שלא צריך, ושולחים לתלמיד את הקישור. ההתקדמות נשמרת במכשיר של התלמיד.</p>
    <div class="route-list">${cards}</div>`);
  Routes.LIST.forEach(r => updateRouteUrl(r.id));
}

// ---------- התחלה ----------
activeRoute = Routes.fromQuery(location.search);
if (activeRoute) {
  Routes.save(activeRoute);
  showRoute();
} else {
  showHome();
}
