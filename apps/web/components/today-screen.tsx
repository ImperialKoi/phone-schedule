'use client';

import { useCallback, useEffect, useState } from 'react';
import useSWR from 'swr';
import { monthDay, nowNext, weekdayOf, type DayView, type Task } from '@reminder/shared';
import { api, fetcher, taskUrl } from '@/lib/client';
import type { FocusPayload, MutationPayload } from '@/lib/types';
import { Celebration } from './celebration';
import { EditDialog, type TaskEdits } from './edit-dialog';
import { CheckIcon } from './icons';
import { QuickAdd, type NewTask } from './quick-add';
import { SyncBar } from './sync-bar';
import { TaskItem, type Mark } from './task-item';

const CELEBRATION_MS = 2600;

function remember(key: string): boolean {
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, '1');
  } catch {}
  return true;
}

/** Applies a change to one task in the cached payload, so ticks show instantly. */
function patchTask(data: FocusPayload, date: string, id: string, change: (t: Task) => void): FocusPayload {
  const next = structuredClone(data);
  for (const view of [next.focus.today, next.focus.view]) {
    if (view.date !== date) continue;
    for (const s of view.sections) for (const t of s.tasks) if (t.id === id) change(t);
    const tasks = view.sections.flatMap((s) => s.tasks);
    const done = tasks.filter((t) => t.done).length;
    view.counts = { ...view.counts, done, remaining: tasks.length - done };
  }
  return next;
}

export function TodayScreen() {
  const { data, error, mutate } = useSWR<FocusPayload>('/api/focus', fetcher, {
    refreshInterval: 60_000,
    revalidateOnFocus: true,
  });
  const [now, setNow] = useState(() => new Date());
  const [backToToday, setBackToToday] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showDismissed, setShowDismissed] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Celebrate once per finished day, then show tomorrow.
  const finishedDay = data?.focus.mode === 'tomorrow' && data.focus.todayAllDone ? data.focus.today.date : null;
  useEffect(() => {
    if (!finishedDay || !remember(`celebrated:${finishedDay}`)) return;
    setBackToToday(false);
    setCelebrating(true);
    const t = setTimeout(() => setCelebrating(false), CELEBRATION_MS);
    return () => clearTimeout(t);
  }, [finishedDay]);

  // A new task today brings the list back to today on its own.
  useEffect(() => {
    if (data?.focus.mode === 'today') setBackToToday(false);
  }, [data?.focus.mode]);

  const run = useCallback(
    async (request: Promise<MutationPayload>) => {
      try {
        const res = await request;
        await mutate(res, { revalidate: false });
        if (res.warning) setToast(res.warning);
        return true;
      } catch (err) {
        setToast(err instanceof Error ? err.message : 'Something went wrong');
        mutate();
        return false;
      }
    },
    [mutate],
  );

  if (error && !data) return <p className="text-overdue">Couldn&apos;t load your list: {error.message}</p>;
  if (!data) return <Skeleton />;

  const { focus, timezone, clock, categories, streak } = data;
  const view: DayView = focus.mode === 'tomorrow' && !backToToday ? focus.view : focus.today;
  const isTomorrow = view.date !== focus.today.date;
  const marks = isTomorrow ? null : nowNext(view, now);
  const markOf = (id: string): Mark =>
    !marks ? undefined : marks.now.includes(id) ? 'now' : marks.next === id ? 'next' : marks.overdue.includes(id) ? 'overdue' : undefined;

  const toggle = (t: Task) => {
    mutate(patchTask(data, view.date, t.id, (x) => (x.done = !t.done)), { revalidate: false });
    run(api(taskUrl(view.date, t.id), { method: 'PATCH', json: { done: !t.done } }));
  };
  const dismiss = (t: Task, dismissed: boolean) =>
    run(api(taskUrl(view.date, t.id), { method: 'PATCH', json: { dismissed } })).then((ok) => {
      if (ok && dismissed) setToast(`Dismissed "${t.title}"`);
    });
  const remove = (t: Task) => {
    const where = t.inCalendar ? ' It will also be deleted from Google Calendar.' : '';
    if (confirm(`Delete "${t.title}"?${where}`)) run(api(taskUrl(view.date, t.id), { method: 'DELETE' }));
  };
  const save = (t: Task, edits: TaskEdits) => run(api(taskUrl(view.date, t.id), { method: 'PATCH', json: edits }));
  const add = (task: NewTask) =>
    run(
      api(`/api/day/${task.date}/tasks`, {
        method: 'POST',
        json: { title: task.title, start: task.start, end: task.end, colorKey: task.colorKey, addToCalendar: task.addToCalendar },
      }),
    );

  const { counts } = view;
  const pct = counts.total ? Math.round((counts.done / counts.total) * 100) : 0;

  return (
    <main className="space-y-5">
      {celebrating ? <Celebration streak={streak.current} /> : null}

      {focus.mode === 'tomorrow' ? (
        <div className="flex items-center justify-between rounded-xl bg-done/10 px-4 py-2.5 text-done">
          <span className="flex items-center gap-2 font-hand text-lg font-bold">
            {focus.todayAllDone ? (
              <>
                <CheckIcon className="size-5" /> All done for today
              </>
            ) : (
              'Nothing left today'
            )}
          </span>
          <button type="button" onClick={() => setBackToToday(!backToToday)} className="font-type text-xs underline">
            {backToToday ? 'Show tomorrow' : 'Back to today'}
          </button>
        </div>
      ) : null}

      <header key={view.date} className="animate-slide-up">
        <p className="font-type text-xs uppercase tracking-widest text-ink-soft">{isTomorrow ? 'Tomorrow' : 'Today'}</p>
        <h1 className="font-hand text-5xl font-bold leading-tight">{weekdayOf(view.date)}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-type text-sm text-ink-soft">
          <span>{monthDay(view.date)}</span>
          {counts.total ? <span>{isTomorrow ? `${counts.total} to do` : `${counts.done} of ${counts.total} done`}</span> : null}
          {streak.current > 1 ? <span>{streak.current}-day streak</span> : null}
        </div>
        {!isTomorrow && counts.total ? (
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-done transition-all duration-500" style={{ width: `${pct}%` }} />
          </div>
        ) : null}
      </header>

      <QuickAdd viewDate={view.date} today={focus.today.date} timezone={timezone} categories={categories} onAdd={add} />

      <div key={`list-${view.date}`} className="animate-slide-up space-y-4">
        {view.sections.length === 0 ? (
          <p className="rounded-2xl bg-paper p-6 text-center font-hand text-xl text-ink-soft">Nothing planned. Enjoy it.</p>
        ) : null}
        {view.sections.map((s) => (
          <section key={s.colorKey} className="rounded-2xl bg-paper px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
            <div className="mb-1 flex items-baseline justify-between">
              <h2
                className="px-1 font-hand text-2xl font-bold"
                style={{ background: `linear-gradient(transparent 55%, ${s.color}55 55%, ${s.color}55 90%, transparent 90%)` }}
              >
                {s.name}
              </h2>
              <span className="font-type text-xs text-ink-soft">
                {s.tasks.filter((t) => t.done).length}/{s.tasks.length}
              </span>
            </div>
            <ul>
              {s.tasks.map((t) => (
                <TaskItem
                  key={t.id}
                  task={t}
                  color={s.color}
                  date={view.date}
                  timezone={timezone}
                  clock={clock}
                  mark={t.done ? undefined : markOf(t.id)}
                  onToggle={() => toggle(t)}
                  onDismiss={() => dismiss(t, true)}
                  onEdit={() => setEditing(t)}
                  onDelete={() => remove(t)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>

      {view.dismissed.length ? (
        <div className="font-type text-xs text-ink-soft">
          <button type="button" onClick={() => setShowDismissed(!showDismissed)} className="underline">
            {showDismissed ? 'Hide' : 'Show'} {view.dismissed.length} dismissed
          </button>
          {showDismissed ? (
            <ul className="mt-2 space-y-1">
              {view.dismissed.map((t) => (
                <li key={t.id} className="flex items-center gap-3">
                  <span className="text-ink-faded line-through">{t.title}</span>
                  <button type="button" onClick={() => dismiss(t, false)} className="underline">
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <SyncBar onSynced={() => mutate()} />

      <EditDialog task={editing} timezone={timezone} categories={categories} onSave={save} onClose={() => setEditing(null)} />

      {toast ? (
        <div role="status" className="fixed inset-x-0 bottom-6 z-40 mx-auto w-fit max-w-[90vw] rounded-full bg-ink px-4 py-2 text-sm text-paper shadow-lg">
          {toast}
        </div>
      ) : null}
    </main>
  );
}

function Skeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-label="Loading">
      <div className="h-4 w-20 rounded bg-line" />
      <div className="h-12 w-56 rounded bg-line" />
      <div className="h-14 rounded-2xl bg-paper" />
      <div className="h-40 rounded-2xl bg-paper" />
    </div>
  );
}
