// Defines the background refresh task. Must run at startup, before anything else.
import '../src/wallpaperTask';

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Appearance } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ConfigProvider } from '../src/config';
import { colors } from '../src/theme';

// app.json still says light, and changing that takes a new APK. This is what Android's own dialogs go by.
Appearance.setColorScheme('dark');

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.desk }}>
      <SafeAreaProvider>
        <ConfigProvider>
          <StatusBar style="light" />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.desk } }} />
        </ConfigProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
