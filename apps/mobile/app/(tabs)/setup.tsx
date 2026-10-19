import { formatTime, localDateOf, monthDay } from '@reminder/shared';
import Constants from 'expo-constants';
import { ActivityAction, startActivityAsync } from 'expo-intent-launcher';
import * as Updates from 'expo-updates';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LockscreenWallpaper } from '../../modules/lockscreen-wallpaper';
import { getFocus } from '../../src/api';
import { normalizeUrl, useConfig } from '../../src/config';
import { forgetEtag } from '../../src/storage';
import { card, colors, fonts } from '../../src/theme';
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

  useEffect(() => {
    if (config) {
      setUrl(config.serverUrl);
      setToken(config.token);
    }
  }, [config]);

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
      Alert.alert('Test image set', 'Lock your phone and check the lock screen. See the checklist below for what to look for.');
    } catch (e) {
      Alert.alert('Could not set the test image', message(e));
    }
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Setup</Text>

        <View style={card}>
          <Text style={styles.heading}>Server</Text>
          <Text style={styles.muted}>Both are on the web app&apos;s Settings page.</Text>
          <Text style={styles.label}>Server address</Text>
          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder="https://your-app.vercel.app"
            placeholderTextColor={colors.inkFaded}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={styles.input}
          />
          <Text style={styles.label}>Device token</Text>
          <TextInput
            value={token}
            onChangeText={setToken}
            placeholder="DEVICE_TOKEN"
            placeholderTextColor={colors.inkFaded}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            style={styles.input}
          />
          <Pressable style={[styles.button, busy && { opacity: 0.5 }]} onPress={connect} disabled={busy}>
            {busy ? <ActivityIndicator color={colors.paper} /> : <Text style={styles.buttonText}>Save and connect</Text>}
          </Pressable>
        </View>

        <View style={card}>
          <Text style={styles.heading}>Test the lock screen</Text>
          <Text style={styles.body}>
            Sets a sample list as the wallpaper, to check this phone lets apps change the lock screen. Then lock the phone and check:
          </Text>
          <Text style={styles.body}>• the sample list shows on the lock screen{'\n'}• your home screen didn&apos;t change{'\n'}• the image isn&apos;t dimmed or darkened</Text>
          <Text style={styles.muted}>
            If &quot;Lock screen only&quot; doesn&apos;t show up, try &quot;Lock + home&quot;. Choose which one to keep on the Lock screen tab.
          </Text>
          <View style={styles.buttonRow}>
            <Pressable style={[styles.outline, !LockscreenWallpaper.available && { opacity: 0.4 }]} onPress={() => test('lock')} disabled={!LockscreenWallpaper.available}>
              <Text style={styles.outlineText}>Lock screen only</Text>
            </Pressable>
            <Pressable style={[styles.outline, !LockscreenWallpaper.available && { opacity: 0.4 }]} onPress={() => test('both')} disabled={!LockscreenWallpaper.available}>
              <Text style={styles.outlineText}>Lock + home</Text>
            </Pressable>
          </View>
          {!LockscreenWallpaper.available ? <Text style={styles.warn}>Needs the development or preview build (not Expo Go).</Text> : null}
        </View>

        <View style={card}>
          <Text style={styles.heading}>{isXiaomi ? 'Keep it running on Xiaomi' : 'Keep it running'}</Text>
          <Text style={styles.muted}>
            {isXiaomi
              ? 'HyperOS stops background apps aggressively. Without these, the lock screen stops updating.'
              : 'Some phones stop background apps. These keep the lock screen updating.'}
          </Text>
          <Step n={1} title="Turn on Autostart" detail="Lets Android start the app to refresh the lock screen." action="Open" onPress={openAutostart} />
          <Step n={2} title="Allow background activity" detail='Then in App info → Battery saver, choose "No restrictions".' action="Open" onPress={allowBackground} />
          <Step n={3} title="Lock the app in Recents" detail="Open Recents, press and hold this app's card (or pull it down) and tap the lock. Swiping the app away stops refreshes." />
          <Step n={4} title="Turn off Wallpaper carousel" detail="Settings → Lock screen → Wallpaper carousel (or Glance) → off. It replaces the lock-screen image." action="Settings" onPress={() => startActivityAsync('android.settings.SETTINGS')} />
          <Step n={5} title="Check dark mode dimming" detail="Settings → Display → Dark mode → turn off wallpaper dimming, so the paper stays white." />
          <Pressable onPress={openAppInfo} style={{ marginTop: 6 }}>
            <Text style={styles.link}>Open App info</Text>
          </Pressable>
        </View>

        <AppUpdates />

        <Text style={styles.footer}>
          {constants.Brand ?? ''} {constants.Model ?? ''} · Android {constants.Release ?? ''}
          {'\n'}Time zone {deviceTimeZone} · now {formatTime(new Date(), deviceTimeZone)}
        </Text>
      </ScrollView>
    </SafeAreaView>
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
        <Text style={styles.heading}>App updates</Text>
        <Text style={styles.muted}>Off in development builds, which load the app from your computer instead.</Text>
      </View>
    );
  }

  const { isEmbeddedLaunch, createdAt, channel, runtimeVersion } = updates.currentlyRunning;
  const busy = updates.isChecking || updates.isDownloading || updates.isRestarting;
  const status = updateStatus(updates);

  return (
    <View style={card}>
      <Text style={styles.heading}>App updates</Text>
      <Text style={styles.muted}>New versions you publish download on their own. Changes to native code still need a new APK.</Text>
      <Text style={styles.body}>
        {isEmbeddedLaunch || !createdAt ? 'Running the version this APK was built with.' : `Running the update from ${dateTime(createdAt)}.`}
      </Text>
      {status ? <Text style={status.error ? styles.warn : styles.muted}>{status.text}</Text> : null}
      <Pressable
        style={[styles.button, busy && { opacity: 0.5 }]}
        onPress={() =>
          updates.isUpdatePending
            ? restartIntoUpdate().catch((e) => Alert.alert('Could not restart', message(e)))
            : checkForAppUpdate().catch(() => {}) // useUpdates() reports the error
        }
        disabled={busy}
      >
        {busy ? (
          <ActivityIndicator color={colors.paper} />
        ) : (
          <Text style={styles.buttonText}>{updates.isUpdatePending ? 'Restart to update' : 'Check for updates'}</Text>
        )}
      </Pressable>
      <Text style={styles.label}>
        {channel ?? 'no channel'} · runtime {runtimeVersion?.slice(0, 7) ?? 'unknown'}
      </Text>
    </View>
  );
}

function Step({ n, title, detail, action, onPress }: { n: number; title: string; detail: string; action?: string; onPress?: () => void }) {
  return (
    <View style={styles.step}>
      <Text style={styles.stepNumber}>{n}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.value}>{title}</Text>
        <Text style={styles.muted}>{detail}</Text>
      </View>
      {action && onPress ? (
        <Pressable onPress={onPress} style={styles.smallButton}>
          <Text style={styles.smallButtonText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.desk },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  title: { fontFamily: fonts.handBold, fontSize: 40, lineHeight: 50, color: colors.ink },
  heading: { fontFamily: fonts.handBold, fontSize: 22, color: colors.ink, marginBottom: 2 },
  label: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft, marginTop: 12, marginBottom: 4 },
  body: { fontSize: 14, color: colors.ink, marginTop: 6, lineHeight: 20 },
  value: { fontSize: 15, color: colors.ink, fontWeight: '500' },
  muted: { fontSize: 13, color: colors.inkSoft, marginTop: 4, lineHeight: 18 },
  warn: { fontSize: 13, color: colors.overdue, marginTop: 8 },
  link: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft, textDecorationLine: 'underline' },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.ink,
  },
  button: { marginTop: 16, backgroundColor: colors.ink, borderRadius: 999, paddingVertical: 12, alignItems: 'center' },
  buttonText: { color: colors.paper, fontWeight: '600', fontSize: 15 },
  buttonRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  outline: { flex: 1, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 999, paddingVertical: 10, alignItems: 'center' },
  outlineText: { color: colors.ink, fontWeight: '600' },
  step: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  stepNumber: { fontFamily: fonts.typeBold, fontSize: 14, color: colors.inkSoft, width: 18 },
  smallButton: { backgroundColor: colors.desk, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  smallButtonText: { fontFamily: fonts.type, fontSize: 12, color: colors.ink },
  footer: { fontFamily: fonts.type, fontSize: 11, color: colors.inkFaded, textAlign: 'center' },
});
