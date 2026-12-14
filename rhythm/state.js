// תרגול קצב: קבועים ומצב התרגיל. נטען ראשון; שאר הקבצים משתמשים במשתנים האלה.

const R = window.RhythmCore;
const PLAY_ICON = '<svg viewBox="0 0 24 24" width="36" height="36"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
const KINDS = ['dictation', 'tap', 'complete', 'meter'];
const TEMPOS = [60, 70, 80, 90, 100, 110, 120];
const SETTINGS_KEY = 'mt_rhythm_settings';
const ANSWERS = ['write', 'choose']; // הכתבה: כותבים את התווים, או בוחרים 1 מ-4

const state = { kind: 'dictation', level: 1, tempo: 60, parts: R.DEFAULT_PARTS.slice(), metro: true, syllables: false, countIn: 1, tapClick: !matchMedia('(hover: none)').matches, answer: 'write', right: 0, total: 0 };
let cur = null; // התרגיל הנוכחי
