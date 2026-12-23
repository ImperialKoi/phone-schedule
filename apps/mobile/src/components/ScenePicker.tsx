import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SCENES } from '../scenes';
import { THUMBNAILS } from '../scenes/thumbnails';
import { colors } from '../theme';

/** Null is the image the server draws: the paper, or an uploaded background. */
export function ScenePicker({ value, onChange, disabled }: { value: string | null; onChange: (scene: string | null) => void; disabled?: boolean }) {
  const options = [{ id: null, name: 'Paper' }, ...SCENES];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.scroll}>
      {options.map(({ id, name }) => {
        const selected = id === value;
        return (
          <Pressable
            key={name}
            onPress={() => onChange(id)}
            disabled={disabled || selected}
            style={styles.option}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
          >
            <View style={[styles.frame, selected && styles.frameSelected]}>
              <Image source={THUMBNAILS[id ?? 'paper']} style={styles.image} contentFit="cover" />
            </View>
            <Text style={[styles.name, selected && styles.nameSelected]} numberOfLines={1}>
              {name}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Reaches the card's edges, so it's clear there's more to the side.
  scroll: { marginHorizontal: -14 },
  row: { paddingHorizontal: 11, gap: 6 },
  option: { width: 84, alignItems: 'center', gap: 3 },
  frame: { width: 84, aspectRatio: 9 / 20, borderRadius: 15, borderWidth: 2, borderColor: 'transparent', padding: 3 },
  frameSelected: { borderColor: colors.done },
  image: { flex: 1, borderRadius: 10, backgroundColor: colors.field },
  name: { fontSize: 12, lineHeight: 16, color: colors.inkSoft },
  nameSelected: { fontWeight: '600', color: colors.ink },
});
