'use client';

import { formatTime, sinceLabel, type Task } from '@reminder/shared';
import { ArrowIcon, CheckIcon, PencilIcon, RolloverIcon, TrashIcon, XIcon } from './icons';

export type Mark = 'now' | 'next' | 'overdue' | undefined;

interface Props {
  task: Task;
  color: string;
  date: string;
  timezone: string;
  clock: '12h' | '24h';
  mark: Mark;
  onToggle: () => void;
  onDismiss: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function TaskItem({ task: t, color, date, timezone, clock, mark, onToggle, onDismiss, onEdit, onDelete }: Props) {
  const label = t.carriedFrom
    ? sinceLabel(t.carriedFrom, date)
    : t.allDay || !t.start
      ? 'all day'
      : formatTime(t.start, timezone, clock);
  const range = t.start && t.end && !t.allDay ? `${formatTime(t.start, timezone, clock)} – ${formatTime(t.end, timezone, clock)}` : undefined;

  return (
    <li className="group flex items-center gap-3 py-1.5">
      <button
        type="button"
        onClick={onToggle}
        aria-label={t.done ? `Mark "${t.title}" as not done` : `Mark "${t.title}" as done`}
        aria-pressed={t.done}
        className="grid size-6 shrink-0 -rotate-3 place-items-center rounded-md border-2 transition hover:scale-110"
        style={{ borderColor: t.done ? 'var(--color-ink-faded)' : color }}
      >
        {t.done ? <CheckIcon className="size-4 text-ink-soft" /> : null}
      </button>

      <span
        title={range ?? (t.carriedFrom ? `Rolled over from ${t.carriedFrom}` : undefined)}
        className={`flex w-[4.4rem] shrink-0 items-center gap-1 font-type text-[13px] ${
          t.done ? 'text-ink-faded' : mark === 'overdue' ? 'text-overdue' : 'text-ink-soft'
        } ${mark === 'now' || mark === 'next' ? 'font-bold' : ''}`}
      >
        {t.carriedFrom ? <RolloverIcon /> : null}
        {label}
      </span>

      <div className="min-w-0 flex-1">
        <span className={`break-words ${t.done ? 'struck' : ''} ${mark === 'now' ? 'highlight font-semibold' : ''}`}>
          {t.title}
        </span>
        {mark === 'next' ? (
          <span className="ml-2 inline-flex items-center gap-0.5 font-type text-xs text-ink-soft">
            next <ArrowIcon className="size-3" />
          </span>
        ) : null}
        {t.location ? <div className="truncate text-xs text-ink-soft">{t.location}</div> : null}
      </div>

      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
        {t.editable ? (
          <>
            <IconButton label="Edit" onClick={onEdit}>
              <PencilIcon />
            </IconButton>
            <IconButton label="Delete" onClick={onDelete}>
              <TrashIcon />
            </IconButton>
          </>
        ) : null}
        <IconButton label="Dismiss" onClick={onDismiss}>
          <XIcon />
        </IconButton>
      </div>
    </li>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="grid size-8 place-items-center rounded-full text-ink-soft hover:bg-line/70 hover:text-ink"
    >
      {children}
    </button>
  );
}
