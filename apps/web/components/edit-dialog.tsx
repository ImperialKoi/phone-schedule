'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { hhmmIn, type Task } from '@reminder/shared';
import type { CategoryOption } from '@/lib/types';

export interface TaskEdits {
  title: string;
  start: string | null;
  end: string | null;
  colorKey: string;
}

interface Props {
  task: Task | null;
  timezone: string;
  categories: CategoryOption[];
  onSave: (task: Task, edits: TaskEdits) => void;
  onClose: () => void;
}

export function EditDialog({ task, timezone, categories, onSave, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [colorKey, setColorKey] = useState('');

  useEffect(() => {
    if (!task) {
      ref.current?.close();
      return;
    }
    setTitle(task.title);
    setStart(task.start && !task.allDay ? hhmmIn(task.start, timezone) : '');
    setEnd(task.end && !task.allDay ? hhmmIn(task.end, timezone) : '');
    setColorKey(task.colorKey);
    ref.current?.showModal();
  }, [task, timezone]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!task || !title.trim()) return;
    onSave(task, { title: title.trim(), start: start || null, end: start && end ? end : null, colorKey });
    onClose();
  }

  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-paper p-0 shadow-xl backdrop:bg-ink/30">
      <form onSubmit={submit} className="space-y-4 p-6">
        <h2 className="font-hand text-2xl font-bold">Edit task</h2>
        <label className="block text-sm">
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2" />
        </label>
        <div className="flex gap-3">
          <label className="block flex-1 text-sm">
            Start
            <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2" />
          </label>
          <label className="block flex-1 text-sm">
            End
            <input type="time" value={end} disabled={!start} onChange={(e) => setEnd(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 disabled:opacity-50" />
          </label>
        </div>
        <p className="-mt-2 text-xs text-ink-soft">Leave the start empty for a task without a time.</p>
        <label className="block text-sm">
          Category
          <select value={colorKey} onChange={(e) => setColorKey(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2">
            {categories.map((c) => (
              <option key={c.colorKey} value={c.colorKey}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-ink-soft hover:bg-line/60">
            Cancel
          </button>
          <button type="submit" className="rounded-lg bg-ink px-4 py-2 font-medium text-paper">
            Save
          </button>
        </div>
      </form>
    </dialog>
  );
}
