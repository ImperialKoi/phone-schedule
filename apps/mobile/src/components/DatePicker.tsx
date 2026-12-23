import Ionicons from '@expo/vector-icons/Ionicons';
import { addMonths, monthDay, monthWeeks, monthYear, weekdayOf, type ISODate } from '@reminder/shared';
import { useState } from 'react';
import { Keyboard, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

interface Props {
  /** The day the calendar opens on. */
  value: ISODate;
  /** The first day that can be picked. There's no last one. */
  today: ISODate;
  /** Whether `value` was picked here. */
  picked: boolean;
  /** Null when the date is cleared. */
  onPick: (date: ISODate | null) => void;
}

/** A calendar icon that opens a month to pick a day from. In plain JavaScript, so it reaches the phone as an ordinary update. */
export function DateButton({ value, today, picked, onPick }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel="Pick a date"
        style={[styles.button, picked && { borderColor: colors.inkSoft }]}
      >
        <Ionicons name={picked ? 'calendar' : 'calendar-outline'} size={20} color={picked ? colors.ink : colors.inkSoft} />
      </Pressable>
      {open ? (
        <Calendar
          value={value}
          today={today}
          picked={picked}
          onPick={(date) => {
            setOpen(false);
            onPick(date);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function Calendar({ value, today, picked, onPick, onClose }: Props & { onClose: () => void }) {
  const [month, setMonth] = useState(value.slice(0, 7));
  const first = month <= today.slice(0, 7);

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={styles.screen}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.head}>
            <Arrow name="chevron-back" label="Previous month" disabled={first} onPress={() => setMonth(addMonths(month, -1))} />
            <Text style={styles.month}>{monthYear(month)}</Text>
            <Arrow name="chevron-forward" label="Next month" onPress={() => setMonth(addMonths(month, 1))} />
          </View>
          <View>
            <View style={styles.week}>
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                <Text key={i} style={styles.weekday}>
                  {d}
                </Text>
              ))}
            </View>
            {monthWeeks(month).map((week, i) => (
              <View key={i} style={styles.week}>
                {week.map((d, j) =>
                  d ? <Day key={d} date={d} today={today} selected={d === value} onPress={() => onPick(d)} /> : <View key={j} style={styles.cell} />,
                )}
              </View>
            ))}
          </View>
          <View style={styles.actions}>
            {picked ? <Action label="Clear" onPress={() => onPick(null)} /> : null}
            <Action label="Cancel" onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Day({ date, today, selected, onPress }: { date: ISODate; today: ISODate; selected: boolean; onPress: () => void }) {
  const past = date < today;
  return (
    <Pressable
      onPress={onPress}
      disabled={past}
      accessibilityRole="button"
      accessibilityLabel={`${weekdayOf(date)}, ${monthDay(date)}, ${date.slice(0, 4)}`}
      accessibilityState={{ selected, disabled: past }}
      style={styles.cell}
    >
      {({ pressed }) => (
        <View style={[styles.day, date === today && { borderColor: colors.inkSoft }, pressed && { backgroundColor: colors.line }, selected && { backgroundColor: colors.ink }]}>
          <Text style={[styles.dayText, past && { color: colors.inkFaded }, selected && { color: colors.paper }]}>{Number(date.slice(8))}</Text>
        </View>
      )}
    </Pressable>
  );
}

function Arrow({ name, label, disabled, onPress }: { name: 'chevron-back' | 'chevron-forward'; label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} accessibilityRole="button" accessibilityLabel={label} style={[styles.arrow, disabled && { opacity: 0.25 }]}>
      <Ionicons name={name} size={22} color={colors.ink} />
    </Pressable>
  );
}

function Action({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}>
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, borderWidth: 1, borderColor: colors.field, backgroundColor: colors.field, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(3, 7, 16, 0.6)' },
  sheet: { width: '100%', maxWidth: 360, backgroundColor: colors.paper, borderRadius: 22, padding: 16, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  month: { flexShrink: 1, textAlign: 'center', fontSize: 18, lineHeight: 26, fontWeight: '600', color: colors.ink },
  arrow: { padding: 6 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, lineHeight: 20, color: colors.inkSoft },
  cell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  day: { width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 15, color: colors.ink },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  action: { paddingHorizontal: 12, paddingVertical: 8 },
  actionText: { fontWeight: '600', color: colors.ink },
});
