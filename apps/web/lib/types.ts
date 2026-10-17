// Response shapes shared by the API routes and the client components.
import type { CalendarInfo, CategoryOption, DaySummary, EVENT_COLORS, Settings } from '@reminder/shared';

export type { CategoryOption, FocusPayload, MutationPayload } from '@reminder/shared';

export interface SettingsPayload {
  settings: Settings;
  calendars: CalendarInfo[];
  categories: CategoryOption[];
  /** Colour keys on today's or tomorrow's list. */
  inUse: string[];
  timezone: string;
  palette: typeof EVENT_COLORS;
}

export interface StatsPayload {
  today: DaySummary;
  days: DaySummary[];
  streak: { current: number; best: number };
  categories: (CategoryOption & { total: number; done: number })[];
  rollovers: { id: string; title: string; count: number; colorKey: string; color: string }[];
}

export interface SyncStatus {
  configured: boolean;
  status?: string;
  conclusion?: string | null;
  startedAt?: string;
  updatedAt?: string;
  url?: string;
}
