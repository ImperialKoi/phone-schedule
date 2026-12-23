import Ionicons from '@expo/vector-icons/Ionicons';
import { dueLabel, type BoardTask } from '@reminder/shared';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { colors, onNight, type } from '../theme';

export type Mark = 'now' | 'next' | 'overdue' | undefined;

interface Props {
  task: BoardTask;
  today: string;
  timezone: string;
  clock: '12h' | '24h';
  mark: Mark;
  first: boolean;
  onToggle: (e: GestureResponderEvent) => void;
  onLongPress: () => void;
}

/** Said in words as well as colour. */
const STATE = {
  now: { word: 'Now', color: colors.now },
  next: { word: 'Next', color: colors.done },
  overdue: { word: 'Late', color: colors.overdue },
};

export function TaskRow({ task: t, today, timezone, clock, mark, first, onToggle, onLongPress }: Props) {
  const due = dueLabel(t, today, timezone, clock, true);
  const state = t.done ? undefined : t.daysLeft < 0 ? STATE.overdue : mark && STATE[mark];
  const kind = !t.ongoing ? '' : t.done && !t.final ? ' · back tomorrow' : ' · ongoing';
  const color = onNight(t.color);

  return (
    <Pressable
      onPress={onToggle}
      onLongPress={onLongPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: t.done }}
      accessibilityLabel={`${t.title}, ${state ? `${state.word}, ` : ''}${due}, ${t.category}${kind}`}
      accessibilityHint="Double tap to tick off. Long press for more."
      style={({ pressed }) => [styles.row, !first && styles.divider, state === STATE.now && styles.now, pressed && styles.pressed]}
    >
      <View style={[styles.box, t.done ? styles.boxDone : { borderColor: color, backgroundColor: `${color}2E` }]}>
        {t.done ? <Ionicons name="checkmark" size={15} color={colors.desk} /> : null}
      </View>
      <View style={styles.text}>
        <Text style={[styles.title, t.done && styles.done]}>{t.title}</Text>
        <Text style={type.note}>
          {state ? <Text style={[styles.state, { color: state.color }]}>{`${state.word} · ${due}`}</Text> : due}
          {` · ${t.category}${kind}`}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Reaches a little past the text, for the highlight.
  row: { flexDirection: 'row', alignItems: 'center', marginHorizontal: -6, paddingHorizontal: 6, paddingVertical: 7, gap: 12 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  now: { backgroundColor: colors.highlight, borderRadius: 10, borderTopColor: 'transparent' },
  pressed: { opacity: 0.6 },
  box: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  boxDone: { borderColor: colors.done, backgroundColor: colors.done },
  text: { flex: 1 },
  title: { fontSize: 16, lineHeight: 22, color: colors.ink },
  done: { color: colors.inkFaded, textDecorationLine: 'line-through' },
  state: { fontWeight: '600' },
});
