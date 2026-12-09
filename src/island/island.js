'use strict';
/**
 * The island renderer: records the microphone, draws the live wave, and shows
 * what the main process is doing. It never decides what to type; it only
 * hands the audio back.
 */

const $ = (id) => document.getElementById(id);
const pill = $('pill');
const title = $('title');
const sub = $('sub');
const modeChip = $('mode');
const bars = Array.from(document.querySelectorAll('#wave i'));

let rec = null;          // { stream, recorder, chunks, ctx, analyser, raf, started, peak, discard }
let collapseTimer = null;
let tickTimer = null;
let hovered = false;
let sounds = true;
let ghost = false;          // island switched off: sounds only

// ------------------------------------------------------------------ view

function view(state, t = '', s = '') {
  clearTimeout(collapseTimer);
  pill.dataset.state = state;
  pill.classList.remove('hidden', 'wide');
  title.textContent = t;
  sub.textContent = s;
}

function collapse(after = 0) {
  clearTimeout(collapseTimer);
  collapseTimer = setTimeout(() => {
    if (hovered && pill.dataset.state === 'error') return collapse(1200);   // let them read it
    pill.classList.add('hidden');
    setTimeout(() => {
      if (!pill.classList.contains('hidden')) return;                     // reopened meanwhile
      pill.dataset.state = 'idle';
      window.voizy.send('island:idle');
    }, 420);
  }, after);
}

function setMode(mode) {
  const en = mode === 'english';
  modeChip.textContent = en ? '→ English' : 'As spoken';
  modeChip.classList.toggle('english', en);
}

function clock(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// ------------------------------------------------------------------ sound

let audioCtx = null;
function chime(up) {
  if (!sounds) return;
  try {
    audioCtx = audioCtx || new AudioContext();
    const now = audioCtx.currentTime;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(up ? 660 : 880, now);
    o.frequency.exponentialRampToValueAtTime(up ? 990 : 590, now + 0.09);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.08, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    o.connect(g).connect(audioCtx.destination);
    o.start(now);
    o.stop(now + 0.16);
  } catch { /* no sound is fine */ }
}

/** Two low notes: something went wrong (the island shows why). */
function buzz() {
  try {
    audioCtx = audioCtx || new AudioContext();
    const now = audioCtx.currentTime;
    for (const [at, f] of [[0, 330], [0.16, 262]]) {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, now + at);
      g.gain.setValueAtTime(0.0001, now + at);
      g.gain.exponentialRampToValueAtTime(0.09, now + at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.13);
      o.connect(g).connect(audioCtx.destination);
      o.start(now + at);
      o.stop(now + at + 0.15);
    }
  } catch { /* no sound is fine */ }
}

// ------------------------------------------------------------------ recording

let words = 0;            // typed so far in this dictation, shown live

async function listen(opts) {
  if (rec) teardown();
  // Island switched off in the dashboard: nothing shows, the start and stop
  // sounds are the only signal, so they always play.
  ghost = !!opts.ghost;
  pill.classList.toggle('ghost', ghost);
  sounds = ghost || opts.sounds !== false;
  words = 0;
  setMode(opts.mode);
  // "Listening" only once the mic really listens (the chime comes then too):
  // words spoken before that would be lost.
  view('listening', '', '');

  let stream;
  const t0 = performance.now();
  // A healthy mic opens in well under a second; say so when the Mac is slow.
  const slow = setTimeout(() => view('listening', 'Opening mic', ''), 300);
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: opts.deviceId ? { exact: opts.deviceId } : undefined,
        channelCount: 1,
        // Noise suppression and echo cancellation also eat soft speech and word
        // endings; Whisper copes with room noise far better than with missing sound.
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: true,
      },
    });
    clearTimeout(slow);
    view('listening', 'Listening', '0:00');
  } catch (e) {
    clearTimeout(slow);
    window.voizy.send('island:diag', 'getUserMedia failed: ' + (e && e.name) + ' ' + (e && e.message));
    const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
    window.voizy.send('island:mic-error', denied ? 'Microphone is blocked. Allow it in the dashboard' : 'No microphone found');
    return;
  }

  // 16 kHz mono is what Whisper wants; the browser resamples the mic for us.
  const ctx = new AudioContext({ sampleRate: 16000 });
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.5;
  source.connect(analyser);

  // Pieces are numbered; interims of the piece being spoken carry its number.
  let piece = 0;
  let interimAt = 0;          // length (s) of the piece when its last interim was sent
  const interims = opts.interims !== false;
  const send = (seg, final) => {
    window.voizy.send('island:segment', seg
      ? { audio: Segmenter.wav(seg.samples, 16000), mime: 'audio/wav', seconds: seg.seconds, peak: seg.peak, gapBefore: seg.gapBefore, seq: piece, final }
      : { audio: null, seq: piece, final });
    piece++;
    interimAt = 0;
  };
  // Word by word: longer pieces (better accuracy), words arrive through interims.
  // Translating: shorter pieces, so English keeps up.
  const seg = new Segmenter(interims
    ? { sampleRate: 16000, pauseMs: 450, maxSeconds: 10, hardSeconds: 15, onSegment: (s) => send(s, false) }
    : { sampleRate: 16000, pauseMs: 320, maxSeconds: 3.5, hardSeconds: 7, onSegment: (s) => send(s, false) });
  const interim = () => {
    if (!interims || seg.speechMs < 350) return;
    const len = seg.length / 16000;
    if (len - interimAt < (interimAt === 0 ? 0.8 : 1.0)) return;     // main also spaces them to fit Groq's per-minute limit
    const cur = seg.take();
    if (!cur) return;
    interimAt = len;
    window.voizy.send('island:interim', { audio: Segmenter.wav(cur.samples, 16000), seconds: cur.seconds, gapBefore: cur.gapBefore, seq: piece });
  };

  rec = { stream, ctx, analyser, proc: null, seg, send, raf: 0, started: performance.now(), stopped: false,
    heard: false, lastLoud: performance.now(), autoStop: Number(opts.autoStop) || 0 };
  const mine = rec;

  // One line in the log per dictation: which mic opened and whether sound came.
  const track = stream.getAudioTracks()[0];
  let frames = 0, peak = 0;
  window.voizy.send('island:diag', `open ${ctx.state} ${track ? track.label + ' muted=' + track.muted + ' ' + track.readyState : 'no track'} after ${Math.round(performance.now() - t0)}ms`);
  setTimeout(() => {
    if (rec !== mine) return;
    window.voizy.send('island:diag', `after 2s: ${ctx.state}, ${frames} frames, peak ${peak.toFixed(3)}`);
    // A working mic is never exactly silent: pure zeros mean the Mac's sound
    // system is stuck or another app holds the mic. Say so instead of waiting.
    if (frames > 5 && peak === 0) {
      window.voizy.send('island:mic-error', 'Mic gives no sound. Restart your Mac');
    }
  }, 2000);

  const onFrame = (frame) => {
    if (!rec || rec !== mine || rec.stopped) return;
    frames++;
    for (let i = 0; i < frame.length; i += 16) peak = Math.max(peak, Math.abs(frame[i]));
    // The first quarter second holds our own start tick (the mic hears the
    // speaker); it is fed as silence so it is never typed as a word.
    const input = performance.now() - rec.started < 280 && sounds ? new Float32Array(frame.length) : frame;
    seg.push(input);
    interim();
    // Auto-stop: once the user has really spoken (not a click), a pause this
    // long after the last loud sound ends the dictation.
    if (seg.run > 0 || seg.voiced) rec.lastLoud = performance.now();
    if (seg.speechMs >= 300) rec.heard = true;
    if (rec.autoStop && rec.heard && performance.now() - rec.lastLoud >= rec.autoStop * 1000) {
      rec.autoStop = 0;
      window.voizy.send('island:stop');
    }
  };

  // The microphone frames: AudioWorklet where there is one (every current
  // Chromium), the older ScriptProcessor otherwise.
  try {
    await ctx.audioWorklet.addModule('capture-worklet.js');
    const node = new AudioWorkletNode(ctx, 'voizy-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
    node.port.onmessage = (ev) => onFrame(ev.data);
    source.connect(node);
    node.connect(ctx.destination);           // silent; it only has to run
    mine.proc = node;
  } catch (e) {
    const proc = ctx.createScriptProcessor(1024, 1, 1);
    proc.onaudioprocess = (ev) => {
      ev.outputBuffer.getChannelData(0).fill(0);
      onFrame(new Float32Array(ev.inputBuffer.getChannelData(0)));
    };
    source.connect(proc);
    proc.connect(ctx.destination);
    mine.proc = proc;
  }
  chime(true);

  const samples = new Float32Array(analyser.fftSize);
  const levels = bars.map(() => 0);
  const draw = () => {
    if (!rec) return;
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const v of samples) sum += v * v;
    const rms = Math.sqrt(sum / samples.length);
    // Bars: louder in the middle, each with a little life of its own.
    const loud = Math.min(1, rms * 9);
    const t = performance.now() / 1000;
    bars.forEach((bar, i) => {
      const centre = 1 - Math.abs(i - (bars.length - 1) / 2) / bars.length;
      const target = 4 + loud * 18 * centre * (0.75 + 0.25 * Math.sin(t * 9 + i * 1.7));
      levels[i] += (target - levels[i]) * 0.45;
      bar.style.height = levels[i].toFixed(1) + 'px';
    });
    rec.raf = requestAnimationFrame(draw);
  };
  draw();

  clearInterval(tickTimer);
  tickTimer = setInterval(subline, 250);
}

function subline() {
  if (!rec) return;
  const t = clock((performance.now() - rec.started) / 1000);
  sub.textContent = words ? `${t} · ${words} ${words === 1 ? 'word' : 'words'}` : t;
}

function teardown() {
  if (!rec) return;
  cancelAnimationFrame(rec.raf);
  clearInterval(tickTimer);
  try { if (rec.proc) { rec.proc.disconnect(); if (rec.proc.port) rec.proc.port.onmessage = null; } } catch { /* already */ }
  rec.stream.getTracks().forEach((t) => t.stop());
  rec.ctx.close().catch(() => {});
  rec = null;
}

function stopRecording(discard) {
  if (!rec) return;
  rec.stopped = true;
  chime(false);
  // The phrase still in progress goes out as the last one.
  if (!discard) rec.send(rec.seg.flush(), true);
  teardown();
}

// ------------------------------------------------------------------ events from main

window.voizy.on('island:listen', (opts) => listen(opts || {}).catch((e) => {
  console.error('listen failed: ' + (e && e.stack || e));
  teardown();
  window.voizy.send('island:mic-error', 'Could not start listening: ' + (e && e.message || e));
}));

window.voizy.on('island:stop', () => {
  view('writing', 'Writing', '');
  stopRecording(false);
});

window.voizy.on('island:cancel', () => {
  stopRecording(true);
  view('cancelled', 'Cancelled', '');
  collapse(700);
});

window.voizy.on('island:writing', () => { if (pill.dataset.state !== 'writing') view('writing', 'Writing', ''); });

window.voizy.on('island:done', (r) => {
  const words = r && r.words ? r.words : 0;
  if (r && !r.typed) {
    view('error', 'Copied, not typed', r.note || '');
    collapse(4200);
    return;
  }
  view('done', `${words} ${words === 1 ? 'word' : 'words'}`, r && r.used === 'polished' ? 'Cleaned up and typed' : 'Typed');
  collapse(1300);
});

window.voizy.on('island:error', (e) => {
  if (ghost) { ghost = false; pill.classList.remove('ghost'); buzz(); }
  teardown();
  view('error', (e && e.message) || 'Something went wrong', '');
  if (e && e.action === 'dashboard') pill.classList.add('wide');
  collapse(e && e.action ? 6000 : 3200);
});

window.voizy.on('island:mode', (m) => setMode(m && m.mode));

window.voizy.on('island:progress', (p) => { words = (p && p.words) || 0; subline(); });

// ------------------------------------------------------------------ buttons

modeChip.addEventListener('click', () => window.voizy.send('island:mode'));
$('cancel').addEventListener('click', () => window.voizy.send('island:cancel'));
$('done').addEventListener('click', () => window.voizy.send('island:stop'));
$('dash').addEventListener('click', () => { window.voizy.send('island:dashboard'); if (pill.dataset.state === 'error') collapse(0); });

// The window lets clicks through everywhere except over the pill itself.
pill.addEventListener('mouseenter', () => { hovered = true; window.voizy.send('island:hover', true); });
pill.addEventListener('mouseleave', () => { hovered = false; window.voizy.send('island:hover', false); });

// Wake the audio system when the island loads, so the first press after
// starting Voizy opens the mic as fast as every later one (about 0.1 s, not 1 s).
try { navigator.mediaDevices.enumerateDevices().catch(() => {}); } catch { /* no media devices */ }
