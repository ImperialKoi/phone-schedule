import type { NextRequest } from 'next/server';
import { focusPayload, loadContext } from '@/lib/data';
import { handle } from '@/lib/http';

/** Today and tomorrow, and which of the two to show. Used by the web and phone apps. */
export async function GET(req: NextRequest) {
  return handle(req, async () => focusPayload(await loadContext(['today', 'tomorrow'])));
}
