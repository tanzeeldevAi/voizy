'use strict';
/**
 * Screenshots of the island in each state and of the dashboard, from demo
 * data in a throwaway folder. Used for the README and to check the design.
 *   npx electron tools/shots.js <outDir>
 */
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const out = path.resolve(process.argv[process.argv.length - 1]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'voizy-shots-'));
app.setPath('userData', tmp);
process.env.VOIZY_SHOTS = '1';

// Demo data: two weeks of dictation.
const dir = path.join(tmp, 'data');
fs.mkdirSync(dir, { recursive: true });
const days = {};
const now = new Date();
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const pattern = [420, 0, 880, 1210, 640, 0, 300, 1530, 960, 1100, 0, 720, 1340, 1186];
pattern.forEach((w, i) => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (13 - i));
  if (w) days[key(d)] = { words: w, seconds: Math.round(w / 2.4), count: Math.round(w / 45) };
});
const history = [
  ['Kal subah meeting rakh lo, das baje. Agenda main SEO report aur new client onboarding.', 'auto'],
  ['Please send me the final invoice by Friday, and copy Ali on the email.', 'english'],
  ['Write a function that removes duplicate rows from the sheet and keeps the newest one.', 'auto'],
  ['Bhai, website ka hero section thora clean kar do, aur booking button upar le aao.', 'auto'],
].map(([text, mode], i) => ({ at: new Date(now - (i * 47 + 5) * 60000).toISOString(), text, words: text.split(/\s+/).length, seconds: 6 + i, mode }));
fs.writeFileSync(path.join(dir, 'stats.json'), JSON.stringify({ days, history }));
fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ groqKey: 'gsk_demo_not_a_real_key_0000' }));

const main = require('../src/main/main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function snap(win, file) {
  win.webContents.invalidate();
  await sleep(250);
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(out, file), img.toPNG());
}

app.whenReady().then(async () => {
  fs.mkdirSync(out, { recursive: true });
  await sleep(1500);
  const { island } = main.windows();
  island.showInactive();
  await sleep(800);
  const js = (code) => island.webContents.executeJavaScript(code);
  const states = [
    ['island-listening.png', `setMode('auto'); view('listening','Listening','0:07'); bars.forEach((b,i)=>b.style.height=[6,11,17,22,15,9,5][i]+'px')`],
    ['island-english.png', `setMode('english'); view('listening','Listening','0:12'); bars.forEach((b,i)=>b.style.height=[5,9,14,19,20,12,6][i]+'px')`],
    ['island-writing.png', `view('writing','Writing','')`],
    ['island-done.png', `view('done','24 words','Cleaned up and typed')`],
    ['island-error.png', `view('error','Add your free Groq key in the dashboard',''); pill.classList.add('wide')`],
  ];
  for (const [file, code] of states) {
    await js(code);
    await sleep(700);
    await snap(island, file);
  }
  main.createDashboard();
  await sleep(1800);
  const { dashboard } = main.windows();
  await snap(dashboard, 'dashboard-home.png');
  await dashboard.webContents.executeJavaScript(`show('history')`);
  await sleep(500);
  await snap(dashboard, 'dashboard-history.png');
  await dashboard.webContents.executeJavaScript(`show('settings')`);
  await sleep(700);
  await snap(dashboard, 'dashboard-settings.png');
  await dashboard.webContents.executeJavaScript(`document.getElementById('showIsland').closest('.set').scrollIntoView({ block: 'center' })`);
  await sleep(400);
  await snap(dashboard, 'dashboard-settings-talking.png');
  fs.rmSync(tmp, { recursive: true, force: true });
  app.exit(0);
});
