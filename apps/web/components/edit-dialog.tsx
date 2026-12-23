'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { hhmmIn, type BoardTask, type Importance } from '@reminder/shared';
import type { CategoryOption } from '@/lib/types';

/** Only what changed. Null importance or type: worked out automatically. */
export interface TaskEdits {
  title?: string;
  start?: string | null;
  end?: string | null;
  colorKey?: string;
  importance?: Importance | null;
  ongoing?: boolean | null;
}

interface Props {
  task: BoardTask | null;
  timezone: string;
  categories: CategoryOption[];
  onSave: (task: BoardTask, edits: TaskEdits) => void;
  onClose: () => void;
}

const FIELD = 'mt-1 w-full rounded-lg border border-line bg-white px-3 py-2';

export function EditDialog({ task, timezone, categories, onSave, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (task) ref.current?.showModal();
    else ref.current?.close();
  }, [task]);

  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-paper p-0 text-ink shadow-xl backdrop:bg-ink/30">
      {task ? <EditForm key={task.id} task={task} timezone={timezone} categories={categories} onSave={onSave} onClose={onClose} /> : null}
    </dialog>
  );
}

function EditForm({ task, timezone, categories, onSave, onClose }: Props & { task: BoardTask }) {
  const time = (value?: string) => (value && !task.allDay ? hhmmIn(value, timezone) : '');
  const [title, setTitle] = useState(task.title);
  const [start, setStart] = useState(time(task.start));
  const [end, setEnd] = useState(time(task.end));
  const [colorKey, setColorKey] = useState(task.colorKey);
  const [importance, setImportance] = useState<Importance | null>(task.chosen?.importance ?? null);
  const [ongoing, setOngoing] = useState<boolean | null>(task.chosen?.ongoing ?? null);

  /** Moving the start keeps the length. */
  function moveStart(next: string) {
    const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
    if (start && end && next && end > start) {
      const to = Math.min(minutes(next) + minutes(end) - minutes(start), 24 * 60 - 1);
      setEnd(`${String(Math.floor(to / 60)).padStart(2, '0')}:${String(to % 60).padStart(2, '0')}`);
    }
    setStart(next);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const edits: TaskEdits = {};
    // Sent together: the server needs the start to change the end.
    if (title !== task.title || start !== time(task.start) || end !== time(task.end) || colorKey !== task.colorKey) {
      Object.assign(edits, { title: title.trim(), start: start || null, end: start && end ? end : null, colorKey });
    }
    if (importance !== (task.chosen?.importance ?? null)) edits.importance = importance;
    if (ongoing !== (task.chosen?.ongoing ?? null)) edits.ongoing = ongoing;
    if (Object.keys(edits).length) onSave(task, edits);
    onClose();
  }

  // What automatic comes to is only known while nothing else is chosen.
  const auto = (chosen: unknown, value: string) => (chosen === undefined ? `Auto (${value})` : 'Auto');

  return (
    <form onSubmit={submit} className="space-y-4 p-6">
      <h2 className="font-hand text-2xl font-bold">Edit task</h2>
      {task.editable ? (
        <>
          <label className="block text-sm">
            Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={FIELD} />
          </label>
          <div className="flex gap-3">
            <label className="block flex-1 text-sm">
              Start
              <input type="time" value={start} onChange={(e) => moveStart(e.target.value)} className={FIELD} />
            </label>
            <label className="block flex-1 text-sm">
              End
              <input type="time" value={end} disabled={!start} onChange={(e) => setEnd(e.target.value)} className={`${FIELD} disabled:opacity-50`} />
            </label>
          </div>
          <p className="-mt-2 text-xs text-ink-soft">Leave the start empty for a task without a time.</p>
          <label className="block text-sm">
            Category
            <select value={colorKey} onChange={(e) => setColorKey(e.target.value)} className={FIELD}>
              {categories.map((c) => (
                <option key={c.colorKey} value={c.colorKey}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <div>
          <p className="break-words font-medium">{task.title}</p>
          <p className="mt-0.5 text-xs text-ink-soft">
            {task.inCalendar ? 'The title, time and category are edited in Google Calendar.' : 'The title and category can’t be changed once a task has rolled over.'}{' '}
            {task.htmlLink ? (
              <a href={task.htmlLink} target="_blank" rel="noreferrer" className="underline">
                Open it there
              </a>
            ) : null}
          </p>
        </div>
      )}

      <div className="flex gap-3">
        <label className="block flex-1 text-sm">
          Importance
          <select value={importance ?? ''} onChange={(e) => setImportance((e.target.value || null) as Importance | null)} className={FIELD}>
            <option value="">{auto(task.chosen?.importance, task.importance)}</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
        <label className="block flex-1 text-sm">
          Type
          <select
            value={ongoing === null ? '' : String(ongoing)}
            onChange={(e) => setOngoing(e.target.value ? e.target.value === 'true' : null)}
            className={FIELD}
          >
            <option value="">{auto(task.chosen?.ongoing, task.ongoing ? 'ongoing' : 'one-off')}</option>
            <option value="true">Ongoing</option>
            <option value="false">One-off</option>
          </select>
        </label>
      </div>
      <div className="-mt-2 space-y-1 text-xs text-ink-soft">
        <p>Ongoing: ticking it off clears it for that day only, until the day before it&apos;s due.</p>
        <p>One-off: ticking it off finishes it.</p>
        {task.recurringEventId ? <p>This event repeats, so importance and type apply to every occurrence.</p> : null}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-ink-soft hover:bg-line/60">
          Cancel
        </button>
        <button type="submit" className="rounded-lg bg-ink px-4 py-2 font-medium text-paper">
          Save
        </button>
      </div>
    </form>
  );
}
