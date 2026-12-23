// Imported once from the root layout so the task is defined at startup, as
// Expo requires, including when Android wakes the app only to run it.
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { TaskAlarms } from '../modules/task-alarms';
import { syncAlarms } from './alarms';
import { loadConfig } from './config';
import { checkForAppUpdate } from './updates';
import { refreshWallpaper } from './wallpaper';

export const REFRESH_TASK = 'refresh-lock-screen';

/**
 * Refreshes the lock screen and the alarms, and downloads a new version of the
 * app if there is one. Each still runs when another fails.
 */
TaskManager.defineTask(REFRESH_TASK, async () => {
  const [wallpaper, alarms] = await Promise.allSettled([refreshWallpaper('background'), syncAlarms(), checkForAppUpdate()]);
  const failed = wallpaper.status === 'rejected' || wallpaper.value === 'error' || alarms.status === 'rejected';
  return failed ? BackgroundTask.BackgroundTaskResult.Failed : BackgroundTask.BackgroundTaskResult.Success;
});

/** The task also keeps the alarms up to date, so it's needed when either is on. */
const needed = async (autoUpdate: boolean) => autoUpdate || (TaskAlarms.available && (await loadConfig()).alarms);

/** (Re)schedules the periodic refresh. Android runs it at most every 15 minutes. */
export async function scheduleRefresh(autoUpdate: boolean, intervalMin: number): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(REFRESH_TASK)) await BackgroundTask.unregisterTaskAsync(REFRESH_TASK);
  if (await needed(autoUpdate)) await BackgroundTask.registerTaskAsync(REFRESH_TASK, { minimumInterval: Math.max(15, intervalMin) });
}

/** Restores the schedule if it was lost (app data cleared, reinstall) while something needs it. */
export async function ensureScheduled(autoUpdate: boolean, intervalMin: number): Promise<void> {
  if ((await needed(autoUpdate)) && !(await TaskManager.isTaskRegisteredAsync(REFRESH_TASK))) await scheduleRefresh(autoUpdate, intervalMin);
}

/** Whether the lock screen's own refresh is scheduled: the task may be running only for the alarms. */
export async function refreshSchedule(): Promise<{ available: boolean; registered: boolean }> {
  const [status, registered, config] = await Promise.all([
    BackgroundTask.getStatusAsync(),
    TaskManager.isTaskRegisteredAsync(REFRESH_TASK),
    loadConfig(),
  ]);
  return { available: status === BackgroundTask.BackgroundTaskStatus.Available, registered: registered && config.autoUpdate };
}
