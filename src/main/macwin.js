'use strict';
/**
 * macOS window fixes Electron does not expose, called through the Objective-C
 * runtime with koffi (already used for typing, no compiler needed).
 *
 * Why: when Voizy is "hidden" (Cmd+H, or another app's "Hide Others"), macOS
 * keeps every window of the app off screen. The island then plays its sound
 * but never shows. So:
 *  - keepVisible(win): the window is exempt from app hiding (setCanHide: NO);
 *  - unhide(): if the app is hidden anyway, bring it back without taking focus
 *    from the app the user is typing in.
 * Every call is a no-op on Windows or when the runtime cannot be loaded.
 */

let rt;   // undefined: not loaded yet; null: not available

function runtime() {
  if (rt !== undefined) return rt;
  rt = null;
  if (process.platform !== 'darwin') return rt;
  try {
    const koffi = require('koffi');
    const lib = koffi.load('/usr/lib/libobjc.A.dylib');
    rt = {
      koffi,
      sel: lib.func('void *sel_registerName(const char *name)'),
      cls: lib.func('void *objc_getClass(const char *name)'),
      ptr: lib.func('objc_msgSend', 'void *', ['void *', 'void *']),
      flag: lib.func('objc_msgSend', 'bool', ['void *', 'void *']),
      setFlag: lib.func('objc_msgSend', 'void', ['void *', 'void *', 'bool']),
      call: lib.func('objc_msgSend', 'void', ['void *', 'void *']),
    };
  } catch {
    rt = null;
  }
  return rt;
}

function nsApp(r) {
  return r.ptr(r.cls('NSApplication'), r.sel('sharedApplication'));
}

/** The NSWindow behind an Electron BrowserWindow. */
function nsWindow(r, win) {
  const view = r.koffi.decode(win.getNativeWindowHandle(), 'void *');
  return view ? r.ptr(view, r.sel('window')) : null;
}

function keepVisible(win) {
  const r = runtime();
  if (!r || !win || win.isDestroyed()) return false;
  try {
    const w = nsWindow(r, win);
    if (!w) return false;
    r.setFlag(w, r.sel('setCanHide:'), false);
    return !r.flag(w, r.sel('canHide'));
  } catch {
    return false;
  }
}

function isHidden() {
  const r = runtime();
  if (!r) return false;
  try { return r.flag(nsApp(r), r.sel('isHidden')); } catch { return false; }
}

function unhide() {
  const r = runtime();
  if (!r) return false;
  try {
    const appObj = nsApp(r);
    if (!r.flag(appObj, r.sel('isHidden'))) return false;
    r.call(appObj, r.sel('unhideWithoutActivation'));
    return true;
  } catch {
    return false;
  }
}

module.exports = { keepVisible, isHidden, unhide, available: () => !!runtime() };
