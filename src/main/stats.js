'use strict';
/**
 * Word counts and history, as plain functions over a plain object, so they can
 * be tested without Electron and stored as one JSON file.
 *
 *   stats = { days: { "2026-11-13": { words, seconds, count } }, history: [...] }
 */

const HISTORY_LIMIT = 200;

/** Local calendar day, not UTC: "today" has to mean the user's today. */
function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Words as a person would count them, in English or Roman Urdu. */
function countWords(text) {
  const t = String(text || '').trim();
  if (!t) return 0;
  return t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

function record(stats, { text, seconds = 0, mode = 'auto', at = new Date() }) {
  const s = stats || {};
  s.days = s.days || {};
  s.history = s.history || [];
  const words = countWords(text);
  if (!words) return s;
  const key = dayKey(at);
  const d = s.days[key] || { words: 0, seconds: 0, count: 0 };
  d.words += words;
  d.seconds += Math.max(0, seconds);
  d.count += 1;
  s.days[key] = d;
  s.history.unshift({ at: at.toISOString(), text, words, seconds: Math.round(seconds * 10) / 10, mode });
  if (s.history.length > HISTORY_LIMIT) s.history.length = HISTORY_LIMIT;
  return s;
}

/** Everything the dashboard shows, computed in one place. */
function summary(stats, now = new Date(), typingWpm = 40) {
  const days = (stats && stats.days) || {};
  const today = days[dayKey(now)] || { words: 0, seconds: 0, count: 0 };
  const monthPrefix = dayKey(now).slice(0, 7);
  let month = 0, all = 0, allSeconds = 0;
  for (const [k, v] of Object.entries(days)) {
    all += v.words;
    allSeconds += v.seconds;
    if (k.startsWith(monthPrefix)) month += v.words;
  }
  // Last 14 days, oldest first, including the empty ones so the chart has gaps.
  const last14 = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const k = dayKey(d);
    last14.push({ day: k, words: (days[k] && days[k].words) || 0 });
  }
  const wpm = allSeconds >= 10 ? Math.round(all / (allSeconds / 60)) : null;
  // Minutes it would have taken to type the same words, minus the time spent talking.
  const savedMinutes = Math.max(0, Math.round(all / typingWpm - allSeconds / 60));
  // Consecutive days with at least one dictation, ending today or yesterday.
  let streak = 0;
  for (let i = 0; ; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const v = days[dayKey(d)];
    if (v && v.words) streak++;
    else if (i === 0) continue;
    else break;
    if (i > 3660) break;
  }
  return {
    today: today.words, todayCount: today.count, month, all, wpm, savedMinutes, streak, last14,
  };
}

module.exports = { dayKey, countWords, record, summary, HISTORY_LIMIT };
