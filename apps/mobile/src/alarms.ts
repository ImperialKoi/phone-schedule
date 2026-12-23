import { formatTime, type FocusPayload } from '@reminder/shared';
import { PermissionsAndroid, Platform } from 'react-native';
import { TaskAlarms, type AlarmItem } from '../modules/task-alarms';
import { getFocus, taskPath } from './api';
import { isConfigured, loadConfig, type AppConfig } from './config';

export const NOTIFY_BEFORE_MIN = 15;
export const ALARM_BEFORE_MIN = 5;

const MINUTE = 60_000;

/**
 * How old a list that's just been read can be: for a moment after a change,
 * GitHub can still return what was there before. The answer to a change is
 * always up to date.
 */
export const READ_LAG_MS = MINUTE;

/**
 * Hands the phone the tasks to notify about and ring for, replacing the ones
 * it had. The list has every change made before `asOf`, so that a task ticked
 * off from its notification since then doesn't come back.
 */
export async function applyReminders(config: AppConfig, payload: FocusPayload, asOf: number): Promise<void> {
  if (!TaskAlarms.available) return;
  if (!config.alarms) return TaskAlarms.clear();
  const items = payload.reminders.map((r): AlarmItem => {
    const startsAt = Date.parse(r.start);
    return {
      key: `${r.date}|${r.id}`,
      title: r.title,
      timeLabel: formatTime(r.start, payload.timezone, payload.clock),
      startsAt,
      notifyAt: startsAt - NOTIFY_BEFORE_MIN * MINUTE,
      alarmAt: startsAt - ALARM_BEFORE_MIN * MINUTE,
      url: config.serverUrl + taskPath(r.date, r.id),
    };
  });
  await TaskAlarms.sync(config.token, items, asOf);
}

/** Fetches the list and sets its alarms, or clears them when they're switched off. Also runs in the background, without React. */
export async function syncAlarms(): Promise<void> {
  const config = await loadConfig();
  if (!TaskAlarms.available || !isConfigured(config)) return;
  if (!config.alarms) return TaskAlarms.clear();
  const asOf = Date.now() - READ_LAG_MS;
  const payload = await getFocus(config);
  // Read again: alarms may have been switched off while the list loaded.
  await applyReminders(await loadConfig(), payload, asOf);
}

/** Shows Android's own question. Before Android 13 notifications are on from the start. */
export async function askForNotifications(): Promise<void> {
  if (!TaskAlarms.available || Number(Platform.Version) < 33) return;
  await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
}
