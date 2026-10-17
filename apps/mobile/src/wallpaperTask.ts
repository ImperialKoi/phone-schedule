// Imported once from the root layout so the task is defined at startup, as
// Expo requires, including when Android wakes the app only to run it.
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { refreshWallpaper } from './wallpaper';

export const REFRESH_TASK = 'refresh-lock-screen';

TaskManager.defineTask(REFRESH_TASK, async () => {
  const result = await refreshWallpaper('background').catch(() => 'error' as const);
  return result === 'error' ? BackgroundTask.BackgroundTaskResult.Failed : BackgroundTask.BackgroundTaskResult.Success;
});

/** (Re)schedules the periodic refresh. Android runs it at most every 15 minutes. */
export async function scheduleRefresh(enabled: boolean, intervalMin: number): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(REFRESH_TASK)) await BackgroundTask.unregisterTaskAsync(REFRESH_TASK);
  if (enabled) await BackgroundTask.registerTaskAsync(REFRESH_TASK, { minimumInterval: Math.max(15, intervalMin) });
}

/** Restores the schedule if it was lost (app data cleared, reinstall) while auto-update is on. */
export async function ensureScheduled(enabled: boolean, intervalMin: number): Promise<void> {
  if (enabled && !(await TaskManager.isTaskRegisteredAsync(REFRESH_TASK))) await scheduleRefresh(true, intervalMin);
}

export async function refreshSchedule(): Promise<{ available: boolean; registered: boolean }> {
  const [status, registered] = await Promise.all([BackgroundTask.getStatusAsync(), TaskManager.isTaskRegisteredAsync(REFRESH_TASK)]);
  return { available: status === BackgroundTask.BackgroundTaskStatus.Available, registered };
}
