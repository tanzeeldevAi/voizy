'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { joinPiece, isRepeat } = require('../src/main/live');

test('phrases join with one space, and a new sentence gets a capital', () => {
  assert.strictEqual(joinPiece('', 'hello there'), 'hello there');
  assert.strictEqual(joinPiece('I think', 'we should go'), ' we should go');
  assert.strictEqual(joinPiece('Meet at 10.', 'kal subah meeting rakh lo'), ' Kal subah meeting rakh lo');
  assert.strictEqual(joinPiece('Is it done?', 'yes'), ' Yes');
  assert.strictEqual(joinPiece('one two', ', three'), ', three');
  assert.strictEqual(joinPiece('ends with space ', 'next'), 'next');
});

test('a phrase that repeats the end of the text is caught, a short echo word is not', () => {
  const sofar = 'I think we should meet. Please bring the report and the new client list.';
  assert.ok(isRepeat(sofar, 'Please bring the report and the new client list.'));
  assert.ok(isRepeat(sofar, 'the new client list'));
  assert.ok(!isRepeat(sofar, 'Kal subah meeting rakh lo.'));
  assert.ok(!isRepeat('ok ok', 'ok'), 'one or two words can be said twice on purpose');
});

const L = require('../src/main/live');

test('only words two interims agree on are typed, never the last one', () => {
  const a = L.tokens('So the plan for tomor');
  const b = L.tokens('So the plan for tomorrow is that');
  assert.strictEqual(L.stableCount(null, a), 0, 'the first interim alone types nothing');
  assert.strictEqual(L.stableCount(a, b), 4, '"So the plan for" agreed; "tomorrow" not yet');
  assert.strictEqual(L.stableCount(L.tokens('Hello world'), L.tokens('hello, World')), 1);
});

test('fillers go, ALL CAPS becomes a normal sentence, a carried-on sentence stays lower case', () => {
  assert.deepStrictEqual(L.stripFillers(['um', 'so', 'uh,', 'we', 'go']), ['so', 'we', 'go']);
  assert.deepStrictEqual(L.stripFillers(['main', 'aa', 'raha', 'hoon']), ['main', 'aa', 'raha', 'hoon'], '"aa" is an Urdu word');
  assert.strictEqual(L.fixCaps('KAL SUBAH MEETING RAKH LO, 10 BAJE.'), 'Kal subah meeting rakh lo, 10 baje.');
  assert.strictEqual(L.fixCaps('Send it to NASA'), 'Send it to NASA');
  assert.strictEqual(L.fixCaps('proposal bhej dein. KAL SUBAH MEETING RAKH LO, 10 baje'), 'proposal bhej dein. Kal subah meeting rakh lo, 10 baje');
  assert.strictEqual(L.fixCaps('check the SEO report'), 'check the SEO report');
  assert.deepStrictEqual(L.continueCase(['Then', 'we', 'review'], 'in the morning'), ['then', 'we', 'review']);
  assert.deepStrictEqual(L.continueCase(['Then', 'we'], 'in the morning.'), ['Then', 'we'], 'after a full stop it stays');
  assert.deepStrictEqual(L.continueCase(['Ali', 'will', 'come'], 'and then'), ['Ali', 'will', 'come'], 'names stay');
  assert.deepStrictEqual(L.continueCase(['Aur', 'phir'], 'website final karo'), ['aur', 'phir']);
});

test('text that only echoes the Roman Urdu hint is noise', () => {
  const hint = 'Haan bhai, main theek hoon. Kal subah meeting rakh lo.';
  assert.ok(L.echoesHint('Haan bhai, main theek hoon.', hint));
  assert.ok(!L.echoesHint('Kal shaam call karna', hint));
});

test('after early words, carry on without erasing small differences', () => {
  const t = (s) => L.tokens(s);
  // final drops "and": keep what was typed, continue after "proposal"
  assert.deepStrictEqual(L.resume(t('and after lunch we send them the final proposal'), t('after lunch we send them the final proposal with the updated prices.')), { keep: 9, from: 8 });
  // final agrees: continue right after
  assert.deepStrictEqual(L.resume(t('So the plan'), t('So the plan for tomorrow')), { keep: 3, from: 3 });
  // final adds a word in the middle: keep, continue after the last typed word
  assert.deepStrictEqual(L.resume(t('we meet the client at'), t('we meet the new client at 10')), { keep: 5, from: 6 });
  // real mismatch: erase from the first difference
  assert.deepStrictEqual(L.resume(t('the whether is nice today'), t('the weather is not nice')), { keep: 1, from: 1 });
});

test('a word heard at the end of one piece and the start of the next is typed once', () => {
  assert.deepStrictEqual(L.dropOverlap('we review the website design together', L.tokens('together and after lunch')), ['and', 'after', 'lunch']);
  assert.deepStrictEqual(L.dropOverlap('meet the client', L.tokens('the client at ten')), ['at', 'ten']);
  assert.deepStrictEqual(L.dropOverlap('so we go', L.tokens('and then')), ['and', 'then']);
});

test('Roman Urdu is told apart from English', () => {
  assert.ok(L.looksRomanUrdu('Bhai, website ka design final kar de aur line ko proposal bhej de'));
  assert.ok(L.looksRomanUrdu('main kal aa raha hoon'));
  assert.ok(!L.looksRomanUrdu('Please send me the final invoice by Friday and copy Ali on the email.'));
  assert.ok(!L.looksRomanUrdu('Okay, can you move the meeting to 3.30 and tell the team?'));
});

test('a final that has almost nothing in common with the typed words does not erase them', () => {
  const r = L.resume(L.tokens('Okay, can you move the meeting to 3.30 and tell the'), L.tokens('Thik hai'));
  assert.strictEqual(r.distrust, true);
  assert.strictEqual(r.keep, 11);
});

test('Gemini is only trusted when it says about as much as Whisper heard', () => {
  assert.ok(!L.plausible('Thik hai', 'Okay, can you move the meeting to 3.30 and tell the team?'));
  assert.ok(L.plausible('Bhai website ka design final kar dein aur client ko proposal bhej dein.', 'भाई, वेबसाइट का डिजाइन फाइनल कर दे और क्लाइंट को प्रपोजल भेज दें।'));
  assert.ok(L.plausible('Yes.', 'How are you?'));
});
