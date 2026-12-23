import * as BackgroundTask from 'expo-background-task';
import { Image } from 'expo-image';
import { ActivityAction, startActivityAsync } from 'expo-intent-launcher';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LockscreenWallpaper, type LiveStatus, type WallpaperTarget } from '../../modules/lockscreen-wallpaper';
import { ScenePicker } from '../../src/components/ScenePicker';
import { Segmented } from '../../src/components/Segmented';
import { isConfigured, useConfig, type AppConfig } from '../../src/config';
import { sceneById } from '../../src/scenes';
import { THUMBNAILS } from '../../src/scenes/thumbnails';
import { forgetEtag, listFile, readState, wallpaperFile, type RefreshState } from '../../src/storage';
import { card, colors, fonts } from '../../src/theme';
import { refreshWallpaper, uncoverLockScreen } from '../../src/wallpaper';
import { refreshSchedule, scheduleRefresh } from '../../src/wallpaperTask';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function ago(iso?: string): string {
  if (!iso) return 'never';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

/** Android's own screen for turning on live wallpapers. Only that can: apps aren't allowed to. */
const PICKER = 'com.android.wallpaper.livepicker';
const notFound = (e: unknown) => message(e).includes('ActivityNotFoundException');

/** Opens the picker's page in Android's settings, where it can be enabled. */
const openPickerSettings = () =>
  startActivityAsync(ActivityAction.APPLICATION_DETAILS_SETTINGS, { data: `package:${PICKER}` }).catch((e) =>
    Alert.alert('Could not open its settings', message(e)),
  );

/** Positions the list over the preview, from its share of the screen. */
const place = ([left, top, right, bottom]: number[]) =>
  ({ left: `${left! * 100}%`, top: `${top! * 100}%`, width: `${(right! - left!) * 100}%`, height: `${(bottom! - top!) * 100}%` }) as const;

const RESULT_LABEL = { updated: 'Updated', unchanged: 'No change', skipped: 'Skipped', error: 'Failed' } as const;
const SOURCE_LABEL = { background: 'background', app: 'app opened', manual: 'refresh now', change: 'after a change', test: 'test image' } as const;

export default function WallpaperScreen() {
  const { config, update } = useConfig();
  const [state, setState] = useState<RefreshState | null>(null);
  const [schedule, setSchedule] = useState<{ available: boolean; registered: boolean } | null>(null);
  const [live, setLive] = useState<LiveStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    setLive(LockscreenWallpaper.getLiveStatus());
    setState(await readState());
    setSchedule(await refreshSchedule());
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
      // Coming back from Android's wallpaper preview: what's showing where may have changed.
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'active') {
          refreshWallpaper('app')
            .catch(() => {})
            .then(reload);
        }
      });
      return () => sub.remove();
    }, [reload]),
  );

  async function refreshNow() {
    setBusy(true);
    try {
      await refreshWallpaper('manual', true);
    } catch (e) {
      Alert.alert('Could not update the lock screen', message(e));
    } finally {
      setBusy(false);
      reload();
    }
  }

  async function changeSchedule(change: Partial<AppConfig>) {
    const next = await update(change);
    await scheduleRefresh(next.autoUpdate, next.intervalMin);
    reload();
  }

  async function changeTarget(target: WallpaperTarget) {
    await update({ target });
    await forgetEtag();
    refreshNow();
  }

  async function changeScene(scene: string | null) {
    await update({ scene });
    refreshNow();
  }

  async function changeLockScreen(show: 'animated' | 'still') {
    await update({ lockStill: show === 'still' });
    if (show === 'animated') uncoverLockScreen();
    refreshNow();
  }

  async function openPreview() {
    try {
      await LockscreenWallpaper.openLivePreview().catch((e) => {
        if (!notFound(e)) throw e;
        // Some Xiaomi phones have the picker but don't offer it to apps. Asked for by name, it lists every live wallpaper.
        return startActivityAsync('android.service.wallpaper.LIVE_WALLPAPER_CHOOSER', { packageName: PICKER, className: `${PICKER}.LiveWallpaperActivity` });
      });
    } catch (e) {
      if (message(e).includes('SecurityException')) {
        Alert.alert(
          "This phone doesn't let apps open its wallpaper screen",
          'Look for "Today: winter" among the live wallpapers in the phone\'s own wallpaper settings or Themes. If it isn\'t there, the lock screen keeps a still picture of the scene.',
        );
        return;
      }
      if (!notFound(e)) {
        Alert.alert("Could not open Android's wallpaper preview", message(e));
        return;
      }
      Alert.alert(
        'Live Wallpaper Picker is off',
        'Only that part of Android can turn on an animated wallpaper, and this phone has it disabled or removed. Open its settings: if there is an Enable button, tap it, then try again here. Until then, the lock screen has a still picture of the scene.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open its settings', onPress: openPickerSettings },
        ],
      );
    }
  }

  if (!config) return null;
  const file = wallpaperFile();
  const last = state?.log[0];
  const scene = config.scene ? sceneById(config.scene) : undefined;
  const ready = isConfigured(config) && !busy;
  // Turning it on before the phone has the list would leave the lock screen without one.
  const canTurnOn = ready && Boolean(state?.look?.startsWith('scene:'));
  const animatedLock = Boolean(live?.lock) && !config.lockStill;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Lock screen</Text>

        <View style={[card, styles.previewCard]}>
          <View style={styles.phone}>
            {scene ? (
              <>
                <Image source={THUMBNAILS[scene.id]} style={styles.image} contentFit="cover" />
                {state?.listRect && state.look?.startsWith('scene:') && listFile().exists ? (
                  <Image key={state.updatedAt} source={{ uri: listFile().uri }} style={[styles.list, place(state.listRect)]} contentFit="fill" cachePolicy="none" />
                ) : null}
              </>
            ) : file.exists ? (
              <Image key={state?.updatedAt ?? 'none'} source={{ uri: file.uri }} style={styles.image} contentFit="cover" cachePolicy="none" />
            ) : (
              <Text style={styles.muted}>No image yet</Text>
            )}
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.label}>Last changed</Text>
            <Text style={styles.value}>{ago(state?.updatedAt)}</Text>
            <Text style={[styles.label, { marginTop: 8 }]}>Last check</Text>
            <Text style={styles.value}>
              {last ? `${RESULT_LABEL[last.result]} · ${ago(last.at)}` : 'never'}
            </Text>
            {last?.result === 'error' && last.detail ? <Text style={styles.error}>{last.detail}</Text> : null}
            <Pressable style={[styles.button, (busy || !isConfigured(config)) && { opacity: 0.5 }]} onPress={refreshNow} disabled={busy || !isConfigured(config)}>
              {busy ? <ActivityIndicator color={colors.paper} /> : <Text style={styles.buttonText}>Refresh now</Text>}
            </Pressable>
          </View>
        </View>

        <View style={card}>
          <Text style={styles.value}>Wallpaper</Text>
          <Text style={styles.muted}>{scene ? `${scene.blurb}. It moves for about 20 seconds when the screen comes on, then rests.` : 'The paper, or the background you uploaded.'}</Text>
          <ScenePicker value={scene?.id ?? null} onChange={changeScene} disabled={!ready} />

          {scene && live && !live.home ? (
            <>
              <Pressable style={[styles.button, { marginTop: 14 }, !canTurnOn && { opacity: 0.5 }]} onPress={openPreview} disabled={!canTurnOn}>
                <Text style={styles.buttonText}>Turn on the animation</Text>
              </Pressable>
              <Text style={[styles.muted, { marginTop: 8 }]}>
                Android shows a preview first. Choose the home and lock screens if it asks. Until then, the lock screen has a still picture of the scene.
              </Text>
            </>
          ) : null}
          {scene && live?.home ? (
            <>
              <Text style={[styles.label, { marginTop: 14 }]}>On the lock screen</Text>
              <Segmented
                options={['animated', 'still'] as const}
                value={animatedLock ? 'animated' : 'still'}
                format={(v) => (v === 'animated' ? 'Animated' : 'Still picture')}
                onChange={changeLockScreen}
              />
              <Text style={[styles.muted, { marginTop: 8 }]}>
                {animatedLock
                  ? "Lock the phone to check. If the scene isn't there or never moves, this phone doesn't allow it: choose Still picture."
                  : 'The home screen is animated. The lock screen has a still picture of the scene with your list.'}
              </Text>
              <View style={[styles.row, { marginTop: 14 }]}>
                <Text style={[styles.value, { flex: 1 }]}>Show the list on the home screen too</Text>
                <Switch value={config.listOnHome} onValueChange={(listOnHome) => update({ listOnHome }).then(refreshNow)} disabled={!ready} />
              </View>
            </>
          ) : null}
          {scene && live?.error ? <Text style={[styles.error, { marginTop: 8 }]}>This scene couldn&apos;t be drawn: {live.error}</Text> : null}
          {!scene && live?.home ? (
            <Text style={[styles.muted, { marginTop: 10 }]}>The home screen keeps its animation until you choose another wallpaper in Android&apos;s settings.</Text>
          ) : null}
        </View>

        <View style={card}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.value}>Update automatically</Text>
              <Text style={styles.muted}>
                {schedule?.available === false
                  ? 'Background work is restricted on this phone. See Setup.'
                  : schedule?.registered
                    ? 'Scheduled. Android decides the exact time.'
                    : 'Not scheduled'}
              </Text>
            </View>
            <Switch value={config.autoUpdate} onValueChange={(v) => changeSchedule({ autoUpdate: v })} />
          </View>
          <Text style={[styles.label, { marginTop: 14 }]}>At most every</Text>
          <Segmented
            options={[15, 30, 60] as const}
            value={config.intervalMin}
            format={(m) => `${m} min`}
            onChange={(m) => changeSchedule({ intervalMin: m })}
          />
          {scene && live?.home ? null : (
            <>
              <Text style={[styles.label, { marginTop: 14 }]}>Set the image on</Text>
              <Segmented
                options={['lock', 'both'] as const}
                value={config.target === 'home' ? 'both' : config.target}
                format={(t) => (t === 'lock' ? 'Lock screen' : 'Lock + home')}
                onChange={changeTarget}
              />
            </>
          )}
          {__DEV__ ? (
            <Pressable onPress={() => BackgroundTask.triggerTaskWorkerForTestingAsync().then(reload)} style={{ marginTop: 14 }}>
              <Text style={styles.link}>Run the background task now (development builds only)</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={card}>
          <Text style={styles.value}>Recent checks</Text>
          {state?.log.length ? (
            state.log.slice(0, 15).map((e, i) => (
              <View key={i} style={styles.logRow}>
                <Text style={[styles.logResult, e.result === 'error' && { color: colors.overdue }]}>{RESULT_LABEL[e.result]}</Text>
                <Text style={styles.logMeta} numberOfLines={2}>
                  {ago(e.at)} · {SOURCE_LABEL[e.source]}
                  {e.detail ? ` · ${e.detail}` : ''}
                </Text>
              </View>
            ))
          ) : (
            <Text style={styles.muted}>Nothing yet.</Text>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.desk },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  title: { fontFamily: fonts.handBold, fontSize: 40, lineHeight: 50, color: colors.ink },
  previewCard: { flexDirection: 'row', gap: 16 },
  phone: {
    width: 120,
    aspectRatio: 9 / 20,
    borderRadius: 16,
    borderWidth: 4,
    borderColor: colors.ink,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paper,
  },
  image: { width: '100%', height: '100%' },
  list: { position: 'absolute' },
  label: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft },
  value: { fontSize: 15, color: colors.ink, fontWeight: '500' },
  muted: { fontSize: 13, color: colors.inkSoft },
  error: { fontSize: 13, color: colors.overdue },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  button: { marginTop: 'auto', backgroundColor: colors.ink, borderRadius: 999, paddingVertical: 10, alignItems: 'center' },
  buttonText: { color: colors.paper, fontWeight: '600' },
  link: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft, textDecorationLine: 'underline' },
  logRow: { flexDirection: 'row', gap: 10, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  logResult: { width: 72, fontSize: 13, fontWeight: '600', color: colors.ink },
  logMeta: { flex: 1, fontSize: 13, color: colors.inkSoft },
});
