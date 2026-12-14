# CLAUDE.md: מפה וכללים לסשנים של Claude

אתר סטטי בעברית (RTL) לתורת המוזיקה. אין build; GitHub Pages מפרסם מ-`main`.
פירוט מלא של כל קובץ: `README.md`. כאן רק מה שצריך כדי להתחיל לעבוד בלי לסייר במאגר.

## כללים קבועים (מהמשתמש)
- הכול בעברית: תשובות, דיווחים, הודעות קומיט ותיאורי PR. פנייה למשתמש בלשון זכר.
- ממשק נקי. שינויים קטנים וממוקדים: נושא אחד בכל PR, PR אחד = קומיט אחד (מיזוג squash), כדי שאפשר יהיה לבטל.
- לבדוק הכול, לפתוח PR, ולשאול את המשתמש לפני מיזוג. לא למזג לבד.
- רמות אימון חדשות נוספות **בסוף** הרשימה (מסלולים וקישורים מזהים רמה לפי המקום ברשימה).
- האתר לא טוען שום דבר מאתר אחר (גופנים וספריות ב-`fonts/` ו-`vendor/`), חוץ ממונה הכניסות לגיליון Google.
- קובץ חדש שהדף טוען: להוסיף ל-`PRECACHE` ב-`sw.js` (בדיקת האופליין נכשלת אחרת).
- דיווח סיום קצר: מה השתנה, קישור ל-PR, שאלת מיזוג.

## חיסכון
- קבצים גדולים: לקרוא לפי `grep -n` וטווח שורות, לא בשלמותם. הגדולים: `rhythm-core.js` (65K), `music_theory_worksheets_generator.html` (53K), `rewards.js` (47K).
- מקומית להריץ רק את הבדיקות של הנושא שהשתנה. הסט המלא רץ ב-GitHub Actions על כל PR. מהפלט לקרוא רק כישלונות.

## איפה כל דבר
| נושא | קבצים |
| --- | --- |
| לוגיקה משותפת (צלילים, מבנים, סימני היתק, ציור חמשה) | `theory-core.js` |
| מהלכים הרמוניים והובלת קולות | `harmony-core.js` |
| דף התרגול | `music_theory_exercise_tool.html` + `practice/*.js` לפי נושא |
| רמות האימון (קריאה ושמיעה) | `practice/training.js` (`EAR_LEVELS`, `READ_LEVELS`) |
| שירה במיקרופון | `sing-core.js` (זיהוי גובה), `practice/sing.js` |
| תרגול מקצב | `rhythm_practice.html` + `rhythm/*.js`; לוגיקה ורמות ב-`rhythm-core.js` (`LEVELS`). קוד הדף נערך ב-`rhythm/`, לא ב-HTML |
| דפי עבודה להדפסה/PDF | `music_theory_worksheets_generator.html` (`PRESETS`, "דף מהטעויות שלי") |
| התאמה אישית: מורה/מתרגל, קישור התקדמות, טופס מורה | `personal.html`, `personal.js`, `routes.js` (המסלולים) |
| האוסף, יעד יומי, חזרה על טעויות (`mt_rewards`) | `rewards.js`, `rewards.css` |
| ניווט, "על מה לוחצים?", בדיקת עדכון | `site-nav.js`, `help-panel.js`, `update-check.js` + `version.json` |
| עבודה בלי רשת | `sw.js` (`PRECACHE`) |
| מונה כניסות | `visit-counter.js`; הסקריפט בגיליון: `tools/visit-counter.gs` |

## בדיקות
התקנה פעם אחת: `npm install` (ה-Chromium המותקן בסביבת הענן עובד עם ה-Playwright של המאגר).

| מה השתנה | פקודה |
| --- | --- |
| הכול (כמו ב-CI) | `npm test` |
| לוגיקה בלבד (מהיר, בלי דפדפן) | `npm run test:logic`, או קובץ אחד: `node tests/theory-core.test.js` (גם `rhythm-core`, `harmony-core`, `sing-core`) |
| ממשק, נושא אחד | `node --test tests/ui/<נושא>.test.js` |

קבצי הממשק ב-`tests/ui/` (העזרים המשותפים ב-`helpers.js`: `openPage`, `noErrors`, `answerCorrectly` ועוד):
`pages` (דפים נטענים), `reading` (תרגול קריאה), `ear` (תרגול שמיעה), `sing` (שירה, מיקרופון מדומה),
`practice` (הגדרות, אימון לפי שלבים, חזרה על טעויות, שיתוף), `rhythm`, `personal`, `help-panel`, `offline`.
כל בדיקה רצה במחשב ובטלפון ונכשלת על כל שגיאת JavaScript בדף.

הערה: שרת סטטי מקומי מציג בראש הדף את ה-front matter של Jekyll. זה לא באג.
