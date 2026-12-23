import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useUpdates } from 'expo-updates';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { askForNotifications, syncAlarms } from '../../src/alarms';
import { isConfigured, loadConfig } from '../../src/config';
import { colors, fonts } from '../../src/theme';
import { checkForAppUpdate, restartIntoUpdate } from '../../src/updates';
import { refreshWallpaper } from '../../src/wallpaper';
import { ensureScheduled } from '../../src/wallpaperTask';

/** Away for this long, nobody minds the app restarting into a new version when they're back. Sooner, a banner offers it. */
const AWAY_MS = 5 * 60_000;

function refresh() {
  refreshWallpaper('app').catch(() => {});
  syncAlarms().catch(() => {});
}

export default function TabsLayout() {
  const { isUpdatePending } = useUpdates();
  const pending = useRef(isUpdatePending);
  pending.current = isUpdatePending;

  // Refresh the lock screen and the alarms whenever the app comes to the front,
  // and check for a new version of it (expo-updates does that itself at launch).
  useEffect(() => {
    loadConfig().then((c) => {
      if (!isConfigured(c)) return;
      ensureScheduled(c.autoUpdate, c.intervalMin).catch(() => {});
      // For phones connected before there were alarms. Android stops asking after two refusals.
      if (c.alarms) askForNotifications().catch(() => {});
    });
    refresh();
    let leftAt = Infinity;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt = Date.now();
      if (state !== 'active') return;
      if (pending.current && Date.now() - leftAt > AWAY_MS) {
        restartIntoUpdate().catch(refresh);
        return;
      }
      refresh();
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
