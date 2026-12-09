'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const store = require('../src/main/store');

const fakeSafe = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from('enc:' + Buffer.from(s).toString('base64')),
  decryptString: (b) => Buffer.from(b.toString().slice(4), 'base64').toString(),
};

test('defaults, saving, and the key encrypted at rest', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voizy-test-'));
  store.init(dir, fakeSafe);
  assert.strictEqual(store.getSettings().mode, 'auto');
  assert.strictEqual(store.getSettings().shortcut, store.DEFAULTS.shortcut);
  store.saveSettings({ groqKey: 'gsk_secret_value', geminiKey: 'AIza_secret_value', mode: 'english' });
  const onDisk = fs.readFileSync(path.join(dir, 'settings.json'), 'utf8');
  assert.ok(!onDisk.includes('gsk_secret_value'), 'the key must not be stored in plain text');
  assert.ok(!onDisk.includes('AIza_secret_value'), 'the Gemini key neither');
  assert.ok(onDisk.includes('groqKeyEnc'));
  const s = store.getSettings();
  assert.strictEqual(s.groqKey, 'gsk_secret_value');
  assert.strictEqual(s.geminiKey, 'AIza_secret_value');
  assert.strictEqual(s.mode, 'english');
  assert.ok(!('groqKeyEnc' in s));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a broken settings file falls back to defaults; stats round-trip', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voizy-test-'));
  store.init(dir, null);
  fs.writeFileSync(path.join(dir, 'settings.json'), '{not json');
  assert.strictEqual(store.getSettings().polish, true);
  assert.deepStrictEqual(store.getStats(), { days: {}, history: [] });
  store.saveStats({ days: { '2026-11-13': { words: 3, seconds: 1, count: 1 } }, history: [] });
  assert.strictEqual(store.getStats().days['2026-11-13'].words, 3);
  assert.ok(!fs.existsSync(path.join(dir, 'stats.json.tmp')));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Mac mode: keys in a user-only file, Keychain-era keys moved once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voizy-test-'));
  store.init(dir, fakeSafe);                                  // an older version: encrypted
  store.saveSettings({ groqKey: 'gsk_old_value', mode: 'english' });
  assert.ok(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8').includes('groqKeyEnc'));
  store.init(dir, fakeSafe, { encrypt: false });              // this version on a Mac
  assert.strictEqual(store.migrateSecrets(), true);
  assert.strictEqual(store.migrateSecrets(), false, 'only once');
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
  assert.strictEqual(onDisk.groqKey, 'gsk_old_value');
  assert.ok(!('groqKeyEnc' in onDisk));
  assert.strictEqual(store.getSettings().mode, 'english');
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(path.join(dir, 'settings.json')).mode & 0o777, 0o600);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Mac mode: unreadable old keys are left alone, not wiped', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voizy-test-'));
  store.init(dir, fakeSafe);
  store.saveSettings({ groqKey: 'gsk_old_value' });
  const broken = { ...fakeSafe, decryptString: () => { throw new Error('denied'); } };
  store.init(dir, broken, { encrypt: false });
  assert.strictEqual(store.migrateSecrets(), false);
  assert.ok(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8').includes('groqKeyEnc'));
  fs.rmSync(dir, { recursive: true, force: true });
});
