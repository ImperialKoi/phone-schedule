import { addDays, formatTime, monthDayYear, weekdayOf, type BoardTask } from '@reminder/shared';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TaskChange } from '../api';
import { colors, fonts } from '../theme';
import { ImportanceChoice, TypeChoice } from './Choices';

/** What was picked in the sheet. One at a time, saved straight away. */
export type Choice = Pick<TaskChange, 'importance' | 'ongoing'>;

interface Props {
  task: BoardTask;
  timezone: string;
  clock: '12h' | '24h';
  onChoose: (choice: Choice) => void;
  onDismiss: () => void;
  onDelete: () => void;
  onClose: () => void;
}

function dueText(t: BoardTask, timezone: string, clock: '12h' | '24h'): string {
  const day = t.daysLeft === 0 ? 'today' : t.daysLeft === 1 ? 'tomorrow' : `${weekdayOf(t.due)}, ${monthDayYear(t.due, addDays(t.due, -t.daysLeft))}`;
  // Something that runs for days is due at its end, not at its start time.
  const time = t.start && !t.allDay && !t.multiDay ? ` at ${formatTime(t.start, timezone, clock)}` : '';
  return `${t.daysLeft < 0 ? 'Was due' : 'Due'} ${day}${time}`;
}

/** What ticking the task off does, which depends on its type and deadline. */
function tickText(t: BoardTask): string {
  if (t.done) return t.final ? 'Ticked off.' : "Ticked off for today. It's back tomorrow.";
  if (!t.ongoing) return 'Ticking it off finishes it for good.';
  return t.final
    ? "It's at its deadline, so ticking it off finishes it for good."
    : "Ticking it off clears it for today. It's back every day until the day before it's due.";
}

/** Opened by a long press: what a task is, how it's sorted, and ways to get rid of it. */
export function TaskSheet({ task: t, timezone, clock, onChoose, onDismiss, onDelete, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const origin = t.inCalendar ? 'from Google Calendar' : 'added in the app';

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={styles.screen}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: 18 + insets.bottom }]}>
          <View>
            <Text style={styles.title} numberOfLines={3}>
              {t.title}
            </Text>
            <Text style={[styles.meta, !t.done && t.daysLeft < 0 && { color: colors.overdue }]}>{dueText(t, timezone, clock)}</Text>
            <View style={styles.category}>
              <View style={[styles.dot, { backgroundColor: t.color }]} />
              <Text style={[styles.meta, { flex: 1 }]}>{[t.category, t.carriedFrom && 'rolled over', origin].filter(Boolean).join(' · ')}</Text>
            </View>
          </View>

          <ImportanceChoice value={t.chosen?.importance ?? null} onChange={(importance) => onChoose({ importance })} />
          <View style={{ gap: 6 }}>
            <TypeChoice label="Type" value={t.chosen?.ongoing ?? null} onChange={(ongoing) => onChoose({ ongoing })} />
            <Text style={styles.note}>{tickText(t)}</Text>
          </View>
          {t.recurringEventId ? <Text style={styles.note}>This event repeats. Importance and type apply to every occurrence.</Text> : null}

          <View style={styles.actions}>
            {t.final && !t.done ? <Action label="Dismiss" onPress={onDismiss} /> : null}
            {t.editable ? <Action label="Delete" color={colors.overdue} onPress={onDelete} /> : null}
            <Action label="Close" onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Action({ label, color = colors.ink, onPress }: { label: string; color?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.action, { borderColor: color }, pressed && { opacity: 0.6 }]}>
      <Text style={[styles.actionText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(29, 39, 64, 0.4)' },
  sheet: { backgroundColor: colors.paper, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 20, gap: 16 },
  title: { fontFamily: fonts.handBold, fontSize: 24, lineHeight: 32, color: colors.ink },
  meta: { fontFamily: fonts.type, fontSize: 13, lineHeight: 19, color: colors.inkSoft },
  category: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  note: { fontSize: 13, lineHeight: 18, color: colors.inkSoft },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  action: { flex: 1, borderWidth: 1.5, borderRadius: 999, paddingVertical: 10, alignItems: 'center' },
  actionText: { fontWeight: '600' },
});
