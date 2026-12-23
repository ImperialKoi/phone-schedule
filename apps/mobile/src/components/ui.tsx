import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactElement, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type RefreshControlProps,
  type StyleProp,
  type SwitchProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useConfig } from '../config';
import { HEADERS } from '../scenes/headers';
import { card, colors, type } from '../theme';

/** A tab: the scene chosen for the lock screen at the top, and content that scrolls over it. `after` stays in place. */
export function Screen({ title, children, after, refreshControl }: { title?: string; children: ReactNode; after?: ReactNode; refreshControl?: ReactElement<RefreshControlProps> }) {
  const { config } = useConfig();
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <Image source={HEADERS[config?.scene ?? 'aurora'] ?? HEADERS.aurora} style={styles.scene} contentFit="cover" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
        {title ? (
          <Text style={[type.title, styles.title]} accessibilityRole="header">
            {title}
          </Text>
        ) : null}
        {children}
      </ScrollView>
      {after}
    </SafeAreaView>
  );
}

/** Instead of a tab's content: still loading, or why it couldn't be. */
export function Placeholder({ error, onRetry }: { error?: string | null; onRetry?: () => void }) {
  return (
    <SafeAreaView style={[styles.screen, styles.centered]}>
      {error ? (
        <>
          <Text style={[type.body, styles.centeredText]}>{error}</Text>
          {onRetry ? <Button label="Try again" onPress={onRetry} /> : null}
        </>
      ) : (
        <ActivityIndicator color={colors.done} />
      )}
    </SafeAreaView>
  );
}

/** Instead of a tab's content, before the phone knows the server. */
export function NotConnected() {
  return (
    <SafeAreaView style={[styles.screen, styles.centered]}>
      <Text style={type.title}>Connect to your list</Text>
      <Text style={[type.body, styles.centeredText, { color: colors.inkSoft }]}>Enter your server address and device token to get started.</Text>
      <Button label="Open Setup" onPress={() => router.navigate('/setup')} />
    </SafeAreaView>
  );
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  /** `quiet` for anything that isn't the main thing to do here. */
  kind?: 'main' | 'quiet' | 'danger';
  small?: boolean;
  busy?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Button({ label, onPress, kind = 'main', small, busy, disabled, accessibilityLabel, style }: ButtonProps) {
  const color = kind === 'main' ? colors.desk : kind === 'danger' ? colors.overdue : colors.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      hitSlop={small ? 8 : undefined}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: disabled || busy, busy }}
      style={({ pressed }) => [styles.button, small && styles.small, kind === 'main' && styles.main, (pressed || disabled) && styles.dimmed, style]}
    >
      {busy ? <ActivityIndicator color={color} size={20} /> : <Text style={[styles.buttonText, small && styles.smallText, { color }]}>{label}</Text>}
    </Pressable>
  );
}

export const Toggle = (props: SwitchProps) => <Switch trackColor={{ false: colors.chosen, true: colors.done }} thumbColor={colors.ink} {...props} />;

/** The card's padding, so that all of it can be tapped. */
const FOLD_EDGE = { top: card.paddingVertical, bottom: card.paddingVertical, left: card.paddingHorizontal, right: card.paddingHorizontal };

/** A card whose content is only there while it's open. `note` says how things stand without opening it. */
export function Fold({ title, note, alert, startOpen = false, children }: { title: string; note?: string; alert?: boolean; startOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <View style={card}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={FOLD_EDGE} style={styles.fold}>
        <Text style={[type.body, styles.foldTitle]}>
          {title}
          {note ? <Text style={[type.note, alert && { color: colors.overdue }]}>{`   ${note}`}</Text> : null}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.inkSoft} />
      </Pressable>
      {open ? <View style={styles.foldBody}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.desk },
  scene: { position: 'absolute', top: 0, left: 0, right: 0, aspectRatio: 824 / 320 },
  content: { padding: 14, gap: 12, paddingBottom: 32 },
  title: { marginBottom: 10 },
  centered: { alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 32 },
  centeredText: { textAlign: 'center' },
  button: { minHeight: 44, borderRadius: 12, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.field },
  main: { backgroundColor: colors.done },
  small: { minHeight: 32, borderRadius: 10, paddingHorizontal: 12 },
  dimmed: { opacity: 0.5 },
  buttonText: { fontSize: 15, fontWeight: '600' },
  smallText: { fontSize: 13 },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  foldTitle: { flex: 1, fontWeight: '600' },
  foldBody: { marginTop: 10, gap: 10 },
});
