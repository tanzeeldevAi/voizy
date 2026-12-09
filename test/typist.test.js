'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createTypist, adoptTyped, skeleton } = require('../src/main/typist');

// A fake screen: what the typist types and erases.
function screen() {
  const s = { text: '', erased: 0 };
  s.type = async (t) => { s.text += t; return true; };
  s.erase = async (n) => { s.text = s.text.slice(0, -n); s.erased += n; return true; };
  return s;
}

test('spellings of the same word match', () => {
  assert.strictEqual(skeleton('dein'), skeleton('den'));
  assert.strictEqual(skeleton('hai'), skeleton('hy'));
  assert.strictEqual(skeleton('kar'), skeleton('kr'));
  assert.notStrictEqual(skeleton('client'), skeleton('line'));
});

test('a better transcript keeps typed words that are only spelled differently', () => {
  assert.strictEqual(adoptTyped('aap meeting set kar den', 'aap meeting set kar dein.'), 'aap meeting set kar den.');
  assert.strictEqual(adoptTyped('Bhai website ka design final kar den aur line', 'Bhai website ka design final kar dein aur client ko'), 'Bhai website ka design final kar den aur client ko');
  assert.strictEqual(adoptTyped('Bhai webs', 'Bhai website ka'), 'Bhai website ka', 'half a word typed is fine');
});

test('the typist types towards the target, and changes before typing cost nothing', async () => {
  const s = screen();
  const t = createTypist({ type: s.type, erase: s.erase, tickMs: 2, cps: 2000 });
  t.setTarget('Kal subah');
  t.setTarget('Kal subah meeting rakh lo');
  await t.idle();
  assert.strictEqual(s.text, 'Kal subah meeting rakh lo');
  assert.strictEqual(s.erased, 0);
  t.stop();
});

test('a real mistake already on screen is erased back to where it went wrong', async () => {
  const s = screen();
  const t = createTypist({ type: s.type, erase: s.erase, tickMs: 2, cps: 2000 });
  t.setTarget('send it to the line');
  await t.idle();
  t.setTarget('send it to the client today');
  await t.idle();
  assert.strictEqual(s.text, 'send it to the client today');
  assert.strictEqual(s.erased, 4, 'only "line" was erased');
  t.stop();
});

test('if typing fails (no permission), it stops instead of looping', async () => {
  const t = createTypist({ type: async () => false, erase: async () => false, tickMs: 2, cps: 2000 });
  t.setTarget('hello');
  await t.idle();
  assert.strictEqual(t.failed, true);
  t.stop();
});

test('word mode pastes one whole word at a time', async () => {
  const chunks = [];
  const t = createTypist({ type: async (c) => { chunks.push(c); return true; }, erase: async () => true, tickMs: 2, cps: 2000, byWord: true });
  t.setTarget('main kal aa raha hoon');
  await t.idle();
  assert.deepStrictEqual(chunks, ['main ', 'kal ', 'aa ', 'raha ', 'hoon']);
  t.stop();
});
