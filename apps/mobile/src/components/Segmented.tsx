import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

export function Segmented<T extends string | number>({
  options,
  value,
  format,
  onChange,
}: {
  options: readonly T[];
  value: T;
  format: (v: T) => string;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.segmented} accessibilityRole="radiogroup">
      {options.map((o) => {
        const selected = o === value;
        return (
          <Pressable
            key={String(o)}
            onPress={() => onChange(o)}
            hitSlop={{ top: 6, bottom: 6 }}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={[styles.segment, selected && styles.selected]}
          >
            <Text style={[styles.text, selected && styles.selectedText]}>{format(o)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  segmented: { flexDirection: 'row', backgroundColor: colors.field, borderRadius: 12, padding: 3, marginTop: 5 },
  segment: { flex: 1, paddingVertical: 7, borderRadius: 9, alignItems: 'center' },
  selected: { backgroundColor: colors.chosen },
  text: { fontSize: 14, lineHeight: 19, color: colors.inkSoft },
  selectedText: { color: colors.ink, fontWeight: '600' },
});
