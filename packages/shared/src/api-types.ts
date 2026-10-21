// Response shapes of the web app's API, used by the web and phone clients.
import type { EVENT_COLORS } from './colors';
import type { CalendarInfo, DayView, Focus, Settings } from './types';

export interface CategoryOption {
  colorKey: string;
  name: string;
  color: string;
}

/** GET /api/focus, and the result of every task change. */
export interface FocusPayload {
  focus: Focus;
  streak: { current: number; best: number };
  clock: Settings['clock'];
  timezone: string;
  categories: CategoryOption[];
}

export interface MutationPayload extends FocusPayload {
  view: DayView;
  warning?: string;
}

/** GET and PUT /api/settings. */
export interface SettingsPayload {
  settings: Settings;
  calendars: CalendarInfo[];
  categories: CategoryOption[];
  /** Colour keys on today's or tomorrow's list. */
  inUse: string[];
  timezone: string;
  palette: typeof EVENT_COLORS;
}
