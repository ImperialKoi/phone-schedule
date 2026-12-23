'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { boardSummary, boardTasks, monthDay, nowNext, PRIORITY_STYLE, weekdayOf, type BoardTask, type Task } from '@reminder/shared';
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

/** Ticks a task off, or undoes that, in the cached payload, so it shows instantly. */
function toggled(data: FocusPayload, task: BoardTask): FocusPayload {
  const next = structuredClone(data);
  const { board } = next;
  const { today } = next.focus;
  const moved: BoardTask = { ...task, done: !task.done, doneAt: task.done ? undefined : new Date().toISOString() };

  const others = (t: BoardTask) => t.id !== task.id;
  for (const g of board.groups) g.tasks = g.tasks.filter(others);
  board.done = board.done.filter(others);
  if (moved.done) board.done.push(moved);
  else {
    const list = board.groups.find((g) => g.priority === task.priority)!.tasks;
    const i = list.findIndex((t) => t.due > task.due);
    list.splice(i === -1 ? list.length : i, 0, moved);
  }

  const tasks = today.sections.flatMap((s) => s.tasks);
  for (const t of tasks) if (t.id === task.id) t.done = moved.done;
  const done = tasks.filter((t) => t.done).length;
  today.counts = { ...today.counts, done, remaining: tasks.length - done };
  return next;
}

export function TodayScreen() {
  const { data, error, mutate } = useSWR<FocusPayload>('/api/focus', fetcher, {
    refreshInterval: 60_000,
    revalidateOnFocus: true,
  });
  const [now, setNow] = useState(() => new Date());
  const [celebrating, setCelebrating] = useState(false);
  const [editing, setEditing] = useState<BoardTask | null>(null);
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

  // Celebrate once per finished day.
  const finishedDay = data?.focus.todayAllDone ? data.focus.today.date : null;
  useEffect(() => {
    if (!finishedDay || !remember(`celebrated:${finishedDay}`)) return;
    setCelebrating(true);
    const t = setTimeout(() => setCelebrating(false), CELEBRATION_MS);
    return () => {
      clearTimeout(t);
      setCelebrating(false);
    };
  }, [finishedDay]);

  // One change at a time, so each answer includes the changes before it.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const run = useCallback(
    async (send: () => Promise<MutationPayload>, optimistic?: (data: FocusPayload) => FocusPayload) => {
      const sent = queue.current.then(send);
      queue.current = sent.catch(() => {});
      try {
        await mutate(sent, {
          revalidate: false,
          ...(optimistic ? { optimisticData: (saved?: FocusPayload, shown?: FocusPayload) => optimistic((shown ?? saved)!) } : {}),
        });
        const { warning } = await sent;
        if (warning) setToast(warning);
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

  const { board, timezone, clock, categories, streak } = data;
  const { today } = data.focus;
  const { counts } = today;
  const pct = counts.total ? Math.round((counts.done / counts.total) * 100) : 0;
  const groups = board.groups.filter((g) => g.tasks.length);
  const marks = nowNext(today, now);
  const markOf = (t: BoardTask): Mark =>
    t.done || t.date !== today.date
      ? undefined
      : marks.now.includes(t.id)
        ? 'now'
        : marks.next === t.id
          ? 'next'
          : marks.overdue.includes(t.id)
            ? 'overdue'
            : undefined;

  const patch = (t: Task & { date: string }, json: object, optimistic?: (data: FocusPayload) => FocusPayload) =>
    run(() => api(taskUrl(t.date, t.id), { method: 'PATCH', json }), optimistic);
  const toggle = (t: BoardTask, clicks: number) => {
    // The second click of a double click would tick off the next task, which has moved up by then.
    if (clicks > 1) return;
    setToast(t.done || t.final ? null : "Done for today. It's back tomorrow.");
    patch(t, { done: !t.done }, (d) => toggled(d, t));
  };
  const dismiss = (t: BoardTask) =>
    patch(t, { dismissed: true }).then((ok) => {
      if (ok) setToast(`Dismissed "${t.title}"`);
    });
  const remove = (t: BoardTask) => {
    const where = t.inCalendar ? ' It will also be deleted from Google Calendar.' : '';
    if (confirm(`Delete "${t.title}"?${where}`)) run(() => api(taskUrl(t.date, t.id), { method: 'DELETE' }));
  };
  const save = (t: BoardTask, edits: TaskEdits) => patch(t, edits);
  const add = ({ date, ...task }: NewTask) => run(() => api(`/api/day/${date}/tasks`, { method: 'POST', json: task }));

  const item = (t: BoardTask) => (
    <TaskItem
      key={t.id}
      task={t}
      today={today.date}
      timezone={timezone}
      clock={clock}
      mark={markOf(t)}
      onToggle={(e) => toggle(t, e.detail)}
      onDismiss={() => dismiss(t)}
      onEdit={() => setEditing(t)}
      onDelete={() => remove(t)}
    />
  );

  return (
    <main className="space-y-5">
      {celebrating ? <Celebration streak={streak.current} /> : null}

      <header key={today.date} className="animate-slide-up">
        <p className="font-type text-xs uppercase tracking-widest text-ink-soft">Today</p>
        <h1 className="font-hand text-5xl font-bold leading-tight">{weekdayOf(today.date)}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-type text-sm text-ink-soft">
          <span>{monthDay(today.date)}</span>
          <span>{boardSummary(boardTasks(board))}</span>
          {streak.current > 1 ? <span>{streak.current}-day streak</span> : null}
        </div>
        {counts.total ? (
          <div className="mt-3 flex items-center gap-3">
            <div
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"
              role="progressbar"
              aria-label="Today's tasks"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-full rounded-full bg-done transition-all duration-500" style={{ width: `${pct}%` }} />
            </div>
            <span className="font-type text-xs text-ink-soft">
              {counts.done}/{counts.total} today
            </span>
          </div>
        ) : null}
      </header>

      <QuickAdd today={today.date} timezone={timezone} categories={categories} onAdd={add} />

      {today.allDone ? (
        <p className="flex items-center gap-2 rounded-xl bg-done/10 px-4 py-2.5 font-hand text-lg font-bold text-done">
          <CheckIcon className="size-5" /> All done for today
        </p>
      ) : null}

      <div key={`list-${today.date}`} className="animate-slide-up space-y-4">
        {groups.length === 0 ? (
          <p className="rounded-2xl bg-paper p-6 text-center font-hand text-xl text-ink-soft">Nothing planned. Enjoy it.</p>
        ) : null}
        {groups.map((g) => {
          const { name, color } = PRIORITY_STYLE[g.priority];
          return (
            <section key={g.priority} className="rounded-2xl bg-paper px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
              <div className="mb-1 flex items-baseline justify-between">
                <h2
                  className="px-1 font-hand text-2xl font-bold"
                  style={{ background: `linear-gradient(transparent 55%, ${color}55 55%, ${color}55 90%, transparent 90%)` }}
                >
                  {name}
                </h2>
                <span className="font-type text-xs text-ink-soft">{g.tasks.length}</span>
              </div>
              <ul>{g.tasks.map(item)}</ul>
            </section>
          );
        })}
      </div>

      {board.done.length ? (
        <details className="rounded-2xl bg-paper px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
          <summary className="cursor-pointer px-1 font-hand text-lg font-bold text-ink-soft">Ticked off today ({board.done.length})</summary>
          <ul className="mt-1">{board.done.map(item)}</ul>
        </details>
      ) : null}

      {board.dismissed.length ? (
        <div className="font-type text-xs text-ink-soft">
          <button type="button" onClick={() => setShowDismissed(!showDismissed)} className="underline">
            {showDismissed ? 'Hide' : 'Show'} {board.dismissed.length} dismissed
          </button>
          {showDismissed ? (
            <ul className="mt-2 space-y-1">
              {board.dismissed.map((t) => (
                <li key={t.id} className="flex items-center gap-3">
                  <span className="text-ink-faded line-through">{t.title}</span>
                  <button type="button" onClick={() => patch(t, { dismissed: false })} className="underline">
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
        <div
          role="status"
          className="fixed inset-x-0 bottom-6 z-40 mx-auto w-fit max-w-[90vw] rounded-3xl bg-ink px-4 py-2 text-center text-sm text-paper shadow-lg"
        >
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
