import Ionicons from '@expo/vector-icons/Ionicons';
import { formatTime, localDateOf, monthDay } from '@reminder/shared';
import Constants from 'expo-constants';
import { ActivityAction, startActivityAsync } from 'expo-intent-launcher';
import { useFocusEffect } from 'expo-router';
import * as Updates from 'expo-updates';
import { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { LockscreenWallpaper } from '../../modules/lockscreen-wallpaper';
import { TaskAlarms, type AlarmStatus } from '../../modules/task-alarms';
import { ALARM_BEFORE_MIN, askForNotifications, NOTIFY_BEFORE_MIN, syncAlarms } from '../../src/alarms';
import { getFocus } from '../../src/api';
import { Button, Fold, Screen, Toggle } from '../../src/components/ui';
import { isConfigured, normalizeUrl, useConfig } from '../../src/config';
import { forgetEtag } from '../../src/storage';
import { card, colors, input, inputColors, type } from '../../src/theme';
import { checkForAppUpdate, restartIntoUpdate } from '../../src/updates';
import { refreshWallpaper, setTestWallpaper } from '../../src/wallpaper';
import { scheduleRefresh } from '../../src/wallpaperTask';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const PACKAGE = Constants.expoConfig?.android?.package ?? 'com.reminderonphone.app';
const constants = Platform.constants as { Brand?: string; Manufacturer?: string; Model?: string; Release?: string };
const isXiaomi = /xiaomi|redmi|poco/i.test(`${constants.Brand ?? ''} ${constants.Manufacturer ?? ''}`);
const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const openAppInfo = () => startActivityAsync(ActivityAction.APPLICATION_DETAILS_SETTINGS, { data: `package:${PACKAGE}` });

async function openAutostart() {
  try {
    await startActivityAsync('android.intent.action.MAIN', {
      packageName: 'com.miui.securitycenter',
      className: 'com.miui.permcenter.autostart.AutoStartManagementActivity',
    });
  } catch {
    await openAppInfo();
  }
}

async function allowBackground() {
  try {
    await startActivityAsync(ActivityAction.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, { data: `package:${PACKAGE}` });
  } catch {
    await openAppInfo();
  }
}

export default function SetupScreen() {
  const { config, update } = useConfig();
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);

  // Not on every change of the config: switching the alarms would undo what's being typed.
  useEffect(() => {
    setUrl(config?.serverUrl ?? '');
    setToken(config?.token ?? '');
  }, [config?.serverUrl, config?.token]);

  async function connect() {
    if (!config) return;
    const candidate = { ...config, serverUrl: normalizeUrl(url), token: token.trim() };
    if (!/^https?:\/\//.test(candidate.serverUrl)) {
      Alert.alert('Check the address', 'It should start with https://');
      return;
    }
    setBusy(true);
    try {
      await getFocus(candidate);
      const saved = await update({ serverUrl: candidate.serverUrl, token: candidate.token });
      await scheduleRefresh(saved.autoUpdate, saved.intervalMin);
      await forgetEtag();
      if (saved.alarms) await askForNotifications();
      syncAlarms().catch(() => {}); // tried again in the background
      Alert.alert('Connected', 'Your lock screen updates now, then on its own while the phone is in use.');
      refreshWallpaper('manual', true).catch((e) => Alert.alert('Connected, but the lock screen could not be set', message(e)));
    } catch (e) {
      Alert.alert("Couldn't connect", message(e));
    } finally {
      setBusy(false);
    }
  }

  async function test(target: 'lock' | 'both') {
    try {
      await setTestWallpaper(target);
      Alert.alert('Test image set', 'Lock your phone and check the lock screen against the list in Setup.');
    } catch (e) {
      Alert.alert('Could not set the test image', message(e));
    }
  }

  if (!config) return <Screen title="Setup">{null}</Screen>;
  const connected = isConfigured(config);

  return (
    <Screen title="Setup">
      {/* Opens by itself until there's a server. */}
      <Fold key={String(connected)} title="Server" note={connected ? config.serverUrl.replace(/^https?:\/\//, '') : undefined} startOpen={!connected}>
        <Text style={type.note}>Both are on the web app&apos;s Settings page.</Text>
        <View>
          <Text style={type.note}>Server address</Text>
          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder="https://your-app.vercel.app"
            {...inputColors}
            accessibilityLabel="Server address"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={styles.input}
          />
        </View>
        <View>
          <Text style={type.note}>Device token</Text>
          <TextInput
            value={token}
            onChangeText={setToken}
            placeholder="DEVICE_TOKEN"
            {...inputColors}
            accessibilityLabel="Device token"
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            style={styles.input}
          />
        </View>
        <Button label="Save and connect" onPress={connect} busy={busy} />
      </Fold>

      <Alarms />

      <Fold title={isXiaomi ? 'Keep it running on Xiaomi' : 'Keep it running'} note="5 steps">
        <Text style={type.note}>
          {isXiaomi
            ? 'HyperOS stops background apps aggressively. Without these, the lock screen stops updating and new tasks get no alarm.'
            : 'Some phones stop background apps. These keep the lock screen and the alarms up to date.'}
        </Text>
        <View>
          <Step n={1} title="Turn on Autostart" detail="Lets Android start the app to refresh the lock screen." action="Open" onPress={openAutostart} />
          <Step n={2} title="Allow background activity" detail='Then in App info → Battery saver, choose "No restrictions".' action="Open" onPress={allowBackground} />
          <Step n={3} title="Lock the app in Recents" detail="Open Recents, press and hold this app's card (or pull it down) and tap the lock. Swiping the app away stops refreshes." />
          <Step n={4} title="Turn off Wallpaper carousel" detail="Settings → Lock screen → Wallpaper carousel (or Glance) → off. It replaces the lock-screen image." action="Settings" onPress={() => startActivityAsync('android.settings.SETTINGS')} />
          <Step n={5} title="Check dark mode dimming" detail="Settings → Display → Dark mode → turn off wallpaper dimming, so the picture keeps its brightness." />
        </View>
        <Button small kind="quiet" label="Open App info" onPress={openAppInfo} />
      </Fold>

      <Fold title="Test the lock screen">
        <Text style={type.note}>Sets a sample list as the wallpaper, to check this phone lets apps change the lock screen. Then lock the phone and check:</Text>
        <Text style={type.body}>• the sample list shows on the lock screen{'\n'}• your home screen didn&apos;t change{'\n'}• the image isn&apos;t dimmed or darkened</Text>
        <Text style={type.note}>
          If &quot;Lock screen only&quot; doesn&apos;t show up, try &quot;Lock + home&quot;. Choose which one to keep on the Lock screen tab.
        </Text>
        <View style={styles.buttonRow}>
          <Button kind="quiet" label="Lock screen only" onPress={() => test('lock')} disabled={!LockscreenWallpaper.available} style={styles.grow} />
          <Button kind="quiet" label="Lock + home" onPress={() => test('both')} disabled={!LockscreenWallpaper.available} style={styles.grow} />
        </View>
        {!LockscreenWallpaper.available ? <Text style={styles.warn}>Needs the development or preview build (not Expo Go).</Text> : null}
      </Fold>

      <AppUpdates />

      <Text style={styles.footer}>
        {constants.Brand ?? ''} {constants.Model ?? ''} · Android {constants.Release ?? ''}
        {'\n'}Time zone {deviceTimeZone} · now {formatTime(new Date(), deviceTimeZone)}
      </Text>
    </Screen>
  );
}

const dateTime = (d: Date) => `${monthDay(localDateOf(d, deviceTimeZone))}, ${formatTime(d, deviceTimeZone)}`;

function updateStatus(u: Updates.UseUpdatesReturnType): { text: string; error?: true } | null {
  if (u.isUpdatePending) return { text: 'A new version has downloaded. Restart to use it.' };
  if (u.isDownloading) return { text: `Downloading a new version… ${Math.round((u.downloadProgress ?? 0) * 100)}%` };
  if (u.isChecking) return { text: 'Checking…' };
  if (u.checkError) return { text: `Couldn't check: ${u.checkError.message}`, error: true };
  if (u.isUpdateAvailable) {
    return u.downloadError ? { text: `Couldn't download it: ${u.downloadError.message}`, error: true } : { text: 'A new version is available.' };
  }
  const checked = u.lastCheckForUpdateTimeSinceRestart;
  return checked ? { text: `Up to date. Checked at ${formatTime(checked, deviceTimeZone)}.` } : null;
}

function AppUpdates() {
  const updates = Updates.useUpdates();
  if (!Updates.isEnabled) {
    return (
      <View style={card}>
        <Text style={type.heading}>App updates</Text>
        <Text style={type.note}>Off in development builds, which load the app from your computer instead.</Text>
      </View>
    );
  }

  const { isEmbeddedLaunch, createdAt, channel, runtimeVersion } = updates.currentlyRunning;
  const busy = updates.isChecking || updates.isDownloading || updates.isRestarting;
  const status = updateStatus(updates);

  return (
    <View style={[card, styles.stack]}>
      <Text style={type.heading}>App updates</Text>
      <Text style={type.note}>New versions you publish download on their own, also while the app is closed, and take over the next time you open it. Changes to native code still need a new APK.</Text>
      <Text style={type.body}>
        {isEmbeddedLaunch || !createdAt ? 'Running the version this APK was built with.' : `Running the update from ${dateTime(createdAt)}.`}
      </Text>
      {status ? <Text style={status.error ? styles.warn : type.note}>{status.text}</Text> : null}
      <Button
        kind={updates.isUpdatePending ? 'main' : 'quiet'}
        label={updates.isUpdatePending ? 'Restart to update' : 'Check for updates'}
        busy={busy}
        onPress={() =>
          updates.isUpdatePending
            ? restartIntoUpdate().catch((e) => Alert.alert('Could not restart', message(e)))
            : checkForAppUpdate().catch(() => {}) // useUpdates() reports the error
        }
      />
      <Text style={styles.build}>
        {channel ?? 'no channel'} · runtime {runtimeVersion?.slice(0, 7) ?? 'unknown'}
      </Text>
    </View>
  );
}

/** Before each task with a time: what happens, and what Android has to allow for it. */
function Alarms() {
  const { config, update } = useConfig();
  const [status, setStatus] = useState<AlarmStatus | null>(null);

  // Permissions change in Android's settings, so look again on the way back.
  const check = useCallback(() => {
    if (TaskAlarms.available) setStatus(TaskAlarms.status());
  }, []);
  useFocusEffect(check);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, [check]);

  async function toggle(alarms: boolean) {
    const saved = await update({ alarms });
    if (alarms) {
      await askForNotifications();
      check();
    }
    try {
      // The background task keeps the alarms up to date.
      await Promise.all([syncAlarms(), scheduleRefresh(saved.autoUpdate, saved.intervalMin)]);
    } catch (e) {
      Alert.alert(alarms ? 'Alarms are on, but could not be set yet' : 'Could not switch the alarms off', message(e));
    }
  }

  async function test() {
    try {
      await TaskAlarms.test();
    } catch (e) {
      Alert.alert('Could not set a test alarm', message(e));
    }
  }

  return (
    <View style={[card, styles.stack]}>
      <View style={styles.headingRow}>
        <Text style={[type.heading, styles.grow]}>Alarms and reminders</Text>
        {TaskAlarms.available ? <Toggle value={config?.alarms ?? false} onValueChange={toggle} accessibilityLabel="Alarms and reminders" /> : null}
      </View>
      <Text style={type.note}>
        For each task with a time: a notification {NOTIFY_BEFORE_MIN} minutes before, with a Check off button, and an alarm that rings{' '}
        {ALARM_BEFORE_MIN} minutes before.
      </Text>
      {!TaskAlarms.available ? <Text style={styles.warn}>Needs the new APK. The version on this phone was built before there were alarms.</Text> : null}

      {config?.alarms && status ? (
        <View>
          <Permission
            ok={status.notifications}
            title="Notifications"
            detail="Without them there's no reminder, and the alarm can't show."
            onOpen={() => TaskAlarms.openSettings('notifications')}
          />
          <Permission
            ok={status.exactAlarms}
            title="Exact alarms"
            detail="Allow alarms and reminders, or they come late."
            onOpen={() => TaskAlarms.openSettings('exactAlarms')}
          />
          <Permission
            ok={status.fullScreen}
            title="Full-screen alarm"
            detail="Shows the alarm over the lock screen."
            onOpen={() => TaskAlarms.openSettings('fullScreen')}
          />
          {isXiaomi ? (
            <Permission
              title="Xiaomi's own permissions"
              detail='Under Other permissions, allow "Show on Lock screen" and "Open new windows while running in the background". The app can&apos;t see whether they&apos;re on.'
              onOpen={() => TaskAlarms.openSettings('xiaomi')}
            />
          ) : null}
        </View>
      ) : null}

      {TaskAlarms.available ? (
        <>
          <Button kind="quiet" label="Test the alarm" onPress={test} />
          <Text style={type.note}>A notification comes after 5 seconds and the alarm after 15. Lock the phone to see it over the lock screen.</Text>
        </>
      ) : null}
    </View>
  );
}

/** Something Android has to allow. `ok` is left out when an app can't find out. */
function Permission({ ok, title, detail, onOpen }: { ok?: boolean; title: string; detail: string; onOpen: () => void }) {
  return (
    <View style={styles.step}>
      <Ionicons
        name={ok ? 'checkmark-circle' : ok === false ? 'alert-circle' : 'help-circle-outline'}
        size={20}
        color={ok ? colors.done : ok === false ? colors.overdue : colors.inkSoft}
      />
      <Text style={[type.body, styles.grow]}>
        {title}
        <Text style={type.note}>{ok ? '   Allowed' : `\n${detail}`}</Text>
      </Text>
      {ok ? null : <Button small kind="quiet" label="Open" onPress={onOpen} accessibilityLabel={`Open settings for ${title}`} />}
    </View>
  );
}

function Step({ n, title, detail, action, onPress }: { n: number; title: string; detail: string; action?: string; onPress?: () => void }) {
  return (
    <View style={styles.step}>
      <Text style={styles.stepNumber}>{n}</Text>
      <Text style={[type.body, styles.grow]}>
        {title}
        <Text style={type.note}>{`\n${detail}`}</Text>
      </Text>
      {action && onPress ? <Button small kind="quiet" label={action} accessibilityLabel={`${action}: ${title}`} onPress={onPress} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  stack: { gap: 10 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  buttonRow: { flexDirection: 'row', gap: 8 },
  input: { ...input, marginTop: 5 },
  warn: { ...type.note, color: colors.overdue },
  step: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  stepNumber: { ...type.body, fontWeight: '600', color: colors.inkSoft, width: 16 },
  build: { fontSize: 12, lineHeight: 16, color: colors.inkFaded },
  footer: { fontSize: 12, lineHeight: 17, color: colors.inkFaded, textAlign: 'center' },
});
