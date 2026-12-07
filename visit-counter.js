// ספירת כניסות לגיליון Google של בעל האתר.
// כל טעינת דף שולחת שורה אחת לסקריפט (Apps Script) שרץ על חשבון ה-Google שלו ורושם אותה בגיליון.
// נשלח: שם האתר, הדף, מאיזה אתר הגיעו, טלפון או מחשב, והאם זה ביקור ראשון בדפדפן הזה.
// לא נשלח שום מידע מזהה (לא כתובת IP, לא עוגיות, לא מזהה משתמש).
// אותו קובץ מתאים גם לאתר אחר: מעתיקים אותו ומשנים את SITE.
(function () {
  // הכתובת שמקבלים מ-Apps Script אחרי "פריסה" (נגמרת ב-/exec). ריק = לא סופרים
  const ENDPOINT = 'https://script.google.com/macros/s/AKfycbxRVIV47NvbUdMwBFHFoeFL36SnqYglsOrShJeSt2T9_vItUDrVe6Ol6n2fK-Mgzm3w/exec';
  const SITE = 'תורת המוזיקה';
  const SEEN_KEY = 'visit-counter-seen';

  if (!ENDPOINT) return;
  // לא סופרים עבודה על המחשב המקומי ובדיקות
  if (location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return;

  let firstVisit = false;
  try {
    firstVisit = !localStorage.getItem(SEEN_KEY);
    if (firstVisit) localStorage.setItem(SEEN_KEY, '1');
  } catch (e) { /* בלי אחסון: לא יודעים אם זה ביקור ראשון */ }

  let from = '';
  try {
    const ref = document.referrer ? new URL(document.referrer) : null;
    // מעבר בין דפים באותו אתר הוא לא "הגעה מבחוץ"
    if (ref && ref.hostname !== location.hostname) from = ref.hostname;
  } catch (e) { /* כתובת לא תקינה */ }

  const page = (location.pathname.split('/').pop() || 'index.html') +
    (new URLSearchParams(location.search).get('mode') ? '?mode=' + new URLSearchParams(location.search).get('mode') : '');

  const data = JSON.stringify({
    site: SITE,
    page,
    from,
    device: matchMedia('(pointer: coarse)').matches ? 'טלפון/טאבלט' : 'מחשב',
    first: firstVisit
  });

  // sendBeacon לא מעכב את הדף ולא נכשל בשגיאה גלויה כשאין רשת
  try {
    if (navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, data)) return;
  } catch (e) { /* ננסה בדרך השנייה */ }
  fetch(ENDPOINT, { method: 'POST', body: data, mode: 'no-cors', keepalive: true }).catch(() => {});
})();
