'use client';

import { useState, type MouseEvent } from 'react';
import { dueLabel, formatTime, type BoardTask } from '@reminder/shared';
import { ArrowIcon, CheckIcon, MoreIcon, PencilIcon, RolloverIcon, TrashIcon, XIcon } from './icons';

export type Mark = 'now' | 'next' | 'overdue' | undefined;

interface Props {
  task: BoardTask;
  today: string;
  timezone: string;
  clock: '12h' | '24h';
  mark: Mark;
  onToggle: (e: MouseEvent) => void;
  onDismiss: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function TaskItem({ task: t, today, timezone, clock, mark, onToggle, onDismiss, onEdit, onDelete }: Props) {
  const [open, setOpen] = useState(false);
  const range = t.start && t.end && !t.allDay ? `${formatTime(t.start, timezone, clock)} – ${formatTime(t.end, timezone, clock)}` : undefined;
  const overdue = t.daysLeft < 0 || mark === 'overdue';

  return (
    <li className="group flex flex-wrap items-start gap-x-2.5 py-2 sm:gap-x-3">
      <button
        type="button"
        onClick={onToggle}
        aria-label={t.done ? `Mark "${t.title}" as not done` : `Mark "${t.title}" as done`}
        aria-pressed={t.done}
        className="grid size-6 shrink-0 -rotate-3 place-items-center rounded-md border-2 transition hover:scale-110"
        style={{ borderColor: t.done ? 'var(--color-ink-faded)' : t.color }}
      >
        {t.done ? <CheckIcon className="size-4 text-ink-soft" /> : null}
      </button>

      <span
        title={range ?? (t.carriedFrom ? `Rolled over from ${t.carriedFrom}` : undefined)}
        className={`flex w-20 shrink-0 items-center gap-1 pt-1 font-type text-[13px] sm:w-24 ${
          t.done ? 'text-ink-faded' : overdue ? 'text-overdue' : 'text-ink-soft'
        } ${mark === 'now' || mark === 'next' ? 'font-bold' : ''}`}
      >
        {t.carriedFrom ? <RolloverIcon /> : null}
        {dueLabel(t, today, timezone, clock, true)}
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
        {/* On a phone, runs on under the actions button. */}
        <div className="mt-0.5 text-xs text-ink-soft phone:-mr-8">
          <div className="flex items-center gap-2">
            <span className="size-2 shrink-0 rounded-full" style={{ background: t.color }} />
            <span className="truncate">{t.category}</span>
            {t.ongoing ? (
              <span className="shrink-0 rounded-full border border-line px-1.5 leading-4">{t.done && !t.final ? 'back tomorrow' : 'ongoing'}</span>
            ) : null}
          </div>
          {t.location ? <div className="truncate">{t.location}</div> : null}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={`Actions for "${t.title}"`}
        aria-expanded={open}
        className="-my-1 -mr-2 hidden size-8 shrink-0 place-items-center rounded-full text-ink-soft phone:grid"
      >
        <MoreIcon />
      </button>
      <div
        className={`flex shrink-0 items-center gap-0.5 opacity-0 transition focus-within:opacity-100 group-hover:opacity-100 phone:w-full phone:justify-end phone:pt-1 phone:opacity-100 ${
          open ? '' : 'phone:hidden'
        }`}
      >
        <IconButton label="Edit" onClick={onEdit}>
          <PencilIcon />
        </IconButton>
        {t.editable ? (
          <IconButton label="Delete" onClick={onDelete}>
            <TrashIcon />
          </IconButton>
        ) : null}
        {t.final && !t.done ? (
          <IconButton label="Dismiss" onClick={onDismiss}>
            <XIcon />
          </IconButton>
        ) : null}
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
      className="flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-full text-sm text-ink-soft hover:bg-line/70 hover:text-ink phone:px-3"
    >
      {children}
      <span className="hidden phone:inline">{label}</span>
    </button>
  );
}
