import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, renameSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importSettings } from '../extension/state.js';

const [portArgument = '17382', seed, ...extra] = process.argv.slice(2);
const port = Number(portArgument);
if (extra.length || !/^\d+$/.test(portArgument) || port < 1024 || port > 65535) {
  throw new Error('Usage: node local-app/install.mjs [PORT [SETTINGS_JSON]]');
}
if (process.platform !== 'darwin') throw new Error('This installer requires macOS.');
const repo = fileURLToPath(new URL('../', import.meta.url));
const label = 'local.customstartpage.web';
const job = `gui/${process.getuid()}/${label}`;
const launchctl = '/bin/launchctl';
const support = join(homedir(), 'Library', 'Application Support', 'Custom Start Page');
const plist = join(homedir(), 'Library', 'LaunchAgents', `${label}.plist`);
const previous = existsSync(plist) ? readFileSync(plist) : null;
const active = spawnSync(launchctl, ['print', job], { encoding: 'utf8' }).status === 0;
const oldPort = previous && spawnSync('/usr/libexec/PlistBuddy',
  ['-c', 'Print :ProgramArguments:2', plist], { encoding: 'utf8' }).stdout.trim();

if (!active || String(port) !== oldPort) {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', error => reject(new Error(
      `Cannot reserve 127.0.0.1:${port}: ${error.code}. Choose another port.`)));
    probe.listen(port, '127.0.0.1', () => probe.close(resolve));
  });
}

process.umask(0o077);
mkdirSync(support, { recursive: true, mode: 0o700 });
mkdirSync(dirname(plist), { recursive: true, mode: 0o700 });
const data = join(support, 'data');
mkdirSync(data, { recursive: true, mode: 0o700 });
const settings = join(data, 'settings.json');
if (seed && !existsSync(settings)) {
  const source = resolve(seed);
  importSettings(readFileSync(source, 'utf8'));
  copyFileSync(source, settings, constants.COPYFILE_EXCL);
  console.log('Seeded the new installation from the supplied settings.');
} else if (seed) {
  console.log('Existing local settings retained.');
}

const release = mkdtempSync(join(support, 'app-'));
for (const directory of ['extension', 'local-app']) mkdirSync(join(release, directory));
for (const name of readdirSync(join(repo, 'extension'))) {
  if (/^[\w.-]+\.(?:html|css|js|png)$/.test(name)) {
    copyFileSync(join(repo, 'extension', name), join(release, 'extension', name));
  }
}
for (const name of ['server.mjs', 'store.js']) {
  copyFileSync(join(repo, 'local-app', name), join(release, 'local-app', name));
}
writeFileSync(join(release, 'package.json'), '{"type":"module"}\n');

const escape = value => String(value).replace(/[&<>]/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character]);
const program = [process.execPath, join(release, 'local-app', 'server.mjs'), port, data];
const contents = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array>
${program.map(argument => `    <string>${escape(argument)}</string>`).join('\n')}
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>LimitLoadToSessionType</key><string>Aqua</string>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>${escape(join(support, 'launch.log'))}</string>
  <key>StandardErrorPath</key><string>${escape(join(support, 'launch.log'))}</string>
</dict></plist>
`;
const stagedPlist = join(release, `${label}.plist`);
writeFileSync(stagedPlist, contents);
execFileSync('/usr/bin/plutil', ['-lint', stagedPlist]);
const domain = `gui/${process.getuid()}`;
const start = () => execFileSync(launchctl, ['bootstrap', domain, plist], { stdio: 'inherit' });
if (active) execFileSync(launchctl, ['bootout', job], { stdio: 'inherit' });
try {
  renameSync(stagedPlist, plist);
  execFileSync(launchctl, ['enable', job], { stdio: 'inherit' });
  start();
  const url = `http://127.0.0.1:${port}/`;
  let ready = false;
  for (let attempt = 0; attempt < 30 && !ready; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 200));
    try {
      const response = await fetch(url + 'api/settings', {
        headers: { 'X-Start-Page': '1' }, signal: AbortSignal.timeout(1000)
      });
      if (response.ok && response.headers.has('etag')) {
        importSettings(await response.text());
        ready = true;
      }
    } catch {
      // launchd may still be starting the process.
    }
  }
  if (!ready) throw new Error(`The service did not start. See ${join(support, 'launch.log')}`);
  console.log(`Custom Start Page is available at ${url}`);
} catch (error) {
  spawnSync(launchctl, ['bootout', job]);
  if (previous) {
    writeFileSync(plist, previous);
    if (active) start();
  } else {
    renameSync(plist, join(release, `${label}.failed.plist`));
  }
  throw error;
}
