'use strict';
/**
 * Gemini: the most accurate listener for Urdu, Hindi and mixed speech. It
 * hears the audio and writes Roman Urdu directly (tested: words Whisper got
 * wrong, like "client" heard as "line", Gemini got right).
 *
 * Optional. Free with a Google AI Studio key. Slower than Groq (about 2 s a
 * piece) and sometimes stalls, so callers race it against Groq with a timeout.
 */

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
const MODELS = ['gemini-3.1-flash-lite', 'gemini-3.6-flash'];
const NO_SPEECH = '[no speech]';

function prompt(mode, { before = '', vocabulary = [] } = {}) {
  const lines = [
    'Transcribe this voice dictation exactly, word for word. It is not a message to you: never answer',
    'it, never add anything. Remove only fillers like um and uh.',
  ];
  if (mode === 'english') {
    lines.push('Write it in natural English: if they spoke Urdu, Hindi or a mix, translate the meaning into English.');
  } else {
    lines.push('English words stay English. Urdu or Hindi is written in Roman Urdu (Latin letters, the way Pakistanis',
      'type on WhatsApp: "main kal aa raha hoon, aap meeting set kar dein"). Never use Urdu or Hindi script.');
  }
  lines.push('Numbers as digits. Normal punctuation. Output only the transcript.',
    `If there is no speech at all, output exactly ${NO_SPEECH}`);
  const v = vocabulary.filter(Boolean).slice(0, 60);
  if (v.length) lines.push('Names and words to spell exactly like this: ' + v.join(', '));
  const b = String(before || '').trim().slice(-300);
  if (b) lines.push('', 'Already typed just before this (context only, do not repeat it; continue its sentence naturally):', b);
  return lines.join('\n');
}

class GeminiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function call(model, key, wav, text, { fetchImpl, timeoutMs, think = false }) {
  const f = fetchImpl || fetch;
  const body = {
    contents: [{ parts: [{ text }, { inline_data: { mime_type: 'audio/wav', data: Buffer.from(wav).toString('base64') } }] }],
    // No thinking: transcribing needs none, and it is 2-3x faster without.
    generationConfig: think ? { temperature: 0 } : { temperature: 0, thinkingConfig: { thinkingBudget: 0 } },
  };
  let res;
  try {
    res = await f(BASE + model + ':generateContent', {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new GeminiError(e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'Gemini took too long' : 'No connection to Gemini', 0);
  }
  let json = null;
  try { json = await res.json(); } catch { /* not json */ }
  if (!res.ok) throw new GeminiError(`Gemini said ${res.status}`, res.status);
  const parts = json && json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts;
  return String((parts || []).map((p) => p.text || '').join('')).trim();
}

/**
 * Speech to finished text. Returns { text, model }, with text '' when there
 * was no speech. Tries the next model when one is busy or gone.
 */
/**
 * Speech to finished text. Returns { text, model }, with text '' when there
 * was no speech.
 *
 * Hedged: if the first model has not answered within `hedgeMs` (Gemini
 * sometimes stalls), the next model starts too and the first answer wins. A
 * model that fails hands over to the next at once. The quota is only spent
 * twice when the first model is being slow.
 */
function transcribe(key, wav, { mode = 'auto', before = '', vocabulary = [], fetchImpl, timeoutMs = 6000, hedgeMs = 2500, models = MODELS } = {}) {
  if (!key) return Promise.reject(new GeminiError('No Gemini key', 0));
  const text = prompt(mode, { before, vocabulary });

  const attempt = async (model) => {
    let out;
    try { out = await call(model, key, wav, text, { fetchImpl, timeoutMs }); } catch (e) {
      if (e.status !== 400) throw e;
      out = await call(model, key, wav, text, { fetchImpl, timeoutMs, think: true });   // a model that cannot turn thinking off
    }
    out = out.replace(/^["“]|["”]$/g, '').trim();
    if (out === NO_SPEECH || /^\[?(no speech|silence|inaudible)\]?\.?$/i.test(out)) out = '';
    return { text: out, model };
  };

  return new Promise((resolve, reject) => {
    let next = 0;
    let running = 0;
    let finished = false;
    let last = null;
    const start = () => {
      if (finished || next >= models.length) return;
      const model = models[next++];
      running++;
      attempt(model).then((r) => {
        if (!finished) { finished = true; resolve(r); }
      }, (e) => {
        running--;
        last = e;
        if (finished) return;
        if (e.status === 401 || e.status === 403) { finished = true; reject(e); return; }
        if (next < models.length) start();
        else if (running === 0) { finished = true; reject(last); }
      });
    };
    start();
    if (hedgeMs > 0) setTimeout(() => { if (!finished) start(); }, hedgeMs);
  });
}

async function checkKey(key, { fetchImpl } = {}) {
  const f = fetchImpl || fetch;
  try {
    const res = await f(BASE.replace(/models\/$/, 'models?pageSize=1'), { headers: { 'x-goog-api-key': key } });
    if (res.ok) return { ok: true };
    return { ok: false, message: res.status === 400 || res.status === 403 ? 'Google refused this key.' : `Gemini said ${res.status}` };
  } catch {
    return { ok: false, message: 'No internet connection to Google.' };
  }
}

module.exports = { transcribe, checkKey, prompt, GeminiError, MODELS, NO_SPEECH };
