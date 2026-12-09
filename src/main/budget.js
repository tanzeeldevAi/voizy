'use strict';
/**
 * Groq's free plan allows about 20 requests a minute per Whisper model.
 * Finished pieces must always get through, so interims (the word-by-word
 * checks) only use what is left, spread over both models, and back off for a
 * while after a 429 instead of hitting the wall again.
 */

const PER_MINUTE = 19;           // stay just under Groq's 20
const KEEP_FOR_PIECES = 7;       // reserved on the big model for finished pieces

function createBudget(now = () => Date.now()) {
  const used = new Map();        // model -> timestamps (ms) in the last minute
  const blockedUntil = new Map();

  const recent = (model) => {
    const t = now();
    const list = (used.get(model) || []).filter((x) => t - x < 60000);
    used.set(model, list);
    return list;
  };

  return {
    note(model) { recent(model).push(now()); },
    blocked(model, ms = 20000) { blockedUntil.set(model, now() + ms); },
    free(model) {
      if ((blockedUntil.get(model) || 0) > now()) return 0;
      return Math.max(0, PER_MINUTE - recent(model).length);
    },
    /** The model an interim may use now, or null to skip this one. */
    forInterim(turbo, big) {
      if (this.free(turbo) > 0) return turbo;
      if (this.free(big) > KEEP_FOR_PIECES) return big;
      return null;
    },
  };
}

module.exports = { createBudget, PER_MINUTE, KEEP_FOR_PIECES };
