import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { WallpaperTarget } from '../modules/lockscreen-wallpaper';

export interface AppConfig {
  /** The web app, e.g. https://reminder.vercel.app */
  serverUrl: string;
  /** DEVICE_TOKEN from the server. */
  token: string;
  target: WallpaperTarget;
  /** The animated scene behind the list (see src/scenes), or null for the image the server draws. */
  scene: string | null;
  /** Keep a still picture of the scene on the lock screen, for phones that don't show animated wallpapers there. */
  lockStill: boolean;
  /** Show the list on the home screen too. */
  listOnHome: boolean;
  autoUpdate: boolean;
  intervalMin: 15 | 30 | 60;
  /** A notification and an alarm before each task with a time. */
  alarms: boolean;
}

export const DEFAULT_CONFIG: AppConfig = { serverUrl: '', token: '', target: 'lock', scene: null, lockStill: false, listOnHome: false, autoUpdate: true, intervalMin: 15, alarms: true };

const KEY = 'app-config';

/** Also used by the background task, which runs without React. */
export async function loadConfig(): Promise<AppConfig> {
  const raw = await SecureStore.getItemAsync(KEY);
  if (!raw) return { ...DEFAULT_CONFIG };
  try {
    return { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<AppConfig>) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveConfig(config: AppConfig): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(config));
}

export const isConfigured = (c: AppConfig) => Boolean(c.serverUrl && c.token);

export const normalizeUrl = (url: string) => url.trim().replace(/\/+$/, '');

interface ConfigContextValue {
  config: AppConfig | null;
  update: (change: Partial<AppConfig>) => Promise<AppConfig>;
}

const ConfigContext = createContext<ConfigContextValue>({ config: null, update: async () => DEFAULT_CONFIG });

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  useEffect(() => {
    loadConfig().then(setConfig);
  }, []);
  const update = useCallback(async (change: Partial<AppConfig>) => {
    const next = { ...(await loadConfig()), ...change };
    await saveConfig(next);
    setConfig(next);
    return next;
  }, []);
  return <ConfigContext.Provider value={{ config, update }}>{children}</ConfigContext.Provider>;
}

export const useConfig = () => useContext(ConfigContext);
