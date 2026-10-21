// Response shapes shared by the API routes and the client components.
import type { CategoryOption, DaySummary } from '@reminder/shared';

export type { CategoryOption, FocusPayload, MutationPayload, SettingsPayload } from '@reminder/shared';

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
