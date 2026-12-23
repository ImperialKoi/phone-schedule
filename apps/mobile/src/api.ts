import type { CategorySetting, FocusPayload, Importance, MutationPayload, SettingsPayload } from '@reminder/shared';
import type { AppConfig } from './config';

/** Android's networking never gives up by itself, and one stuck request would hold up the changes waiting behind it. */
const TIMEOUT_MS = 30_000;

async function call<T>(config: AppConfig, path: string, init: { method?: string; json?: unknown } = {}): Promise<T> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const res = await fetch(`${config.serverUrl}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${config.token}`,
        ...(init.json !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
      signal,
    });
    if (res.status === 401) throw new Error('The server rejected the device token. Check it in Setup.');
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error ?? `The server returned ${res.status}`);
    }
    return (await res.json()) as T;
  } catch (e) {
    throw signal.aborted ? new Error('The server took too long to answer') : e;
  }
}

export const taskPath = (date: string, id: string) => `/api/day/${date}/tasks/${encodeURIComponent(id)}`;

export const getFocus = (config: AppConfig) => call<FocusPayload>(config, '/api/focus');

export interface TaskChange {
  done?: boolean;
  dismissed?: boolean;
  /** Null goes back to working it out from the task and its category. */
  importance?: Importance | null;
  ongoing?: boolean | null;
}

export const changeTask = (config: AppConfig, date: string, id: string, change: TaskChange) =>
  call<MutationPayload>(config, taskPath(date, id), { method: 'PATCH', json: change });

export const deleteTask = (config: AppConfig, date: string, id: string) =>
  call<MutationPayload>(config, taskPath(date, id), { method: 'DELETE' });

export interface NewTask {
  title: string;
  start?: string;
  end?: string;
  colorKey: string;
  importance?: Importance;
  ongoing?: boolean;
}

/** Tasks added on the phone always go to Google Calendar too. */
export const addTask = (config: AppConfig, date: string, task: NewTask) =>
  call<MutationPayload>(config, `/api/day/${date}/tasks`, { method: 'POST', json: { ...task, addToCalendar: true } });

export const getSettings = (config: AppConfig) => call<SettingsPayload>(config, '/api/settings');

/** Replaces the whole category list. The server leaves the other settings as they are. */
export const saveCategories = (config: AppConfig, categories: CategorySetting[]) =>
  call<SettingsPayload>(config, '/api/settings', { method: 'PUT', json: { categories } });
