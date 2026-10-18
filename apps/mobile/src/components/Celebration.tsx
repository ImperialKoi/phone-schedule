import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { colors, fonts } from '../theme';

const CONFETTI = ['#7986CB', '#33B679', '#F6BF26', '#E67C73', '#039BE5', '#8E24AA'];

function Piece({ index }: { index: number }) {
  const angle = useMemo(() => (index / 28) * Math.PI * 2 + Math.random() * 0.4, [index]);
  const distance = useMemo(() => 120 + Math.random() * 140, []);
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withDelay(Math.random() * 120, withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }));
  }, [progress]);
  const style = useAnimatedStyle(() => ({
    opacity: 1 - progress.value * 0.9,
    transform: [
      { translateX: Math.cos(angle) * distance * progress.value },
      // Drifts down as it flies out.
      { translateY: Math.sin(angle) * distance * progress.value + 90 * progress.value * progress.value },
      { rotate: `${progress.value * 540}deg` },
    ],
  }));
  return <Animated.View style={[styles.piece, { backgroundColor: CONFETTI[index % CONFETTI.length] }, style]} />;
}

/** The "all done" moment shown before the list moves on to tomorrow. */
export function Celebration({ streak }: { streak: number }) {
  return (
    <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.backdrop} accessibilityLiveRegion="polite">
      <View style={styles.burst} pointerEvents="none">
        {Array.from({ length: 28 }, (_, i) => (
          <Piece key={i} index={i} />
        ))}
      </View>
      <Animated.View entering={ZoomIn.springify().damping(11)} style={styles.card}>
        <Text style={styles.title}>All done!</Text>
        <Text style={styles.body}>Everything on today&apos;s list is finished.</Text>
        {streak > 1 ? <Text style={styles.streak}>{streak}-day streak</Text> : null}
        <Text style={styles.footer}>Here&apos;s tomorrow…</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(241, 238, 230, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  burst: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  piece: { position: 'absolute', width: 9, height: 14, borderRadius: 2 },
  card: {
    maxWidth: '86%',
    backgroundColor: colors.paper,
    borderRadius: 22,
    paddingVertical: 28,
    paddingHorizontal: 36,
    alignItems: 'center',
    transform: [{ rotate: '-1.5deg' }],
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 6,
  },
  title: { fontFamily: fonts.handBold, fontSize: 46, color: colors.done },
  body: { fontFamily: fonts.hand, fontSize: 18, color: colors.ink, marginTop: 4, textAlign: 'center' },
  streak: { fontFamily: fonts.type, fontSize: 14, color: colors.inkSoft, marginTop: 10 },
  footer: { fontFamily: fonts.type, fontSize: 12, color: colors.inkFaded, marginTop: 14 },
});
