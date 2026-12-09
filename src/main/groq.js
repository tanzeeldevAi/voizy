'use strict';
/**
 * Groq: Whisper large-v3 for speech, an open model (gpt-oss) for the clean-up.
 *
 * Both are on Groq's free tier, which is generous for dictation (thousands of
 * clips a day), and fast: a ten-second clip comes back in well under a second.
 * The audio is Opus, so even a slow upload is small.
 */

const BASE = 'https://api.groq.com/openai/v1';
const STT_MODEL = 'whisper-large-v3';           // turbo is faster but weaker on Urdu
const STT_MODELS = [STT_MODEL, 'whisper-large-v3-turbo'];   // turbo only when the big one is at its limit
// Groq retires models now and then; any one that is gone (404) is skipped.
const LLM_MODELS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile'];

// Reasoning models think before answering. Keep that short (speed) and out of the text.
function modelOptions(model) {
  if (model.startsWith('openai/gpt-oss')) return { reasoning_effort: 'low', include_reasoning: false };
  if (model.startsWith('qwen/')) return { reasoning_format: 'hidden' };
  return {};
}

class GroqError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

function explain(status, body) {
  if (status === 401) return 'The Groq API key was refused. Check it in the Voizy dashboard.';
  if (status === 429) return 'Groq free limit reached for now. It resets on its own in a little while.';
  if (status === 413) return 'That recording is too long for one go. Keep it under about 10 minutes.';
  const m = (body && (body.error && body.error.message)) || '';
  return `Groq said ${status}${m ? ': ' + m.slice(0, 140) : ''}`;
}

async function post(path, key, init, fetchImpl) {
  const f = fetchImpl || fetch;
  let res;
  try {
    res = await f(BASE + path, { method: 'POST', signal: AbortSignal.timeout(20000), ...init, headers: { Authorization: 'Bearer ' + key, ...(init.headers || {}) } });
  } catch (e) {
    if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw new GroqError('Groq took too long to answer.', 0);
    throw new GroqError('No internet connection to Groq.', 0);
  }
  let body = null;
  try { body = await res.json(); } catch { /* not json */ }
  if (!res.ok) throw new GroqError(explain(res.status, body), res.status);
  return body;
}

/**
 * Audio -> text. `audio` is a Buffer of webm/opus (what MediaRecorder makes).
 * `prompt` biases spelling of names and jargon; Whisper reads it as context.
 */
async function transcribe(key, audio, { mime = 'audio/webm', prompt = '', language = '', fetchImpl, models = STT_MODELS } = {}) {
  if (!key) throw new GroqError('Add your free Groq API key in the Voizy dashboard first.', 0);
  let last;
  for (const model of models) {
    try { return await transcribeWith(model, key, audio, { mime, prompt, language, fetchImpl }); } catch (e) {
      last = e;
      if (e.status !== 429 && e.status !== 503 && e.status !== 404) throw e;
    }
  }
  throw last;
}

async function transcribeWith(model, key, audio, { mime, prompt, language, fetchImpl }) {
  const form = new FormData();
  const ext = mime.includes('wav') ? 'wav' : mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'webm';
  form.append('file', new Blob([audio], { type: mime }), `speech.${ext}`);
  form.append('model', model);
  form.append('response_format', 'verbose_json');
  form.append('temperature', '0');
  if (language) form.append('language', language);
  if (prompt) form.append('prompt', prompt.slice(0, 800));
  const body = await post('/audio/transcriptions', key, { body: form }, fetchImpl);
  return {
    text: String((body && body.text) || '').trim(),
    language: (body && body.language) || '',
    segments: (body && body.segments) || [],
    duration: (body && body.duration) || 0,
  };
}

/** Clean-up. Tries the strong model first and the fast one if that is rate limited. */
async function complete(key, system, user, { fetchImpl, models = LLM_MODELS } = {}) {
  let last;
  for (const model of models) {
    try {
      const body = await post('/chat/completions', key, {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model, temperature: 0, max_tokens: 4096, ...modelOptions(model),
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }),
      }, fetchImpl);
      const content = String(body.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      return { text: content, model };
    } catch (e) {
      last = e;
      if (e.status !== 429 && e.status !== 503 && e.status !== 404) throw e;
    }
  }
  throw last;
}

/** A cheap call that proves the key works, for the dashboard's "Test key" button. */
async function checkKey(key, { fetchImpl } = {}) {
  const f = fetchImpl || fetch;
  try {
    const res = await f(BASE + '/models', { headers: { Authorization: 'Bearer ' + key } });
    if (res.ok) return { ok: true };
    return { ok: false, message: explain(res.status, null) };
  } catch {
    return { ok: false, message: 'No internet connection to Groq.' };
  }
}

module.exports = { transcribe, complete, checkKey, GroqError, STT_MODEL, STT_MODELS, LLM_MODELS };
