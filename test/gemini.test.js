'use strict';
const test = require('node:test');
const assert = require('node:assert');
const gemini = require('../src/main/gemini');

test.beforeEach(() => gemini._resetSeen());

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

test('the fastest model seen so far is asked first next time', async () => {
  const plan = { slow: { ms: 120, text: 'a' }, quick: { ms: 10, text: 'b' } };
  const calls = [];
  await gemini.transcribe('k', Buffer.from('x'), { hedgeMs: 0, fetchImpl: fake(plan, calls), models: ['slow'] });
  await gemini.transcribe('k', Buffer.from('x'), { hedgeMs: 0, fetchImpl: fake(plan, calls), models: ['quick'] });
  assert.deepStrictEqual(gemini.rank(['slow', 'quick']), ['quick', 'slow']);
  calls.length = 0;
  const r = await gemini.transcribe('k', Buffer.from('x'), { hedgeMs: 5000, fetchImpl: fake(plan, calls), models: ['slow', 'quick'] });
  assert.strictEqual(r.model, 'quick');
  assert.deepStrictEqual(calls.map((c) => c.model), ['quick']);
});

test('a busy model (503) rests and is asked last', async () => {
  const calls = [];
  await gemini.transcribe('k', Buffer.from('x'), { hedgeMs: 0, fetchImpl: fake({ m1: { status: 503 }, m2: { ms: 5, text: 'ok' } }, calls), models: ['m1', 'm2'] });
  assert.deepStrictEqual(gemini.rank(['m1', 'm2']), ['m2', 'm1']);
});

test('a model that refuses "no thinking" is remembered: one call next time', async () => {
  const calls = [];
  const f = async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(!!body.generationConfig.thinkingConfig);
    if (body.generationConfig.thinkingConfig) return { ok: false, status: 400, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) };
  };
  await gemini.transcribe('k', Buffer.from('x'), { fetchImpl: f, models: ['lite'] });
  await gemini.transcribe('k', Buffer.from('x'), { fetchImpl: f, models: ['lite'] });
  assert.deepStrictEqual(calls, [true, false, false]);
});

test('the prompt asks for English words in English spelling', () => {
  assert.match(gemini.prompt('auto'), /English word in correct English spelling/);
});

test('a timestamp Gemini puts first is never typed; times in the text stay', async () => {
  for (const [said, want] of [['00:00 main kal aa raha hoon', 'main kal aa raha hoon'], ['[00:01] theek hai', 'theek hai'], ['meeting 3:30 baje rakh lo', 'meeting 3:30 baje rakh lo'], ['3:30 baje meeting hai', '3:30 baje meeting hai'], ['. Main kal aa raha hoon.', 'Main kal aa raha hoon.']]) {
    const r = await gemini.transcribe('k', Buffer.from('x'), { fetchImpl: fake({ m1: { text: said } }, []), models: ['m1'] });
    assert.strictEqual(r.text, want);
  }
});
