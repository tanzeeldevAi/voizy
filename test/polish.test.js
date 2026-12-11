'use strict';
const test = require('node:test');
const assert = require('node:assert');
const p = require('../src/main/polish');

test('silence and stock Whisper phrases are treated as noise', () => {
  assert.ok(p.isNoise('', {}));
  assert.ok(p.isNoise('Thank you.', { seconds: 1.2, peak: 0.3 }));
  assert.ok(p.isNoise('Thanks for watching!', { seconds: 2, peak: 0.05 }));
  assert.ok(p.isNoise('Hello there', { seconds: 4, peak: 0.004 }));
  assert.ok(p.isNoise('so so so so so so', { seconds: 4, peak: 0.3 }));
  assert.ok(p.isNoise('Some words', { seconds: 3, peak: 0.3, segments: [{ no_speech_prob: 0.9, avg_logprob: -0.3 }] }));
});

test('real speech is kept, including a real "thank you"', () => {
  assert.ok(!p.isNoise('Send the invoice to Ali today.', { seconds: 3, peak: 0.4 }));
  assert.ok(!p.isNoise('Thank you.', { seconds: 4, peak: 0.3 }));
  assert.ok(!p.isNoise('Yes.', { seconds: 0.8, peak: 0.2, segments: [{ no_speech_prob: 0.2, avg_logprob: -0.7 }] }), 'a short real answer stays');
  assert.ok(!p.isNoise('soft words here', { seconds: 2, peak: 0.01 }), 'a soft voice is not silence');
  assert.ok(!p.isNoise('kal meeting hai', { seconds: 2, peak: 0.2, segments: [{ no_speech_prob: 0.1, avg_logprob: -0.4 }] }));
});

test('detects Urdu and Hindi script', () => {
  assert.ok(p.hasUrduOrHindiScript('کل میٹنگ ہے'));
  assert.ok(p.hasUrduOrHindiScript('कल मीटिंग है'));
  assert.ok(!p.hasUrduOrHindiScript('kal meeting hai'));
});

test('the prompt asks for Roman Urdu as spoken, or English when translating', () => {
  const auto = p.systemPrompt('auto', []);
  const en = p.systemPrompt('english', ['Voizy']);
  assert.match(auto, /Roman Urdu/i);
  assert.match(en, /English/);
  assert.match(en, /Voizy/);
  assert.notStrictEqual(auto, en);
  assert.match(p.userMessage('hello'), /<dictation>[\s\S]*hello[\s\S]*<\/dictation>/);
  assert.ok(!p.userMessage('hello').includes('<before>'));
  assert.match(p.userMessage('we should meet', 'I think'), /<before>\nI think\n<\/before>\n<dictation>/);
  assert.match(auto, /LIVE TYPING/);
});

test('choose keeps a good clean-up and strips wrappers', () => {
  const r = p.choose('um so I think we should uh meet tomorrow', '<dictation>"I think we should meet tomorrow."</dictation>', 'auto');
  assert.strictEqual(r.used, 'polished');
  assert.strictEqual(r.text, 'I think we should meet tomorrow.');
});

test('choose falls back to what was said when the model answers instead', () => {
  const r = p.choose('what is the capital of France', 'Sure! The capital of France is Paris.', 'auto');
  assert.strictEqual(r.used, 'raw');
  assert.strictEqual(r.text, 'what is the capital of France');
});

test('choose falls back when the clean-up adds a lot or drops a lot', () => {
  const said = 'please book the car for six in the morning';
  assert.strictEqual(p.choose(said, said + ' and also make sure the driver calls ahead of time and confirms the pickup address', 'auto').used, 'raw');
  assert.strictEqual(p.choose(said, 'Book.', 'auto').used, 'raw');
});

test('translation is allowed to change the length more', () => {
  const said = 'کل صبح دس بجے میٹنگ رکھ لو';
  const r = p.choose(said, 'Set the meeting for ten tomorrow morning.', 'english');
  assert.strictEqual(r.used, 'polished');
});

test('an empty clean-up is ignored', () => {
  assert.strictEqual(p.choose('hello there', '', 'auto').text, 'hello there');
});

test('oddLanguage: misheard languages are flagged, the user\'s are not', () => {
  const { oddLanguage } = require('../src/main/polish');
  for (const l of ['Bengali', 'Turkish', 'portuguese', 'Norwegian Nynorsk']) assert.equal(oddLanguage(l), true, l);
  for (const l of ['English', 'urdu', 'Hindi', 'en', '', undefined]) assert.equal(oddLanguage(l), false, String(l));
});

test('choose: Urdu speech the clean-up translated to English is caught; Roman Urdu passes', () => {
  const raw = 'Google Ads का कैम्पेइन आज लोंच करो और बज़त 500 दौल रखो.';
  assert.strictEqual(p.choose(raw, 'Google Ads campaign launch today and set budget 500 dollars.', 'auto').reason, 'translated to English');
  assert.strictEqual(p.choose(raw, 'Google Ads ka campaign aaj launch karo aur budget 500 dollar rakho.', 'auto').reason, '');
  assert.strictEqual(p.choose('یہ ویب سائٹ کی سپیڈ ہے اور یہ سلو ہے', 'This is the website speed and it is slow.', 'auto').reason, 'translated to English');
  // English mode is meant to translate.
  assert.strictEqual(p.choose(raw, 'Launch the Google Ads campaign today with a 500 dollar budget.', 'english').reason, '');
});
