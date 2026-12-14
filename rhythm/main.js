// תרגול קצב: הפעלה. נטען אחרון, אחרי שכל הפונקציות מוגדרות.

// ===== התחלה =====
loadSettings();
(function initialMode() {
  let mode = 'free';
  try { if (localStorage.getItem('mt_rhythm_mode') === 'train') mode = 'train'; } catch (e) {}
  const q = new URLSearchParams(location.search).get('mode');
  if (q === 'train' || q === 'free') mode = q;
  if (new URLSearchParams(location.search).get('ex')) mode = q || 'free';
  setMode(mode, true);
  // מתוך מסלול של מורה: נכנסים ישר לשלב, ובסוף חוזרים למסלול
  const step = parseInt(new URLSearchParams(location.search).get('step'), 10);
  if (mode === 'train' && step >= 1 && step <= R.STEPS.length) startTraining(step - 1);
})();
renderSettings();
updateScore();
if (appMode === 'free') newExercise(false);

// "על מה לוחצים?": הסבר קצר על תפעול המסך הנוכחי
HelpPanel.init({
  anchor: document.querySelector('.topbar'),
  topic: () => {
    const b = document.body.classList;
    if (b.contains('in-rewards')) return 'rewards';
    if (appMode === 'train') return b.contains('in-session') ? 'rhythm:session' : 'rhythm:train';
    if (state.kind === 'dictation') return state.answer === 'choose' ? 'rhythm:choose' : 'rhythm:write';
    return 'rhythm:' + state.kind;
  }
});
