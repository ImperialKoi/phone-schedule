'use client';

import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { ago, api, fetcher } from '@/lib/client';
import type { SyncStatus } from '@/lib/types';
import { SyncIcon } from './icons';

/** "Synced 5 min ago · Sync now", with a red banner when the calendar sync is failing. */
export function SyncBar({ onSynced }: { onSynced: () => void }) {
  const [waitingSince, setWaitingSince] = useState<number | null>(null);
  const { data, mutate } = useSWR<SyncStatus>('/api/sync', fetcher, {
    refreshInterval: waitingSince ? 4000 : 60_000,
  });
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  const running = data?.status === 'queued' || data?.status === 'in_progress' || data?.status === 'waiting';

  // When the run we started finishes, reload the list.
  useEffect(() => {
    if (!waitingSince || !data?.startedAt || running) return;
    if (Date.parse(data.startedAt) >= waitingSince - 15_000) {
      setWaitingSince(null);
      onSynced();
    }
  }, [data, running, waitingSince, onSynced]);

  // Give up waiting after two minutes.
  useEffect(() => {
    if (!waitingSince) return;
    const t = setTimeout(() => setWaitingSince(null), 120_000);
    return () => clearTimeout(t);
  }, [waitingSince]);

  if (!data) return null;
  if (!data.configured) {
    return <p className="font-type text-xs text-ink-faded">Calendar sync runs on GitHub Actions (not connected in development).</p>;
  }

  async function syncNow() {
    setWaitingSince(Date.now());
    try {
      await api('/api/sync', { method: 'POST' });
      mutate();
    } catch {
      setWaitingSince(null);
    }
  }

  const failed = data.conclusion && data.conclusion !== 'success' && data.conclusion !== 'cancelled' && !running;
  const busy = running || waitingSince !== null;

  return (
    <div className="space-y-2">
      {failed ? (
        <div role="alert" className="rounded-lg border border-overdue/30 bg-overdue/5 px-3 py-2 text-sm text-overdue">
          The last calendar sync failed.{' '}
          {data.url ? (
            <a href={data.url} target="_blank" rel="noreferrer" className="underline">
              See what went wrong
            </a>
          ) : null}
        </div>
      ) : null}
      <div className="flex items-center gap-2 font-type text-xs text-ink-soft">
        <span>{busy ? 'Syncing with Google Calendar…' : `Synced ${ago(data.updatedAt)}`}</span>
        <button
          type="button"
          onClick={syncNow}
          disabled={busy}
          className="inline-flex items-center gap-1 rounded-full px-2 py-1 hover:bg-line/70 disabled:opacity-50"
        >
          <SyncIcon className={`size-3.5 ${busy ? 'animate-spin' : ''}`} />
          Sync now
        </button>
      </div>
    </div>
  );
}
