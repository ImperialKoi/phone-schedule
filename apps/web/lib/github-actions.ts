import type { SyncStatus } from './types';

const WORKFLOW = 'sync-calendar.yml';

function gh(path: string, init: RequestInit = {}) {
  return fetch(`https://api.github.com/repos/${process.env.GH_REPO}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${process.env.GH_TOKEN}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'reminder-on-phone',
    },
    cache: 'no-store',
  });
}

const configured = () => Boolean(process.env.GH_TOKEN && process.env.GH_REPO);

/** The latest run of the sync workflow, for "last synced" and the failure banner. */
export async function syncStatus(): Promise<SyncStatus> {
  if (!configured()) return { configured: false };
  const res = await gh(`/actions/workflows/${WORKFLOW}/runs?per_page=1&exclude_pull_requests=true`);
  if (!res.ok) throw new Error(`Could not read the sync status (${res.status})`);
  const run = ((await res.json()) as { workflow_runs: Record<string, string | null>[] }).workflow_runs[0];
  if (!run) return { configured: true };
  return {
    configured: true,
    status: run.status ?? undefined,
    conclusion: run.conclusion,
    startedAt: run.run_started_at ?? run.created_at ?? undefined,
    updatedAt: run.updated_at ?? undefined,
    url: run.html_url ?? undefined,
  };
}

/** Starts the sync workflow now. */
export async function triggerSync(): Promise<void> {
  if (!configured()) throw new Error('GH_TOKEN and GH_REPO are not set');
  const res = await gh(`/actions/workflows/${WORKFLOW}/dispatches`, {
    method: 'POST',
    body: JSON.stringify({ ref: process.env.GH_CODE_BRANCH || 'main' }),
  });
  if (res.status !== 204) throw new Error(`Could not start the sync (${res.status}): ${(await res.text()).slice(0, 200)}`);
}
