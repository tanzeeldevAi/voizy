'use strict';
/**
 * Voizy: press a shortcut, speak, and the words are typed where the cursor is.
 *
 *   shortcut ─► island drops down, mic opens ─► shortcut again (or a pause)
 *            ─► Whisper ─► clean-up ─► pasted into the front app ─► island tucks away
 *
 * The island never takes focus. That is the whole trick: the app you were
 * typing in stays in front, so the paste lands in it.
 */

const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, screen, clipboard,
  nativeImage, shell, systemPreferences, safeStorage, session, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');

const store = require('./store');
const stats = require('./stats');
const groq = require('./groq');
const gemini = require('./gemini');
const polish = require('./polish');
const typer = require('./typer');
const macwin = require('./macwin');
const { createTypist } = require('./typist');
const { agreedPrefix, plausible, looksRomanUrdu, dropOverlap, joinPiece, isRepeat, tokens, stripFillers, fixCaps, continueCase, commonPrefix, echoesHint } = require('./live');

const IS_MAC = process.platform === 'darwin';
const ISLAND_W = 520;
const ISLAND_H = 150;
const MAX_SECONDS = 900;           // live typing sends phrases as it goes, so long dictations are fine

let island = null;
let islandLoaded = false;        // its page has loaded; messages sent before wait in islandQueue
let islandQueue = [];
let islandBorn = 0;
let dashboard = null;
let tray = null;
let state = 'idle';            // idle | listening | writing
let registered = '';
let maxTimer = null;
let askedAxThisRun = false;

// ------------------------------------------------------------------ windows

function islandBounds() {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const b = display.bounds;
  const x = Math.round(b.x + (b.width - ISLAND_W) / 2);
  // On a Mac the island sits at the very top, over the menu bar, like the
  // iPhone's. A notched MacBook has a taller menu bar (about 38pt instead of
  // 24-30); there the island hangs just below the notch so nothing is hidden
  // behind it. On Windows it hangs just below the top edge.
  const menuBar = display.workArea.y - b.y;
  const y = IS_MAC ? (menuBar >= 34 ? display.workArea.y - 2 : b.y) : display.workArea.y + 6;
  return { x, y, width: ISLAND_W, height: ISLAND_H };
}

function createIsland() {
  islandLoaded = false;
  islandBorn = Date.now();
  const win = island = new BrowserWindow({
    ...islandBounds(),
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    hasShadow: false,
    skipTaskbar: true,
    focusable: false,           // never steal focus from the app being typed into
    alwaysOnTop: true,
    fullscreenable: false,
    ...(IS_MAC ? { type: 'panel' } : {}),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'island.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  floatIsland();
  // Cmd+H or another app's "Hide Others" hides every window of Voizy; the
  // island must stay out of that, or it only plays its sound.
  if (IS_MAC) macwin.keepVisible(island);
  // If the island's page ever dies, a fresh one replaces it.
  island.webContents.on('render-process-gone', (_e, d) => {
    if (win !== island) return;                  // an old island being replaced
    log(`island page gone (${d && d.reason}); recreating`);
    try { win.destroy(); } catch { /* already gone */ }
    createIsland();
  });
  island.webContents.once('did-finish-load', () => {
    if (win !== island) return;
    islandLoaded = true;
    const q = islandQueue; islandQueue = [];
    for (const [channel, payload] of q) win.webContents.send(channel, payload);
  });
  // Clicks in the transparent area around the pill go to whatever is below.
  island.setIgnoreMouseEvents(true, { forward: true });
  island.loadFile(path.join(__dirname, '..', 'island', 'index.html'));
  // Errors inside the island go to the log; they are otherwise invisible.
  island.webContents.on('console-message', (e, level, message) => {
    const lv = e && e.level !== undefined ? e.level : level;
    const msg = e && e.message !== undefined ? e.message : message;
    if (lv === 'error' || lv === 3 || lv === 'warning' || lv === 2) log(`island: ${msg}`);
  });
}

// Over everything, full-screen apps included. macOS forgets this whenever the
// app's Dock state changes (the dashboard opening or closing), so it is set
// again every time the island shows.
function floatIsland() {
  island.setAlwaysOnTop(true, 'screen-saver', 1);
  // Spaces and full-screen apps are a macOS thing; on Windows "always on top" is enough.
  if (IS_MAC) island.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  island.setFullScreenable(false);
}

function showIsland() {
  if (!island || island.isDestroyed()) createIsland();
  if (IS_MAC && macwin.unhide()) log('Voizy was hidden (Cmd+H or Hide Others); shown again');
  floatIsland();
  island.setBounds(islandBounds());
  island.showInactive();
  island.moveTop();
  if (IS_MAC) macwin.keepVisible(island);
  // One line per press: if the island ever fails to show, this says why.
  setTimeout(() => {
    if (!island || island.isDestroyed()) return log('island: window gone');
    const b = island.getBounds();
    const d = screen.getDisplayMatching(b);
    log(`island shown: visible=${island.isVisible()} onTop=${island.isAlwaysOnTop()} hidden=${IS_MAC ? macwin.isHidden() : 'n/a'} at ${b.x},${b.y} ${b.width}x${b.height} display ${d.bounds.width}x${d.bounds.height}@${d.bounds.x},${d.bounds.y} of ${screen.getAllDisplays().length}`);
  }, 400);
}

function createDashboard() {
  if (dashboard && !dashboard.isDestroyed()) { dashboard.show(); dashboard.focus(); return; }
  dashboard = new BrowserWindow({
    width: 900, height: 640, minWidth: 760, minHeight: 560,
    title: 'Voizy',
    backgroundColor: '#0d0d10',
    titleBarStyle: IS_MAC ? 'hiddenInset' : 'default',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'dashboard.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  dashboard.loadFile(path.join(__dirname, '..', 'dashboard', 'index.html'));
  dashboard.once('ready-to-show', () => { dashboard.show(); if (IS_MAC) app.dock.show(); });
  dashboard.on('closed', () => { dashboard = null; if (IS_MAC) app.dock.hide(); });
  // Links open in the browser, never inside the dashboard window.
  dashboard.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  dashboard.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
}

function toIsland(channel, payload) {
  if (!island || island.isDestroyed()) return;
  if (!islandLoaded) islandQueue.push([channel, payload]);    // a fresh island still loading
  else island.webContents.send(channel, payload);
}

// A window kept hidden for hours (sleep, lock, Spaces and full-screen apps
// coming and going) can stop showing on screen while macOS still reports it
// visible: the sound plays, no island. So while nothing is happening the island
// is swapped for a fresh one: after a dictation once it is 10 minutes old, and
// whenever the Mac wakes, unlocks or its screens change.
function renewIsland(why, minAgeMs = 0) {
  if (state !== 'idle' || !island || island.isDestroyed() || island.isVisible()) return;
  if (Date.now() - islandBorn < minAgeMs) return;
  const old = island;
  islandQueue = [];
  createIsland();
  try { old.destroy(); } catch { /* already gone */ }
  log(`island renewed (${why})`);
}
function toDashboard(channel, payload) {
  if (dashboard && !dashboard.isDestroyed()) dashboard.webContents.send(channel, payload);
}

// ------------------------------------------------------------------ flow

function setState(next) {
  state = next;
  if (next === 'listening') globalShortcut.register('Escape', cancel);
  else if (globalShortcut.isRegistered('Escape')) globalShortcut.unregister('Escape');
}

function toggle() {
  if (state === 'idle') return start();
  if (state === 'listening') return stop();
  // While writing, a press is ignored rather than queued: a second recording
  // starting under a paste would type into the wrong place.
}

function start() {
  const s = store.getSettings();
  renewIsland('unused for an hour', 60 * 60 * 1000);
  showIsland();
  if (!s.groqKey) {
    toIsland('island:error', { message: 'Add your free Groq key in the dashboard', action: 'dashboard' });
    return;
  }
  setState('listening');
  newSession();
  toIsland('island:listen', {
    interims: s.mode !== 'english',
    mode: s.mode, deviceId: s.micDeviceId, sounds: s.sounds, ghost: s.showIsland === false,
    autoStop: s.autoStop ? s.autoStopSeconds : 0,
  });
  clearTimeout(maxTimer);
  maxTimer = setTimeout(() => { if (state === 'listening') stop(); }, MAX_SECONDS * 1000);
}

function stop() {
  if (state !== 'listening') return;
  clearTimeout(maxTimer);
  setState('writing');
  toIsland('island:stop');            // the island sends the last phrase, marked final
  // If the last phrase never arrives (the mic died), do not stay stuck.
  const sess = live;
  setTimeout(() => { if (sess && live === sess) onSegment({ audio: null, final: true, seq: -1 }); }, 30000);
}

function cancel() {
  clearTimeout(maxTimer);
  if (live) {
    const sess = live;
    sess.cancelled = true;
    live = null;
    finishSession(sess);
  }
  setState('idle');
  toIsland('island:cancel');
}

// ------------------------------------------------------------------ live typing
//
// Draft first, accurate after, all through one typist:
//  - while the user talks, the piece being spoken goes to the fast model about
//    once a second. Its words become a draft, and the typist starts typing it
//    at once, letter by letter;
//  - when the piece is finished, the accurate version (Gemini for Urdu and
//    mixed speech, Whisper for plain English) replaces the draft. The typist
//    erases only what was really wrong (spelling differences are kept), and
//    text that is not typed yet changes for free. The accurate model usually
//    answers while the draft is still being typed.

let live = null;                 // the dictation in progress
const SENTENCE_GAP_MS = 650;     // a pause this long between pieces ends a sentence
const INTERIM_MODEL = 'whisper-large-v3-turbo';
const budget = require('./budget').createBudget();   // Groq's per-minute limit, shared by all dictations
let geminiRestUntil = 0;         // after a 429 Gemini is left alone for a minute
let geminiSlow = 0;              // Gemini answers in a row that came too late (or not at all)

function newSession() {
  const s = store.getSettings();
  const sess = {
    settings: s, pieces: new Map(), pending: [], seconds: 0, used: 'raw', error: null,
    cancelled: false, finished: false, finishing: false,
    before: typer.snapshot(clipboard), pasted: '',
  };
  sess.typist = createTypist({
    // Word by word, by pasting: key presses get "corrected" by the Mac's
    // autocorrect (kar -> car, hoon -> soon); pastes never do.
    type: async (str) => {
      const ok = await typer.pasteWord(str, clipboard);
      if (ok) sess.pasted = str;
      return ok;
    },
    byWord: true,
    erase: (n) => typer.backspace(n),
    onProgress: (text) => toIsland('island:progress', { words: stats.countWords(text) }),
  });
  live = sess;
  return sess;
}

function vocabHint(s) {
  return s.vocabulary.length ? s.vocabulary.join(', ') + '.' : '';
}

function whisperHint(s) {
  return [polish.ROMAN_HINT, vocabHint(s)].join(' ').trim();
}

function pieceOf(sess, seq, gapBefore) {
  let pc = sess.pieces.get(seq);
  if (!pc) {
    pc = { seq, gapBefore: Infinity, draft: [], final: null, inflight: false, pending: null, closed: false };
    sess.pieces.set(seq, pc);
  }
  if (typeof gapBefore === 'number') pc.gapBefore = gapBefore;
  return pc;
}

function cleanWords(text) {
  return stripFillers(tokens(fixCaps(String(text || '').trim())));
}

/**
 * The whole text as it should read now: finished pieces in their accurate
 * form, then the draft of the first unfinished piece. Nothing after an
 * unfinished piece is shown yet, so text never has to be inserted in the middle.
 */
function compose(sess, uptoSeq = Infinity) {
  const list = [...sess.pieces.values()].filter((pc) => pc.seq < uptoSeq).sort((x, y) => x.seq - y.seq);
  let out = '';
  for (const pc of list) {
    const isFinal = pc.final !== null;
    let words = isFinal ? cleanWords(pc.final) : pc.draft.slice();
    if (!isFinal && words.length) words[words.length - 1] = words[words.length - 1].replace(/[.,;:!?]+$/, '');
    words = dropOverlap(out, words);
    if (words.length && !(isFinal && isRepeat(out, words.join(' ')))) {
      // A full stop before this piece stays only after a real pause.
      if (/[^.]\.$/.test(out) && pc.gapBefore < SENTENCE_GAP_MS) out = out.slice(0, -1);
      out += joinPiece(out, continueCase(words, out).join(' '));
    }
    if (!isFinal) break;
  }
  // While the user is still talking, the very last full stop waits.
  if (!sess.finished) out = out.replace(/([^.])\.$/, '$1');
  return out;
}

function render(sess) {
  if (sess.cancelled) return;
  sess.typist.setTarget(compose(sess));
  logText('target', sess.typist.target);
}

// --- drafts: the piece being spoken

function onInterim(p) {
  const sess = live;
  if (!sess || sess.cancelled || !p || !p.audio || sess.settings.mode === 'english') return;
  const pc = pieceOf(sess, p.seq, p.gapBefore);
  if (pc.closed) return;
  if (pc.inflight) { pc.pending = p; return; }        // only the newest waits
  runInterim(sess, pc, p);
}

function runInterim(sess, pc, p) {
  const s = sess.settings;
  const model = budget.forInterim(INTERIM_MODEL, groq.STT_MODEL);
  if (!model) return;                                  // over the minute's budget: the next one will try
  pc.inflight = true;
  budget.note(model);
  groq.transcribe(s.groqKey, Buffer.from(p.audio), { mime: 'audio/wav', prompt: vocabHint(s), models: [model] })
    .then((h) => useDraft(sess, pc, h))
    .catch((e) => {
      log(`draft ${pc.seq} error: ${e.status || ''} ${e.message}`);
      if (e.status === 429) budget.blocked(model);
    })
    .finally(() => {
      pc.inflight = false;
      const next = pc.pending;
      pc.pending = null;
      if (next && !pc.closed && !sess.cancelled) runInterim(sess, pc, next);
    });
}

const DRAFT_LLM = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];

async function useDraft(sess, pc, h) {
  if (sess.cancelled || pc.final !== null || !h || !h.text) return;
  let text = h.text;
  if (polish.hasUrduOrHindiScript(text)) {
    // Urdu heard in Urdu script: the small fast model writes it in Roman Urdu (~0.5 s).
    try {
      const out = await groq.complete(sess.settings.groqKey, polish.romanizePrompt(), text, { models: DRAFT_LLM });
      text = out.text;
    } catch (e) {
      log(`draft ${pc.seq} romanize failed: ${e.status || ''} ${e.message}`);
      return;
    }
    if (sess.cancelled || pc.final !== null || polish.hasUrduOrHindiScript(text)) return;
  }
  const words = cleanWords(text);
  // Only words this draft and the previous one agree on are typed, so a
  // wobbly draft ("You have access…", "Tere email…") never reaches the screen.
  const heard = words.slice(0, -1);                    // the last word may be half said
  const agreed = pc.lastHeard ? heard.slice(0, agreedPrefix(pc.lastHeard, heard)) : [];
  pc.lastHeard = heard;
  if (agreed.length <= pc.draft.length) return;        // nothing new agreed yet
  const next = agreed;
  pc.draft = next;
  logText(`draft ${pc.seq}`, next.join(' '));
  render(sess);
}

// --- a finished piece: the accurate version

function onSegment(p) {
  const sess = live;
  log(`piece ${p.seq} in: ${p.audio ? (p.seconds || 0).toFixed(1) + 's' : 'empty'}${p.final ? ' final' : ''}${sess ? '' : ' (no session)'}`);
  if (!sess || sess.cancelled) return;
  if (p.seq >= 0) {
    const pc = pieceOf(sess, p.seq, p.gapBefore);
    pc.closed = true;
    const job = accurate(sess, pc, p)
      .then((text) => { pc.final = text; logText(`final ${pc.seq}`, text); })
      .catch((e) => {
        // Nothing usable came back: keep the draft rather than lose the words.
        log(`piece ${pc.seq} failed, keeping the draft: ${e.status || ''} ${e.message}`);
        sess.error = e;
        pc.final = pc.draft.join(' ');
      })
      .then(() => render(sess));
    sess.pending.push(job);
  }
  if (p.final) finishSession(sess);
}

async function accurate(sess, pc, p) {
  const s = sess.settings;
  if (!p.audio || p.seconds < 0.3) return '';
  sess.seconds += p.seconds;

  // Whisper (Groq), fast; the big model unless it is out of room this minute.
  const models = budget.free(groq.STT_MODEL) > 0 ? groq.STT_MODELS : [...groq.STT_MODELS].reverse();
  budget.note(models[0]);
  const heard = groq.transcribe(s.groqKey, Buffer.from(p.audio), { mime: p.mime || 'audio/wav', prompt: vocabHint(s), models })
    .catch((e) => { if (e.status === 429) budget.blocked(models[0]); return { error: e }; });

  // Gemini, when there is a key: most accurate, straight to Roman Urdu.
  let best = Promise.resolve(null);
  if (s.geminiKey && Date.now() > geminiRestUntil) {
    const asked = Date.now();
    best = gemini.transcribe(s.geminiKey, Buffer.from(p.audio), { mode: s.mode, before: compose(sess, pc.seq), vocabulary: s.vocabulary, timeoutMs: 6000 })
      .then((r) => { geminiSlow = Date.now() - asked <= 3200 ? 0 : geminiSlow + 1; return r; })
      .catch((e) => {
        geminiSlow++;
        log(`piece ${pc.seq} gemini: ${e.status || ''} ${e.message}`);
        if (e.status === 429) geminiRestUntil = Date.now() + 60000;
        return null;
      });
    best = Promise.race([best, new Promise((r) => setTimeout(() => r(null), 7000))]);
  }

  // Gemini gets until 3 s after the piece ended; after that Groq's version is
  // used. When Gemini has been late twice in a row it gets 1.5 s until it is
  // quick again (it is still asked every time, so its recovery is noticed).
  const inAt = Date.now();
  const geminiBy = inAt + (geminiSlow >= 2 ? 1500 : 3000);
  let h = await heard;
  if (h && !h.error) logText(`whisper ${pc.seq} (${h.language})`, h.text);
  // Whisper sometimes names Urdu speech Bengali, Turkish, Portuguese... and
  // writes nonsense. On real speech that is never noise: hear it again as Urdu.
  if (h && !h.error && h.text && polish.oddLanguage(h.language) && p.peak >= 0.03 && p.seconds >= 0.6) {
    try {
      budget.note(models[0]);
      const again = await groq.transcribe(s.groqKey, Buffer.from(p.audio), { mime: p.mime || 'audio/wav', prompt: vocabHint(s), language: 'ur', models });
      log(`piece ${pc.seq} Whisper said ${h.language}; heard again as Urdu`);
      h = { ...again, language: 'urdu' };
      logText(`whisper ${pc.seq} (urdu again)`, h.text);
    } catch (e) { log(`piece ${pc.seq} Urdu retry failed: ${e.message}`); }
  }
  // Plain English from Whisper is final at once; Urdu or mixed gives Gemini its chance.
  const plainEnglish = h && !h.error && /^en/i.test(h.language || '') && !polish.hasUrduOrHindiScript(h.text) && !looksRomanUrdu(h.text);
  // Groq's own version is prepared while Gemini is awaited (from 1.2 s on, so
  // the clean-up model is not called for pieces Gemini answers quickly).
  let fallback = null;
  const groqVersion = () => fallback || (fallback = fromWhisper(sess, pc, p, h).catch((error) => ({ error })));
  const until = (t) => Promise.race([best, new Promise((r) => setTimeout(() => r(null), Math.max(0, t - Date.now())))]);
  let g = null;
  if (!(plainEnglish && s.mode !== 'english')) {
    g = await until(Math.min(geminiBy, inAt + 1200));
    if (!g) { groqVersion(); g = await until(geminiBy); }
  }

  const whisperHeard = h && !h.error && h.text && !polish.isNoise(h.text, { segments: h.segments, seconds: p.seconds, peak: p.peak, language: h.language });
  if (g) logText(`gemini ${pc.seq}`, g.text);
  let geminiOk = g && !polish.hasUrduOrHindiScript(g.text);
  if (geminiOk && !g.text && whisperHeard) {
    log(`piece ${pc.seq} gemini heard no speech but whisper did: using whisper`);
    geminiOk = false;
  }
  if (geminiOk && h && !h.error && g.text && !plausible(g.text, h.text)) {
    log(`piece ${pc.seq} gemini not used: ${tokens(g.text).length} words vs ${tokens(h.text).length} from whisper`);
    geminiOk = false;
  }
  if (geminiOk) {
    log(`piece ${pc.seq} ${p.seconds.toFixed(1)}s ${g.model}${g.text ? '' : ' (no speech)'}`);
    if (g.text) sess.used = 'polished';
    return fixCaps(g.text);
  }
  const r = await groqVersion();
  if (r.error) throw r.error;
  r.notes.forEach(log);
  if (r.polished) sess.used = 'polished';
  return r.text;
}

/** Whisper's text made ready to type: noise dropped, Urdu script turned to Roman. */
async function fromWhisper(sess, pc, p, h) {
  const s = sess.settings;
  const notes = [];
  let polished = false;
  if (!h || h.error) throw (h && h.error) || new Error('no transcript');
  if (polish.isNoise(h.text, { segments: h.segments, seconds: p.seconds, peak: p.peak, language: h.language })
    || echoesHint(h.text, polish.ROMAN_HINT)) {
    notes.push(`piece ${pc.seq} noise (${h.language})`);
    return { text: '', notes, polished };
  }
  let text = fixCaps(h.text.trim());
  if (s.mode === 'english' || polish.hasUrduOrHindiScript(text)) {
    const raw = text;
    let done = false;
    for (const model of groq.LLM_MODELS) {
      try {
        const out = await groq.complete(s.groqKey, polish.systemPrompt(s.mode, s.vocabulary), polish.userMessage(raw, compose(sess, pc.seq)), { models: [model] });
        const pick = polish.choose(raw, out.text, s.mode);
        notes.push(`piece ${pc.seq} ${p.seconds.toFixed(1)}s ${model} used=${pick.used}${pick.reason ? ' reason=' + pick.reason : ''}`);
        if (polish.hasUrduOrHindiScript(pick.text)) continue;       // never type Urdu or Hindi script
        if (pick.reason === 'translated to English') continue;      // as spoken means as spoken: next model
        text = pick.text;
        if (pick.used === 'polished') polished = true;
        done = true;
        break;
      } catch (e) {
        notes.push(`piece ${pc.seq} clean-up ${model} failed: ${e.status || ''} ${e.message}`);
        if (e.status === 401) break;
      }
    }
    if (!done && polish.hasUrduOrHindiScript(raw)) {
      try {
        const again = await groq.transcribe(s.groqKey, Buffer.from(p.audio), { mime: 'audio/wav', prompt: whisperHint(s), language: 'en', models: [INTERIM_MODEL] });
        text = fixCaps(again.text.trim());
        notes.push(`piece ${pc.seq} written in Roman by Whisper`);
      } catch (e) { notes.push(`piece ${pc.seq} Roman retry failed: ${e.message}`); }
    }
    if (polish.hasUrduOrHindiScript(text)) {
      notes.push(`piece ${pc.seq}: still in Urdu script, keeping the draft`);
      return { text: pc.draft.join(' '), notes, polished };
    }
  }
  notes.push(`piece ${pc.seq} ${p.seconds.toFixed(1)}s whisper`);
  return { text, notes, polished };
}

async function finishSession(sess) {
  if (sess.finishing) return;
  sess.finishing = true;
  if (!sess.cancelled) await Promise.allSettled(sess.pending);
  if (live === sess) live = null;
  sess.finished = true;
  if (!sess.cancelled) {
    render(sess);
    await Promise.race([sess.typist.idle(), new Promise((r) => setTimeout(r, 20000))]);
  }
  sess.typist.stop();
  setState('idle');
  if (sess.cancelled) { if (sess.pasted) await typer.restore(clipboard, sess.before, sess.pasted); return; }

  const typedOk = !sess.typist.failed;
  const text = (typedOk ? sess.typist.typed : sess.typist.target).trim();
  log(`dictation ${sess.seconds.toFixed(1)}s words=${stats.countWords(text)} mode=${sess.settings.mode} typed=${typedOk}`);
  if (!text) {
    toIsland('island:error', { message: sess.error ? shortError(sess.error) : 'Did not catch any words' });
    return;
  }
  if (typedOk) {
    // A space after a finished sentence, so the next dictation starts clean.
    if (/[.!?]$/.test(text) && await typer.pasteWord(' ', clipboard)) sess.pasted = ' ';
  } else {
    clipboard.writeText(text);                       // all of it, ready for a manual paste
    if (IS_MAC && !askedAxThisRun) { askedAxThisRun = true; systemPreferences.isTrustedAccessibilityClient(true); }
  }
  if (typedOk && sess.pasted) await typer.restore(clipboard, sess.before, sess.pasted);   // give the clipboard back
  const st = stats.record(store.getStats(), { text, seconds: sess.seconds, mode: sess.settings.mode });
  if (!sess.settings.keepHistory) st.history = [];
  store.saveStats(st);
  toIsland('island:done', {
    words: stats.countWords(text),
    typed: typedOk,
    note: typedOk ? '' : (IS_MAC ? 'Copied. Allow Accessibility to type, or press ⌘V' : 'Copied. Press Ctrl+V'),
    used: sess.used,
  });
  toDashboard('stats:changed');
}

// A small log of what happened (never what was said), for fixing problems.
function log(line) {
  try {
    const f = path.join(dataDir(), 'voizy.log');
    if (fs.existsSync(f) && fs.statSync(f).size > 200000) fs.renameSync(f, f + '.old');
    fs.appendFileSync(f, `${new Date().toISOString()} ${line}\n`);
  } catch { /* logging must never break typing */ }
}

// Test runs only (VOIZY_DEBUG_TEXT=1): also log the words, to compare engines.
const DEBUG_TEXT = process.env.VOIZY_DEBUG_TEXT === '1';
function logText(label, text) { if (DEBUG_TEXT) log(`${label}: ${JSON.stringify(String(text))}`); }

function shortError(e) {
  const m = String((e && e.message) || e);
  return m.length > 70 ? m.slice(0, 67) + '…' : m;
}

// ------------------------------------------------------------------ shortcut

function registerShortcut(accel) {
  if (registered) { try { globalShortcut.unregister(registered); } catch { /* ignore */ } }
  registered = '';
  try {
    if (globalShortcut.register(accel, toggle)) { registered = accel; return { ok: true }; }
    return { ok: false, message: 'That shortcut is taken by another app. Try a different one.' };
  } catch (e) {
    return { ok: false, message: 'That is not a valid shortcut.' };
  }
}

// ------------------------------------------------------------------ permissions

async function permissions(prompt = false) {
  if (!IS_MAC) return { mic: true, accessibility: true };
  let mic = systemPreferences.getMediaAccessStatus('microphone') === 'granted';
  if (!mic && prompt) mic = await systemPreferences.askForMediaAccess('microphone');
  const accessibility = systemPreferences.isTrustedAccessibilityClient(prompt);
  return { mic, accessibility };
}

// Open at login. Run from Voizy.app (Mac) or electron.exe + the app folder
// (Windows), the login item has to point at the same thing.
function setOpenAtLogin(on) {
  if (process.defaultApp && !IS_MAC) {
    app.setLoginItemSettings({ openAtLogin: on, path: process.execPath, args: [app.getAppPath()] });
  } else if (!process.defaultApp) {
    app.setLoginItemSettings({ openAtLogin: on });
  }
}

// Inside the app, our own pages may always use the microphone, so Chromium
// never shows a permission question of its own. Nothing else is allowed.
function lockPermissions() {
  const ours = (url) => typeof url === 'string' && url.startsWith('file://');
  session.defaultSession.setPermissionRequestHandler((wc, permission, done) => {
    done((permission === 'media' || permission === 'audioCapture') && ours(wc.getURL()));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission) => (permission === 'media' || permission === 'audioCapture') && ours(wc ? wc.getURL() : ''));
}

// ------------------------------------------------------------------ IPC

function registerIpc() {
  ipcMain.on('island:segment', (_e, payload) => onSegment(payload || {}));
  ipcMain.on('island:interim', (_e, payload) => onInterim(payload));
  ipcMain.on('island:cancel', () => cancel());
  ipcMain.on('island:stop', () => stop());
  ipcMain.on('island:idle', () => {
    if (state !== 'idle' || !island) return;
    island.hide();
    setTimeout(() => renewIsland('after use', 10 * 60 * 1000), 1500);
  });
  ipcMain.on('island:hover', (_e, over) => island && island.setIgnoreMouseEvents(!over, { forward: true }));
  ipcMain.on('island:mode', () => {
    const s = store.getSettings();
    const mode = s.mode === 'english' ? 'auto' : 'english';
    store.saveSettings({ mode });
    if (live) { live.settings = { ...live.settings, mode }; if (mode === 'english') live.interims = false; }
    toIsland('island:mode', { mode });
    toDashboard('settings:changed');
  });
  ipcMain.on('island:dashboard', () => createDashboard());
  ipcMain.on('island:diag', (_e, line) => log('mic ' + String(line).slice(0, 200)));
  ipcMain.on('island:mic-error', (_e, message) => {
    log('mic error: ' + message);
    clearTimeout(maxTimer);
    if (live) { live.cancelled = true; const sess = live; live = null; finishSession(sess); }
    setState('idle');
    toIsland('island:error', { message: message || 'Could not open the microphone' });
  });

  ipcMain.handle('dash:summary', () => ({ ...stats.summary(store.getStats()), history: store.getStats().history.slice(0, 50) }));
  ipcMain.handle('dash:settings', () => {
    const s = store.getSettings();
    const mask = (k) => (k ? '•'.repeat(12) + k.slice(-4) : '');
    return { ...s, groqKey: mask(s.groqKey), geminiKey: mask(s.geminiKey), hasKey: !!s.groqKey, hasGemini: !!s.geminiKey, platform: process.platform };
  });
  ipcMain.handle('dash:save', (_e, patch) => {
    const p = { ...patch };
    for (const k of ['groqKey', 'geminiKey']) {
      if (typeof p[k] === 'string' && p[k].startsWith('•')) delete p[k];   // the masked value came back unchanged
      if (typeof p[k] === 'string') p[k] = p[k].trim();
    }
    let shortcutResult = { ok: true };
    if (p.shortcut && p.shortcut !== store.getSettings().shortcut) {
      shortcutResult = registerShortcut(p.shortcut);
      if (!shortcutResult.ok) { registerShortcut(store.getSettings().shortcut); delete p.shortcut; }
    }
    if ('openAtLogin' in p) setOpenAtLogin(!!p.openAtLogin);
    store.saveSettings(p);
    return { ok: true, shortcut: shortcutResult };
  });
  ipcMain.handle('dash:check-key', async (_e, key) => {
    const k = key && !key.startsWith('•') ? key.trim() : store.getSettings().groqKey;
    return groq.checkKey(k);
  });
  ipcMain.handle('dash:check-gemini', async (_e, key) => {
    const k = key && !key.startsWith('•') ? key.trim() : store.getSettings().geminiKey;
    return gemini.checkKey(k);
  });
  ipcMain.handle('dash:history-clear', () => { const st = store.getStats(); st.history = []; store.saveStats(st); return true; });
  ipcMain.handle('dash:copy', (_e, text) => { clipboard.writeText(String(text || '')); return true; });
  ipcMain.handle('dash:permissions', (_e, prompt) => permissions(!!prompt));
  ipcMain.handle('dash:open-privacy', (_e, which) => {
    if (!IS_MAC) return false;
    const pane = which === 'mic' ? 'Privacy_Microphone' : 'Privacy_Accessibility';
    shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${pane}`);
    return true;
  });
  ipcMain.handle('dash:try', () => { toggle(); return true; });
}

// ------------------------------------------------------------------ tray

function trayIcon() {
  const img = nativeImage.createFromPath(path.join(__dirname, '..', '..', 'assets', IS_MAC ? 'trayTemplate.png' : 'tray.png'));
  if (IS_MAC) img.setTemplateImage(true);
  return img;
}

function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip('Voizy: voice typing');
  const menu = () => Menu.buildFromTemplate([
    { label: `Start dictating   ${store.getSettings().shortcut.replace('Control', 'Ctrl')}`, click: () => toggle() },
    { label: 'Open dashboard', click: () => createDashboard() },
    { type: 'separator' },
    { label: 'Quit Voizy', click: () => app.quit() },
  ]);
  tray.on('click', () => tray.popUpContextMenu(menu()));
  tray.on('right-click', () => tray.popUpContextMenu(menu()));
}

// ------------------------------------------------------------------ lifecycle

// VOIZY_APP_NAME / VOIZY_DATA_DIR are for testing a dev copy side by side.
app.setName(process.env.VOIZY_APP_NAME || 'Voizy');
// Chromium keeps its own key in the Mac Keychain and asks for the password
// whenever the app's signature changes, i.e. after every update. Voizy has no
// cookies or saved web data to protect, so it uses no Keychain at all.
if (process.platform === 'darwin') app.commandLine.appendSwitch('use-mock-keychain');
const dataDir = () => process.env.VOIZY_DATA_DIR || path.join(app.getPath('userData'), 'data');

// --selftest: checks every part that differs between systems (native typing,
// encryption, settings, the island's audio code, the dashboard, the shortcut,
// the tray icon) in a throwaway folder, prints a report and exits 0 or 1.
// Used by the test machines for each Windows and macOS version.
if (process.argv.includes('--selftest')) {
  const os = require('os');
  app.setName('Voizy Self-Test');            // its own keychain entry; never touches the real app's
  app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'voizy-selftest-')));
  app.whenReady().then(async () => {
    const report = { platform: process.platform, arch: process.arch, os: os.release(), electron: process.versions.electron, checks: {} };
    const check = async (name, critical, fn) => {
      try {
        const r = await fn();
        report.checks[name] = { ok: r !== false, critical, detail: r === true || r === false ? '' : r };
      } catch (e) {
        report.checks[name] = { ok: false, critical, detail: String((e && e.message) || e) };
      }
    };
    const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error(what + ' timed out')), ms))]);

    await check('native typing loads', true, () => {
      const st = typer.nativeStatus();
      if (!st.ok) throw new Error(st.error);
      return IS_MAC ? `loaded (Accessibility allowed: ${typer.canType()})` : 'loaded';
    });
    await check('encryption available', false, () => {
      if (IS_MAC) return 'not used on Mac (keys in a user-only file)';
      if (!safeStorage.isEncryptionAvailable()) throw new Error('not available: keys would be stored unencrypted');
      const back = safeStorage.decryptString(safeStorage.encryptString('gsk_selftest'));
      if (back !== 'gsk_selftest') throw new Error('round trip failed');
      return true;
    });
    await check('settings save and load', true, () => {
      store.init(dataDir(), safeStorage, { encrypt: !IS_MAC });
      store.saveSettings({ groqKey: 'gsk_selftest_key', vocabulary: ['Voizy'] });
      const s = store.getSettings();
      if (s.groqKey !== 'gsk_selftest_key' || s.vocabulary[0] !== 'Voizy') throw new Error('values did not come back');
      const onDisk = fs.readFileSync(path.join(dataDir(), 'settings.json'), 'utf8');
      if (IS_MAC) {
        const mode = fs.statSync(path.join(dataDir(), 'settings.json')).mode & 0o777;
        if (mode !== 0o600) throw new Error('settings file readable by others: ' + mode.toString(8));
        return 'user-only file';
      }
      if (safeStorage.isEncryptionAvailable() && onDisk.includes('gsk_selftest_key')) throw new Error('key stored in plain text');
      return 'encrypted';
    });
    await check('island audio pipeline', true, async () => {
      createIsland();
      await withTimeout(new Promise((r) => island.webContents.once('did-finish-load', r)), 15000, 'island load');
      const r = await withTimeout(island.webContents.executeJavaScript(`(async () => {
        const out = {};
        out.segmenter = typeof Segmenter === 'function';
        const ctx = new AudioContext({ sampleRate: 16000 });
        out.sampleRate = ctx.sampleRate;
        try { await ctx.audioWorklet.addModule('capture-worklet.js'); new AudioWorkletNode(ctx, 'voizy-capture'); out.worklet = true; }
        catch (e) { out.worklet = false; out.workletError = String(e); out.scriptProcessor = typeof ctx.createScriptProcessor === 'function'; }
        await ctx.close();
        const got = [];
        const seg = new Segmenter({ onSegment: (s) => got.push(s) });
        for (let i = 0; i < 40; i++) { const f = new Float32Array(1024); const loud = i >= 5 && i < 25; for (let j = 0; j < 1024; j++) f[j] = loud ? 0.2 * Math.sin((i * 1024 + j) / 8) : 0; seg.push(f); }
        out.pieces = got.length;
        out.wavBytes = got.length ? Segmenter.wav(got[0].samples, 16000).byteLength : 0;
        return out;
      })()`), 15000, 'island checks');
      if (!r.segmenter || r.sampleRate !== 16000 || !(r.worklet || r.scriptProcessor) || r.pieces < 1 || r.wavBytes < 1000) throw new Error(JSON.stringify(r));
      return `audio ${r.worklet ? 'AudioWorklet' : 'ScriptProcessor (fallback)'}, ${r.pieces} piece, wav ${r.wavBytes} bytes`;
    });
    await check('island renews itself', true, async () => {
      const before = island;
      renewIsland('self-test');
      if (island === before || !before.isDestroyed()) throw new Error('old island not replaced');
      toIsland('island:mode', { mode: 'english' });           // sent while the new one still loads
      await withTimeout(new Promise((r) => { const t = setInterval(() => { if (islandLoaded) { clearInterval(t); r(); } }, 50); }), 15000, 'new island load');
      await new Promise((r) => setTimeout(r, 300));
      const chip = await island.webContents.executeJavaScript(`document.querySelector('.mode, #mode, [data-mode]') ? (document.querySelector('.mode, #mode, [data-mode]').textContent) : document.body.innerText`);
      if (!/English/.test(chip)) throw new Error('queued message lost: ' + chip.slice(0, 60));
      return true;
    });
    await check('island shows while Voizy is hidden', IS_MAC, async () => {
      if (!IS_MAC) return 'not a Mac';
      if (!macwin.available()) throw new Error('objc runtime not loaded');
      app.hide();
      await new Promise((r) => setTimeout(r, 600));
      showIsland();
      await new Promise((r) => setTimeout(r, 600));
      const ok = island.isVisible() && !macwin.isHidden();
      island.hide();
      if (!ok) throw new Error(`visible=${island.isVisible()} hidden=${macwin.isHidden()}`);
      return true;
    });
    await check('dashboard renders', true, async () => {
      lockPermissions();
      registerIpc();
      createDashboard();
      await withTimeout(new Promise((r) => dashboard.webContents.once('did-finish-load', r)), 15000, 'dashboard load');
      await new Promise((r) => setTimeout(r, 800));
      const r = await dashboard.webContents.executeJavaScript(`({ stats: !!document.getElementById('sToday'), toggle: !!document.getElementById('showIsland'), date: document.getElementById('greet').textContent, key: document.getElementById('key').value })`);
      // The date heading and the masked key are filled in from the app, so they prove the dashboard talks to it.
      if (!r.stats || !r.toggle || r.date === 'Today' || !r.key.endsWith('_key')) throw new Error(JSON.stringify(r));
      return true;
    });
    await check('global shortcut', false, () => {
      const ok = globalShortcut.register('Control+Alt+Shift+F12', () => {});
      globalShortcut.unregisterAll();
      if (!ok) throw new Error('could not register (another app may hold it)');
      return true;
    });
    await check('tray icon', true, () => {
      const img = trayIcon();
      if (img.isEmpty()) throw new Error('icon image is empty');
      return `${img.getSize().width}x${img.getSize().height}`;
    });

    const failed = Object.entries(report.checks).filter(([, c]) => !c.ok && c.critical);
    report.result = failed.length ? 'FAIL' : 'PASS';
    const json = JSON.stringify(report, null, 2) + '\n';
    // Also to a file: a Windows app's console output can get lost.
    try { fs.writeFileSync(path.join(process.cwd(), 'selftest-report.json'), json); } catch { /* read-only folder */ }
    process.stdout.write(json);
    app.exit(failed.length ? 1 : 0);
  });
} else if (process.argv.includes('--replay')) {
  // Testing: recorded pieces (16 kHz WAV files) go through the same recognition
  // as live dictation; prints what would be typed and how long it took.
  // Types nothing, changes no settings or stats.
  app.whenReady().then(async () => {
    store.init(dataDir(), safeStorage, { encrypt: !IS_MAC });
    const files = process.argv.slice(process.argv.indexOf('--replay') + 1).filter((f) => f.endsWith('.wav'));
    const sess = { settings: store.getSettings(), pieces: new Map(), pending: [], seconds: 0, used: 'raw', error: null, cancelled: false };
    for (let i = 0; i < files.length; i++) {
      if (!fs.existsSync(files[i])) { process.stdout.write(JSON.stringify({ file: files[i], error: 'not found' }) + '\n'); continue; }
      const audio = fs.readFileSync(files[i]);
      let peak = 0;
      for (let j = 44; j + 1 < audio.length; j += 2) peak = Math.max(peak, Math.abs(audio.readInt16LE(j)) / 32768);
      const pc = pieceOf(sess, i, i ? 0.8 : Infinity);
      const t = Date.now();
      let text;
      try { text = await accurate(sess, pc, { audio, mime: 'audio/wav', seconds: (audio.length - 44) / 32000, peak, seq: i }); } catch (e) { text = 'ERROR ' + e.message; }
      pc.final = text;
      process.stdout.write(JSON.stringify({ file: path.basename(files[i]), ms: Date.now() - t, text }) + '\n');
    }
    app.exit(0);
  });
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => createDashboard());
  // Opening Voizy again from Applications, Spotlight or the Dock while it is
  // already running only "activates" it on a Mac: show the dashboard then too.
  // (The same event also comes once at launch; that one is ignored.)
  let readyAt = Infinity;
  app.on('ready', () => { readyAt = Date.now(); });
  app.on('activate', () => { if (Date.now() - readyAt > 3000) createDashboard(); });
  app.whenReady().then(async () => {
    if (IS_MAC) app.dock.hide();
    store.init(dataDir(), safeStorage, { encrypt: !IS_MAC });
    if (IS_MAC && store.migrateSecrets()) log('API keys moved from the Keychain to the settings file');
    lockPermissions();
    registerIpc();
    createIsland();
    for (const ev of ['resume', 'unlock-screen']) powerMonitor.on(ev, () => setTimeout(() => renewIsland(ev), 2000));
    for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, () => setTimeout(() => renewIsland(ev), 1000));
    createTray();
    let s = store.getSettings();
    // Auto-stop became the default (13 Nov): switch it on once for existing users.
    if (!s.autoStopDefaulted) s = store.saveSettings({ autoStop: true, autoStopSeconds: 8, autoStopDefaulted: true });
    // 3 s cut people off while they paused to think (9 Dec): 8 s, once.
    if (!s.autoStopLonger) s = store.saveSettings({ autoStopSeconds: Math.max(8, Number(s.autoStopSeconds) || 8), autoStopLonger: true });
    const r = registerShortcut(s.shortcut);
    log(`started ${app.getVersion()} on ${process.platform} ${require('os').release()}: shortcut ${s.shortcut} ${r.ok ? 'ready' : 'NOT registered: ' + r.message}, mic ${IS_MAC ? systemPreferences.getMediaAccessStatus('microphone') : 'n/a'}`);
    // The system asks for the microphone and Accessibility once, on the very
    // first run. macOS remembers the answer for Voizy.app; later runs only look.
    const firstRun = !s.askedPermissions && !process.env.VOIZY_SHOTS;
    const p = await permissions(firstRun);
    if (firstRun) store.saveSettings({ askedPermissions: true });
    // First run, or something is missing: open the dashboard, which explains.
    if (!s.groqKey || !r.ok || !p.mic || !p.accessibility || process.argv.includes('--dashboard')) createDashboard();
  });
  app.on('window-all-closed', (e) => e.preventDefault());   // live in the menu bar / tray
  app.on('will-quit', () => globalShortcut.unregisterAll());
}

module.exports = { toggle, renewIsland: (why) => renewIsland(why), createDashboard, windows: () => ({ island, dashboard }) };
