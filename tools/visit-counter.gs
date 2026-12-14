// סקריפט Apps Script שמקבל כניסות מהאתרים ורושם אותן בגיליון.
// מדביקים אותו בגיליון Google: תוספים ← Apps Script, ופורסים כ"אפליקציית אינטרנט"
// (מפעילים בתור: אני, למי יש גישה: כל אחד). את הכתובת שמתקבלת שמים ב-ENDPOINT שב-visit-counter.js.
// הגיליון "כניסות" מקבל שורה לכל טעינת דף; הגיליון "סיכום" מחשב ממנו סכומים לבד.

/** @OnlyCurrentDoc */
// מגביל את ההרשאה לגיליון הזה בלבד

const LOG_SHEET = 'כניסות';
const SUMMARY_SHEET = 'סיכום';
const HEADERS = ['זמן', 'אתר', 'דף', 'הגיעו מ', 'מכשיר', 'ביקור ראשון'];

function doPost(e) {
  let data = {};
  try { data = JSON.parse(e.postData.contents); } catch (err) { return ok(); }
  const clip = v => String(v == null ? '' : v).slice(0, 200);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    log().appendRow([new Date(), clip(data.site), clip(data.page), clip(data.from), clip(data.device),
      data.first === true ? 'כן' : 'לא']);
  } finally {
    lock.releaseLock();
  }
  return ok();
}

// פתיחת הכתובת בדפדפן מראה שהסקריפט עובד
function doGet() {
  setup();
  return ContentService.createTextOutput('מונה הכניסות עובד');
}

function ok() {
  return ContentService.createTextOutput('ok');
}

function log() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName(LOG_SHEET) || setup();
}

// יוצר את שני הגיליונות בפעם הראשונה. אפשר להריץ שוב בלי נזק
function setup() {
  const ss = SpreadsheetApp.getActive();
  let sheet = ss.getSheetByName(LOG_SHEET);
  if (!sheet) {
    sheet = ss.getSheets().length === 1 && ss.getSheets()[0].getLastRow() === 0
      ? ss.getSheets()[0].setName(LOG_SHEET) : ss.insertSheet(LOG_SHEET);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange('1:1').setFontWeight('bold');
    sheet.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm');
    sheet.setRightToLeft(true);
  }
  // הסיכום נכתב מחדש בכל הרצה, כך שאחרי עדכון הסקריפט מספיק לפתוח את כתובת ה-/exec פעם אחת
  const s = ss.getSheetByName(SUMMARY_SHEET) || ss.insertSheet(SUMMARY_SHEET, 0);
  s.setRightToLeft(true);
  s.getRange(1, 1, 2, s.getMaxColumns()).clearContent();
  const L = `'${LOG_SHEET}'!A:F`;
  // הכניסות שלי (אתר שנגמר ב"(אני)") לא נספרות בטבלאות הכלליות, ומרוכזות בטבלה האחרונה
  const notMe = "B is not null and not B contains '(אני)'";
  const blocks = [
    ['כניסות לפי אתר', `=QUERY(${L}, "select B, count(A) where A is not null and ${notMe} group by B label count(A) 'כניסות'", 1)`],
    ['ב-7 הימים האחרונים', `=QUERY(${L}, "select B, count(A) where A > date '"&TEXT(TODAY()-7,"yyyy-mm-dd")&"' and ${notMe} group by B label count(A) 'כניסות'", 1)`],
    ['מאיפה הגיעו', `=QUERY(${L}, "select D, count(A) where D is not null and D <> '' and ${notMe} group by D order by count(A) desc label count(A) 'כניסות'", 1)`],
    ['לפי דף', `=QUERY(${L}, "select B, C, count(A) where A is not null and ${notMe} group by B, C order by count(A) desc label count(A) 'כניסות'", 1)`],
    ['מבקרים חדשים (ביקור ראשון)', `=QUERY(${L}, "select B, count(A) where F = 'כן' and ${notMe} group by B label count(A) 'מבקרים'", 1)`],
    ['הכניסות שלי (לא נספרות למעלה)', `=QUERY(${L}, "select B, E, count(A) where B contains '(אני)' group by B, E label count(A) 'כניסות'", 1)`],
  ];
  // כל טבלה בעמודות משלה, כדי שלא יידרסו זו את זו כשהן גדלות
  blocks.forEach(([title, formula], i) => {
    const col = 1 + i * 4;
    s.getRange(1, col).setValue(title).setFontWeight('bold');
    s.getRange(2, col).setFormula(formula);
  });
  return sheet;
}
