import { NextResponse, type NextRequest } from 'next/server';
import { verifyPassword } from '@/lib/password';
import { createSession, SESSION_COOKIE, SESSION_DAYS } from '@/lib/session';

export async function POST(req: NextRequest) {
  if (!process.env.APP_PASSWORD_HASH) {
    return NextResponse.json({ error: 'APP_PASSWORD_HASH is not set on the server' }, { status: 500 });
  }
  const body = (await req.json().catch(() => ({}))) as { password?: unknown };
  const ok = typeof body.password === 'string' && (await verifyPassword(body.password, process.env.APP_PASSWORD_HASH));
  if (!ok) {
    // Slows down guessing.
    await new Promise((r) => setTimeout(r, 1000));
    return NextResponse.json({ error: 'Wrong password' }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await createSession(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return res;
}
