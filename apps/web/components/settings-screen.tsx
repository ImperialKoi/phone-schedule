'use client';

import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { defaultUpcoming, type CategorySetting, type Settings, type UpcomingMode } from '@reminder/shared';
import { api, fetcher } from '@/lib/client';
import { fitToPhone } from '@/lib/image';
import type { CategoryOption, SettingsPayload } from '@/lib/types';

const NOT_TASKS = /#(holiday|contacts|weeknum)@group\.v\.calendar\.google\.com$/;

const UPCOMING_OPTIONS: { value: UpcomingMode; label: string }[] = [
  { value: 'normal', label: 'by date' },
  { value: 'priority', label: 'first' },
  { value: 'once', label: 'next only' },
];

interface Row extends CategoryOption {
  custom: string;
  onWallpaper: boolean;
  upcoming: UpcomingMode;
}

function rowsFrom(payload: SettingsPayload): Row[] {
  const saved = new Map(payload.settings.categories.map((c) => [c.colorKey, c]));
  return payload.categories.map((c) => ({
    ...c,
    custom: saved.get(c.colorKey)?.name ?? '',
    onWallpaper: saved.get(c.colorKey)?.onWallpaper ?? true,
    upcoming: saved.get(c.colorKey)?.upcoming ?? defaultUpcoming(c.name),
  }));
}

export function SettingsScreen() {
  const { data, mutate } = useSWR<SettingsPayload>('/api/settings', fetcher, { revalidateOnFocus: false });
  const [draft, setDraft] = useState<Settings | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [status, setStatus] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [backgroundError, setBackgroundError] = useState('');

  useEffect(() => {
    if (data && !draft) {
      setDraft(structuredClone(data.settings));
      setRows(rowsFrom(data));
    }
  }, [data, draft]);

  // Live preview of the lock screen with the unsaved wallpaper options.
  const [previewUrl, setPreviewUrl] = useState('');
  useEffect(() => {
    if (!draft) return;
    const w = draft.wallpaper;
    const t = setTimeout(() => {
      const q = new URLSearchParams({
        w: '720',
        h: '1600',
        safeTop: String(w.safeTop),
        safeBottom: String(w.safeBottom),
        fontScale: String(w.fontScale),
        completed: w.completed,
        panel: w.panel ? '1' : '0',
        v: String(Date.now()),
      });
      setPreviewUrl(`/api/wallpaper?${q}`);
    }, 350);
    return () => clearTimeout(t);
  }, [draft]);

  const configured = useMemo(() => new Set(data?.settings.categories.map((c) => c.colorKey)), [data]);

  if (!data || !draft) return <div className="h-64 animate-pulse rounded-2xl bg-paper" aria-label="Loading" />;

  const inUse = new Set(data.inUse);
  const relevant = rows.filter((r) => configured.has(r.colorKey) || r.custom || inUse.has(r.colorKey));
  const visibleRows = showAll || !relevant.length ? rows : relevant;

  const set = (change: (s: Settings) => void) => {
    const next = structuredClone(draft);
    change(next);
    setDraft(next);
  };
  const move = (i: number, by: number) => {
    const next = [...rows];
    const j = i + by;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j]!, next[i]!];
    setRows(next);
  };

  async function save() {
    setStatus('Saving…');
    const categories: CategorySetting[] = rows.map((r, order) => ({
      colorKey: r.colorKey,
      name: r.custom.trim(),
      order,
      onWallpaper: r.onWallpaper,
      upcoming: r.upcoming,
    }));
    try {
      const res = await api<SettingsPayload>('/api/settings', { method: 'PUT', json: { ...draft, categories } });
      await mutate(res, { revalidate: false });
      setDraft(structuredClone(res.settings));
      setRows(rowsFrom(res));
      setStatus('Saved');
      setPreviewUrl((u) => u.replace(/v=\d+/, `v=${Date.now()}`));
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not save');
    }
  }

  /** Uploads take effect straight away; they don't wait for "Save settings". */
  async function uploadBackground(file: File) {
    setUploading(true);
    setBackgroundError('');
    try {
      // Browsers can't decode every format (e.g. HEIC); the server gets a chance at those.
      const image: Blob = await fitToPhone(file).catch(() => file);
      if (image.size > 4 * 1024 * 1024) throw new Error('That image is too large. Use one under 4 MB.');
      const res = await fetch('/api/background', {
        method: 'POST',
        headers: { 'content-type': image.type || 'image/jpeg' },
        body: image,
      });
      if (res.status === 401) {
        window.location.href = '/login';
        return;
      }
      const body = (await res.json().catch(() => ({}))) as { background?: Settings['wallpaper']['background']; error?: string };
      if (!res.ok || !body.background) throw new Error(body.error ?? `Upload failed (${res.status})`);
      set((s) => (s.wallpaper.background = body.background));
      mutate();
    } catch (err) {
      setBackgroundError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function usePaper() {
    setBackgroundError('');
    try {
      await api('/api/background', { method: 'DELETE' });
      set((s) => delete s.wallpaper.background);
      mutate();
    } catch (err) {
      setBackgroundError(err instanceof Error ? err.message : 'Could not switch back to the paper');
    }
  }

  const writable = data.calendars.filter((c) => c.accessRole === 'owner' || c.accessRole === 'writer');
  const w = draft.wallpaper;

  return (
    <main className="space-y-6">
      <h1 className="font-hand text-5xl font-bold">Settings</h1>

      <Card
        title="Categories"
        subtitle={
          'Name the Google Calendar colours you use. The order here is the order of sections. Under the day, the lock screen lists what’s coming up in the next two weeks: “first” puts a category ahead of the rest, and “next only” shows each of its tasks once, for weekly things like clubs.'
        }
      >
        <ul className="divide-y divide-line">
          {visibleRows.map((r) => {
            const i = rows.indexOf(r);
            return (
              <li key={r.colorKey} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2">
                <span className="size-4 shrink-0 rounded" style={{ background: r.color }} />
                <input
                  value={r.custom}
                  placeholder={r.name}
                  aria-label={`Name for ${r.name}`}
                  onChange={(e) => setRows(rows.map((x) => (x === r ? { ...x, custom: e.target.value } : x)))}
                  className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 hover:border-line focus:border-ink-soft focus:bg-white"
                />
                {/* Under the name on a phone, beside it on wider screens. */}
                <div className="order-last flex w-full items-center gap-4 pl-8 sm:order-none sm:w-auto sm:pl-0">
                  <label className="flex items-center gap-1 font-type text-xs text-ink-soft" title="Show on the lock screen">
                    <input type="checkbox" checked={r.onWallpaper} onChange={(e) => setRows(rows.map((x) => (x === r ? { ...x, onWallpaper: e.target.checked } : x)))} />
                    lock screen
                  </label>
                  <label className="flex items-center gap-1.5 font-type text-xs text-ink-soft" title="How its later tasks show under Coming up on the lock screen">
                    coming up
                    <select
                      value={r.upcoming}
                      disabled={!r.onWallpaper}
                      onChange={(e) => setRows(rows.map((x) => (x === r ? { ...x, upcoming: e.target.value as UpcomingMode } : x)))}
                      className="rounded-md border border-line bg-white px-1 py-0.5 text-ink disabled:opacity-40"
                    >
                      {UPCOMING_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <button type="button" aria-label="Move up" onClick={() => move(i, -1)} className="rounded px-1.5 text-ink-soft hover:bg-line/60">
                  ↑
                </button>
                <button type="button" aria-label="Move down" onClick={() => move(i, 1)} className="rounded px-1.5 text-ink-soft hover:bg-line/60">
                  ↓
                </button>
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={() => setShowAll(!showAll)} className="mt-2 font-type text-xs text-ink-soft underline">
          {showAll ? 'Show only colours in use' : 'Show every colour'}
        </button>
      </Card>

      <Card title="Lock screen" subtitle="How the list looks on your phone. The preview updates as you change things.">
        <div className="grid gap-6 sm:grid-cols-[1fr_auto]">
          <div className="space-y-5">
            <div>
              <p className="text-sm">Background</p>
              <p className="mt-0.5 text-xs text-ink-soft">
                {w.background ? `Your image, uploaded ${new Date(w.background.uploadedAt).toLocaleDateString()}` : 'The built-in paper'}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label
                  className={`cursor-pointer rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-paper focus-within:ring-2 focus-within:ring-ink-soft ${uploading ? 'pointer-events-none opacity-50' : ''}`}
                >
                  {uploading ? 'Uploading…' : w.background ? 'Replace image' : 'Upload image'}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    disabled={uploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) uploadBackground(file);
                    }}
                  />
                </label>
                {w.background ? (
                  <button type="button" onClick={usePaper} disabled={uploading} className="rounded-lg px-3 py-1.5 text-sm text-ink-soft hover:bg-line/60">
                    Use the paper
                  </button>
                ) : null}
              </div>
              {backgroundError ? (
                <p role="alert" className="mt-1.5 text-xs text-overdue">
                  {backgroundError}
                </p>
              ) : null}
              <p className="mt-1.5 text-xs text-ink-soft">
                Cropped to your phone&apos;s shape around the middle. Applies straight away; the phone picks it up on its next check.
              </p>
              <label className="mt-3 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={w.panel} onChange={(e) => set((s) => (s.wallpaper.panel = e.target.checked))} />
                Light panel behind the list
              </label>
              <p className="mt-0.5 text-xs text-ink-soft">Keeps the list readable on busy or dark images.</p>
            </div>
            <Slider label="Space for the clock (top)" value={w.safeTop} min={0.1} max={0.5} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set((s) => (s.wallpaper.safeTop = v))} />
            <Slider label="Space for shortcuts (bottom)" value={w.safeBottom} min={0} max={0.3} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set((s) => (s.wallpaper.safeBottom = v))} />
            <Slider label="Text size" value={w.fontScale} min={0.7} max={1.4} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set((s) => (s.wallpaper.fontScale = v))} />
            <fieldset>
              <legend className="text-sm">Finished tasks</legend>
              <div className="mt-1 flex gap-4 text-sm">
                {(['strike', 'hide'] as const).map((opt) => (
                  <label key={opt} className="flex items-center gap-1.5">
                    <input type="radio" name="completed" checked={w.completed === opt} onChange={() => set((s) => (s.wallpaper.completed = opt))} />
                    {opt === 'strike' ? 'Cross out' : 'Hide'}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="text-sm">Times</legend>
              <div className="mt-1 flex gap-4 text-sm">
                {(['12h', '24h'] as const).map((opt) => (
                  <label key={opt} className="flex items-center gap-1.5">
                    <input type="radio" name="clock" checked={draft.clock === opt} onChange={() => set((s) => (s.clock = opt))} />
                    {opt === '12h' ? '6:30pm' : '18:30'}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <div className="relative mx-auto w-[180px] overflow-hidden rounded-[26px] border-[6px] border-ink shadow-lg" style={{ aspectRatio: '9 / 20' }}>
            {previewUrl ? <img src={previewUrl} alt="Lock screen preview" className="size-full object-cover" /> : null}
            {/* Where the HyperOS clock sits, to check nothing hides behind it. */}
            <div className="pointer-events-none absolute inset-x-0 top-[9%] text-center font-semibold text-ink/25" style={{ fontSize: 34 }}>
              9:41
            </div>
            <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-overdue/40" style={{ top: `${w.safeTop * 100}%` }} />
            <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-overdue/40" style={{ top: `${(1 - w.safeBottom) * 100}%` }} />
          </div>
        </div>
        <p className="mt-3 text-xs text-ink-soft">Category names and order show in the preview after you save.</p>
      </Card>

      <Card title="Calendars" subtitle="Which Google calendars feed the list, and where new tasks go.">
        {data.calendars.length ? (
          <ul className="divide-y divide-line">
            {data.calendars.map((c) => {
              const skipped = NOT_TASKS.test(c.id);
              const hidden = c.selected === false;
              const excluded = draft.calendars.excluded.includes(c.id);
              return (
                <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    disabled={skipped || hidden}
                    checked={!skipped && !hidden && !excluded}
                    aria-label={`Include ${c.name}`}
                    onChange={(e) =>
                      set((s) => {
                        s.calendars.excluded = e.target.checked ? s.calendars.excluded.filter((id) => id !== c.id) : [...s.calendars.excluded, c.id];
                      })
                    }
                  />
                  <span className="size-3 shrink-0 rounded-sm" style={{ background: c.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{c.name}</span>
                    {skipped ? <span className="block font-type text-xs text-ink-faded">Holidays and birthdays are skipped</span> : null}
                    {!skipped && hidden ? <span className="block font-type text-xs text-ink-faded">Hidden in Google Calendar</span> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-ink-soft">Your calendars appear here after the first sync.</p>
        )}
        <label className="mt-4 block text-sm">
          New tasks go to
          <select
            value={draft.calendars.writeTo ?? ''}
            onChange={(e) => set((s) => (s.calendars.writeTo = e.target.value || undefined))}
            className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2"
          >
            <option value="">Primary calendar</option>
            {writable.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="mt-4 block text-sm">
          Time zone
          <input
            value={draft.timezone ?? ''}
            placeholder={data.timezone}
            onChange={(e) => set((s) => (s.timezone = e.target.value.trim() || undefined))}
            className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2"
          />
          <span className="text-xs text-ink-soft">Leave empty to use your primary calendar&apos;s time zone.</span>
        </label>
      </Card>

      <Card title="Phone app" subtitle="Enter these in the app's Setup tab.">
        <dl className="space-y-2 text-sm">
          <div>
            <dt className="text-ink-soft">Server URL</dt>
            <dd className="font-type">{typeof window === 'undefined' ? '' : window.location.origin}</dd>
          </div>
          <div>
            <dt className="text-ink-soft">Device token</dt>
            <dd>The DEVICE_TOKEN value you set in Vercel.</dd>
          </div>
        </dl>
      </Card>

      <div className="sticky bottom-4 flex items-center justify-end gap-3">
        {status ? <span className="font-type text-xs text-ink-soft">{status}</span> : null}
        <button type="button" onClick={save} className="rounded-full bg-ink px-6 py-2.5 font-medium text-paper shadow-lg">
          Save settings
        </button>
      </div>
    </main>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-paper p-5 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
      <h2 className="font-hand text-2xl font-bold">{title}</h2>
      <p className="mb-4 text-xs text-ink-soft">{subtitle}</p>
      {children}
    </section>
  );
}

function Slider(p: { label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <label className="block text-sm">
      <span className="flex justify-between">
        {p.label}
        <span className="font-type text-xs text-ink-soft">{p.format(p.value)}</span>
      </span>
      <input type="range" min={p.min} max={p.max} step={p.step} value={p.value} onChange={(e) => p.onChange(Number(e.target.value))} className="mt-1 w-full accent-ink" />
    </label>
  );
}
