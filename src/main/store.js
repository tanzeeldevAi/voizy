'use strict';
/**
 * Settings and statistics, two small JSON files in the app's own data folder.
 * Nothing here leaves the computer. The API keys are stored here too:
 *  - Windows: encrypted for the signed-in user (safeStorage, no prompts);
 *  - Mac: in a file only the user's account can read. The Keychain is not
 *    used there, because it asks for the password again after every update.
 *    Keys a Keychain-era version encrypted are read once and moved.
 */

const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  groqKey: '',                 // stored encrypted as groqKeyEnc when possible
  geminiKey: '',               // optional, for the most accurate Urdu; stored encrypted too
  shortcut: 'Control+Alt+Space',
  mode: 'auto',                // 'auto' = type what was spoken (Urdu as Roman Urdu); 'english' = translate to English
  polish: true,                // remove fillers, fix punctuation
  autoStop: true,              // stop listening by itself after a pause
  autoStopSeconds: 8,          // only a real end: thinking pauses of a few seconds keep it going
  sounds: true,
  showIsland: true,            // off: no island while dictating, only the start and stop sounds
  micDeviceId: '',
  vocabulary: [],              // names and jargon to spell right
  keepHistory: true,
  openAtLogin: false,
  askedPermissions: false,     // the system permission prompts are shown on the first run only
};

let dir = null;
let safe = null;               // Electron safeStorage, when running inside Electron
let encrypt = true;            // false: keys are written plain (in a user-only file)

function init(dataDir, safeStorage, opts = {}) {
  dir = dataDir;
  safe = safeStorage || null;
  encrypt = opts.encrypt !== false;
  fs.mkdirSync(dir, { recursive: true });
  try { fs.chmodSync(file('settings.json'), 0o600); } catch { /* not there yet */ }
}

function file(name) { return path.join(dir, name); }

function readJSON(name, fallback) {
  try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch { return fallback; }
}

function writeJSON(name, value) {
  const tmp = file(name + '.tmp');
  fs.writeFileSync(tmp, JSON.stringify(value, null, 1), { mode: 0o600 });   // readable by this user only
  fs.renameSync(tmp, file(name));      // never leave a half-written file behind
}

function canEncrypt() {
  try { return !!(safe && safe.isEncryptionAvailable()); } catch { return false; }
}

const SECRETS = ['groqKey', 'geminiKey'];

function getSettings() {
  const raw = readJSON('settings.json', {});
  const s = { ...DEFAULTS, ...raw };
  for (const k of SECRETS) {
    if (raw[k + 'Enc'] && canEncrypt()) {
      try { s[k] = safe.decryptString(Buffer.from(raw[k + 'Enc'], 'base64')); } catch { s[k] = ''; }
    }
    delete s[k + 'Enc'];
  }
  return s;
}

function saveSettings(patch) {
  const next = { ...getSettings(), ...(patch || {}) };
  const out = { ...next };
  for (const k of SECRETS) {
    if (out[k] && encrypt && canEncrypt()) {
      out[k + 'Enc'] = safe.encryptString(out[k]).toString('base64');
      delete out[k];
    }
  }
  writeJSON('settings.json', out);
  return next;
}

/** Keys still encrypted by an older version are rewritten the current way. */
function migrateSecrets() {
  const raw = readJSON('settings.json', {});
  if (encrypt || !SECRETS.some((k) => raw[k + 'Enc'])) return false;
  const s = getSettings();
  if (SECRETS.some((k) => raw[k + 'Enc'] && !s[k])) return false;     // could not read them: leave as they are
  saveSettings({});
  return true;
}

function getStats() { return readJSON('stats.json', { days: {}, history: [] }); }
function saveStats(stats) { writeJSON('stats.json', stats); }

module.exports = { migrateSecrets, init, getSettings, saveSettings, getStats, saveStats, DEFAULTS };
