'use strict';
/**
 * Builds the app people install: Voizy.app (Mac) or a Voizy folder with
 * Voizy.exe (Windows), zipped the way install.sh / install.ps1 expect.
 *   node tools/package.js darwin arm64|x64
 *   node tools/package.js win32 x64
 * Output in dist/: Voizy-mac-<arch>.zip or Voizy-windows-x64.zip.
 */
const { packager } = require('@electron/packager');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const [platform = process.platform, arch = process.arch] = process.argv.slice(2);
const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const pkg = require('../package.json');

(async () => {
  fs.rmSync(dist, { recursive: true, force: true });
  const mac = platform === 'darwin';
  const [out] = await packager({
    dir: root,
    out: dist,
    name: 'Voizy',
    executableName: 'Voizy',
    platform,
    arch,
    appVersion: pkg.version,
    overwrite: true,
    prune: true,
    asar: false,                                  // koffi's native file cannot load from inside an asar
    icon: path.join(root, 'assets', mac ? 'icon.icns' : 'icon.ico'),
    ignore: [/^\/(test|tools|docs|dist|\.github|\.git)(\/|$)/, /^\/(START\.command|START\.bat|install\.sh|install\.ps1|selftest-report\.json)$/],
    ...(mac ? {
      appBundleId: 'com.tanzeeldevai.voizy',
      appCategoryType: 'public.app-category.productivity',
      extendInfo: path.join(__dirname, 'mac-info.plist'),
    } : {
      win32metadata: { CompanyName: 'Voizy', FileDescription: 'Voizy', ProductName: 'Voizy', InternalName: 'Voizy', OriginalFilename: 'Voizy.exe' },
    }),
  });

  if (mac) {
    const app = path.join(out, 'Voizy.app');
    // Ad-hoc signature: required for Apple chips, and gives macOS one stable
    // identity to remember the microphone and Accessibility permissions by.
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
    execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
    const zip = path.join(dist, `Voizy-mac-${arch}.zip`);
    execFileSync('ditto', ['-c', '-k', '--keepParent', app, zip], { stdio: 'inherit' });
    console.log(zip);
  } else {
    const folder = path.join(dist, 'Voizy');
    fs.renameSync(out, folder);
    const zip = path.join(dist, `Voizy-windows-${arch}.zip`);
    execFileSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${folder}' -DestinationPath '${zip}' -Force`], { stdio: 'inherit' });
    console.log(zip);
  }
})().catch((e) => { console.error(e); process.exit(1); });
