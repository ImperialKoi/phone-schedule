import type { NextRequest } from 'next/server';
import { syncStatus, triggerSync } from '@/lib/github-actions';
import { handle, HttpError } from '@/lib/http';

/** Latest calendar sync run. */
export async function GET(req: NextRequest) {
  return handle(req, syncStatus);
}

/** Runs the calendar sync now ("Sync now"). */
export async function POST(req: NextRequest) {
  return handle(
    req,
    async () => {
      if (!process.env.GH_TOKEN || !process.env.GH_REPO) {
        throw new HttpError(400, 'Calendar sync is not connected: set GH_TOKEN and GH_REPO.');
      }
      await triggerSync();
      return { ok: true };
    },
    { write: true },
  );
}
