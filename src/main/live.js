'use strict';
/** Joining the phrases of a live dictation into one clean text. */

function joinPiece(sofar, piece) {
  if (!sofar) return piece;
  // A new sentence starts with a capital letter.
  if (/[.!?]["')\]]?\s*$/.test(sofar)) piece = piece.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
  if (/\s$/.test(sofar) || /^[,.!?;:)\]]/.test(piece)) return piece;
  return ' ' + piece;
}

// The same phrase again (an echo, or the model repeating what came before).
function isRepeat(sofar, piece) {
  const norm = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const p = norm(piece);
  return p.split(' ').length >= 3 && norm(sofar).endsWith(p);
}


// ------------------------------------------------------------------ words
// Typing word by word: interim transcripts of the piece being spoken are
// compared, and only words two of them agree on are typed.

// Not "aa" or "ah": in Urdu those are words ("aa raha hoon").
const FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'uhm', 'er', 'erm', 'hmm', 'hm', 'aaa', 'aaaa', 'mmm']);

// Words that, capitalised by Whisper at the start of a piece, are really the
// middle of a sentence. Names are not in here, so "Ali" stays "Ali".
const CONTINUE_WORDS = new Set(('and but so or then because that which who when where while if than as to of in on at for with from by about '
  + 'the a an we you they he she it is are was were be been will would can could should this these those there here '
  + 'my your our their his her its me him them us not also just only after before until '
  + 'aur ke ki ka ko se mein main par pe bhi to tou phir jo ye yeh wo woh hai hain tha thi the kar kr de dein lo na nahi ya agar lekin kyunki jab').split(' '));

function tokens(text) { return String(text || '').trim().split(/\s+/).filter(Boolean); }
function norm(w) { return String(w).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); }

function stripFillers(words) { return words.filter((w) => !FILLERS.has(norm(w))); }

/**
 * Whisper sometimes answers in ALL CAPS, for a whole piece or part of it.
 * A run of 3+ capitalised words is written normally; a lone "SEO" or "NASA" stays.
 */
function fixCaps(text) {
  const parts = String(text).split(/(\s+)/);
  const isCaps = (w) => { const l = w.replace(/[^\p{L}]/gu, ''); return l.length >= 2 && l === l.toUpperCase() && l !== l.toLowerCase(); };
  const idx = [];
  for (let i = 0; i < parts.length; i += 2) idx.push(i);
  let run = [];
  const flush = () => {
    if (run.length >= 3) {
      for (const i of run) {
        const before = parts.slice(0, i).join('');
        const startsSentence = !before.trim() || /[.!?]["')\]]?\s*$/.test(before);
        let w = parts[i].toLowerCase();
        if (w === 'i') w = 'I';
        if (startsSentence) w = w.replace(/^(\P{L}*)(\p{L})/u, (_, p, c) => p + c.toUpperCase());
        parts[i] = w;
      }
    }
    run = [];
  };
  for (const i of idx) {
    if (!parts[i] || !/\p{L}/u.test(parts[i])) continue;      // numbers neither break nor start a run
    if (isCaps(parts[i])) run.push(i); else flush();
  }
  flush();
  return parts.join('');
}

/** Lower-case a piece's first word when it carries on the sentence before it. */
function continueCase(words, sofar) {
  if (!words.length || !sofar || /[.!?]["')\]]?\s*$/.test(sofar)) return words;
  const w = words[0];
  if (/^\p{Lu}\p{Ll}*[,;:]?$/u.test(w) && CONTINUE_WORDS.has(norm(w))) return [w[0].toLowerCase() + w.slice(1), ...words.slice(1)];
  return words;
}

/** How many leading words two transcripts share (ignoring case and punctuation). */
function commonPrefix(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && norm(a[i]) === norm(b[i])) i++;
  return i;
}

/** Words of `cur` safe to type: agreed by the previous interim, never the last (maybe half-said) word. */
function stableCount(prev, cur) {
  if (!prev) return 0;
  return Math.max(0, Math.min(commonPrefix(prev, cur), cur.length - 1));
}

/** Text that only echoes the hint Whisper was given is not speech. */
function echoesHint(text, hint) {
  const t = tokens(text).map(norm).filter(Boolean).join(' ');
  const h = tokens(hint).map(norm).filter(Boolean).join(' ');
  return t.split(' ').length >= 3 && h.includes(t);
}

/**
 * Words were typed early from interims; now the final transcript is in. Where
 * to carry on: { keep, from } = keep the first `keep` typed words, then type
 * final[from..]. Small disagreements (the final drops or adds a word) are not
 * worth erasing what the user already sees; only a real mismatch is.
 */
function resume(typed, final) {
  const i = commonPrefix(typed, final);
  if (i === typed.length) return { keep: typed.length, from: i };
  const a = typed.map(norm);
  const b = final.map(norm);
  // Longest common subsequence, to line the two up word by word.
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let x = a.length - 1; x >= 0; x--) {
    for (let y = b.length - 1; y >= 0; y--) {
      dp[x][y] = a[x] === b[y] ? dp[x + 1][y + 1] + 1 : Math.max(dp[x + 1][y], dp[x][y + 1]);
    }
  }
  let x = 0; let y = 0; let lastTypedMatch = -1; let lastFinalMatch = -1;
  while (x < a.length && y < b.length) {
    if (a[x] === b[y]) { lastTypedMatch = x; lastFinalMatch = y; x++; y++; }
    else if (dp[x + 1][y] >= dp[x][y + 1]) x++;
    else y++;
  }
  const agree = dp[0][0] / a.length;
  if (agree >= 0.75 && lastTypedMatch === a.length - 1) return { keep: typed.length, from: lastFinalMatch + 1 };
  // Almost nothing in common: the final is the odd one out (a mis-hearing or a
  // translation), not a correction. Keep what the user already sees.
  if (agree < 0.3 && a.length >= 3) return { keep: typed.length, from: final.length, distrust: true };
  return { keep: i, from: i };
}

/** A piece that starts with the words the last one ended with (heard twice at the seam): drop the copy. */
function dropOverlap(sofar, words) {
  const before = tokens(sofar).slice(-3).map(norm);
  for (let k = Math.min(3, words.length - 1, before.length); k >= 1; k--) {
    const tail = before.slice(-k).join(' ');
    const head = words.slice(0, k).map(norm).join(' ');
    if (tail === head && head.length >= 3) return words.slice(k);
  }
  return words;
}

// Common Urdu/Hindi words written in Latin letters. Whisper sometimes "hears"
// Urdu as English and writes it this way, badly; such text goes to Gemini.
// (Not words that are also English: the, to, do, main, me, ham.)
const ROMAN_URDU = new Set(('hai hain ka ki ke ko kar karo karna kardo de dein aur mein mujhe mera meri hum tum aap hoon hun '
  + 'bhai bhi nahi nahin kya kyun kab kaise yeh ye woh wo yahan wahan raha rahi rahe tha thi hoga hogi gaya gayi '
  + 'jao aao lo lena dena dekh dekho bata batao ji acha accha theek thik phir abhi kal aaj sab koi kuch').split(' '));

/** Does this Latin text look like Roman Urdu rather than English? */
function looksRomanUrdu(text) {
  const w = tokens(text).map(norm).filter(Boolean);
  if (!w.length) return false;
  const hits = w.filter((x) => ROMAN_URDU.has(x)).length;
  return hits >= 2 || hits / w.length >= 0.2;
}

/**
 * Is Gemini's text a plausible version of what Whisper heard? Gemini is more
 * accurate, but now and then answers or translates instead ("Okay, can you
 * move the meeting…" came back as "Thik hai"). Whisper's word count is the
 * check; Urdu script and Roman Urdu have about the same number of words.
 */
function plausible(geminiText, whisperText) {
  const g = tokens(geminiText).length;
  const w = tokens(whisperText).length;
  if (!w) return g > 0;
  if (w < 4) return g <= w + 4;
  return g / w >= 0.6 && g / w <= 1.6;
}

/** A spelling-proof key for a word: "dein"/"den", "hai"/"hy", "kar"/"kr" match. */
function skeleton(w) {
  const s = String(w).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  if (!s) return '';
  const rest = s.slice(1).replace(/[aeiouy]/g, '');
  return (s[0] + rest).replace(/(.)\1+/g, '$1');
}

/** How many leading words two drafts agree on, spelling aside. */
function agreedPrefix(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && skeleton(a[i]) === skeleton(b[i])) i++;
  return i;
}

module.exports = { skeleton, agreedPrefix, plausible, looksRomanUrdu, dropOverlap, resume, joinPiece, isRepeat, tokens, norm, stripFillers, fixCaps, continueCase, commonPrefix, stableCount, echoesHint, FILLERS };
