import type { Importance } from '@reminder/shared';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../theme';
import { Segmented } from './Segmented';

const IMPORTANCE = { auto: 'Auto', high: 'High', medium: 'Medium', low: 'Low' };
const TYPE = { auto: 'Auto', ongoing: 'Ongoing', once: 'One-off' };

/** Null is "Auto": worked out from the task and its category. */
export function ImportanceChoice({ value, onChange }: { value: Importance | null; onChange: (value: Importance | null) => void }) {
  return (
    <View>
      <Text style={styles.label}>Importance</Text>
      <Segmented
        options={['auto', 'high', 'medium', 'low'] as const}
        value={value ?? 'auto'}
        format={(v) => IMPORTANCE[v]}
        onChange={(v) => onChange(v === 'auto' ? null : v)}
      />
    </View>
  );
}

/** Whether a task is worked on over several days. Null is "Auto". */
export function TypeChoice({ label, value, onChange }: { label: string; value: boolean | null; onChange: (ongoing: boolean | null) => void }) {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <Segmented
        options={['auto', 'ongoing', 'once'] as const}
        value={value === null ? 'auto' : value ? 'ongoing' : 'once'}
        format={(v) => TYPE[v]}
        onChange={(v) => onChange(v === 'auto' ? null : v === 'ongoing')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.type, fontSize: 12, color: colors.inkSoft },
});
