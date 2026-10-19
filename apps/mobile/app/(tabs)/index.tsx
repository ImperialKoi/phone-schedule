import { monthDay, nowNext, weekdayOf, type DayView, type FocusPayload, type MutationPayload, type Task } from '@reminder/shared';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { addTask, deleteTask, dismissTask, getFocus, setDone, type NewTask } from '../../src/api';
import { Celebration } from '../../src/components/Celebration';
import { QuickAdd } from '../../src/components/QuickAdd';
import { TaskRow, type Mark } from '../../src/components/TaskRow';
import { UpdateBanner } from '../../src/components/UpdateBanner';
import { isConfigured, useConfig } from '../../src/config';
import { card, colors, fonts } from '../../src/theme';
import { refreshWallpaper } from '../../src/wallpaper';

const CELEBRATION_MS = 2600;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Flips one task in the cached payload so a tick shows straight away. */
function withTaskDone(data: FocusPayload, date: string, id: string, done: boolean): FocusPayload {
  const next: FocusPayload = JSON.parse(JSON.stringify(data));
  for (const view of [next.focus.today, next.focus.view]) {
    if (view.date !== date) continue;
    for (const s of view.sections) for (const t of s.tasks) if (t.id === id) t.done = done;
    const tasks = view.sections.flatMap((s) => s.tasks);
    const doneCount = tasks.filter((t) => t.done).length;
    view.counts = { ...view.counts, done: doneCount, remaining: tasks.length - doneCount };
  }
  return next;
}

export default function TodayScreen() {
  const { config } = useConfig();
  const [data, setData] = useState<FocusPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [backToToday, setBackToToday] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [toast, setToast] = useState<string | null>(null);
  const dataRef = useRef<FocusPayload | null>(null);
  dataRef.current = data;

  const load = useCallback(async () => {
    if (!config || !isConfigured(config)) return;
    try {
      setData(await getFocus(config));
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  }, [config]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Pick up changes made elsewhere (web app, calendar sync) when coming back to the app.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setNow(new Date());
        load();
      }
    });
    return () => sub.remove();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  /** Shows the server's answer, celebrates a finished day, and redraws the lock screen. */
  const apply = useCallback((res: MutationPayload, before: FocusPayload | null) => {
    setData(res);
    if (res.warning) setToast(res.warning);
    if (before?.focus.mode === 'today' && res.focus.mode === 'tomorrow' && res.focus.todayAllDone) {
      setBackToToday(false);
      setCelebrating(true);
      setTimeout(() => setCelebrating(false), CELEBRATION_MS);
    }
    refreshWallpaper('change').catch(() => {});
  }, []);

  const mutate = useCallback(
    async (request: () => Promise<MutationPayload>) => {
      const before = dataRef.current;
      try {
        apply(await request(), before);
        return true;
      } catch (e) {
        if (before) setData(before);
        setToast(message(e));
        return false;
      }
    },
    [apply],
  );

  if (!config) return <Centered><ActivityIndicator color={colors.ink} /></Centered>;
  if (!isConfigured(config)) {
    return (
      <Centered>
        <Text style={styles.emptyTitle}>Connect to your list</Text>
        <Text style={styles.emptyBody}>Enter your server address and device token to get started.</Text>
        <Pressable style={styles.button} onPress={() => router.navigate('/setup')}>
          <Text style={styles.buttonText}>Open Setup</Text>
        </Pressable>
      </Centered>
    );
  }
  if (!data) {
    return (
      <Centered>
        {error ? (
          <>
            <Text style={styles.emptyBody}>{error}</Text>
            <Pressable style={styles.button} onPress={load}>
              <Text style={styles.buttonText}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={colors.ink} />
        )}
      </Centered>
    );
  }

  const { focus, timezone, clock, categories, streak } = data;
  const view: DayView = focus.mode === 'tomorrow' && !backToToday ? focus.view : focus.today;
  const isTomorrow = view.date !== focus.today.date;
  const marks = isTomorrow ? null : nowNext(view, now);
  const markOf = (id: string): Mark =>
    !marks ? undefined : marks.now.includes(id) ? 'now' : marks.next === id ? 'next' : marks.overdue.includes(id) ? 'overdue' : undefined;

  const toggle = (t: Task) => {
    setData(withTaskDone(data, view.date, t.id, !t.done));
    mutate(() => setDone(config, view.date, t.id, !t.done));
  };

  const more = (t: Task) => {
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [
      { text: 'Dismiss', onPress: () => mutate(() => dismissTask(config, view.date, t.id)) },
    ];
    if (t.editable) {
      buttons.push({
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          Alert.alert('Delete this task?', t.inCalendar ? 'It will also be removed from Google Calendar.' : undefined, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => mutate(() => deleteTask(config, view.date, t.id)) },
          ]),
      });
    }
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(t.title, t.carriedFrom ? `Rolled over from ${monthDay(t.carriedFrom)}` : undefined, buttons);
  };

  const add = (date: string, task: NewTask) => mutate(() => addTask(config, date, task));

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <UpdateBanner />

        {focus.mode === 'tomorrow' ? (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>{focus.todayAllDone ? '✓ All done for today' : 'Nothing left today'}</Text>
            <Pressable onPress={() => setBackToToday(!backToToday)} hitSlop={8}>
              <Text style={styles.bannerLink}>{backToToday ? 'Show tomorrow' : 'Back to today'}</Text>
            </Pressable>
          </View>
        ) : null}

        <View>
          <Text style={styles.kicker}>{isTomorrow ? 'TOMORROW' : 'TODAY'}</Text>
          <Text style={styles.weekday}>{weekdayOf(view.date)}</Text>
          <Text style={styles.subline}>
            {[
              monthDay(view.date),
              view.counts.total ? (isTomorrow ? `${view.counts.total} to do` : `${view.counts.done} of ${view.counts.total} done`) : null,
              streak.current > 1 ? `${streak.current}-day streak` : null,
            ]
              .filter(Boolean)
              .join('  ·  ')}
          </Text>
        </View>

        <QuickAdd viewDate={view.date} today={focus.today.date} timezone={timezone} categories={categories} onAdd={add} />

        {view.sections.length === 0 ? (
          <View style={card}>
            <Text style={styles.emptyBody}>Nothing planned. Enjoy it.</Text>
          </View>
        ) : null}

        {view.sections.map((s) => (
          <View key={s.colorKey} style={card}>
            <View style={styles.sectionHead}>
              <View>
                <Text style={styles.sectionTitle}>{s.name}</Text>
                <View style={[styles.marker, { backgroundColor: `${s.color}66` }]} />
              </View>
              <Text style={styles.count}>
                {s.tasks.filter((t) => t.done).length}/{s.tasks.length}
              </Text>
            </View>
            {s.tasks.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                color={s.color}
                date={view.date}
                timezone={timezone}
                clock={clock}
                mark={t.done ? undefined : markOf(t.id)}
                onToggle={() => toggle(t)}
                onLongPress={() => more(t)}
              />
            ))}
          </View>
        ))}
        <Text style={styles.hint}>Tap a task to tick it off. Long-press for more.</Text>
      </ScrollView>

      {celebrating ? <Celebration streak={streak.current} /> : null}
      {toast ? (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <SafeAreaView style={[styles.screen, styles.centered]}>
      <View style={{ alignItems: 'center', gap: 12, paddingHorizontal: 32 }}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.desk },
  centered: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  banner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.doneWash,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bannerText: { fontFamily: fonts.handBold, fontSize: 18, color: colors.done },
  bannerLink: { fontFamily: fonts.type, fontSize: 12, color: colors.done, textDecorationLine: 'underline' },
  kicker: { fontFamily: fonts.type, fontSize: 12, letterSpacing: 2, color: colors.inkSoft },
  weekday: { fontFamily: fonts.handBold, fontSize: 44, lineHeight: 54, color: colors.ink },
  subline: { fontFamily: fonts.type, fontSize: 13, color: colors.inkSoft },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 2 },
  sectionTitle: { fontFamily: fonts.handBold, fontSize: 22, color: colors.ink, paddingHorizontal: 2, zIndex: 1 },
  marker: { position: 'absolute', left: 0, right: 0, bottom: 4, height: 11, borderRadius: 2 },
  count: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft, marginTop: 8 },
  hint: { fontFamily: fonts.type, fontSize: 11, color: colors.inkFaded, textAlign: 'center' },
  emptyTitle: { fontFamily: fonts.handBold, fontSize: 28, color: colors.ink },
  emptyBody: { fontSize: 15, color: colors.inkSoft, textAlign: 'center' },
  button: { backgroundColor: colors.ink, borderRadius: 999, paddingHorizontal: 22, paddingVertical: 11 },
  buttonText: { color: colors.paper, fontWeight: '600' },
  toast: {
    position: 'absolute',
    bottom: 20,
    alignSelf: 'center',
    backgroundColor: colors.ink,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
    maxWidth: '90%',
  },
  toastText: { color: colors.paper, fontSize: 13 },
});
