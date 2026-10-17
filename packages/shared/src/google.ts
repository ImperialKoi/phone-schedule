/**
 * Minimal Google Calendar API client (plain fetch, no SDK), used by the sync
 * Action and by the backend for write-back.
 */
import { addDays } from './dates';
import type { CalendarAccessRole, CalendarEvent, CalendarInfo, ISODate } from './types';

const API = 'https://www.googleapis.com/calendar/v3';

export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
];

export interface GoogleCredentials {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

export class GoogleAuthError extends Error {}

export async function refreshAccessToken(creds: GoogleCredentials): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      refresh_token: creds.refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string; error_description?: string };
  if (!res.ok || !body.access_token) {
    const hint =
      body.error === 'invalid_grant'
        ? ' The refresh token was revoked or expired. If the OAuth consent screen is still in "Testing", tokens expire after 7 days: publish it to "In production" and run scripts/google-auth.ts again.'
        : '';
    throw new GoogleAuthError(`Google token refresh failed (${res.status} ${body.error ?? ''}).${hint}`);
  }
  return body.access_token;
}

async function call<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...init.headers },
  });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!res.ok) throw new Error(`Google Calendar ${init.method ?? 'GET'} ${path.split('?')[0]} failed: ${res.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

// --- Raw API shapes (only the fields we use) --------------------------------

export interface GCalendarListEntry {
  id: string;
  summary: string;
  summaryOverride?: string;
  backgroundColor?: string;
  accessRole: string;
  primary?: boolean;
  selected?: boolean;
  hidden?: boolean;
  deleted?: boolean;
  timeZone?: string;
}

export interface GEventTime {
  date?: string;
  dateTime?: string;
  timeZone?: string;
}

export interface GEvent {
  id: string;
  status?: string;
  summary?: string;
  colorId?: string;
  location?: string;
  htmlLink?: string;
  recurringEventId?: string;
  eventType?: string;
  start?: GEventTime;
  end?: GEventTime;
  attendees?: { self?: boolean; responseStatus?: string }[];
}

// --- Reading ------------------------------------------------------------------

export async function listCalendars(token: string): Promise<GCalendarListEntry[]> {
  const out: GCalendarListEntry[] = [];
  let pageToken: string | undefined;
  do {
    const q = new URLSearchParams({ maxResults: '250', ...(pageToken ? { pageToken } : {}) });
    const page = await call<{ items?: GCalendarListEntry[]; nextPageToken?: string }>(token, `/users/me/calendarList?${q}`);
    out.push(...(page.items ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return out.filter((c) => !c.deleted);
}

export function toCalendarInfo(c: GCalendarListEntry): CalendarInfo & { selected: boolean } {
  return {
    id: c.id,
    name: c.summaryOverride ?? c.summary,
    color: c.backgroundColor ?? '#9E9E9E',
    accessRole: c.accessRole as CalendarAccessRole,
    primary: Boolean(c.primary),
    timeZone: c.timeZone,
    selected: Boolean(c.selected) && !c.hidden,
  };
}

export async function listEvents(
  token: string,
  calendarId: string,
  timeMin: Date,
  timeMax: Date,
  timeZone: string,
): Promise<GEvent[]> {
  const out: GEvent[] = [];
  let pageToken: string | undefined;
  do {
    const q = new URLSearchParams({
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '250',
      timeZone,
      ...(pageToken ? { pageToken } : {}),
    });
    const page = await call<{ items?: GEvent[]; nextPageToken?: string }>(
      token,
      `/calendars/${encodeURIComponent(calendarId)}/events?${q}`,
    );
    out.push(...(page.items ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return out;
}

/**
 * Converts an API event into the stored shape, or returns null for events that
 * don't belong on the list: cancelled, declined, working-location markers, and
 * events that don't overlap `date`.
 */
export function normalizeEvent(
  e: GEvent,
  calendarId: string,
  date: ISODate,
  bounds: { start: Date; end: Date },
): CalendarEvent | null {
  if (e.status === 'cancelled') return null;
  if (e.eventType === 'workingLocation') return null;
  if (e.attendees?.some((a) => a.self && a.responseStatus === 'declined')) return null;

  const allDay = Boolean(e.start?.date);
  let start: string;
  let end: string;
  if (allDay) {
    start = e.start!.date!;
    end = e.end?.date ?? addDays(start, 1);
    if (!(start <= date && date < end)) return null;
  } else {
    if (!e.start?.dateTime) return null;
    start = e.start.dateTime;
    end = e.end?.dateTime ?? start;
    const s = Date.parse(start);
    const t = Date.parse(end);
    const overlaps = s < bounds.end.getTime() && (t > bounds.start.getTime() || s === bounds.start.getTime());
    if (!overlaps) return null;
  }

  const event: CalendarEvent = {
    id: e.id,
    calendarId,
    title: e.summary?.trim() || '(No title)',
    allDay,
    start,
    end,
  };
  if (e.recurringEventId) event.recurringEventId = e.recurringEventId;
  if (e.colorId) event.colorId = e.colorId;
  if (e.location) event.location = e.location;
  if (e.htmlLink) event.htmlLink = e.htmlLink;
  return event;
}

export function sortEvents(events: CalendarEvent[]): CalendarEvent[] {
  return [...events].sort(
    (a, b) =>
      Number(b.allDay) - Number(a.allDay) ||
      (a.allDay ? a.start.localeCompare(b.start) : Date.parse(a.start) - Date.parse(b.start)) ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id),
  );
}

// --- Writing ------------------------------------------------------------------

export interface NewEvent {
  title: string;
  /** All-day: `date`. Timed: `start`/`end` instants. */
  date?: ISODate;
  start?: Date;
  end?: Date;
  timeZone: string;
  colorId?: string;
}

function eventBody(e: Partial<NewEvent>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (e.title !== undefined) body.summary = e.title;
  if (e.colorId !== undefined) body.colorId = e.colorId;
  if (e.date) {
    body.start = { date: e.date };
    body.end = { date: addDays(e.date, 1) };
  } else if (e.start && e.end) {
    body.start = { dateTime: e.start.toISOString(), timeZone: e.timeZone };
    body.end = { dateTime: e.end.toISOString(), timeZone: e.timeZone };
  }
  return body;
}

export async function insertEvent(token: string, calendarId: string, e: NewEvent): Promise<GEvent> {
  return call<GEvent>(token, `/calendars/${encodeURIComponent(calendarId)}/events`, {
    method: 'POST',
    body: JSON.stringify(eventBody(e)),
  });
}

export async function patchEvent(token: string, calendarId: string, eventId: string, e: Partial<NewEvent>): Promise<GEvent> {
  return call<GEvent>(token, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    body: JSON.stringify(eventBody(e)),
  });
}

export async function deleteEvent(token: string, calendarId: string, eventId: string): Promise<void> {
  try {
    await call<void>(token, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
      method: 'DELETE',
    });
  } catch (err) {
    // Already gone is fine.
    if (err instanceof Error && / (404|410) /.test(err.message)) return;
    throw err;
  }
}
