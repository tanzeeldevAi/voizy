'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createBudget, PER_MINUTE, KEEP_FOR_PIECES } = require('../src/main/budget');

test('interims use the fast model, then spare room on the big one, never the room kept for pieces', () => {
  let t = 0;
  const b = createBudget(() => t);
  for (let i = 0; i < PER_MINUTE; i++) { assert.strictEqual(b.forInterim('turbo', 'big'), 'turbo'); b.note('turbo'); }
  for (let i = 0; i < PER_MINUTE - KEEP_FOR_PIECES; i++) { assert.strictEqual(b.forInterim('turbo', 'big'), 'big'); b.note('big'); }
  assert.strictEqual(b.forInterim('turbo', 'big'), null, 'the rest is kept for finished pieces');
  assert.ok(b.free('big') === KEEP_FOR_PIECES);
  t = 61000;
  assert.strictEqual(b.forInterim('turbo', 'big'), 'turbo', 'a minute later there is room again');
});

test('after a 429 the model is left alone for a while', () => {
  let t = 0;
  const b = createBudget(() => t);
  b.blocked('turbo', 20000);
  assert.strictEqual(b.free('turbo'), 0);
  t = 21000;
  assert.strictEqual(b.free('turbo'), PER_MINUTE);
});
