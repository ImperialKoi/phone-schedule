import type { CategorySetting, FocusPayload, MutationPayload, SettingsPayload } from '@reminder/shared';
import type { AppConfig } from './config';

async function call<T>(config: AppConfig, path: string, init: { method?: string; json?: unknown } = {}): Promise<T> {
  const res = await fetch(`${config.serverUrl}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      authorization: `Bearer ${config.token}`,
      ...(init.json !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (res.status === 401) throw new Error('The server rejected the device token. Check it in Setup.');
  if (!res.ok) throw new Error(body.error ?? `The server returned ${res.status}`);
  return body as T;
}

const taskPath = (date: string, id: string) => `/api/day/${date}/tasks/${encodeURIComponent(id)}`;

export const getFocus = (config: AppConfig) => call<FocusPayload>(config, '/api/focus');

export const setDone = (config: AppConfig, date: string, id: string, done: boolean) =>
  call<MutationPayload>(config, taskPath(date, id), { method: 'PATCH', json: { done } });

export const dismissTask = (config: AppConfig, date: string, id: string) =>
  call<MutationPayload>(config, taskPath(date, id), { method: 'PATCH', json: { dismissed: true } });

export const deleteTask = (config: AppConfig, date: string, id: string) =>
  call<MutationPayload>(config, taskPath(date, id), { method: 'DELETE' });

export interface NewTask {
  title: string;
  start?: string;
  end?: string;
  colorKey: string;
}

/** Tasks added on the phone always go to Google Calendar too. */
export const addTask = (config: AppConfig, date: string, task: NewTask) =>
  call<MutationPayload>(config, `/api/day/${date}/tasks`, { method: 'POST', json: { ...task, addToCalendar: true } });

export const getSettings = (config: AppConfig) => call<SettingsPayload>(config, '/api/settings');

/** Replaces the whole category list. The server leaves the other settings as they are. */
export const saveCategories = (config: AppConfig, categories: CategorySetting[]) =>
  call<SettingsPayload>(config, '/api/settings', { method: 'PUT', json: { categories } });
