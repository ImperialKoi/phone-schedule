import { Ionicons } from '@expo/vector-icons';
import {
  boardSummary,
  boardTasks,
  isFinal,
  monthDay,
  nowNext,
  PRIORITY_STYLE,
  priorityOf,
  weekdayOf,
  type BoardTask,
  type FocusPayload,
  type MutationPayload,
} from '@reminder/shared';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TaskAlarms } from '../../modules/task-alarms';
import { applyReminders, READ_LAG_MS } from '../../src/alarms';
import { addTask, changeTask, deleteTask, getFocus, type NewTask } from '../../src/api';
import { Celebration } from '../../src/components/Celebration';
import { QuickAdd } from '../../src/components/QuickAdd';
import { TaskRow, type Mark } from '../../src/components/TaskRow';
import { TaskSheet, type Choice } from '../../src/components/TaskSheet';
import { UpdateBanner } from '../../src/components/UpdateBanner';
import { isConfigured, useConfig } from '../../src/config';
import { card, colors, fonts } from '../../src/theme';
import { refreshWallpaper } from '../../src/wallpaper';

const CELEBRATION_MS = 2600;
/** A second tap this soon and this close is a double tap. It would tick off the next task, which has moved up by then. */
const DOUBLE_TAP = { ms: 400, distance: 24 };
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The payload with one task put somewhere else, so that a change shows before the server has answered. */
function withMoved(data: FocusPayload, task: BoardTask, to: 'list' | 'done' | 'dismissed' | 'nowhere'): FocusPayload {
  const { board } = data;
  const others = <T extends { id: string }>(tasks: T[]) => tasks.filter((t) => t.id !== task.id);
  const groups = board.groups.map((g) => {
    const tasks = others(g.tasks);
    if (to === 'list' && g.priority === task.priority) {
      const later = tasks.findIndex((t) => t.due > task.due);
      tasks.splice(later < 0 ? tasks.length : later, 0, task);
    }
    return { ...g, tasks };
  });
  return {
    ...data,
    board: {
      ...board,
      groups,
      done: to === 'done' ? [...others(board.done), task] : others(board.done),
      dismissed: to === 'dismissed' ? [...board.dismissed, task] : board.dismissed,
    },
  };
}

/** A task with a choice made for it. What "Auto" comes to is only known once the server answers. */
function withChoice(t: BoardTask, choice: Choice, today: string): BoardTask {
  const importance = choice.importance ?? t.importance;
  const ongoing = choice.ongoing ?? t.ongoing;
  const chosen = { ...t.chosen };
  if (choice.importance !== undefined) chosen.importance = choice.importance ?? undefined;
  if (choice.ongoing !== undefined) chosen.ongoing = choice.ongoing ?? undefined;
  return { ...t, chosen, importance, ongoing, priority: priorityOf(importance, t.daysLeft), final: isFinal({ ongoing, due: t.due }, today) };
}

export default function TodayScreen() {
  const { config } = useConfig();
  /** What's on screen: the server's last answer, plus changes it hasn't answered yet. */
  const [data, setData] = useState<FocusPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [toast, setToast] = useState<string | null>(null);

  /** The server's last answer, and how many requests had been sent when it was asked for. */
  const answer = useRef<{ data: FocusPayload; request: number } | null>(null);
  const requests = useRef(0);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  /** Changes that haven't been answered, and the last of them. */
  const waiting = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // Alarms can be switched off while a request is out.
  const configRef = useRef(config);
  configRef.current = config;

  /** Sends a request. Its answer, which can be `lag` old, is kept unless a later request was answered first. */
  const ask = useCallback(async <T extends FocusPayload>(send: () => Promise<T>, lag = 0): Promise<T> => {
    const request = ++requests.current;
    const asOf = Date.now() - lag;
    const res = await send();
    if (!answer.current || request > answer.current.request) {
      answer.current = { data: res, request };
      if (configRef.current) applyReminders(configRef.current, res, asOf).catch(() => {});
    }
    return res;
  }, []);

  const load = useCallback(async () => {
    if (!config || !isConfigured(config)) return;
    // An answer from before a change is saved would bring the old list back.
    while (waiting.current) await queue.current;
    try {
      await ask(() => getFocus(config), READ_LAG_MS);
      if (!waiting.current && answer.current) setData(answer.current.data);
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  }, [config, ask]);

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

  // A task was ticked off from its notification or alarm.
  useEffect(() => {
    const sub = TaskAlarms.addCheckedOffListener(() => {
      load();
      refreshWallpaper('change').catch(() => {});
    });
    return () => sub.remove();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!celebrating) return;
    const t = setTimeout(() => setCelebrating(false), CELEBRATION_MS);
    return () => clearTimeout(t);
  }, [celebrating]);

  /**
   * Shows a change straight away with `preview`, then sends it. Changes are
   * sent one at a time, so that each answer includes the ones before it, and
   * the last answer replaces what's shown (undoing whatever failed).
   */
  const change = useCallback(
    (send: () => Promise<MutationPayload>, { preview, tick }: { preview?: (d: FocusPayload) => FocusPayload; tick?: boolean } = {}) => {
      waiting.current += 1;
      if (preview) setData((d) => d && preview(d));
      const result = queue.current.then(async () => {
        const wasAllDone = answer.current?.data.focus.todayAllDone;
        try {
          const res = await ask(send);
          if (res.warning) setToast(res.warning);
          if (tick && !wasAllDone && res.focus.todayAllDone) setCelebrating(true);
          return true;
        } catch (e) {
          setToast(message(e));
          load(); // it may have changed elsewhere
          return false;
        } finally {
          waiting.current -= 1;
          if (!waiting.current) {
            setData(answer.current?.data ?? null);
            refreshWallpaper('change').catch(() => {});
          }
        }
      });
      queue.current = result;
      return result;
    },
    [ask, load],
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

  const { focus, board, timezone, clock, categories, streak } = data;
  const listed = boardTasks(board);
  const open = openId ? [...listed, ...board.done].find((t) => t.id === openId) : undefined;
  const marks = nowNext(focus.today, now);
  const markOf = (t: BoardTask): Mark =>
    t.done || t.date !== board.today
      ? undefined
      : marks.now.includes(t.id)
        ? 'now'
        : marks.next === t.id
          ? 'next'
          : marks.overdue.includes(t.id)
            ? 'overdue'
            : undefined;

  const toggle = (t: BoardTask, { nativeEvent: { pageX: x, pageY: y } }: GestureResponderEvent) => {
    const last = lastTap.current;
    lastTap.current = { at: Date.now(), x, y };
    if (last && Date.now() - last.at < DOUBLE_TAP.ms && Math.hypot(x - last.x, y - last.y) < DOUBLE_TAP.distance) return;
    const done = !t.done;
    if (done && !t.final) setToast("Done for today. It's back tomorrow.");
    change(() => changeTask(config, t.date, t.id, { done }), {
      preview: (d) => withMoved(d, { ...t, done }, done ? 'done' : 'list'),
      tick: done,
    });
  };

  const choose = async (t: BoardTask, choice: Choice) => {
    const ok = await change(() => changeTask(config, t.date, t.id, choice), {
      preview: (d) => withMoved(d, withChoice(t, choice, board.today), t.done ? 'done' : 'list'),
    });
    if (!ok) setOpenId(null); // the message is behind the sheet
  };

  const dismiss = (t: BoardTask) => {
    setOpenId(null);
    change(() => changeTask(config, t.date, t.id, { dismissed: true }), { preview: (d) => withMoved(d, t, 'dismissed') });
  };

  const remove = (t: BoardTask) =>
    Alert.alert('Delete this task?', t.inCalendar ? 'It will also be removed from Google Calendar.' : undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setOpenId(null);
          change(() => deleteTask(config, t.date, t.id), { preview: (d) => withMoved(d, t, 'nowhere') });
        },
      },
    ]);

  const add = (date: string, task: NewTask) => change(() => addTask(config, date, task));

  const row = (t: BoardTask) => (
    <TaskRow
      key={t.id}
      task={t}
      today={board.today}
      timezone={timezone}
      clock={clock}
      mark={markOf(t)}
      onToggle={(e) => toggle(t, e)}
      onLongPress={() => setOpenId(t.id)}
    />
  );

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

        <View>
          <Text style={styles.kicker}>TODAY</Text>
          <Text style={styles.weekday}>{weekdayOf(board.today)}</Text>
          <Text style={styles.subline}>
            {[monthDay(board.today), boardSummary(listed), streak.current > 1 ? `${streak.current}-day streak` : null].filter(Boolean).join('  ·  ')}
          </Text>
        </View>

        <QuickAdd today={board.today} timezone={timezone} categories={categories} onAdd={add} />

        {focus.today.allDone ? (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>✓ All done for today</Text>
          </View>
        ) : null}

        {listed.length === 0 ? (
          <View style={card}>
            <Text style={styles.emptyBody}>Nothing planned. Enjoy it.</Text>
          </View>
        ) : null}

        {board.groups
          .filter((g) => g.tasks.length > 0)
          .map((g) => (
            <View key={g.priority} style={card}>
              <View style={styles.sectionHead}>
                <View>
                  <Text style={styles.sectionTitle}>{PRIORITY_STYLE[g.priority].name}</Text>
                  <View style={[styles.marker, { backgroundColor: `${PRIORITY_STYLE[g.priority].color}66` }]} />
                </View>
                <Text style={styles.count}>{g.tasks.length}</Text>
              </View>
              {g.tasks.map(row)}
            </View>
          ))}
        <Text style={styles.hint}>Tap a task to tick it off. Long-press for more.</Text>

        {board.done.length > 0 ? <Folded title={`Ticked off today (${board.done.length})`}>{board.done.map(row)}</Folded> : null}
        {board.dismissed.length > 0 ? (
          <Folded title={`Dismissed (${board.dismissed.length})`}>
            {board.dismissed.map((t) => (
              <View key={t.id} style={styles.dismissed}>
                <Text style={styles.dismissedTitle}>{t.title}</Text>
                <Pressable
                  onPress={() => change(() => changeTask(config, t.date, t.id, { dismissed: false }))}
                  hitSlop={10}
                  accessibilityLabel={`Restore ${t.title}`}
                >
                  <Text style={styles.link}>Restore</Text>
                </Pressable>
              </View>
            ))}
          </Folded>
        ) : null}
      </ScrollView>

      {open ? (
        <TaskSheet
          task={open}
          timezone={timezone}
          clock={clock}
          onChoose={(choice) => choose(open, choice)}
          onDismiss={() => dismiss(open)}
          onDelete={() => remove(open)}
          onClose={() => setOpenId(null)}
        />
      ) : null}
      {celebrating ? <Celebration streak={streak.current} /> : null}
      {toast ? (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

/** A card that starts closed. */
function Folded({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={card}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={8} style={styles.foldHead}>
        <Text style={styles.foldTitle}>{title}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.inkSoft} />
      </Pressable>
      {open ? <View style={{ marginTop: 8 }}>{children}</View> : null}
    </View>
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
  banner: { backgroundColor: colors.doneWash, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  bannerText: { fontFamily: fonts.handBold, fontSize: 18, color: colors.done },
  kicker: { fontFamily: fonts.type, fontSize: 12, letterSpacing: 2, color: colors.inkSoft },
  weekday: { fontFamily: fonts.handBold, fontSize: 44, lineHeight: 54, color: colors.ink },
  subline: { fontFamily: fonts.type, fontSize: 13, color: colors.inkSoft },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 2 },
  sectionTitle: { fontFamily: fonts.handBold, fontSize: 22, color: colors.ink, paddingHorizontal: 2, zIndex: 1 },
  marker: { position: 'absolute', left: 0, right: 0, bottom: 4, height: 11, borderRadius: 2 },
  count: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft, marginTop: 8 },
  foldHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  foldTitle: { fontFamily: fonts.type, fontSize: 13, color: colors.inkSoft },
  dismissed: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  dismissedTitle: { flex: 1, fontFamily: fonts.hand, fontSize: 17, lineHeight: 24, color: colors.inkFaded },
  link: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft, textDecorationLine: 'underline' },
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
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 9,
    maxWidth: '90%',
  },
  toastText: { color: colors.paper, fontSize: 13 },
});
