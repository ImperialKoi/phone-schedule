import { parseColorKey } from '@reminder/shared';
import { refreshAccessToken } from '@reminder/shared/google';
import type { Context } from './data';

let cached: { token: string; expires: number } | null = null;

export function googleConfigured(): boolean {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env;
  return Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_REFRESH_TOKEN);
}

/** Access token for write-back, reused while it's fresh. */
export async function googleToken(): Promise<string> {
  if (cached && cached.expires > Date.now()) return cached.token;
  const token = await refreshAccessToken({
    clientId: process.env.GOOGLE_CLIENT_ID!,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    refreshToken: process.env.GOOGLE_REFRESH_TOKEN!,
  });
  cached = { token, expires: Date.now() + 50 * 60 * 1000 };
  return token;
}

/**
 * Where a new task's event goes: a calendar category writes to that calendar
 * (if you can write to it), a colour category writes to the default calendar
 * with that colour.
 */
export function writeTarget(colorKey: string, ctx: Context): { calendarId: string; colorId?: string } {
  const primary = ctx.calendars.find((c) => c.primary)?.id ?? 'primary';
  const fallback = ctx.settings.calendars.writeTo ?? primary;
  const parsed = parseColorKey(colorKey);
  if (parsed?.kind === 'event') return { calendarId: fallback, colorId: parsed.colorId };
  if (parsed?.kind === 'calendar') {
    const cal = ctx.calendars.find((c) => c.id === parsed.calendarId);
    if (cal && (cal.accessRole === 'owner' || cal.accessRole === 'writer')) return { calendarId: cal.id };
  }
  return { calendarId: fallback };
}
