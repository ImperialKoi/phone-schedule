import { Ionicons } from '@expo/vector-icons';
import { dueLabel, type BoardTask } from '@reminder/shared';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { colors, fonts } from '../theme';

export type Mark = 'now' | 'next' | 'overdue' | undefined;

interface Props {
  task: BoardTask;
  today: string;
  timezone: string;
  clock: '12h' | '24h';
  mark: Mark;
  onToggle: (e: GestureResponderEvent) => void;
  onLongPress: () => void;
}

export function TaskRow({ task: t, today, timezone, clock, mark, onToggle, onLongPress }: Props) {
  const due = dueLabel(t, today, timezone, clock, true);
  const overdue = !t.done && (t.daysLeft < 0 || mark === 'overdue');
  const dueColor = overdue ? colors.overdue : t.done ? colors.inkFaded : colors.inkSoft;
  const type = !t.ongoing ? '' : t.done && !t.final ? ' · back tomorrow' : ' · ongoing';

  return (
    <Pressable
      onPress={onToggle}
      onLongPress={onLongPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: t.done }}
      accessibilityLabel={`${t.title}, ${overdue ? 'overdue, ' : ''}${due}, ${t.category}${type}`}
      accessibilityHint="Double tap to tick off. Long press for more."
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
    >
      <View style={[styles.box, { borderColor: t.done ? colors.inkFaded : t.color }]}>
        {t.done ? <Ionicons name="checkmark" size={16} color={colors.inkSoft} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <View style={styles.titleWrap}>
          <Text style={[styles.title, t.done && styles.done, mark === 'now' && styles.now]}>{t.title}</Text>
          {mark === 'next' ? <Text style={styles.meta}>next →</Text> : null}
        </View>
        <Text style={[styles.meta, t.done && { color: colors.inkFaded }]}>
          {t.carriedFrom ? <Ionicons name="refresh" size={12} color={dueColor} /> : null}
          <Text style={[{ color: dueColor }, (mark === 'now' || mark === 'next') && { fontFamily: fonts.typeBold }]}>
            {t.carriedFrom ? ` ${due}` : due}
          </Text>
          {` · ${t.category}${type}`}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 6, gap: 12 },
  box: {
    width: 24,
    height: 24,
    marginTop: 1,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-3deg' }],
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 6 },
  title: { flexShrink: 1, fontFamily: fonts.hand, fontSize: 19, lineHeight: 26, color: colors.ink },
  done: { color: colors.inkFaded, textDecorationLine: 'line-through' },
  now: { fontFamily: fonts.handBold, backgroundColor: colors.highlight, borderRadius: 6, paddingHorizontal: 3 },
  meta: { fontFamily: fonts.type, fontSize: 12, lineHeight: 17, color: colors.inkSoft },
});
