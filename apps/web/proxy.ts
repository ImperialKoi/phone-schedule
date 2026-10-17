import { NextResponse, type NextRequest } from 'next/server';
import { isValidSession, SESSION_COOKIE } from './lib/session';

/** Sends signed-out visitors to /login. API routes check auth themselves. */
export async function proxy(req: NextRequest) {
  if (await isValidSession(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!login|privacy|api|_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest).*)'],
};
