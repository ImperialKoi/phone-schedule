import { requireOptionalNativeModule, type NativeModule } from 'expo';

/** A task to remind about. Times are epoch ms. */
export interface AlarmItem {
  key: string;
  title: string;
  /** The start time as shown, e.g. `3:00 PM`. */
  timeLabel: string;
  startsAt: number;
  notifyAt: number;
  alarmAt: number;
  /** PATCH {"done":true} here to tick it off. */
  url: string;
}

/** What the phone allows. */
export interface AlarmStatus {
  notifications: boolean;
  exactAlarms: boolean;
  /** Showing the alarm over the lock screen. */
  fullScreen: boolean;
}

export type AlarmSettingsPage = 'notifications' | 'exactAlarms' | 'fullScreen' | 'xiaomi';

declare class TaskAlarmsNative extends NativeModule<{ onCheckedOff: () => void }> {
  sync(token: string, items: AlarmItem[], asOf: number): Promise<void>;
  clear(): Promise<void>;
  status(): AlarmStatus;
  openSettings(which: AlarmSettingsPage): void;
  test(): Promise<void>;
}

const native = requireOptionalNativeModule<TaskAlarmsNative>('TaskAlarms');

/** Android only. In Expo Go, or a build from before this module, every call does nothing. */
export const TaskAlarms = {
  available: native !== null,

  /** Replaces everything scheduled, unless with something older. `asOf` (epoch ms): the list has every change made before then. */
  async sync(token: string, items: AlarmItem[], asOf: number): Promise<void> {
    await native?.sync(token, items, asOf);
  },

  async clear(): Promise<void> {
    await native?.clear();
  },

  status: (): AlarmStatus => native?.status() ?? { notifications: false, exactAlarms: false, fullScreen: false },

  openSettings(which: AlarmSettingsPage): void {
    native?.openSettings(which);
  },

  /** A made-up task: its notification in 5 s, its alarm in 15 s. Its Check off button doesn't call the server. */
  async test(): Promise<void> {
    await native?.test();
  },

  /** Called once a tick-off made from a notification or alarm has reached the server. */
  addCheckedOffListener: (listener: () => void): { remove(): void } =>
    native?.addListener('onCheckedOff', listener) ?? { remove() {} },
};
