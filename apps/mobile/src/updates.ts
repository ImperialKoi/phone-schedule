import * as Updates from 'expo-updates';
import { colors } from './theme';

let running: Promise<void> | null = null;

/**
 * Downloads a newer version of the app's JavaScript if one was published with
 * `npm run update-app`. It takes over when the app next starts, or is opened
 * again after a while (see app/(tabs)/_layout.tsx); until then useUpdates()
 * reports it as pending. Concurrent calls share one run.
 */
export function checkForAppUpdate(): Promise<void> {
  // Off in development builds, which load the JavaScript from Metro instead.
  if (!Updates.isEnabled) return Promise.resolve();
  running ??= (async () => {
    const check = await Updates.checkForUpdateAsync();
    if (check.isAvailable || check.isRollBackToEmbedded) await Updates.fetchUpdateAsync();
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Reloads the app on the downloaded version, behind the splash screen's colours. */
export const restartIntoUpdate = () =>
  Updates.reloadAsync({ reloadScreenOptions: { backgroundColor: colors.desk, spinner: { color: colors.ink } } });
