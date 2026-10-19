import { useUpdates } from 'expo-updates';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { colors, fonts } from '../theme';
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
    backgroundColor: colors.highlight,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  text: { fontFamily: fonts.handBold, fontSize: 18, color: colors.ink },
  link: { fontFamily: fonts.type, fontSize: 12, color: colors.ink, textDecorationLine: 'underline' },
});
