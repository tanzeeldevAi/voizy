'use strict';
const test = require('node:test');
const assert = require('node:assert');
const typer = require('../src/main/typer');

function fakeClipboard(initial) {
  const c = { text: initial, html: '', writes: [] };
  return {
    state: c,
    readText: () => c.text,
    readHTML: () => c.html,
    readImage: () => ({ isEmpty: () => true }),
    writeText: (t) => { c.text = t; c.writes.push(t); },
    write: ({ text }) => { c.text = text; c.writes.push(text); },
    writeImage: () => {},
  };
}

// Sending a real Cmd+V here would paste into whatever window runs the tests,
// so these tests only run the clipboard part when the paste cannot be sent.
test('the clipboard gets the text, and the old clipboard comes back', { skip: typer.canType() ? 'this machine can send real keystrokes' : false }, async () => {
  const clip = fakeClipboard('what I had copied');
  const r = await typer.typeText('Kal subah meeting rakh lo.', clip, { restoreAfterMs: 0, sleep: async () => {} });
  assert.strictEqual(clip.state.writes[0], 'Kal subah meeting rakh lo.');
  if (r.typed) assert.strictEqual(clip.state.text, 'what I had copied');
  else assert.strictEqual(clip.state.text, 'Kal subah meeting rakh lo.', 'when typing fails, the text stays ready to paste');
});

test('canType answers without throwing', () => {
  assert.strictEqual(typeof typer.canType(), 'boolean');
});
