import { Ionicons } from '@expo/vector-icons';
import { defaultUpcoming, describeColorKey, type CategorySetting, type Importance, type SettingsPayload, type UpcomingMode } from '@reminder/shared';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSettings, saveCategories } from '../../src/api';
import { ImportanceChoice, TypeChoice } from '../../src/components/Choices';
import { isConfigured, useConfig } from '../../src/config';
import { card, colors, fonts } from '../../src/theme';
import { refreshWallpaper } from '../../src/wallpaper';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface Row {
  colorKey: string;
  color: string;
  /** Google's name for the colour ("Blueberry"), or the calendar's name. */
  colorName: string;
  /** The owner's name for it. Empty: the colour's own name. */
  custom: string;
  onWallpaper: boolean;
  /** Null: worked out for each task (see `classify`). */
  importance: Importance | null;
  ongoing: boolean | null;
  /** Absent until chosen: worked out from the name (see `defaultUpcoming`). */
  upcoming?: UpcomingMode;
}

function rowsFrom(payload: SettingsPayload): Row[] {
  const saved = new Map(payload.settings.categories.map((c) => [c.colorKey, c]));
  return payload.categories.map((c) => ({
    colorKey: c.colorKey,
    color: c.color,
    colorName: describeColorKey(c.colorKey, payload.calendars).name,
    custom: saved.get(c.colorKey)?.name ?? '',
    onWallpaper: saved.get(c.colorKey)?.onWallpaper ?? true,
    importance: saved.get(c.colorKey)?.importance ?? null,
    ongoing: saved.get(c.colorKey)?.ongoing ?? null,
    upcoming: saved.get(c.colorKey)?.upcoming,
  }));
}

export default function CategoriesScreen() {
  const { config } = useConfig();
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const savedRows = useMemo(() => (data ? rowsFrom(data) : []), [data]);
  const dirty = JSON.stringify(rows) !== JSON.stringify(savedRows);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // Named colours and the ones of tasks on the list, from what's saved,
  // so a row doesn't disappear while its name is being cleared.
  const relevant = useMemo(
    () => new Set([...(data?.settings.categories.filter((c) => c.name.trim()).map((c) => c.colorKey) ?? []), ...(data?.inUse ?? [])]),
    [data],
  );

  const load = useCallback(async () => {
    if (!config || !isConfigured(config)) return;
    try {
      const res = await getSettings(config);
      if (dirtyRef.current) return; // edited while loading
      setData(res);
      setRows(rowsFrom(res));
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  }, [config]);

  // Pick up changes made on the web, but never over unsaved ones.
  useFocusEffect(
    useCallback(() => {
      if (!dirtyRef.current) load();
    }, [load]),
  );

  useEffect(() => {
    if (!justSaved) return;
    const t = setTimeout(() => setJustSaved(false), 2500);
    return () => clearTimeout(t);
  }, [justSaved]);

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

  const filtered = relevant.size ? rows.filter((r) => relevant.has(r.colorKey) || r.custom.trim()) : rows;
  const visible = showAll ? rows : filtered;
  const hiddenCount = rows.length - filtered.length;

  const edit = (r: Row, change: Partial<Row>) => setRows(rows.map((x) => (x === r ? { ...x, ...change } : x)));
  /** Swaps a row with its neighbour as shown, skipping hidden colours in between. */
  const swap = (a: Row, b: Row | undefined) => {
    if (b) setRows(rows.map((x) => (x === a ? b : x === b ? a : x)));
  };

  async function save() {
    if (!config) return;
    setSaving(true);
    const categories: CategorySetting[] = rows.map((r, order) => ({
      colorKey: r.colorKey,
      name: r.custom.trim(),
      order,
      onWallpaper: r.onWallpaper,
      importance: r.importance,
      ongoing: r.ongoing,
      upcoming: r.upcoming,
    }));
    try {
      const res = await saveCategories(config, categories);
      setData(res);
      setRows(rowsFrom(res));
      setJustSaved(true);
      refreshWallpaper('change').catch(() => {});
    } catch (e) {
      Alert.alert('Could not save', message(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Categories</Text>
        <Text style={styles.note}>Name the Google Calendar colours you use. The order here is the order of the buttons when you add a task.</Text>

        <View style={[card, { paddingVertical: 4 }]}>
          {visible.map((r, i) => {
            const name = r.custom.trim() || r.colorName;
            return (
              <View key={r.colorKey} style={[styles.row, i > 0 && styles.divider]}>
                <View style={styles.rowHead}>
                  <View style={[styles.swatch, { backgroundColor: r.color }]} />
                  <Text style={styles.colorName} numberOfLines={1}>
                    {r.colorKey.startsWith('calendar:') ? `Calendar colour · ${r.colorName}` : r.colorName}
                  </Text>
                  <MoveButton icon="chevron-up" label={`Move ${name} up`} disabled={i === 0} onPress={() => swap(r, visible[i - 1])} />
                  <MoveButton icon="chevron-down" label={`Move ${name} down`} disabled={i === visible.length - 1} onPress={() => swap(r, visible[i + 1])} />
                </View>
                <TextInput
                  value={r.custom}
                  onChangeText={(custom) => edit(r, { custom })}
                  placeholder={r.colorName}
                  placeholderTextColor={colors.inkFaded}
                  accessibilityLabel={`Name for ${r.colorName}`}
                  maxLength={40}
                  returnKeyType="done"
                  style={styles.input}
                />
                <View style={styles.switchRow}>
                  <Text style={styles.label}>On the lock screen</Text>
                  <Switch
                    value={r.onWallpaper}
                    onValueChange={(onWallpaper) => edit(r, { onWallpaper })}
                    accessibilityLabel={`Show ${name} on the lock screen`}
                  />
                </View>
                <View style={styles.switchRow}>
                  <Text style={styles.label}>Show only the next one</Text>
                  <Switch
                    value={(r.upcoming ?? defaultUpcoming(name)) === 'once'}
                    onValueChange={(once) => edit(r, { upcoming: once ? 'once' : 'normal' })}
                    accessibilityLabel={`Show only the next ${name} task of each name`}
                  />
                </View>
                <ImportanceChoice value={r.importance} onChange={(importance) => edit(r, { importance })} />
                <TypeChoice label="Tasks are" value={r.ongoing} onChange={(ongoing) => edit(r, { ongoing })} />
              </View>
            );
          })}
          {hiddenCount > 0 ? (
            <Pressable onPress={() => setShowAll(!showAll)} hitSlop={8} style={[styles.toggle, styles.divider]}>
              <Text style={styles.link}>{showAll ? 'Show only colours in use' : `Show every colour (${hiddenCount} more)`}</Text>
            </Pressable>
          ) : null}
        </View>

        <Text style={styles.note}>
          A task&apos;s priority comes from its importance and the time left. Ticking off an ongoing task only clears it for the day, until the
          day before it&apos;s due. Auto decides from each task&apos;s title and category. To choose for a single task, long-press it on the Today
          tab.
          {'\n\n'}&quot;Show only the next one&quot; lists tasks with the same name once, for weekly things like clubs.
        </Text>
      </ScrollView>

      {dirty ? (
        <View style={styles.saveBar}>
          <Text style={[styles.note, { flex: 1 }]}>Unsaved changes</Text>
          <Pressable onPress={() => setRows(savedRows)} disabled={saving} hitSlop={8}>
            <Text style={styles.link}>Discard</Text>
          </Pressable>
          <Pressable style={[styles.button, saving && { opacity: 0.5 }]} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color={colors.paper} /> : <Text style={styles.buttonText}>Save</Text>}
          </Pressable>
        </View>
      ) : justSaved ? (
        <View style={styles.saveBar}>
          <Text style={[styles.note, { paddingVertical: 11 }]}>✓ Saved</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function MoveButton({ icon, label, disabled, onPress }: { icon: 'chevron-up' | 'chevron-down'; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={4} accessibilityLabel={label} style={styles.move}>
      <Ionicons name={icon} size={18} color={disabled ? colors.line : colors.inkSoft} />
    </Pressable>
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
  title: { fontFamily: fonts.handBold, fontSize: 40, lineHeight: 50, color: colors.ink },
  note: { fontSize: 13, color: colors.inkSoft, lineHeight: 18 },
  row: { paddingVertical: 12, gap: 8 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatch: { width: 16, height: 16, borderRadius: 4 },
  colorName: { flex: 1, fontFamily: fonts.type, fontSize: 13, color: colors.inkSoft },
  move: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.desk },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 16,
    color: colors.ink,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft },
  toggle: { paddingVertical: 12 },
  link: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft, textDecorationLine: 'underline' },
  saveBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: colors.paper,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  emptyTitle: { fontFamily: fonts.handBold, fontSize: 28, color: colors.ink },
  emptyBody: { fontSize: 15, color: colors.inkSoft, textAlign: 'center' },
  button: { backgroundColor: colors.ink, borderRadius: 999, paddingHorizontal: 22, paddingVertical: 11 },
  buttonText: { color: colors.paper, fontWeight: '600' },
});
