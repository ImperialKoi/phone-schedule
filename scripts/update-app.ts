/**
 * Publishes the phone app's JavaScript to EAS Update. The installed app
 * downloads it the next time it opens and offers to restart: no reinstall.
 *
 *   npm run update-app                        # asks for a message
 *   npm run update-app -- -m "Bigger font"    # other `eas update` flags pass through too
 *
 * It typechecks the app first, then makes sure a preview build can run the
 * update. A build only runs updates made from the same native code (app.json,
 * native packages, modules/lockscreen-wallpaper, the app's package.json
 * scripts). When those changed, this says to build a new APK instead of
 * publishing an update no phone would download.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CHANNEL = 'preview';
const app = fileURLToPath(new URL('../apps/mobile/', import.meta.url));

function run(command: string, args: string[]): void {
  const { status } = spawnSync(command, args, { cwd: app, stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
}

/** Runs a command that prints JSON, letting its messages through to the terminal. */
function runForJson<T>(command: string, args: string[]): T {
  const { status, stdout } = spawnSync(command, args, { cwd: app, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  if (status !== 0) process.exit(status ?? 1);
  return JSON.parse(stdout) as T;
}

run('npm', ['run', 'typecheck']);

const { runtimeVersion } = runForJson<{ runtimeVersion: string }>('npx', ['expo-updates', 'runtimeversion:resolve', '--platform', 'android']);
const builds = runForJson<unknown[]>('eas', [
  'build:list',
  '--platform', 'android',
  '--channel', CHANNEL,
  '--runtime-version', runtimeVersion,
  '--status', 'finished',
  '--limit', '1',
  '--json',
  '--non-interactive',
]);
if (builds.length === 0) {
  console.error(`
No finished ${CHANNEL} build has runtime ${runtimeVersion.slice(0, 7)}, so no phone could run this update.
Something native changed since the last build. Build a new APK and install it:

  cd apps/mobile && eas build --platform android --profile ${CHANNEL}
`);
  process.exit(1);
}

run('eas', ['update', '--channel', CHANNEL, '--environment', CHANNEL, '--platform', 'android', ...process.argv.slice(2)]);
console.log('\nPublished. Open the app on the phone: it downloads the update and offers to restart.');
