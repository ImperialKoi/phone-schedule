import Ionicons from '@expo/vector-icons/Ionicons';
import { defaultUpcoming, describeColorKey, type CategorySetting, type Importance, type SettingsPayload, type UpcomingMode } from '@reminder/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { getSettings, saveCategories } from '../../src/api';
import { ImportanceChoice, TypeChoice } from '../../src/components/Choices';
import { Button, NotConnected, Placeholder, Screen, Toggle } from '../../src/components/ui';
import { isConfigured, useConfig } from '../../src/config';
import { card, colors, input, inputColors, onNight, type } from '../../src/theme';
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

/** What's been chosen for a category, for its closed row. */
function summary(r: Row, name: string): string {
  return (
    [
      r.importance && `${r.importance} importance`,
      r.ongoing === null ? null : r.ongoing ? 'ongoing' : 'one-off',
      (r.upcoming ?? defaultUpcoming(name)) === 'once' && 'next one only',
      !r.onWallpaper && 'not on the lock screen',
    ]
      .filter(Boolean)
      .join(' · ') || 'automatic'
  );
}

export default function CategoriesScreen() {
  const { config } = useConfig();
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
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

  if (!config) return <Placeholder />;
  if (!isConfigured(config)) return <NotConnected />;
  if (!data) return <Placeholder error={error} onRetry={load} />;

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
    <Screen
      title="Categories"
      after={
        dirty ? (
          <View style={styles.saveBar}>
            <Text style={[type.note, styles.grow]}>Unsaved changes</Text>
            <Button kind="quiet" label="Discard" onPress={() => setRows(savedRows)} disabled={saving} />
            <Button label="Save" onPress={save} busy={saving} />
          </View>
        ) : justSaved ? (
          <View style={styles.saveBar} accessibilityLiveRegion="polite">
            <Text style={styles.saved}>✓ Saved</Text>
          </View>
        ) : null
      }
    >
      <Text style={type.note}>Name the Google Calendar colours you use. The order here is the order of the buttons when you add a task.</Text>

      <View style={[card, styles.list]}>
        {visible.map((r, i) => {
          const name = r.custom.trim() || r.colorName;
          const open = r.colorKey === openKey;
          return (
            <View key={r.colorKey} style={i > 0 && styles.divider}>
              <Pressable
                onPress={() => setOpenKey(open ? null : r.colorKey)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                style={({ pressed }) => [styles.head, pressed && { opacity: 0.6 }]}
              >
                <View style={[styles.swatch, { backgroundColor: onNight(r.color) }]} />
                <View style={styles.grow}>
                  <Text style={type.body} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text style={type.note}>{summary(r, name)}</Text>
                </View>
                <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.inkSoft} />
              </Pressable>

              {open ? (
                <View style={styles.settings}>
                  <View>
                    <Text style={type.note}>
                      {r.colorKey.startsWith('calendar:') ? `Name for the calendar “${r.colorName}”` : `Name for ${r.colorName}`}
                    </Text>
                    <TextInput
                      value={r.custom}
                      onChangeText={(custom) => edit(r, { custom })}
                      placeholder={r.colorName}
                      {...inputColors}
                      accessibilityLabel={`Name for ${r.colorName}`}
                      maxLength={40}
                      returnKeyType="done"
                      style={styles.input}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={[type.body, styles.grow]}>On the lock screen</Text>
                    <Toggle
                      value={r.onWallpaper}
                      onValueChange={(onWallpaper) => edit(r, { onWallpaper })}
                      accessibilityLabel={`Show ${name} on the lock screen`}
                    />
                  </View>
                  <View style={styles.switchRow}>
                    <Text style={[type.body, styles.grow]}>Show only the next one</Text>
                    <Toggle
                      value={(r.upcoming ?? defaultUpcoming(name)) === 'once'}
                      onValueChange={(once) => edit(r, { upcoming: once ? 'once' : 'normal' })}
                      accessibilityLabel={`Show only the next ${name} task of each name`}
                    />
                  </View>
                  <ImportanceChoice value={r.importance} onChange={(importance) => edit(r, { importance })} />
                  <TypeChoice label="Tasks are" value={r.ongoing} onChange={(ongoing) => edit(r, { ongoing })} />
                  <View style={styles.switchRow}>
                    <Button small kind="quiet" label="Move up" accessibilityLabel={`Move ${name} up`} disabled={i === 0} onPress={() => swap(r, visible[i - 1])} style={styles.grow} />
                    <Button
                      small
                      kind="quiet"
                      label="Move down"
                      accessibilityLabel={`Move ${name} down`}
                      disabled={i === visible.length - 1}
                      onPress={() => swap(r, visible[i + 1])}
                      style={styles.grow}
                    />
                  </View>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      {hiddenCount > 0 ? (
        <Button small kind="quiet" label={showAll ? 'Show only colours in use' : `Show every colour (${hiddenCount} more)`} onPress={() => setShowAll(!showAll)} />
      ) : null}

      <Text style={type.note}>
        A task&apos;s priority comes from its importance and the time left. Ticking off an ongoing task only clears it for the day, until the day
        before it&apos;s due. Automatic decides from each task&apos;s title and category. To choose for a single task, hold it on the Today tab.
        {'\n\n'}&quot;Show only the next one&quot; lists tasks with the same name once, for weekly things like clubs.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  list: { paddingVertical: 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  settings: { gap: 10, paddingBottom: 14 },
  input: { ...input, marginTop: 5 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  saveBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 5,
    backgroundColor: colors.paper,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  saved: { ...type.body, fontWeight: '600', lineHeight: 44, color: colors.done },
});
