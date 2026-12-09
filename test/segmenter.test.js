'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Segmenter = require('../src/island/segmenter');

const RATE = 16000;
const FRAME = 1024;
// Feed `ms` of a tone (speech-like loudness) or of near silence.
function feed(seg, ms, loud) {
  const n = Math.round((ms / 1000) * RATE / FRAME);
  for (let i = 0; i < n; i++) {
    const f = new Float32Array(FRAME);
    for (let j = 0; j < FRAME; j++) f[j] = loud ? 0.2 * Math.sin((i * FRAME + j) / 8) : (Math.random() - 0.5) * 0.002;
    seg.push(f);
  }
}

test('a pause after speech sends that phrase at once, while listening goes on', () => {
  const out = [];
  const seg = new Segmenter({ onSegment: (s) => out.push(s) });
  feed(seg, 600, false);
  feed(seg, 1500, true);
  assert.strictEqual(out.length, 0, 'nothing is sent mid-phrase');
  feed(seg, 700, false);
  assert.strictEqual(out.length, 1, 'the pause sends the phrase');
  assert.ok(out[0].seconds > 1.5 && out[0].seconds < 3, `phrase length ${out[0].seconds}`);
  assert.ok(out[0].peak > 0.15);
  feed(seg, 1200, true);
  feed(seg, 700, false);
  assert.strictEqual(out.length, 2, 'the next phrase follows');
});

test('short breaths inside a phrase do not cut it', () => {
  const out = [];
  const seg = new Segmenter({ onSegment: (s) => out.push(s) });
  feed(seg, 800, true); feed(seg, 250, false); feed(seg, 800, true);
  assert.strictEqual(out.length, 0);
});

test('silence alone is never sent, and flush returns the phrase in progress', () => {
  const out = [];
  const seg = new Segmenter({ onSegment: (s) => out.push(s) });
  feed(seg, 3000, false);
  assert.strictEqual(out.length, 0);
  assert.strictEqual(seg.flush(), null);
  feed(seg, 900, true);
  const last = seg.flush();
  assert.ok(last && last.seconds >= 0.85);
});

test('a lone click or cough is dropped, and a blip does not cancel a pause', () => {
  const out = [];
  const seg = new Segmenter({ onSegment: (s) => out.push(s) });
  feed(seg, 500, false); feed(seg, 64, true); feed(seg, 1500, false);
  assert.strictEqual(out.length, 0, 'a click alone is never sent');
  assert.strictEqual(seg.flush(), null);
  feed(seg, 1200, true); feed(seg, 200, false); feed(seg, 64, true); feed(seg, 200, false);
  assert.strictEqual(out.length, 1, 'the pause still ends the phrase despite the blip');
});

test('talking on without pauses is still cut every few seconds, at a gap between words', () => {
  const out = [];
  const seg = new Segmenter({ onSegment: (s) => out.push(s) });
  for (let i = 0; i < 8; i++) { feed(seg, 900, true); feed(seg, 130, false); }
  assert.ok(out.length >= 2, `pieces: ${out.length}`);
  assert.ok(out.every((s) => s.seconds < 5), 'each piece stays short');
  assert.ok(out[1].gapBefore < 650, 'a cut between words is not a sentence end');
});

test('the pause before a piece is reported', () => {
  const out = [];
  const seg = new Segmenter({ onSegment: (s) => out.push(s) });
  feed(seg, 800, true); feed(seg, 400, false); feed(seg, 900, false); feed(seg, 800, true); feed(seg, 400, false);
  assert.strictEqual(out.length, 2);
  assert.strictEqual(out[0].gapBefore, Infinity, 'the first piece starts the dictation');
  assert.ok(out[1].gapBefore >= 1100, `gap ${out[1].gapBefore}`);
});

test('a long phrase without a real pause is still cut', () => {
  const out = [];
  const seg = new Segmenter({ onSegment: (s) => out.push(s), maxSeconds: 4, hardSeconds: 6 });
  feed(seg, 7000, true);
  assert.ok(out.length >= 1);
});

test('wav header is correct', () => {
  const buf = Segmenter.wav(new Float32Array([0, 0.5, -0.5, 1]), RATE);
  const v = new DataView(buf);
  assert.strictEqual(buf.byteLength, 44 + 8);
  assert.strictEqual(String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3)), 'RIFF');
  assert.strictEqual(v.getUint32(24, true), RATE);
  assert.ok(Math.abs(v.getInt16(46, true) - 0.5 * 0x7fff) <= 1);
  assert.strictEqual(v.getInt16(50, true), 0x7fff);
});

test('a lone short word waits for what follows, unless the user really stops', () => {
  const out = [];
  const seg = new Segmenter({ onSegment: (s) => out.push(s) });
  feed(seg, 400, true); feed(seg, 700, false);
  assert.strictEqual(out.length, 0, '"Yes." then a normal pause: not sent alone');
  feed(seg, 1500, true); feed(seg, 700, false);
  assert.strictEqual(out.length, 1, 'sent together with the next words');
  feed(seg, 400, true); feed(seg, 1300, false);
  assert.strictEqual(out.length, 2, 'a real stop sends even a short word');
});

test('soft voice above the room noise counts as still talking (auto-stop waits)', () => {
  const seg = new Segmenter({ sampleRate: 16000, onSegment: () => {} });
  const frame = (amp) => { const f = new Float32Array(1024); for (let i = 0; i < f.length; i++) f[i] = amp * Math.sin(i / 6); return f; };
  for (let i = 0; i < 30; i++) seg.push(frame(0.004));         // the room: learns its noise
  assert.strictEqual(seg.voiced, false, 'room noise alone is not talking');
  for (let i = 0; i < 10; i++) seg.push(frame(0.2));           // normal speech
  seg.push(frame(0.012));                                       // soft trailing words
  assert.strictEqual(seg.voiced, true);
});
