import { useUpdates } from 'expo-updates';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { colors, type } from '../theme';
import { restartIntoUpdate } from '../updates';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Shown once a new version of the app has downloaded. Tapping it restarts into that version. */
export function UpdateBanner() {
  const { isUpdatePending } = useUpdates();
  if (!isUpdatePending) return null;
  return (
    <Pressable
      style={styles.banner}
      onPress={() => restartIntoUpdate().catch((e) => Alert.alert('Could not restart', message(e)))}
      accessibilityRole="button"
    >
      <Text style={styles.text}>A new version is ready</Text>
      <Text style={styles.link}>Restart</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.field,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  text: type.body,
  link: { ...type.body, fontWeight: '600', color: colors.now },
});
