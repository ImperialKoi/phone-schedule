import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { isValidSession, SESSION_COOKIE } from './session';

/** Who is calling: the web app (session cookie) or the phone (device token). */
export type Caller = 'web' | 'device';

function deviceTokenMatches(header: string | null): boolean {
  const expected = process.env.DEVICE_TOKEN;
  if (!expected || !header?.startsWith('Bearer ')) return false;
  // Hash both sides so the comparison takes the same time whatever the lengths.
  const a = createHash('sha256').update(header.slice('Bearer '.length)).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Cookie-authenticated writes must come from this site (CSRF protection). */
function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function authenticate(req: NextRequest, write: boolean): Promise<Caller | Response> {
  if (deviceTokenMatches(req.headers.get('authorization'))) return 'device';
  if (await isValidSession(req.cookies.get(SESSION_COOKIE)?.value)) {
    if (write && !sameOrigin(req)) return Response.json({ error: 'Cross-site request refused' }, { status: 403 });
    return 'web';
  }
  return Response.json({ error: 'Not signed in' }, { status: 401 });
}
