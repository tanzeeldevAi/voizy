'use strict';
const test = require('node:test');
const assert = require('node:assert');
const stats = require('../src/main/stats');

test('counts words in English, Roman Urdu and Urdu script', () => {
  assert.strictEqual(stats.countWords('Hello, world!'), 2);
  assert.strictEqual(stats.countWords('kal subah das baje meeting rakh lo'), 7);
  assert.strictEqual(stats.countWords('کل صبح میٹنگ رکھ لو'), 5);
  assert.strictEqual(stats.countWords('  ... '), 0);
  assert.strictEqual(stats.countWords("don't stop at 10"), 4);
});

test('records a dictation on the local day and keeps history newest first', () => {
  const at1 = new Date(2026, 10, 13, 9, 0);
  const at2 = new Date(2026, 10, 13, 9, 5);
  let s = stats.record({}, { text: 'one two three', seconds: 2, at: at1 });
  s = stats.record(s, { text: 'four five', seconds: 1, mode: 'english', at: at2 });
  assert.deepStrictEqual(s.days['2026-11-13'], { words: 5, seconds: 3, count: 2 });
  assert.strictEqual(s.history[0].text, 'four five');
  assert.strictEqual(s.history[0].mode, 'english');
});

test('an empty dictation is not recorded', () => {
  const s = stats.record({}, { text: '   ', seconds: 4 });
  assert.deepStrictEqual(s.days, {});
  assert.strictEqual(s.history.length, 0);
});

test('history is capped', () => {
  let s = {};
  for (let i = 0; i < stats.HISTORY_LIMIT + 15; i++) s = stats.record(s, { text: 'word ' + i, seconds: 1 });
  assert.strictEqual(s.history.length, stats.HISTORY_LIMIT);
});

test('summary: today, this month, all time, streak, 14 days', () => {
  const now = new Date(2026, 10, 13, 18, 0);
  const days = {
    '2026-11-13': { words: 100, seconds: 60, count: 3 },
    '2026-11-12': { words: 50, seconds: 30, count: 1 },
    '2026-11-11': { words: 20, seconds: 10, count: 1 },
    '2026-11-09': { words: 30, seconds: 20, count: 1 },
    '2026-10-31': { words: 400, seconds: 200, count: 9 },
  };
  const s = stats.summary({ days }, now);
  assert.strictEqual(s.today, 100);
  assert.strictEqual(s.todayCount, 3);
  assert.strictEqual(s.month, 200);
  assert.strictEqual(s.all, 600);
  assert.strictEqual(s.streak, 3);
  assert.strictEqual(s.last14.length, 14);
  assert.strictEqual(s.last14[13].day, '2026-11-13');
  assert.strictEqual(s.last14[0].day, '2026-10-31');
  assert.strictEqual(s.wpm, Math.round(600 / (320 / 60)));
  assert.ok(s.savedMinutes > 0);
});

test('streak still counts when nothing has been said yet today', () => {
  const now = new Date(2026, 10, 13, 8, 0);
  const s = stats.summary({ days: { '2026-11-12': { words: 5, seconds: 2, count: 1 }, '2026-11-11': { words: 5, seconds: 2, count: 1 } } }, now);
  assert.strictEqual(s.streak, 2);
  assert.strictEqual(s.today, 0);
});

test('summary of nothing is all zeros', () => {
  const s = stats.summary({}, new Date());
  assert.strictEqual(s.today, 0);
  assert.strictEqual(s.all, 0);
  assert.strictEqual(s.wpm, null);
  assert.strictEqual(s.streak, 0);
});
