import { Ionicons } from '@expo/vector-icons';
import { formatTime, sinceLabel, type Task } from '@reminder/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../theme';

export type Mark = 'now' | 'next' | 'overdue' | undefined;

interface Props {
  task: Task;
  color: string;
  date: string;
  timezone: string;
  clock: '12h' | '24h';
  mark: Mark;
  onToggle: () => void;
  onLongPress: () => void;
}

export function TaskRow({ task: t, color, date, timezone, clock, mark, onToggle, onLongPress }: Props) {
  const label = t.carriedFrom
    ? sinceLabel(t.carriedFrom, date)
    : t.allDay || !t.start
      ? 'all day'
      : formatTime(t.start, timezone, clock);
  const labelColor = t.done ? colors.inkFaded : mark === 'overdue' ? colors.overdue : colors.inkSoft;

  return (
    <Pressable
      onPress={onToggle}
      onLongPress={onLongPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: t.done }}
      accessibilityLabel={t.title}
      accessibilityHint="Double tap to tick off. Long press for more."
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
    >
      <View style={[styles.box, { borderColor: t.done ? colors.inkFaded : color }]}>
        {t.done ? <Ionicons name="checkmark" size={16} color={colors.inkSoft} /> : null}
      </View>
      <View style={styles.time}>
        {t.carriedFrom ? <Ionicons name="refresh" size={12} color={labelColor} style={{ marginRight: 2 }} /> : null}
        <Text style={[styles.timeText, { color: labelColor }, (mark === 'now' || mark === 'next') && { fontFamily: fonts.typeBold }]}>
          {label}
        </Text>
      </View>
      <View style={styles.titleWrap}>
        <Text
          style={[
            styles.title,
            t.done && styles.done,
            mark === 'now' && styles.now,
          ]}
        >
          {t.title}
        </Text>
        {mark === 'next' ? <Text style={styles.next}>next →</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, gap: 10 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-3deg' }],
  },
  time: { width: 64, flexDirection: 'row', alignItems: 'center' },
  timeText: { fontFamily: fonts.type, fontSize: 13 },
  titleWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  title: { fontFamily: fonts.hand, fontSize: 19, lineHeight: 26, color: colors.ink },
  done: { color: colors.inkFaded, textDecorationLine: 'line-through' },
  now: { fontFamily: fonts.handBold, backgroundColor: colors.highlight, borderRadius: 6, paddingHorizontal: 3 },
  next: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft },
});
