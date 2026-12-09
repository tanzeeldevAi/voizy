'use strict';
const test = require('node:test');
const assert = require('node:assert');
const gemini = require('../src/main/gemini');

// A fake Gemini: per model, a delay and an answer (or an HTTP status).
function fake(plan, calls) {
  return async (url, opts) => {
    const model = url.split('/models/')[1].split(':')[0];
    const body = JSON.parse(opts.body);
    calls.push({ model, think: !body.generationConfig.thinkingConfig });
    const p = plan[model];
    await new Promise((r, j) => {
      const t = setTimeout(r, p.ms || 0);
      if (opts.signal) opts.signal.addEventListener('abort', () => { clearTimeout(t); const e = new Error('t'); e.name = 'TimeoutError'; j(e); });
    });
    if (p.status) return { ok: false, status: p.status, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: p.text }] } }] }) };
  };
}

test('the first model answers: one call, no thinking', async () => {
  const calls = [];
  const r = await gemini.transcribe('k', Buffer.from('x'), { fetchImpl: fake({ 'm1': { ms: 10, text: 'Kal subah meeting rakh lo.' } }, calls), models: ['m1', 'm2'] });
  assert.deepStrictEqual(r, { text: 'Kal subah meeting rakh lo.', model: 'm1' });
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].think, false);
});

test('a slow first model: the second starts after the hedge time and wins', async () => {
  const calls = [];
  const t = Date.now();
  const r = await gemini.transcribe('k', Buffer.from('x'), { hedgeMs: 50, timeoutMs: 2000,
    fetchImpl: fake({ m1: { ms: 1500, text: 'slow' }, m2: { ms: 20, text: 'fast' } }, calls), models: ['m1', 'm2'] });
  assert.strictEqual(r.model, 'm2');
  assert.ok(Date.now() - t < 500);
});

test('a busy first model hands over at once', async () => {
  const calls = [];
  const r = await gemini.transcribe('k', Buffer.from('x'), { hedgeMs: 5000, fetchImpl: fake({ m1: { status: 429 }, m2: { ms: 5, text: 'ok' } }, calls), models: ['m1', 'm2'] });
  assert.strictEqual(r.model, 'm2');
});

test('no speech comes back as empty text; a refused key stops at once', async () => {
  const r = await gemini.transcribe('k', Buffer.from('x'), { fetchImpl: fake({ m1: { text: gemini.NO_SPEECH } }, []), models: ['m1'] });
  assert.strictEqual(r.text, '');
  await assert.rejects(gemini.transcribe('k', Buffer.from('x'), { hedgeMs: 0, fetchImpl: fake({ m1: { status: 403 }, m2: { text: 'x' } }, []), models: ['m1', 'm2'] }));
});

test('the prompt asks for Roman Urdu, or English when translating, and carries the context', () => {
  assert.match(gemini.prompt('auto', { before: 'I think' }), /Roman Urdu[\s\S]*I think/);
  assert.match(gemini.prompt('english'), /translate/);
});
