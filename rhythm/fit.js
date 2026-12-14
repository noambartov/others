// תרגול קצב: התאמת גודל התווים לגובה החלון.

// ===== התאמה לגובה החלון =====
// תרגיל ארוך לא דוחף את אזור התשובה אל מתחת למסך: התווים מוקטנים עד שהכול נכנס.
// הגודל נשמר לכל סוג ושלב, כך שגם התרגילים הבאים באותו שלב באותו גודל (מראה אחיד).
const FIT_MIN = 0.6;
const fitMemo = {};
let fitCur = null, fitQueued = false;
function fitKey() { return [state.kind, state.kind === 'dictation' ? state.answer : '', state.level, innerWidth, innerHeight].join('|'); }
function fitSvgs() { return [...document.querySelectorAll('#stage .score-view svg, #stage .tiles:not(.symbols) .tile svg')]; }
function fitScale() { return fitMemo[fitKey()] || 1; }
function fitScreen() {
  fitQueued = false;
  const stage = document.getElementById('stage');
  if (!stage || stage.offsetParent === null || !cur) return;
  const fresh = cur !== fitCur;
  fitCur = cur;
  const key = fitKey();
  let f = 1;  // מעבר לגודל שכבר נקבע לשלב הזה (ב-bigScore)
  const svgs = fitSvgs();
  if (!svgs.length) return;
  svgs.forEach(s => {
    if (!s.dataset.nat) s.dataset.nat = s.getBoundingClientRect().width;
  });
  const apply = k => svgs.forEach(s => { s.style.width = (s.dataset.nat * k).toFixed(1) + 'px'; });
  apply(f);
  for (let i = 0; i < 6; i++) {
    // שורת הפעולות צריכה להיות גלויה; שורת הקרדיט מתחתיה יכולה לגלול
    const over = document.getElementById('actions').getBoundingClientRect().bottom + scrollY + 4 - innerHeight;
    if (over <= 1 || f <= FIT_MIN) break;
    const scoreH = svgs.reduce((a, s) => a + s.getBoundingClientRect().height, 0);
    if (!scoreH) break;
    f = Math.max(FIT_MIN, f * (scoreH - over - 6) / scoreH);
    apply(f);
  }
  // רק לפי התרגיל עצמו, לא לפי מסך התשובה; הגודל רק קטן, כדי שיישאר אחיד
  const fits = document.getElementById('actions').getBoundingClientRect().bottom + scrollY + 4 - innerHeight <= 1;
  if (fresh && fits && f < 1) fitMemo[key] = Math.max(FIT_MIN, (fitMemo[key] || 1) * f);
}
function queueFit() { if (!fitQueued) { fitQueued = true; requestAnimationFrame(fitScreen); } }
new MutationObserver(queueFit).observe(document.getElementById('stage'), { childList: true, subtree: true });
addEventListener('resize', queueFit);
