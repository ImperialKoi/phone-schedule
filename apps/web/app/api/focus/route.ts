import type { NextRequest } from 'next/server';
import { focusPayload, loadContext } from '@/lib/data';
import { handle } from '@/lib/http';

/** Everything there is to do, by priority. Used by the web and phone apps. */
export async function GET(req: NextRequest) {
  return handle(req, async () => focusPayload(await loadContext()));
}
