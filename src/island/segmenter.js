'use strict';
/**
 * Live typing: cut the microphone stream into short pieces (at the small
 * pauses between phrases, and at least every few seconds while talking on),
 * so each piece is written and typed while the user keeps talking.
 *
 * Feed it frames of 16 kHz mono samples; it calls onSegment({ samples,
 * seconds, peak }) whenever a phrase ends (a pause after some speech), and
 * flush() hands back whatever is left when the user stops.
 *
 * Works in the island (browser) and in Node for the tests.
 */
(function (root) {
  function Segmenter({ sampleRate = 16000, pauseMs = 320, minSpeechMs = 150, maxSeconds = 3.5, hardSeconds = 7, onSegment } = {}) {
    this.rate = sampleRate;
    this.pauseMs = pauseMs;
    this.minSpeechMs = minSpeechMs;
    this.maxSeconds = maxSeconds;
    this.hardSeconds = hardSeconds;
    this.onSegment = onSegment || (() => {});
    this.floor = 0.008;          // background noise level, learned as we go
    this.voice = 0.06;           // typical loudness of the user's speech, learned as we go
    this.run = 0;                // loud frames in a row
    this.carry = Infinity;       // the pause that ended the previous phrase (none yet: the start)
    this.reset([]);
  }

  Segmenter.prototype.reset = function (preroll) {
    this.frames = preroll;       // frames of the phrase being built
    this.length = preroll.reduce((n, f) => n + f.length, 0);
    this.speechMs = 0;
    this.silenceMs = 0;
    this.peak = 0;
    this.gapBefore = 0;          // ms of quiet before this phrase's speech began
  };

  Segmenter.rms = function (frame) {
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    return Math.sqrt(sum / frame.length);
  };

  /** One frame of samples (any length, ~1024 is good). Returns the frame's loudness. */
  Segmenter.prototype.push = function (frame) {
    const ms = (frame.length / this.rate) * 1000;
    const level = Segmenter.rms(frame);
    this.level = level;
    // Loud enough to be speech: above the room noise, and not far below the
    // user's own speaking level (the mic's auto volume lifts quiet gaps).
    // Low on purpose: a soft voice must still count as speech.
    const loud = level > Math.max(0.006, this.floor * 2.5, this.voice * 0.15);
    // Softer still: any voice above the room noise. Used only to tell that
    // the user is still talking (so the auto-stop waits), never to cut pieces.
    this.voiced = level > Math.max(0.004, this.floor * 1.8);

    if (loud) {
      this.run++;
      this.voice = Math.min(0.5, this.voice * 0.92 + level * 0.08);
    } else {
      this.run = 0;
      // Learn the room's noise from quiet frames only.
      this.floor = Math.min(0.05, Math.max(0.002, this.floor * 0.95 + level * 0.05));
    }

    this.frames.push(frame);
    this.length += frame.length;
    for (let i = 0; i < frame.length; i++) { const a = Math.abs(frame[i]); if (a > this.peak) this.peak = a; }

    if (loud) {
      if (this.speechMs === 0) this.gapBefore = this.carry + this.silenceMs;
      this.speechMs += ms;
      // One loud frame alone (a click, a cough) does not end a pause.
      if (this.run >= 2) this.silenceMs = 0;
    } else {
      this.silenceMs += ms;
    }

    // A short sound with nothing after it is not speech: let it go.
    if (!loud && this.speechMs > 0 && this.speechMs < 100 && this.silenceMs >= this.pauseMs) {
      this.reset(this.frames.slice(-5));
      return level;
    }

    if (this.speechMs === 0) {
      // Nothing said yet: keep only a short lead-in so the first word's start is not clipped.
      const keep = Math.ceil(0.6 * this.rate);      // a soft first syllable can start below the threshold
      while (this.length - this.frames[0].length >= keep) { this.length -= this.frames.shift().length; }
      this.peak = 0;
      return level;
    }

    const seconds = this.length / this.rate;
    // A very short bit ("Yes.") is not sent on its own after a normal pause:
    // Whisper guesses on tiny clips. It waits for what comes next, unless the
    // user really stops (1.2 s).
    const paused = (this.speechMs >= 800 && this.silenceMs >= this.pauseMs)
      || (this.speechMs >= this.minSpeechMs && this.silenceMs >= 1200);
    // Talking on without a pause: cut at the next tiny gap between words, so
    // the text keeps up with the voice.
    const longEnough = seconds >= this.maxSeconds && this.silenceMs >= 120;
    if (paused || longEnough || seconds >= this.hardSeconds) this.cut();
    return level;
  };

  Segmenter.prototype.cut = function () {
    const seg = this.take();
    this.carry = this.silenceMs;
    // After a real pause the tail is silence: keep 0.4 s of it as the next
    // lead-in. After a cut between words, only the gap itself, so no half word
    // is heard twice.
    const tail = this.frames.slice(this.silenceMs >= this.pauseMs ? -6 : -2);
    this.reset(seg ? tail : []);
    if (seg) this.onSegment(seg);
  };

  Segmenter.prototype.take = function () {
    if (this.speechMs < this.minSpeechMs * 0.8) return null;
    const samples = new Float32Array(this.length);
    let o = 0;
    for (const f of this.frames) { samples.set(f, o); o += f.length; }
    return { samples, seconds: this.length / this.rate, peak: this.peak, gapBefore: this.gapBefore };
  };

  /** The user stopped: whatever phrase is in progress, or null if it held no speech. */
  Segmenter.prototype.flush = function () {
    const seg = this.take();
    this.reset([]);
    return seg;
  };

  /**
   * 16-bit PCM WAV, what Whisper reads best and fastest. A quiet recording is
   * turned up (up to 10x) so a soft voice is heard as clearly as a loud one.
   */
  Segmenter.wav = function (samples, rate = 16000, { normalize = true } = {}) {
    if (normalize) {
      let peak = 0;
      for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > peak) peak = a; }
      const gain = peak > 0 ? Math.min(10, 0.9 / peak) : 1;
      if (gain > 1.15) { const out = new Float32Array(samples.length); for (let i = 0; i < samples.length; i++) out[i] = samples[i] * gain; samples = out; }
    }
    const buf = new ArrayBuffer(44 + samples.length * 2);
    const v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return buf;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Segmenter;
  else root.Segmenter = Segmenter;
})(this);
