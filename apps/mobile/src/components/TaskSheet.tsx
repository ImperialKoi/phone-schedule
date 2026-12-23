import { addDays, formatTime, monthDayYear, weekdayOf, type BoardTask } from '@reminder/shared';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TaskChange } from '../api';
import { colors, onNight, type } from '../theme';
import { ImportanceChoice, TypeChoice } from './Choices';
import { Button } from './ui';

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
              <View style={[styles.dot, { backgroundColor: onNight(t.color) }]} />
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
            {t.final && !t.done ? <Button kind="quiet" label="Dismiss" onPress={onDismiss} style={styles.action} /> : null}
            {t.editable ? <Button kind="danger" label="Delete" onPress={onDelete} style={styles.action} /> : null}
            <Button kind="quiet" label="Close" onPress={onClose} style={styles.action} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(3, 7, 16, 0.6)' },
  sheet: { backgroundColor: colors.paper, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 18, paddingTop: 18, gap: 14 },
  title: { ...type.heading, fontSize: 20, lineHeight: 27, marginBottom: 2 },
  meta: type.note,
  category: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  note: type.note,
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  action: { flex: 1 },
});
