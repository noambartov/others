// שירה: זיהוי גובה הצליל מהמיקרופון, בלי ספריות חיצוניות. עובד בדפדפן וב-Node (לבדיקות).
//   detectPitch  - תדר של קטע קול קצר (שיטת YIN), או null כשהקול חלש מדי או לא צליל ברור
//   centsOff     - כמה סנט הצליל רחוק מהיעד, בלי קשר לאוקטבה (גברים וילדים שרים באוקטבות שונות)
//   tracker      - מחליט מתי הצליל יציב מספיק: נכון אחרי כשליש שנייה ביעד, שגוי אחרי יותר משנייה על צליל אחר
(function (root) {
  const MIN_FREQ = 70;     // בס נמוך
  const MAX_FREQ = 1100;   // סופרן גבוה
  const MIN_RMS = 0.01;    // מתחת לזה: שקט או רעש רקע, לא שירה
  const YIN_THRESHOLD = 0.15;
  const MAX_APERIODIC = 0.35; // מעל זה הקטע לא מחזורי (רעש, דיבור, כמה קולות יחד)

  function rms(buf) {
    let s = 0;
    for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    return Math.sqrt(s / buf.length);
  }

  // מחזיר { freq, clarity, rms } או null
  function detectPitch(buf, sampleRate, opts = {}) {
    const minRms = opts.minRms === undefined ? MIN_RMS : opts.minRms;
    const level = rms(buf);
    if (level < minRms) return null;
    const tauMin = Math.floor(sampleRate / MAX_FREQ);
    const tauMax = Math.min(Math.floor(sampleRate / MIN_FREQ), Math.floor(buf.length / 2));
    const w = buf.length - tauMax;
    const d = new Float32Array(tauMax + 1);
    for (let tau = 1; tau <= tauMax; tau++) {
      let sum = 0;
      for (let i = 0; i < w; i++) {
        const diff = buf[i] - buf[i + tau];
        sum += diff * diff;
      }
      d[tau] = sum;
    }
    // הפרש מנורמל: מונע בחירה של השהיה קצרה מדי
    const cmnd = new Float32Array(tauMax + 1);
    cmnd[0] = 1;
    let running = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      running += d[tau];
      cmnd[tau] = running ? d[tau] * tau / running : 1;
    }
    let tau = -1;
    for (let t = tauMin; t <= tauMax; t++) {
      if (cmnd[t] < YIN_THRESHOLD) {
        while (t + 1 <= tauMax && cmnd[t + 1] < cmnd[t]) t++;
        tau = t;
        break;
      }
    }
    if (tau < 0) {
      // אין מינימום מתחת לסף: לוקחים את הנמוך ביותר, רק אם הוא עדיין ברור מספיק
      let best = tauMin;
      for (let t = tauMin; t <= tauMax; t++) if (cmnd[t] < cmnd[best]) best = t;
      if (cmnd[best] > MAX_APERIODIC) return null;
      tau = best;
    }
    // דיוק בין דגימות: פרבולה דרך שלוש הנקודות
    let exact = tau;
    if (tau > 1 && tau < tauMax) {
      const a = cmnd[tau - 1], b = cmnd[tau], c = cmnd[tau + 1];
      const den = a - 2 * b + c;
      if (den) exact = tau + (a - c) / (2 * den);
    }
    const freq = sampleRate / exact;
    if (freq < MIN_FREQ || freq > MAX_FREQ) return null;
    return { freq, clarity: 1 - cmnd[tau], rms: level };
  }

  const freqToMidi = f => 69 + 12 * Math.log2(f / 440);

  // סטייה בסנט מהיעד, מקופלת לאוקטבה אחת: בין -600 ל-600
  function centsOff(freq, targetMidi) {
    const c = (freqToMidi(freq) - targetMidi) * 100;
    return c - 1200 * Math.round(c / 1200);
  }

  // החלטה על רצף של מדידות. feed(timeMs, freq|null) מחזיר אחד מ:
  //   { state: 'silent' } | { state: 'singing', cents } | { state: 'right', cents } | { state: 'wrong', semis }
  // semis: בכמה חצאי טונים הצליל היציב רחוק מהיעד (מקופל, בין -5 ל-6)
  function tracker(targetMidi, opts = {}) {
    const tol = opts.tol || 45;            // סנט: בתוך זה זה הצליל הנכון
    const holdMs = opts.holdMs || 350;     // כמה זמן להחזיק את הצליל הנכון
    const wrongMs = opts.wrongMs || 1200;  // כמה זמן על צליל אחר עד שזה נחשב טעות
    const gapMs = opts.gapMs || 150;       // הפסקה קצרה (נשימה, עיצור) לא מאפסת
    let rightSince = null, wrongSince = null, wrongSemis = null, lastHeard = -Infinity, wrongReported = null;
    return {
      feed(t, freq) {
        if (!freq) {
          if (t - lastHeard > gapMs) { rightSince = null; wrongSince = null; wrongSemis = null; wrongReported = null; }
          return { state: 'silent' };
        }
        lastHeard = t;
        const cents = centsOff(freq, targetMidi);
        if (Math.abs(cents) <= tol) {
          wrongSince = null; wrongSemis = null;
          if (rightSince === null) rightSince = t;
          if (t - rightSince >= holdMs) return { state: 'right', cents };
          return { state: 'singing', cents };
        }
        rightSince = null;
        let semis = Math.round(cents / 100);
        if (semis === -6) semis = 6;
        if (semis !== wrongSemis) { wrongSemis = semis; wrongSince = t; }
        // אותה טעות מדווחת פעם אחת, עד ששרים משהו אחר
        if (semis !== 0 && t - wrongSince >= wrongMs && wrongReported !== semis) {
          wrongReported = semis;
          return { state: 'wrong', semis, cents };
        }
        return { state: 'singing', cents };
      }
    };
  }

  const SingCore = { detectPitch, centsOff, freqToMidi, tracker, rms, MIN_RMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = SingCore;
  else root.SingCore = SingCore;
})(typeof window !== 'undefined' ? window : this);
