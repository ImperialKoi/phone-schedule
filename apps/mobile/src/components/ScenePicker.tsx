import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SCENES } from '../scenes';
import { THUMBNAILS } from '../scenes/thumbnails';
import { colors, fonts } from '../theme';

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
  scroll: { marginHorizontal: -16, marginTop: 10 },
  row: { paddingHorizontal: 16, gap: 10 },
  option: { width: 84, alignItems: 'center', gap: 4 },
  frame: { width: 84, aspectRatio: 9 / 20, borderRadius: 14, borderWidth: 3, borderColor: 'transparent', padding: 2 },
  frameSelected: { borderColor: colors.ink },
  image: { flex: 1, borderRadius: 9, backgroundColor: colors.desk },
  name: { fontFamily: fonts.type, fontSize: 11, color: colors.inkSoft },
  nameSelected: { fontFamily: fonts.typeBold, color: colors.ink },
});
