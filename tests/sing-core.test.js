// בדיקות לזיהוי גובה הצליל בשירה. הרצה: node tests/sing-core.test.js
const assert = require('assert');
const S = require('../sing-core.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (e) {
    console.error('FAIL: ' + name);
    throw e;
  }
}

const SR = 48000;
const N = 2048;
const midiFreq = m => 440 * Math.pow(2, (m - 69) / 12);

// קול מסונתז: צליל יסוד והרמוניות (כמו קול אדם), אפשר עם ויברטו ורעש
function voice(freq, { amp = 0.2, harmonics = [1, 0.5, 0.3, 0.2], vibrato = 0, noise = 0, offset = 0 } = {}) {
  const buf = new Float32Array(N);
  let phase = 0;
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let i = 0; i < N; i++) {
    const t = (i + offset) / SR;
    const f = freq * Math.pow(2, vibrato * Math.sin(2 * Math.PI * 5.5 * t) / 1200);
    phase += 2 * Math.PI * f / SR;
    let v = 0;
    harmonics.forEach((a, h) => { v += a * Math.sin((h + 1) * phase); });
    buf[i] = amp * v + noise * rand();
  }
  return buf;
}

test('pure tones across the singing range are found within 5 cents', () => {
  for (let m = 40; m <= 84; m++) {
    const r = S.detectPitch(voice(midiFreq(m), { harmonics: [1] }), SR);
    assert.ok(r, 'detected midi ' + m);
    assert.ok(Math.abs(S.centsOff(r.freq, m)) < 5, `midi ${m}: off by ${S.centsOff(r.freq, m).toFixed(1)}`);
  }
});

test('a voice-like tone with harmonics is not mistaken for its octave', () => {
  for (const m of [43, 48, 55, 60, 64, 67, 72, 76]) {
    const r = S.detectPitch(voice(midiFreq(m), { harmonics: [1, 0.9, 0.7, 0.5, 0.3] }), SR);
    assert.ok(Math.abs(S.freqToMidi(r.freq) - m) < 0.1, `midi ${m} detected as ${S.freqToMidi(r.freq).toFixed(2)}`);
  }
});

test('a weak fundamental (strong second harmonic) is still the sung note', () => {
  const m = 57;
  const r = S.detectPitch(voice(midiFreq(m), { harmonics: [0.3, 1, 0.4] }), SR);
  assert.ok(Math.abs(S.freqToMidi(r.freq) - m) < 0.1, 'detected ' + S.freqToMidi(r.freq).toFixed(2));
});

test('vibrato and light noise stay near the note', () => {
  const m = 62;
  for (let k = 0; k < 6; k++) {
    const r = S.detectPitch(voice(midiFreq(m), { vibrato: 30, noise: 0.03, offset: k * 1500 }), SR);
    assert.ok(r && Math.abs(S.centsOff(r.freq, m)) < 40, 'within vibrato');
  }
});

test('silence and a quiet room are ignored', () => {
  assert.strictEqual(S.detectPitch(new Float32Array(N), SR), null);
  assert.strictEqual(S.detectPitch(voice(300, { amp: 0.003 }), SR), null, 'too weak');
});

test('noise alone is not a note', () => {
  let seed = 3;
  const buf = new Float32Array(N).map(() => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.5);
  assert.strictEqual(S.detectPitch(buf, SR), null);
});

test('cents are measured regardless of octave', () => {
  assert.ok(Math.abs(S.centsOff(midiFreq(48), 60)) < 1e-6, 'an octave below is the same note');
  assert.ok(Math.abs(S.centsOff(midiFreq(84), 60)) < 1e-6, 'two octaves above too');
  assert.ok(Math.abs(S.centsOff(midiFreq(61), 60) - 100) < 1e-6);
  assert.ok(Math.abs(S.centsOff(midiFreq(59), 60) + 100) < 1e-6);
  assert.ok(Math.abs(S.centsOff(midiFreq(66), 60)) <= 600);
});

test('tracker: a third of a second on the note is right', () => {
  const tr = S.tracker(60);
  const f = midiFreq(60) * Math.pow(2, 20 / 1200);
  assert.strictEqual(tr.feed(0, f).state, 'singing');
  assert.strictEqual(tr.feed(200, f).state, 'singing');
  assert.strictEqual(tr.feed(360, f).state, 'right');
});

test('tracker: an octave lower counts, a short breath does not reset, silence does', () => {
  const tr = S.tracker(64);
  const f = midiFreq(52);
  tr.feed(0, f);
  tr.feed(100, null);
  assert.strictEqual(tr.feed(360, f).state, 'right', 'breath of 100ms is fine');
  const tr2 = S.tracker(64);
  tr2.feed(0, f);
  tr2.feed(100, null);
  tr2.feed(400, null);
  assert.strictEqual(tr2.feed(500, f).state, 'singing', 'long silence starts again');
});

test('tracker: gliding into the note is not a mistake; holding another note is, once', () => {
  const tr = S.tracker(60);
  // גלישה מלמטה: עובר דרך צלילים אחרים מהר
  [57, 58, 59].forEach((m, i) => assert.strictEqual(tr.feed(i * 100, midiFreq(m)).state, 'singing'));
  const tr2 = S.tracker(60);
  let res = [];
  for (let t = 0; t <= 2000; t += 50) res.push(tr2.feed(t, midiFreq(62)));
  const wrong = res.filter(r => r.state === 'wrong');
  assert.strictEqual(wrong.length, 1, 'reported once');
  assert.strictEqual(wrong[0].semis, 2, 'a whole tone too high');
  for (let t = 2050; t <= 2500; t += 50) res.push(tr2.feed(t, midiFreq(60)));
  assert.strictEqual(res[res.length - 1].state, 'right', 'then corrected');
});

test('tracker: slightly out of tune (60 cents) is neither right nor yet wrong', () => {
  const tr = S.tracker(60);
  const f = midiFreq(60) * Math.pow(2, 60 / 1200);
  let last;
  for (let t = 0; t <= 600; t += 50) last = tr.feed(t, f);
  assert.strictEqual(last.state, 'singing');
  assert.ok(last.cents > 50);
});

console.log(`sing-core: ${passed} tests passed`);
