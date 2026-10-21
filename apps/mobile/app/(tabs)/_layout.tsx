import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { isConfigured, loadConfig } from '../../src/config';
import { colors, fonts } from '../../src/theme';
import { checkForAppUpdate } from '../../src/updates';
import { refreshWallpaper } from '../../src/wallpaper';
import { ensureScheduled } from '../../src/wallpaperTask';

export default function TabsLayout() {
  // Check for a new lock screen whenever the app comes to the front, and for a
  // new version of the app (expo-updates already checks by itself at launch).
  useEffect(() => {
    loadConfig().then((c) => {
      if (isConfigured(c)) ensureScheduled(c.autoUpdate, c.intervalMin).catch(() => {});
    });
    refreshWallpaper('app').catch(() => {});
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      refreshWallpaper('app').catch(() => {});
      checkForAppUpdate().catch(() => {});
    });
    return () => sub.remove();
  }, []);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.inkFaded,
        tabBarStyle: { backgroundColor: colors.paper, borderTopColor: colors.line },
        tabBarLabelStyle: { fontFamily: fonts.type, fontSize: 12 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Today', tabBarIcon: ({ color, size }) => <Ionicons name="checkbox-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="wallpaper"
        options={{ title: 'Lock screen', tabBarIcon: ({ color, size }) => <Ionicons name="phone-portrait-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="categories"
        options={{ title: 'Categories', tabBarIcon: ({ color, size }) => <Ionicons name="color-palette-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="setup"
        options={{ title: 'Setup', tabBarIcon: ({ color, size }) => <Ionicons name="settings-outline" color={color as string} size={size} /> }}
      />
    </Tabs>
  );
}
