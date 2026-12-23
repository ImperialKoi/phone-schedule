import * as BackgroundTask from 'expo-background-task';
import { Image } from 'expo-image';
import { startActivityAsync } from 'expo-intent-launcher';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, AppState, StyleSheet, Text, View } from 'react-native';
import { LockscreenWallpaper, type LiveStatus, type WallpaperTarget } from '../../modules/lockscreen-wallpaper';
import { ScenePicker } from '../../src/components/ScenePicker';
import { Segmented } from '../../src/components/Segmented';
import { Button, Fold, Screen, Toggle } from '../../src/components/ui';
import { isConfigured, useConfig, type AppConfig } from '../../src/config';
import { sceneById } from '../../src/scenes';
import { THUMBNAILS } from '../../src/scenes/thumbnails';
import { forgetEtag, listFile, readState, wallpaperFile, type RefreshState } from '../../src/storage';
import { card, colors, type } from '../../src/theme';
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
      // Its page in Settings can't help: when the picker has been removed, that opens nothing.
      Alert.alert(
        'Live Wallpaper Picker is missing',
        "Only that part of Android can turn on an animated wallpaper, and this phone doesn't have it available. It has to be restored from a computer with a USB cable: see Troubleshooting in the README. Until then, the lock screen has a still picture of the scene.",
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
    <Screen title="Lock screen">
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
            <Text style={type.note}>No image yet</Text>
          )}
        </View>
        <View style={styles.status}>
          <Text style={type.heading}>{scene?.name ?? 'Paper'}</Text>
          <Text style={type.note}>{`Changed ${ago(state?.updatedAt)}`}</Text>
          <Text style={type.note}>{last ? `Checked ${ago(last.at)}: ${RESULT_LABEL[last.result].toLowerCase()}` : 'Not checked yet'}</Text>
          {last?.result === 'error' && last.detail ? <Text style={styles.error}>{last.detail}</Text> : null}
          <Button label="Refresh now" onPress={refreshNow} busy={busy} disabled={!isConfigured(config)} style={styles.refresh} />
        </View>
      </View>

      <View style={[card, styles.stack]}>
        <View>
          <Text style={type.heading}>Wallpaper</Text>
          <Text style={type.note}>{scene ? `${scene.blurb}. It moves for about 20 seconds when the screen comes on, then rests.` : 'The paper, or the background you uploaded.'}</Text>
        </View>
        <ScenePicker value={scene?.id ?? null} onChange={changeScene} disabled={!ready} />

        {scene && live && !live.home ? (
          <>
            <Button label="Turn on the animation" kind="quiet" onPress={openPreview} disabled={!canTurnOn} />
            <Text style={type.note}>
              Android shows a preview first. Choose the home and lock screens if it asks. Until then, the lock screen has a still picture of the scene.
            </Text>
          </>
        ) : null}
        {scene && live?.home ? (
          <>
            <View>
              <Text style={type.body}>On the lock screen</Text>
              <Segmented
                options={['animated', 'still'] as const}
                value={animatedLock ? 'animated' : 'still'}
                format={(v) => (v === 'animated' ? 'Animated' : 'Still picture')}
                onChange={changeLockScreen}
              />
            </View>
            <Text style={type.note}>
              {animatedLock
                ? "Lock the phone to check. If the scene isn't there or never moves, this phone doesn't allow it: choose Still picture."
                : 'The home screen is animated. The lock screen has a still picture of the scene with your list.'}
            </Text>
            <View style={styles.row}>
              <Text style={[type.body, styles.grow]}>Show the list on the home screen too</Text>
              <Toggle
                value={config.listOnHome}
                onValueChange={(listOnHome) => update({ listOnHome }).then(refreshNow)}
                disabled={!ready}
                accessibilityLabel="Show the list on the home screen too"
              />
            </View>
          </>
        ) : null}
        {scene && live?.error ? <Text style={styles.error}>This scene couldn&apos;t be drawn: {live.error}</Text> : null}
        {!scene && live?.home ? (
          <Text style={type.note}>The home screen keeps its animation until you choose another wallpaper in Android&apos;s settings.</Text>
        ) : null}
      </View>

      <View style={[card, styles.stack]}>
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text style={type.heading}>Update automatically</Text>
            <Text style={type.note}>
              {schedule?.available === false
                ? 'Background work is restricted on this phone. See Setup.'
                : schedule?.registered
                  ? 'Scheduled. Android decides the exact time.'
                  : 'Not scheduled'}
            </Text>
          </View>
          <Toggle value={config.autoUpdate} onValueChange={(v) => changeSchedule({ autoUpdate: v })} accessibilityLabel="Update automatically" />
        </View>
        <View>
          <Text style={type.note}>At most every</Text>
          <Segmented
            options={[15, 30, 60] as const}
            value={config.intervalMin}
            format={(m) => `${m} min`}
            onChange={(m) => changeSchedule({ intervalMin: m })}
          />
        </View>
        {scene && live?.home ? null : (
          <View>
            <Text style={type.note}>Set the image on</Text>
            <Segmented
              options={['lock', 'both'] as const}
              value={config.target === 'home' ? 'both' : config.target}
              format={(t) => (t === 'lock' ? 'Lock screen' : 'Lock + home')}
              onChange={changeTarget}
            />
          </View>
        )}
        {__DEV__ ? (
          <Button
            small
            kind="quiet"
            label="Run the background task now (development builds only)"
            onPress={() => BackgroundTask.triggerTaskWorkerForTestingAsync().then(reload)}
          />
        ) : null}
      </View>

      <Fold title="Recent checks" note={state?.log.length ? undefined : 'none yet'}>
        <View>
          {state?.log.slice(0, 15).map((e, i) => (
            <Text key={i} style={styles.logRow} numberOfLines={3}>
              <Text style={[styles.logResult, e.result === 'error' && { color: colors.overdue }]}>{RESULT_LABEL[e.result]}</Text>
              {` · ${ago(e.at)} · ${SOURCE_LABEL[e.source]}${e.detail ? ` · ${e.detail}` : ''}`}
            </Text>
          ))}
        </View>
      </Fold>
    </Screen>
  );
}

const styles = StyleSheet.create({
  previewCard: { flexDirection: 'row', gap: 14 },
  phone: {
    width: 104,
    aspectRatio: 9 / 20,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.chosen,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.field,
  },
  image: { width: '100%', height: '100%' },
  list: { position: 'absolute' },
  status: { flex: 1, gap: 3 },
  refresh: { marginTop: 'auto' },
  stack: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1 },
  error: { ...type.note, color: colors.overdue },
  logRow: { ...type.note, paddingVertical: 5 },
  logResult: { fontWeight: '600', color: colors.ink },
});
