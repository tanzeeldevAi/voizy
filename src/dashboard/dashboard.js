'use strict';
/* Dashboard: numbers, history and settings. Everything goes through window.voizy.call. */

const $ = (id) => document.getElementById(id);
const call = (ch, arg) => window.voizy.call(ch, arg);
const fmt = (n) => Number(n || 0).toLocaleString('en-US');

let settings = null;
let platform = 'darwin';
let permTimer = null;

// ------------------------------------------------------------------ pages

function show(page) {
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.page === page));
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('on', p.id === page));
  if (page === 'history') loadSummary();
  if (page === 'settings') { loadMics(); checkPermissions(); }
}
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.page)));

// ------------------------------------------------------------------ shortcut text

function prettyKey(accel) {
  const mac = platform === 'darwin';
  const names = mac
    ? { Control: '⌃', Alt: '⌥', Shift: '⇧', Command: '⌘', CommandOrControl: '⌘' }
    : { Control: 'Ctrl', Alt: 'Alt', Shift: 'Shift', CommandOrControl: 'Ctrl', Super: 'Win' };
  const parts = String(accel || '').split('+').map((k) => names[k] || k);
  return mac ? parts.join(' ') : parts.join(' + ');
}

// ------------------------------------------------------------------ home

async function loadSummary() {
  const s = await call('dash:summary');
  const now = new Date();
  $('greet').textContent = now.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' });
  $('sToday').textContent = fmt(s.today);
  $('sTodayCount').textContent = s.todayCount ? `${s.todayCount} ${s.todayCount === 1 ? 'dictation' : 'dictations'} today` : 'No dictations yet today';
  $('monthLabel').textContent = now.toLocaleDateString('en-US', { month: 'long' });
  $('sMonth').textContent = fmt(s.month);
  $('sAll').textContent = `${fmt(s.all)} words all time`;
  $('sSaved').textContent = s.savedMinutes >= 90 ? `${(s.savedMinutes / 60).toFixed(1)} hrs` : `${s.savedMinutes} min`;
  $('sWpm').textContent = s.wpm ? String(s.wpm) : '–';
  $('sStreak').textContent = `${s.streak} ${s.streak === 1 ? 'day' : 'days'}`;
  drawChart(s.last14);
  drawHistory(s.history || []);
}

function drawChart(days) {
  const chart = $('chart');
  const max = Math.max(1, ...days.map((d) => d.words));
  const total = days.reduce((a, d) => a + d.words, 0);
  $('chartTotal').textContent = `${fmt(total)} words`;
  chart.textContent = '';
  days.forEach((d, i) => {
    const date = new Date(d.day + 'T12:00:00');
    const el = document.createElement('div');
    el.className = 'bar' + (d.words ? '' : ' empty') + (i === days.length - 1 ? ' today' : '');
    const tip = document.createElement('span');
    tip.className = 'tip';
    tip.textContent = `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}: ${fmt(d.words)} words`;
    const track = document.createElement('div');
    track.className = 'track';
    const col = document.createElement('div');
    col.className = 'col';
    col.style.height = '0%';
    track.append(col);
    const lab = document.createElement('span');
    lab.className = 'd';
    lab.textContent = String(date.getDate());
    el.append(tip, track, lab);
    chart.append(el);
    requestAnimationFrame(() => { col.style.height = Math.round((d.words / max) * 100) + '%'; });
  });
}

function setModeUI(mode) {
  const en = mode === 'english';
  $('modeHome').checked = en;
  $('modeSet').checked = en;
  document.querySelector('.translate').classList.toggle('on', en);
  $('exOut').textContent = en ? 'Set the meeting for 10 tomorrow morning.' : 'Kal subah das baje meeting rakh lo.';
}

async function setMode(en) {
  setModeUI(en ? 'english' : 'auto');
  await save({ mode: en ? 'english' : 'auto' });
}
$('modeHome').addEventListener('change', (e) => setMode(e.target.checked));
$('modeSet').addEventListener('change', (e) => setMode(e.target.checked));

$('tryBtn').addEventListener('click', () => call('dash:try'));

// ------------------------------------------------------------------ setup checklist

async function updateSetup() {
  const p = await call('dash:permissions', false);
  const items = [];
  if (!settings.hasKey) items.push({ text: 'Add your free Groq key', btn: 'Add key', go: () => { show('settings'); $('key').focus(); } });
  if (!p.mic) items.push({ text: 'Allow the microphone', btn: 'Allow', go: async () => { await call('dash:permissions', true); call('dash:open-privacy', 'mic'); } });
  if (!p.accessibility) items.push({ text: 'Allow Accessibility so Voizy can type for you', btn: 'Open settings', go: async () => { await call('dash:permissions', true); call('dash:open-privacy', 'accessibility'); } });
  const box = $('setup');
  const list = $('setupList');
  list.textContent = '';
  for (const it of items) {
    const li = document.createElement('li');
    const left = document.createElement('span');
    const dot = document.createElement('i');
    dot.className = 'dot';
    left.append(dot, document.createTextNode(it.text));
    const b = document.createElement('button');
    b.className = 'btn sm';
    b.textContent = it.btn;
    b.addEventListener('click', it.go);
    li.append(left, b);
    list.append(li);
  }
  box.hidden = items.length === 0;
  return p;
}

// ------------------------------------------------------------------ history

function when(iso) {
  const d = new Date(iso);
  const today = new Date();
  const same = d.toDateString() === today.toDateString();
  const t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return same ? `Today ${t}` : `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${t}`;
}

function drawHistory(items) {
  const ul = $('histList');
  ul.textContent = '';
  $('clearHist').disabled = items.length === 0;
  if (!items.length) {
    const li = document.createElement('div');
    li.className = 'empty-state';
    li.textContent = 'Nothing yet. Press your shortcut anywhere and start talking.';
    ul.append(li);
    return;
  }
  for (const h of items) {
    const li = document.createElement('li');
    const meta = document.createElement('div');
    meta.className = 'meta';
    const a = document.createElement('span'); a.textContent = when(h.at);
    const b = document.createElement('span'); b.textContent = `${h.words} words`;
    const c = document.createElement('span'); c.textContent = h.mode === 'english' ? 'Translated' : '';
    const ok = document.createElement('span'); ok.className = 'copied';
    meta.append(a, b, c, ok);
    const txt = document.createElement('div');
    txt.className = 'txt';
    txt.textContent = h.text;
    li.append(meta, txt);
    li.addEventListener('click', async () => {
      await call('dash:copy', h.text);
      ok.textContent = 'Copied';
      setTimeout(() => { ok.textContent = ''; }, 1400);
    });
    ul.append(li);
  }
}

$('clearHist').addEventListener('click', async () => {
  if (!confirm('Clear all dictation history? Your word counts stay.')) return;
  await call('dash:history-clear');
  loadSummary();
});

// ------------------------------------------------------------------ settings

let savedTimer = null;
async function save(patch) {
  const r = await call('dash:save', patch);
  const el = $('saved');
  el.classList.add('show');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => el.classList.remove('show'), 1200);
  return r;
}

async function loadSettings() {
  settings = await call('dash:settings');
  platform = settings.platform;
  $('key').value = settings.groqKey || '';
  $('gkey').value = settings.geminiKey || '';
  $('shortcut').textContent = prettyKey(settings.shortcut);
  $('sideKey').textContent = prettyKey(settings.shortcut);
  for (const id of ['polish', 'autoStop', 'sounds', 'keepHistory', 'openAtLogin']) $(id).checked = !!settings[id];
  $('showIsland').checked = settings.showIsland !== false;
  $('sounds').disabled = settings.showIsland === false;          // without the island the sounds always play
  $('autoStopSeconds').value = String(settings.autoStopSeconds);
  $('vocab').value = (settings.vocabulary || []).join(', ');
  setModeUI(settings.mode);
  if (platform !== 'darwin') $('permCard').hidden = true;
}

for (const id of ['polish', 'autoStop', 'sounds', 'keepHistory', 'openAtLogin']) {
  $(id).addEventListener('change', (e) => save({ [id]: e.target.checked }));
}
$('showIsland').addEventListener('change', async (e) => {
  await save({ showIsland: e.target.checked });
  $('sounds').disabled = !e.target.checked;
});
$('autoStopSeconds').addEventListener('change', (e) => save({ autoStopSeconds: Number(e.target.value) }));
$('mic').addEventListener('change', (e) => save({ micDeviceId: e.target.value }));
$('vocab').addEventListener('change', (e) => {
  const words = e.target.value.split(/[,\n]/).map((w) => w.trim()).filter(Boolean).slice(0, 60);
  save({ vocabulary: words });
});

// Groq key
$('keyShow').addEventListener('click', () => {
  const k = $('key');
  const hide = k.type === 'text';
  k.type = hide ? 'password' : 'text';
  $('keyShow').textContent = hide ? 'Show' : 'Hide';
});
$('keySave').addEventListener('click', async () => {
  const key = $('key').value.trim();
  const msg = $('keyMsg');
  if (!key) { msg.className = 'msg err'; msg.textContent = 'Paste your key first.'; return; }
  $('keySave').disabled = true;
  msg.className = 'msg'; msg.textContent = 'Testing…';
  const r = await call('dash:check-key', key);
  $('keySave').disabled = false;
  if (!r.ok) { msg.className = 'msg err'; msg.textContent = r.message || 'That key did not work.'; return; }
  await save({ groqKey: key });
  await loadSettings();
  msg.className = 'msg ok';
  msg.textContent = 'Key works. You are ready to talk.';
  updateSetup();
});

// Gemini key (optional)
$('gkeyShow').addEventListener('click', () => {
  const k = $('gkey');
  const hide = k.type === 'text';
  k.type = hide ? 'password' : 'text';
  $('gkeyShow').textContent = hide ? 'Show' : 'Hide';
});
$('gkeySave').addEventListener('click', async () => {
  const key = $('gkey').value.trim();
  const msg = $('gkeyMsg');
  if (!key) { await save({ geminiKey: '' }); await loadSettings(); msg.className = 'msg'; msg.textContent = 'Removed. Voizy uses Groq only.'; return; }
  $('gkeySave').disabled = true;
  msg.className = 'msg'; msg.textContent = 'Testing…';
  const r = await call('dash:check-gemini', key);
  $('gkeySave').disabled = false;
  if (!r.ok) { msg.className = 'msg err'; msg.textContent = r.message || 'That key did not work.'; return; }
  await save({ geminiKey: key });
  await loadSettings();
  msg.className = 'msg ok';
  msg.textContent = 'Gemini key works. Urdu will be heard at its best.';
});

// Shortcut recorder: click, then press the new combination.
let recording = false;
$('shortcut').addEventListener('click', () => {
  recording = true;
  $('shortcut').classList.add('rec');
  $('shortcut').textContent = 'Press keys…';
  $('shortcutMsg').textContent = '';
});
$('shortcut').addEventListener('blur', () => { if (recording) { recording = false; $('shortcut').classList.remove('rec'); $('shortcut').textContent = prettyKey(settings.shortcut); } });

function toAccelerator(e) {
  const mods = [];
  if (e.ctrlKey) mods.push('Control');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push(platform === 'darwin' ? 'Command' : 'Super');
  let key = '';
  const c = e.code;
  if (/^Key[A-Z]$/.test(c)) key = c.slice(3);
  else if (/^Digit\d$/.test(c)) key = c.slice(5);
  else if (/^F\d{1,2}$/.test(c)) key = c;
  else if (c === 'Space') key = 'Space';
  else if (c === 'Backquote') key = '`';
  else if (c === 'Semicolon') key = ';';
  else if (c === 'Period') key = '.';
  else if (c === 'Comma') key = ',';
  else if (c === 'Slash') key = '/';
  if (!key) return null;
  if (!mods.length && !/^F\d/.test(key)) return { error: 'Use at least one of Ctrl, Alt, Shift or Cmd.' };
  return { accel: [...mods, key].join('+') };
}

document.addEventListener('keydown', async (e) => {
  if (!recording) return;
  e.preventDefault();
  if (e.key === 'Escape') { $('shortcut').blur(); return; }
  const r = toAccelerator(e);
  if (!r) return;                       // only a modifier so far
  const msg = $('shortcutMsg');
  if (r.error) { msg.className = 'msg err'; msg.textContent = r.error; return; }
  recording = false;
  $('shortcut').classList.remove('rec');
  const res = await save({ shortcut: r.accel });
  await loadSettings();
  if (res.shortcut && !res.shortcut.ok) { msg.className = 'msg err'; msg.textContent = res.shortcut.message; }
  else { msg.className = 'msg ok'; msg.textContent = `Saved. Press ${prettyKey(r.accel)} anywhere.`; }
  $('shortcut').blur();
});

// Microphones: the names only show once the mic has been allowed.
async function loadMics() {
  const sel = $('mic');
  try {
    let devices = await navigator.mediaDevices.enumerateDevices();
    if (devices.some((d) => d.kind === 'audioinput' && !d.label)) {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        s.getTracks().forEach((t) => t.stop());
        devices = await navigator.mediaDevices.enumerateDevices();
      } catch { /* not allowed yet */ }
    }
    const mics = devices.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
    sel.textContent = '';
    const def = document.createElement('option');
    def.value = ''; def.textContent = 'System default';
    sel.append(def);
    mics.forEach((m, i) => {
      const o = document.createElement('option');
      o.value = m.deviceId; o.textContent = m.label || `Microphone ${i + 1}`;
      sel.append(o);
    });
    sel.value = mics.some((m) => m.deviceId === settings.micDeviceId) ? settings.micDeviceId : '';
  } catch { /* leave the default */ }
}

// Permissions (macOS)
function permBadge(el, ok, which) {
  el.textContent = '';
  el.className = 'perm' + (ok ? ' ok' : '');
  if (ok) { el.textContent = '✓ Allowed'; return; }
  const b = document.createElement('button');
  b.className = 'btn sm';
  b.textContent = 'Allow';
  b.addEventListener('click', async () => { await call('dash:permissions', true); call('dash:open-privacy', which); });
  el.append(b);
}

async function checkPermissions() {
  if (platform !== 'darwin') return;
  const p = await updateSetup();
  permBadge($('permMic'), p.mic, 'mic');
  permBadge($('permAx'), p.accessibility, 'accessibility');
}

// ------------------------------------------------------------------ boot

window.voizy.on('stats:changed', loadSummary);
window.voizy.on('settings:changed', async () => { await loadSettings(); });

(async () => {
  await loadSettings();
  await loadSummary();
  await updateSetup();
  if (!settings.hasKey) show('settings');
  // Permissions change in System Settings, outside the app: look again now and then.
  clearInterval(permTimer);
  permTimer = setInterval(() => { if (!document.hidden) checkPermissions().catch(() => {}); else updateSetup().catch(() => {}); }, 3000);
})();
