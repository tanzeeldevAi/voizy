'use strict';
/**
 * The typist: keeps what is on screen moving towards what should be there.
 *
 * The live pipeline only ever says "the text should now be X" (setTarget).
 * The typist compares that with what it has typed, erases only the part that
 * differs (if any) and types the rest a few characters at a time, at a calm,
 * human pace that speeds up when it falls behind. Text that changes before it
 * is typed costs nothing; that is the point: a fast draft starts the typing,
 * and the accurate version usually arrives while the draft is still being
 * typed.
 */

const { tokens, skeleton } = require('./live');

/**
 * Prefer what is already typed where it is only a spelling of the same word,
 * so a better transcript does not erase words the user already sees.
 */
function adoptTyped(typed, target) {
  let c = 0;
  while (c < typed.length && c < target.length && typed[c] === target[c]) c++;
  if (c === typed.length) return target;                       // only additions: nothing to erase
  const start = typed.lastIndexOf(' ', c - 1) + 1;              // the start of the word where they part
  const tw = tokens(typed.slice(start));
  const gw = tokens(target.slice(start));
  const typedEndsMidWord = !/\s$/.test(typed);
  const out = [];
  let i = 0;
  while (i < tw.length && i < gw.length) {
    const lastTyped = i === tw.length - 1 && typedEndsMidWord;
    if (skeleton(tw[i]) === skeleton(gw[i])) {
      // Keep the typed spelling; the last typed word may still gain the new punctuation.
      const punct = (gw[i].match(/[^\p{L}\p{N}]+$/u) || [''])[0];
      out.push(i === tw.length - 1 && !/[^\p{L}\p{N}]$/u.test(tw[i]) ? tw[i] + punct : tw[i]);
      i++;
      continue;
    }
    if (lastTyped && gw[i].toLowerCase().startsWith(tw[i].toLowerCase())) { out.push(tw[i] + gw[i].slice(tw[i].length)); i++; continue; }
    break;
  }
  const head = target.slice(0, start);
  const tail = out.concat(gw.slice(i)).join(' ');
  const trailing = /\s$/.test(target) ? ' ' : '';
  return head + tail + (tail ? trailing : '');
}

function createTypist({ type, erase, tickMs = 25, cps = 42, fastCps = 140, eraseCps = 90, maxErase = 120, byWord = false, onProgress = () => {} } = {}) {
  let typed = '';
  let target = '';
  let timer = null;
  let busy = false;
  let credit = 0;
  let failed = false;
  let idleWaiters = [];

  const settle = () => {
    if (typed === target || failed) {
      const w = idleWaiters; idleWaiters = [];
      w.forEach((r) => r());
    }
  };

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      let c = 0;
      while (c < typed.length && c < target.length && typed[c] === target[c]) c++;
      if (typed.length > c) {
        // Something already typed is wrong: erase back to where it parts.
        const need = typed.length - c;
        if (need > maxErase) {                     // too much to erase safely: keep it, carry on after it
          target = typed + target.slice(c);
        } else {
          const n = Math.min(need, Math.max(1, Math.round(eraseCps * tickMs / 1000)));
          const ok = await erase(n);
          if (ok === false) { failed = true; return; }
          typed = typed.slice(0, typed.length - n);
        }
      } else if (target.length > typed.length) {
        const backlog = target.length - typed.length;
        credit += ((backlog > 40 ? fastCps : cps) * tickMs) / 1000;
        let n = Math.floor(credit);
        if (n < 1) return;
        credit -= n;
        let chunk = Array.from(target.slice(typed.length)).slice(0, n).join('');
        if (byWord) {
          // Whole words (with the space after), so each paste is one word;
          // up to three (five when far behind) at a time, to keep up with the voice.
          const rest = target.slice(typed.length);
          const m = rest.match(backlog > 40 ? /^(\s*\S+\s?){1,5}/ : backlog > 25 ? /^(\s*\S+\s?){1,3}/ : /^\s*\S+\s?/);
          chunk = m ? m[0] : rest;
          credit = Math.max(0, credit - (chunk.length - n));
        }
        const ok = await type(chunk);
        if (ok === false) { failed = true; return; }
        typed += chunk;
        onProgress(typed);
      } else {
        credit = 0;
      }
    } finally {
      busy = false;
      settle();
    }
  }

  function run() {
    if (!timer) timer = setInterval(tick, tickMs);
  }

  return {
    get typed() { return typed; },
    get target() { return target; },
    get failed() { return failed; },
    setTarget(next) {
      target = adoptTyped(typed, String(next || ''));
      run();
    },
    /** Resolves when everything wanted is on screen (or typing failed). */
    idle() {
      return new Promise((resolve) => { idleWaiters.push(resolve); settle(); });
    },
    stop() {
      clearInterval(timer);
      timer = null;
      const w = idleWaiters; idleWaiters = [];
      w.forEach((r) => r());
    },
  };
}

module.exports = { createTypist, adoptTyped, skeleton };
