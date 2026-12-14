// ספירת כניסות לגיליון Google של בעל האתר.
// כל טעינת דף שולחת שורה אחת לסקריפט (Apps Script) שרץ על חשבון ה-Google שלו ורושם אותה בגיליון.
// נשלח: שם האתר, הדף, מאיזה אתר הגיעו, טלפון או מחשב (ואם נפתח מאפליקציה במסך הבית), והאם זה ביקור ראשון בדפדפן הזה.
// לא נשלח שום מידע מזהה (לא כתובת IP, לא עוגיות, לא מזהה משתמש).
// אותו קובץ מתאים גם לאתר אחר: מעתיקים אותו ומשנים את SITE.
// ?from=... בכתובת קובע את "הגיעו מ" (קישורים מהאתר האישי), כי דפדפנים מסוימים מסתירים את המקור.
// ?me=1 מסמן את הדפדפן הזה כשל בעל האתר: הכניסות ממנו נרשמות תחת "<אתר> (אני)". ?me=0 מבטל.
(function () {
  // הכתובת שמקבלים מ-Apps Script אחרי "פריסה" (נגמרת ב-/exec). ריק = לא סופרים
  const ENDPOINT = 'https://script.google.com/macros/s/AKfycbxRVIV47NvbUdMwBFHFoeFL36SnqYglsOrShJeSt2T9_vItUDrVe6Ol6n2fK-Mgzm3w/exec';
  const SITE = 'תורת המוזיקה';
  const SEEN_KEY = 'visit-counter-seen';
  const OWNER_KEY = 'visit-counter-owner';
  const params = new URLSearchParams(location.search);

  // באפליקציה שהותקנה למסך הבית (באייפון ובאייפד יש לה אחסון נפרד מספארי, ואין בה שורת כתובת)
  // אי אפשר לפתוח את ?me=1. במקום זה: חמש הקשות מהירות על השורה התחתונה (לא על הקישור) מסמנות או מבטלות.
  function ownerTaps() {
    const footer = document.querySelector('footer');
    if (!footer) return;
    footer.style.touchAction = 'manipulation'; // בלי הגדלה בהקשה כפולה בטלפון
    let taps = [];
    footer.addEventListener('click', e => {
      if (e.target.closest('a')) return;
      const now = Date.now();
      taps = taps.filter(t => now - t < 2500).concat(now);
      if (taps.length < 5) return;
      taps = [];
      let on;
      try {
        on = !localStorage.getItem(OWNER_KEY);
        if (on) localStorage.setItem(OWNER_KEY, '1'); else localStorage.removeItem(OWNER_KEY);
      } catch (err) { return; }
      const note = document.createElement('div');
      note.className = 'owner-note';
      note.textContent = on ? 'המכשיר הזה סומן כשלך' : 'הסימון בוטל';
      note.style.cssText = 'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:9999;' +
        'background:#333;color:#fff;padding:8px 16px;border-radius:8px;font-size:14px;';
      document.body.appendChild(note);
      setTimeout(() => note.remove(), 2500);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ownerTaps);
  else ownerTaps();

  if (!ENDPOINT) return;
  // לא סופרים עבודה על המחשב המקומי ובדיקות
  if (location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return;

  let owner = false;
  try {
    if (params.get('me') === '1') localStorage.setItem(OWNER_KEY, '1');
    if (params.get('me') === '0') localStorage.removeItem(OWNER_KEY);
    owner = !!localStorage.getItem(OWNER_KEY);
  } catch (e) { /* בלי אחסון: נספר כמבקר רגיל */ }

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
  if (params.get('from')) from = params.get('from').slice(0, 100);

  const page = (location.pathname.split('/').pop() || 'index.html') +
    (params.get('mode') ? '?mode=' + params.get('mode') : '');

  const data = JSON.stringify({
    site: owner ? SITE + ' (אני)' : SITE,
    page,
    from,
    device: (matchMedia('(pointer: coarse)').matches ? 'טלפון/טאבלט' : 'מחשב') +
      // נפתח מאפליקציה שהותקנה למסך הבית, ולא מדפדפן
      (matchMedia('(display-mode: standalone)').matches || navigator.standalone ? ' (אפליקציה)' : ''),
    first: firstVisit
  });

  // sendBeacon לא מעכב את הדף ולא נכשל בשגיאה גלויה כשאין רשת
  try {
    if (navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, data)) return;
  } catch (e) { /* ננסה בדרך השנייה */ }
  fetch(ENDPOINT, { method: 'POST', body: data, mode: 'no-cors', keepalive: true }).catch(() => {});
})();
