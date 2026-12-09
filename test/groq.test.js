'use strict';
const test = require('node:test');
const assert = require('node:assert');
const groq = require('../src/main/groq');

function fakeFetch(responses, calls) {
  return async (url, opts) => {
    calls.push({ url, opts });
    const r = responses.shift();
    return { ok: r.status === 200, status: r.status, json: async () => r.body, text: async () => JSON.stringify(r.body) };
  };
}

test('transcribe sends the audio to Whisper large v3 and reads segments', async () => {
  const calls = [];
  const fetchImpl = fakeFetch([{ status: 200, body: { text: ' kal meeting hai ', language: 'urdu', segments: [{ no_speech_prob: 0.1 }], duration: 2.1 } }], calls);
  const r = await groq.transcribe('gsk_test', Buffer.from('fakeaudio'), { mime: 'audio/webm', prompt: 'Voizy.', fetchImpl });
  assert.strictEqual(r.text, 'kal meeting hai');
  assert.strictEqual(r.segments.length, 1);
  assert.match(calls[0].url, /\/audio\/transcriptions$/);
  assert.strictEqual(calls[0].opts.headers.Authorization, 'Bearer gsk_test');
  const form = calls[0].opts.body;
  assert.strictEqual(form.get('model'), 'whisper-large-v3');
  assert.strictEqual(form.get('response_format'), 'verbose_json');
  assert.strictEqual(form.get('prompt'), 'Voizy.');
  assert.strictEqual(form.get('file').name, 'speech.webm');
});

test('transcribe without a key explains what to do', async () => {
  await assert.rejects(groq.transcribe('', Buffer.from('x')), /Groq API key/);
});

test('a refused key and the free limit get plain messages', async () => {
  const calls = [];
  await assert.rejects(groq.transcribe('bad', Buffer.from('x'), { fetchImpl: fakeFetch([{ status: 401, body: {} }], calls) }), /refused/);
  await assert.rejects(groq.transcribe('k', Buffer.from('x'), { fetchImpl: fakeFetch([{ status: 429, body: {} }, { status: 429, body: {} }], calls) }), /limit/);
});

test('speech falls back to Whisper turbo when the big model is at its limit', async () => {
  const calls = [];
  const fetchImpl = fakeFetch([{ status: 429, body: {} }, { status: 200, body: { text: 'hello' } }], calls);
  const r = await groq.transcribe('k', Buffer.from('x'), { mime: 'audio/wav', fetchImpl });
  assert.strictEqual(r.text, 'hello');
  assert.strictEqual(calls[1].opts.body.get('model'), 'whisper-large-v3-turbo');
  assert.strictEqual(calls[1].opts.body.get('file').name, 'speech.wav');
});

test('clean-up falls back to the smaller model when the big one is busy', async () => {
  const calls = [];
  const fetchImpl = fakeFetch([
    { status: 429, body: { error: { message: 'rate limit' } } },
    { status: 200, body: { choices: [{ message: { content: ' Hello there. ' } }] } },
  ], calls);
  const r = await groq.complete('k', 'sys', 'user', { fetchImpl });
  assert.strictEqual(r.text, 'Hello there.');
  assert.strictEqual(r.model, groq.LLM_MODELS[1]);
  assert.strictEqual(JSON.parse(calls[0].opts.body).model, groq.LLM_MODELS[0]);
});

test('clean-up does not retry on a refused key', async () => {
  const calls = [];
  await assert.rejects(groq.complete('k', 's', 'u', { fetchImpl: fakeFetch([{ status: 401, body: {} }, { status: 200, body: {} }], calls) }));
  assert.strictEqual(calls.length, 1);
});

test('checkKey reports a good and a bad key', async () => {
  assert.deepStrictEqual(await groq.checkKey('k', { fetchImpl: fakeFetch([{ status: 200, body: {} }], []) }), { ok: true });
  const bad = await groq.checkKey('k', { fetchImpl: fakeFetch([{ status: 401, body: {} }], []) });
  assert.strictEqual(bad.ok, false);
  const offline = await groq.checkKey('k', { fetchImpl: async () => { throw new Error('ENOTFOUND'); } });
  assert.match(offline.message, /internet/);
});
