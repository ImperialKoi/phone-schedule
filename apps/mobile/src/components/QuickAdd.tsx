import type { CategoryOption } from '@reminder/shared';
import { monthDay, shortWeekday } from '@reminder/shared';
import { defaultEnd, parseQuickAdd } from '@reminder/shared/quick-add';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NewTask } from '../api';
import { card, colors, fonts } from '../theme';

interface Props {
  viewDate: string;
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

/** Type "gym 6pm #health": the time and category are worked out as you type. */
export function QuickAdd({ viewDate, today, timezone, categories, onAdd }: Props) {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(
    () => (text.trim() ? parseQuickAdd(text, { now: new Date(), timezone, categories }) : null),
    [text, timezone, categories],
  );
  const colorKey = parsed?.colorKey ?? picked ?? categories[0]?.colorKey;
  const date = parsed?.date ?? viewDate;

  async function submit() {
    if (!parsed?.title || !colorKey || busy) return;
    setBusy(true);
    const ok = await onAdd(date, {
      title: parsed.title,
      colorKey,
      ...(parsed.start ? { start: parsed.start, end: parsed.end ?? defaultEnd(parsed.start) } : {}),
    });
    setBusy(false);
    if (ok) setText('');
  }

  return (
    <View style={styles.card}>
      <View style={styles.inputRow}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          placeholder='Add a task: "gym 6pm #health"'
          placeholderTextColor={colors.inkFaded}
          returnKeyType="done"
          style={styles.input}
        />
        <Pressable onPress={submit} disabled={!parsed?.title || busy} style={[styles.add, (!parsed?.title || busy) && { opacity: 0.4 }]}>
          {busy ? <ActivityIndicator color={colors.paper} /> : <Text style={styles.addText}>Add</Text>}
        </Pressable>
      </View>
      {parsed?.title ? (
        <Text style={styles.preview}>
          {date === today ? 'Today' : `${shortWeekday(date)} ${monthDay(date).split(' ')[1]}`} ·{' '}
          {parsed.start ? `${label(parsed.start)}–${label(parsed.end ?? defaultEnd(parsed.start))}` : 'no time'} · goes to Google Calendar
          {parsed.unknownTag ? `  (#${parsed.unknownTag}?)` : ''}
        </Text>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {categories.map((c) => {
          const active = c.colorKey === colorKey;
          return (
            <Pressable
              key={c.colorKey}
              onPress={() => setPicked(c.colorKey)}
              disabled={Boolean(parsed?.colorKey)}
              style={[styles.chip, active && { backgroundColor: `${c.color}33`, borderColor: c.color }]}
            >
              <View style={[styles.dot, { backgroundColor: c.color }]} />
              <Text style={styles.chipText}>{c.name}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...card, padding: 12, gap: 8 },
  inputRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 16,
    color: colors.ink,
  },
  add: { backgroundColor: colors.ink, borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' },
  addText: { color: colors.paper, fontWeight: '600', fontSize: 16 },
  preview: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft },
  chips: { gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  dot: { width: 9, height: 9, borderRadius: 5 },
  chipText: { fontFamily: fonts.type, fontSize: 12, color: colors.ink },
});
