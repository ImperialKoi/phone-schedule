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
import { colors, type } from '../theme';

/** Snow, lit by the aurora and the cabin's windows. */
const SNOW = [colors.ink, colors.inkSoft, colors.ink, colors.done, colors.ink, colors.now];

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
    ],
  }));
  return <Animated.View style={[styles.piece, { backgroundColor: SNOW[index % SNOW.length] }, style]} />;
}

/** The "all done" moment, for a day with nothing left that's due. */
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
        <Text style={styles.body}>Everything for today is finished.</Text>
        {streak > 1 ? <Text style={styles.streak}>{streak}-day streak</Text> : null}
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
    backgroundColor: 'rgba(8, 15, 30, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  burst: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  piece: { position: 'absolute', width: 9, height: 9, borderRadius: 5 },
  card: { maxWidth: '86%', backgroundColor: colors.paper, borderRadius: 20, paddingVertical: 26, paddingHorizontal: 34, alignItems: 'center' },
  title: { ...type.title, fontSize: 34, lineHeight: 42, color: colors.done },
  body: { ...type.body, marginTop: 2, textAlign: 'center' },
  streak: { ...type.note, marginTop: 8 },
});
