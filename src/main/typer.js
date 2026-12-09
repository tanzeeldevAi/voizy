'use strict';
/**
 * Put text where the cursor is, in whatever app is in front.
 *
 * Pasting rather than typing key by key: it is instant for long text, it gets
 * Roman Urdu and punctuation right on any keyboard layout, and apps treat it as
 * one undoable edit. The clipboard is put back the way it was afterwards, so
 * dictating never costs the user what they had copied.
 *
 * The paste keystroke is sent through the OS directly (koffi, no compiler):
 *   macOS    CoreGraphics CGEventPost, needs Accessibility permission
 *   Windows  user32 keybd_event
 */

const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';

let native = null;
let loadError = null;

function load() {
  if (native || loadError) return native;
  try {
    const koffi = require('koffi');
    if (IS_MAC) {
      const as = koffi.load('/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices');
      const cf = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation');
      native = {
        create: as.func('void* CGEventCreateKeyboardEvent(void*, uint16_t, bool)'),
        setFlags: as.func('void CGEventSetFlags(void*, uint64_t)'),
        post: as.func('void CGEventPost(uint32_t, void*)'),
        release: cf.func('void CFRelease(void*)'),
        trusted: as.func('bool AXIsProcessTrusted()'),
      };
    } else if (IS_WIN) {
      const user32 = koffi.load('user32.dll');
      native = { key: user32.func('void __stdcall keybd_event(uint8_t, uint8_t, uint32_t, uintptr_t)') };
    } else {
      loadError = new Error('Typing is supported on macOS and Windows.');
    }
  } catch (e) {
    loadError = e;
  }
  return native;
}

const MAC_V = 9;                       // kVK_ANSI_V
const MAC_DELETE = 51;                 // kVK_Delete (backspace)
const MAC_CMD = 0x100000;              // kCGEventFlagMaskCommand
const VK = { CONTROL: 0x11, MENU: 0x12, SHIFT: 0x10, LWIN: 0x5b, V: 0x56, BACK: 0x08 };
const KEYUP = 0x0002;

/** Can this process send keystrokes? On macOS that is the Accessibility switch. */
function canType() {
  const n = load();
  if (!n) return false;
  if (IS_MAC) { try { return n.trusted(); } catch { return false; } }
  return true;
}

function pressPaste() {
  const n = load();
  if (!n) throw loadError || new Error('Cannot send keystrokes here.');
  if (IS_MAC) {
    for (const down of [true, false]) {
      const ev = n.create(null, MAC_V, down);
      n.setFlags(ev, MAC_CMD);
      n.post(0, ev);                    // kCGHIDEventTap
      n.release(ev);
    }
    return;
  }
  // Let go of anything still held from the shortcut, or Ctrl+Alt+V would be
  // sent instead of Ctrl+V, which some apps treat as "paste special".
  for (const vk of [VK.MENU, VK.SHIFT, VK.LWIN]) n.key(vk, 0, KEYUP, 0);
  n.key(VK.CONTROL, 0, 0, 0);
  n.key(VK.V, 0, 0, 0);
  n.key(VK.V, 0, KEYUP, 0);
  n.key(VK.CONTROL, 0, KEYUP, 0);
}

/** Erase the last `n` characters typed (to correct a word that was typed early). */
async function backspace(n, { sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const k = load();
  if (!k || n <= 0) return false;
  if (IS_MAC && !canType()) return false;
  for (let i = 0; i < n; i++) {
    if (IS_MAC) {
      for (const down of [true, false]) {
        const ev = k.create(null, MAC_DELETE, down);
        k.setFlags(ev, 0);
        k.post(0, ev);
        k.release(ev);
      }
    } else {
      k.key(VK.BACK, 0, 0, 0);
      k.key(VK.BACK, 0, KEYUP, 0);
    }
    if (i % 8 === 7) await sleep(4);       // let the app keep up
  }
  await sleep(30);
  return true;
}

/**
 * Type `text` into the front app. `clipboard` is Electron's clipboard module,
 * passed in so this file can be tested without Electron.
 */
async function typeText(text, clipboard, { restoreAfterMs = 700, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const before = {
    text: clipboard.readText(),
    html: clipboard.readHTML ? clipboard.readHTML() : '',
    image: clipboard.readImage ? clipboard.readImage() : null,
  };
  clipboard.writeText(text);
  // On a Mac a keystroke without the Accessibility permission is dropped
  // silently. Check first, and leave the text on the clipboard for a manual
  // paste instead of putting the old clipboard back over it.
  if (IS_MAC && !canType()) return { typed: false, error: 'Accessibility is not allowed for Voizy' };
  await sleep(40);
  let typed = true;
  try {
    pressPaste();
  } catch (e) {
    typed = false;                     // the text stays on the clipboard for a manual paste
    return { typed, error: e.message };
  }
  // Put the old clipboard back once the target app has read the new one.
  await sleep(restoreAfterMs);
  if (clipboard.readText() === text) {
    if (before.image && !before.image.isEmpty() && !before.text) clipboard.writeImage(before.image);
    else if (before.html) clipboard.write({ text: before.text, html: before.html });
    else clipboard.writeText(before.text || '');
  }
  return { typed };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** What is on the clipboard now, to put back after a live dictation. */
function snapshot(clipboard) {
  return {
    text: clipboard.readText(),
    html: clipboard.readHTML ? clipboard.readHTML() : '',
    image: clipboard.readImage ? clipboard.readImage() : null,
  };
}

/**
 * Live typing: paste one phrase now, without restoring the clipboard (the
 * next phrase is coming). restore() puts the user's clipboard back at the end.
 */
async function pastePiece(text, clipboard, { sleep = wait } = {}) {
  clipboard.writeText(text);
  if (IS_MAC && !canType()) return { typed: false, error: 'Accessibility is not allowed' };
  await sleep(40);
  try { pressPaste(); } catch (e) { return { typed: false, error: e.message }; }
  await sleep(160);                    // let the app read it before the clipboard changes again
  return { typed: true };
}

/**
 * Paste one word (or a few) quickly. Used for the typing look: pasting, unlike
 * key presses, is never "corrected" by the Mac's autocorrect (which turned
 * Roman Urdu "kar" into "car" and "hoon" into "soon").
 */
async function pasteWord(text, clipboard, { sleep = wait } = {}) {
  if (IS_MAC && !canType()) return false;
  clipboard.writeText(text);
  await sleep(20);
  try { pressPaste(); } catch { return false; }
  // The app reads the clipboard when it gets to the Cmd+V, which can be a
  // moment later; changing it sooner pasted the next word in its place
  // ("theisland island"). 150 ms is safe even for a busy app.
  await sleep(150);
  return true;
}

async function restore(clipboard, before, lastPasted, { sleep = wait, afterMs = 500 } = {}) {
  await sleep(afterMs);
  if (clipboard.readText() !== lastPasted) return;     // the user copied something since; leave it
  if (before.image && !before.image.isEmpty() && !before.text) clipboard.writeImage(before.image);
  else if (before.html) clipboard.write({ text: before.text, html: before.html });
  else clipboard.writeText(before.text || '');
}

/** For the self-test: can the native typing code load on this system? */
function nativeStatus() {
  const n = load();
  return { ok: !!n, error: n ? '' : String((loadError && loadError.message) || 'not supported') };
}

module.exports = { nativeStatus, pasteWord, typeText, canType, pressPaste, snapshot, pastePiece, restore, backspace };
