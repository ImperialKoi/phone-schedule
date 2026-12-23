'use client';

import { useState, type MouseEvent } from 'react';
import { dueLabel, formatTime, type BoardTask } from '@reminder/shared';
import { CheckIcon, MoreIcon, PencilIcon, TrashIcon, XIcon } from './icons';
import { onNight } from './night';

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

/** Said in words as well as colour. */
const STATE = {
  now: { word: 'Now', text: 'text-now' },
  next: { word: 'Next', text: 'text-done' },
  overdue: { word: 'Late', text: 'text-overdue' },
};

export function TaskItem({ task: t, today, timezone, clock, mark, onToggle, onDismiss, onEdit, onDelete }: Props) {
  const [open, setOpen] = useState(false);
  const range = t.start && t.end && !t.allDay ? `${formatTime(t.start, timezone, clock)} – ${formatTime(t.end, timezone, clock)}` : undefined;
  const state = t.done ? undefined : t.daysLeft < 0 ? STATE.overdue : mark && STATE[mark];

  return (
    <li className="group flex flex-wrap items-center gap-x-3 py-2.5">
      <button
        type="button"
        onClick={onToggle}
        aria-label={t.done ? `Mark "${t.title}" as not done` : `Mark "${t.title}" as done`}
        aria-pressed={t.done}
        className="grid size-6 shrink-0 place-items-center rounded-full border-2 transition hover:scale-110"
        style={t.done ? { borderColor: 'var(--color-done)', background: 'var(--color-done)' } : { borderColor: onNight(t.color), background: `${t.color}33` }}
      >
        {t.done ? <CheckIcon className="size-3.5 text-desk" /> : null}
      </button>

      <div className="min-w-0 flex-1">
        <p className={`break-words leading-snug ${t.done ? 'text-ink-faded line-through' : ''}`}>{t.title}</p>
        {/* On a phone, runs on under the actions button. */}
        <p className="break-words text-sm text-ink-soft phone:-mr-8">
          <span title={range ?? (t.carriedFrom ? `Rolled over from ${t.carriedFrom}` : undefined)} className={state && `font-semibold ${state.text}`}>
            {state ? `${state.word} · ` : ''}
            {dueLabel(t, today, timezone, clock, true)}
          </span>
          {` · ${t.category}`}
          {t.ongoing ? (t.done && !t.final ? ' · back tomorrow' : ' · ongoing') : ''}
          {t.location ? ` · ${t.location}` : ''}
        </p>
      </div>

      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={`Actions for "${t.title}"`}
        aria-expanded={open}
        className="-mr-2 hidden size-8 shrink-0 place-items-center rounded-full text-ink-soft phone:grid"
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
      className="flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-lg text-sm text-ink-soft hover:bg-field hover:text-ink phone:px-3"
    >
      {children}
      <span className="hidden phone:inline">{label}</span>
    </button>
  );
}
