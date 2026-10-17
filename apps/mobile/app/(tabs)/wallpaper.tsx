import * as BackgroundTask from 'expo-background-task';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { WallpaperTarget } from '../../modules/lockscreen-wallpaper';
import { isConfigured, useConfig, type AppConfig } from '../../src/config';
import { forgetEtag, readState, wallpaperFile, type RefreshState } from '../../src/storage';
import { card, colors, fonts } from '../../src/theme';
import { refreshWallpaper } from '../../src/wallpaper';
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

const RESULT_LABEL = { updated: 'Updated', unchanged: 'No change', skipped: 'Skipped', error: 'Failed' } as const;
const SOURCE_LABEL = { background: 'background', app: 'app opened', manual: 'refresh now', change: 'after a change', test: 'test image' } as const;

export default function WallpaperScreen() {
  const { config, update } = useConfig();
  const [state, setState] = useState<RefreshState | null>(null);
  const [schedule, setSchedule] = useState<{ available: boolean; registered: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    setState(await readState());
    setSchedule(await refreshSchedule());
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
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

  if (!config) return null;
  const file = wallpaperFile();
  const last = state?.log[0];

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Lock screen</Text>

        <View style={[card, styles.previewCard]}>
          <View style={styles.phone}>
            {file.exists ? (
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
          <Text style={[styles.label, { marginTop: 14 }]}>Set the image on</Text>
          <Segmented
            options={['lock', 'both'] as const}
            value={config.target === 'home' ? 'both' : config.target}
            format={(t) => (t === 'lock' ? 'Lock screen' : 'Lock + home')}
            onChange={changeTarget}
          />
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

function Segmented<T extends string | number>({
  options,
  value,
  format,
  onChange,
}: {
  options: readonly T[];
  value: T;
  format: (v: T) => string;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.segmented}>
      {options.map((o) => (
        <Pressable key={String(o)} onPress={() => onChange(o)} style={[styles.segment, o === value && styles.segmentActive]}>
          <Text style={[styles.segmentText, o === value && { color: colors.paper }]}>{format(o)}</Text>
        </Pressable>
      ))}
    </View>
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
  label: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft },
  value: { fontSize: 15, color: colors.ink, fontWeight: '500' },
  muted: { fontSize: 13, color: colors.inkSoft },
  error: { fontSize: 13, color: colors.overdue },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  button: { marginTop: 'auto', backgroundColor: colors.ink, borderRadius: 999, paddingVertical: 10, alignItems: 'center' },
  buttonText: { color: colors.paper, fontWeight: '600' },
  link: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft, textDecorationLine: 'underline' },
  segmented: { flexDirection: 'row', backgroundColor: colors.desk, borderRadius: 999, padding: 3, marginTop: 6 },
  segment: { flex: 1, paddingVertical: 8, borderRadius: 999, alignItems: 'center' },
  segmentActive: { backgroundColor: colors.ink },
  segmentText: { fontFamily: fonts.type, fontSize: 13, color: colors.ink },
  logRow: { flexDirection: 'row', gap: 10, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  logResult: { width: 72, fontSize: 13, fontWeight: '600', color: colors.ink },
  logMeta: { flex: 1, fontSize: 13, color: colors.inkSoft },
});
