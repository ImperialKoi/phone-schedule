import type { CategoryOption, Importance } from '@reminder/shared';
import { dayLabel } from '@reminder/shared';
import { defaultEnd, parseQuickAdd } from '@reminder/shared/quick-add';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NewTask } from '../api';
import { card, colors, input, inputColors, onNight, type } from '../theme';
import { ImportanceChoice } from './Choices';
import { DateButton } from './DatePicker';
import { Button } from './ui';

interface Props {
  today: string;
  timezone: string;
  categories: CategoryOption[];
  onAdd: (date: string, task: NewTask) => Promise<boolean>;
}

const label = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`;
};

/** Type "essay fri !high #school": the day, importance and category are worked out as you type. */
export function QuickAdd({ today, timezone, categories, onAdd }: Props) {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Importance | null>(null);
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);

  const parsed = useMemo(
    () => (text.trim() ? parseQuickAdd(text, { now: new Date(), timezone, categories }) : null),
    [text, timezone, categories],
  );
  const colorKey = parsed?.colorKey ?? picked ?? categories[0]?.colorKey;
  // One picked before midnight may be over by now.
  const day = pickedDate && pickedDate >= today ? pickedDate : null;
  const date = day ?? parsed?.date ?? today;
  const importance = parsed?.importance ?? chosen;

  async function submit() {
    if (!parsed?.title || !colorKey || busy) return;
    setBusy(true);
    const ok = await onAdd(date, {
      title: parsed.title,
      colorKey,
      ...(parsed.start ? { start: parsed.start, end: parsed.end ?? defaultEnd(parsed.start) } : {}),
      importance: importance ?? undefined,
      ongoing: parsed.ongoing,
    });
    setBusy(false);
    if (ok) {
      setText('');
      setChosen(null);
      setPickedDate(null);
    }
  }

  const adding = focused || Boolean(text);

  return (
    <View style={adding && styles.adding}>
      <View style={styles.inputRow}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder='Add a task, like "essay fri !high"'
          {...inputColors}
          accessibilityLabel="New task"
          returnKeyType="done"
          style={styles.input}
        />
        <DateButton value={date} today={today} picked={Boolean(day)} onPick={setPickedDate} />
        {text ? <Button label="Add" onPress={submit} busy={busy} disabled={!parsed?.title} style={styles.add} /> : null}
      </View>
      {day && !parsed?.title ? <Text style={styles.preview}>{dayLabel(date, today)}</Text> : null}
      {parsed?.title ? (
        <>
          <Text style={styles.preview}>
            {[
              dayLabel(date, today),
              parsed.start ? `${label(parsed.start)}–${label(parsed.end ?? defaultEnd(parsed.start))}` : 'no time',
              importance && `${importance} importance`,
              parsed.ongoing === undefined ? null : parsed.ongoing ? 'ongoing' : 'one-off',
              'goes to Google Calendar',
            ]
              .filter(Boolean)
              .join(' · ')}
            {parsed.unknownTag ? `  (#${parsed.unknownTag}?)` : ''}
          </Text>
          <ImportanceChoice value={importance} onChange={setChosen} />
        </>
      ) : null}
      {/* Only while adding: the rest of the time it's room for the list. */}
      {adding ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.chipScroller} contentContainerStyle={styles.chips}>
          {categories.map((c) => {
            const selected = c.colorKey === colorKey;
            const color = onNight(c.color);
            return (
              <Pressable
                key={c.colorKey}
                onPress={() => setPicked(c.colorKey)}
                disabled={Boolean(parsed?.colorKey)}
                hitSlop={{ top: 6, bottom: 6 }}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={[styles.chip, selected && { backgroundColor: `${color}33`, borderColor: color }]}
              >
                <View style={[styles.dot, { backgroundColor: color }]} />
                <Text style={styles.chipText}>{c.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  adding: { ...card, paddingHorizontal: 6, paddingVertical: 6, gap: 8 },
  inputRow: { flexDirection: 'row', gap: 6 },
  input: { ...input, flex: 1, minHeight: 44 },
  add: { paddingHorizontal: 20 },
  preview: type.note,
  // Room to tap above and below them, which has to be inside the scroller.
  chipScroller: { marginVertical: -6 },
  chips: { gap: 6, paddingVertical: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  dot: { width: 9, height: 9, borderRadius: 5 },
  chipText: { fontSize: 13, lineHeight: 18, color: colors.ink },
});
