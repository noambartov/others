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
  const who = activeRoute.student ? `המסלול של ${escapeHtml(activeRoute.student)}. ` : '';
  const toTeacher = activeRoute.form ? ' התוצאה של כל אימון נשלחת למורה.' : '';
  render(`${backTo('showHome')}<h1>${activeRoute.name}</h1>
    <p class="sub">${who}${done} מתוך ${steps.length} רמות הושלמו. רמה עוברת מ-85% (בקצב מ-${RHYTHM_PASS}%).${toTeacher}</p>
    <div class="actions">
      ${next ? `<button class="primary" onclick="startStep('${next.code}')">המשך: ${next.name}</button>` : ''}
      <button onclick="toggleShare()">שליחה למורה</button>
      <button onclick="showRoutePicker()">מסלול אחר</button>
    </div>
    <div class="share" id="share" hidden>
      <p class="sub">הקישור מראה למורה מה עברת ובאיזה ציון. הוא לא מתעדכן לבד, אז שולחים קישור חדש כשרוצים לעדכן.</p>
      <input id="studentName" class="route-url" placeholder="השם שלך" maxlength="40" oninput="updateShareUrl()">
      <input id="shareUrl" class="route-url" readonly dir="ltr" aria-label="קישור התקדמות" onfocus="this.select()">
      <div class="actions"><button class="primary" onclick="sendProgress(this)">שליחת הקישור</button></div>
    </div>
    ${next ? '' : '<p class="sub">מצוין. סיימת את כל המסלול.</p>'}
    <div class="level-list">${items}</div>`);
}

// ---------- קישור התקדמות: המתרגל שולח למורה תמונת מצב. הכול בקישור, בלי שרת ----------
const NAME_KEY = 'mt_student_name';
const escapeHtml = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function progressUrl() {
  const steps = routeSteps(activeRoute);
  const name = document.getElementById('studentName').value.trim();
  const q = Routes.query({ id: activeRoute.id, steps: steps.map(s => s.code), student: name })
    + '&p=' + steps.map(s => s.best === null ? '-' : s.best).join('.')
    + '&d=' + new Date().toISOString().slice(0, 10);
  return new URL('personal.html?' + q, location.href).href;
}

function updateShareUrl() {
  const name = document.getElementById('studentName').value.trim();
  try { localStorage.setItem(NAME_KEY, name); } catch (e) {}
  document.getElementById('shareUrl').value = progressUrl();
}

function toggleShare() {
  const box = document.getElementById('share');
  box.hidden = !box.hidden;
  if (box.hidden) return;
  let name = activeRoute.student || '';
  try { name = name || localStorage.getItem(NAME_KEY) || ''; } catch (e) {}
  document.getElementById('studentName').value = name;
  updateShareUrl();
}

// בטלפון: חלון השיתוף של המכשיר (וואטסאפ, מייל). במחשב: העתקה
function sendProgress(btn) {
  const url = progressUrl();
  if (navigator.share) {
    navigator.share({ title: 'ההתקדמות שלי במסלול ' + activeRoute.name, url }).catch(() => {});
    return;
  }
  const input = document.getElementById('shareUrl');
  const done = () => { btn.textContent = 'הקישור הועתק'; setTimeout(() => { btn.textContent = 'שליחת הקישור'; }, 2000); };
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => input.select());
  else input.select();
}

// המורה פותח קישור התקדמות: רק תצוגה. לא נשמר כמסלול במכשיר של המורה
function showProgressReport(route, q) {
  const scores = (q.get('p') || '').split('.');
  const score = code => scores[route.steps.indexOf(code)];
  const steps = routeSteps(route).map(s => Object.assign(s, { best: /^\d{1,3}$/.test(score(s.code)) ? Math.min(100, +score(s.code)) : null }));
  const done = steps.filter(passed).length;
  const name = route.student || '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get('d')) ? q.get('d').split('-').reverse().join('.') : '';
  const items = steps.map(s => `<div class="level-item${passed(s) ? ' done' : ''}">
      <div><div class="lv-name">${s.name}</div><div class="lv-desc">${s.desc}</div></div>
      <div class="lv-best">${passed(s) ? '✓ ' : ''}${s.best === null ? 'עוד לא' : s.best + '%'}</div>
    </div>`).join('');
  render(`${backTo('showHome')}<h1>${name ? 'ההתקדמות של ' + escapeHtml(name) : 'התקדמות במסלול'}</h1>
    <p class="sub">${route.name}${date ? ' · נשלח ב-' + date : ''}. ${done} מתוך ${steps.length} רמות הושלמו (השיא בכל רמה).</p>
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
// טופס מוכן שהמורה יוצר ממנו עותק (כשיהיה). בלעדיו המורה יוצר טופס משלו עם אותם 5 שדות
const FORM_TEMPLATE = '';
const TEACHER_FORM_KEY = 'mt_teacher_form';
const card = id => document.querySelector(`.route-card[data-route="${id}"]`);
const teacherForm = () => Routes.formFromLink(document.getElementById('teacherForm').value);

function routeUrl(id) {
  const steps = [...card(id).querySelectorAll('input[type=checkbox]:checked')].map(c => c.value);
  const student = document.getElementById('teacherStudent').value.trim();
  return new URL('personal.html?' + Routes.query({ id, steps, student, form: teacherForm() }), location.href).href;
}

function updateRouteUrl(id) {
  const any = card(id).querySelector('input[type=checkbox]:checked');
  card(id).querySelector('.route-url').value = any ? routeUrl(id) : '';
  card(id).querySelectorAll('.actions button').forEach(b => { b.disabled = !any; });
}

function updateTeacher() {
  const link = document.getElementById('teacherForm').value.trim();
  try { localStorage.setItem(TEACHER_FORM_KEY, link); } catch (e) {}
  document.getElementById('formStatus').textContent = !link ? ''
    : teacherForm() ? '✓ הטופס מחובר. התוצאות של התלמיד יגיעו לגיליון שלך.'
    : 'הקישור לא מתאים. צריך "קישור שמולא מראש" עם 5 שדות.';
  Routes.LIST.forEach(r => updateRouteUrl(r.id));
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
  const step1 = FORM_TEMPLATE
    ? `<a href="${FORM_TEMPLATE}" target="_blank" rel="noopener">יוצרים עותק לטופס המוכן</a> (פעם אחת).`
    : 'יוצרים טופס Google עם 5 שאלות "תשובה קצרה", בסדר הזה: שם התלמיד, מסלול, רמה, ציון, טעויות.';
  render(`${backTo('showHome')}<h1>מסלולים למורה</h1>
    <p class="sub">פותחים מסלול, מורידים רמות שלא צריך, ושולחים לתלמיד את הקישור. ההתקדמות נשמרת במכשיר של התלמיד.</p>
    <div class="teacher-setup">
      <input id="teacherStudent" class="route-url" placeholder="שם התלמיד (לא חובה)" maxlength="40" oninput="updateTeacher()">
      <details class="form-setup">
        <summary>תוצאות לגיליון שלך (לא חובה)</summary>
        <ol class="sub">
          <li>${step1}</li>
          <li>בטופס: ⋮ ואז "קבלת קישור שמולא מראש". כותבים משהו בכל שדה, לוחצים "קבלת קישור" ומעתיקים.</li>
          <li>מדביקים כאן. אחרי כל אימון של התלמיד במסלול תתווסף שורה לגיליון התשובות של הטופס.</li>
        </ol>
        <input id="teacherForm" class="route-url" dir="ltr" placeholder="https://docs.google.com/forms/…" oninput="updateTeacher()">
        <p class="sub" id="formStatus"></p>
      </details>
    </div>
    <div class="route-list">${cards}</div>`);
  try { document.getElementById('teacherForm').value = localStorage.getItem(TEACHER_FORM_KEY) || ''; } catch (e) {}
  if (document.getElementById('teacherForm').value) document.querySelector('.form-setup').open = true;
  updateTeacher();
}

// ---------- התחלה ----------
const params = new URLSearchParams(location.search);
activeRoute = Routes.fromQuery(location.search);
if (activeRoute && params.has('p')) {
  const report = activeRoute;
  activeRoute = null;
  showProgressReport(report, params);
} else if (activeRoute) {
  Routes.save(activeRoute);
  showRoute();
} else {
  showHome();
}
