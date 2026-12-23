import type { NextRequest } from 'next/server';
import {
  allTasks,
  atLocalTime,
  carriedIdFor,
  choiceKey,
  editRecord,
  isFinal,
  localDateOf,
  hhmmIn,
  parseColorKey,
  recordKey,
  retick,
  tracksAcrossDays,
  updateRecord,
  type AddedTask,
  type DayState,
  type Task,
  type TasksFile,
} from '@reminder/shared';
import { deleteEvent, patchEvent, type NewEvent } from '@reminder/shared/google';
import { defaultEnd } from '@reminder/shared/quick-add';
import { focusPayload, loadContext, mutateDay, mutateTasks, paths, resolveDay, viewFor, type Context } from '@/lib/data';
import { googleConfigured, googleToken, writeTarget } from '@/lib/google-calendar';
import { handle, HttpError, readBody } from '@/lib/http';
import * as v from '@/lib/validate';

type Params = { params: Promise<{ date: string; id: string }> };

interface PatchBody {
  done?: unknown;
  dismissed?: unknown;
  title?: unknown;
  /** `HH:mm`, or null to make the task untimed. */
  start?: unknown;
  end?: unknown;
  colorKey?: unknown;
  /** For any task. Null goes back to working it out. */
  importance?: unknown;
  ongoing?: unknown;
}

const GONE = 'That task is no longer on this day';

function findTask(ctx: Context, date: string, id: string): Task | undefined {
  const view = viewFor(ctx, date);
  return [...allTasks(view), ...view.dismissed].find((t) => t.id === id);
}

async function locate(params: Params['params']) {
  const { date: ref, id: rawId } = await params;
  const id = v.taskId(rawId);
  const ctx = await loadContext([ref]);
  const date = resolveDay(ref, ctx.today);
  if (!date) throw new HttpError(400, 'Use today, tomorrow or YYYY-MM-DD');
  // A day that's over: act on today's copy. That has the same id if the event
  // is still going on, or the carried one if the task rolled over.
  const day = date < ctx.today ? ctx.today : date;
  const task = findTask(ctx, day, id) ?? (day === date ? undefined : findTask(ctx, day, carriedIdFor(id)));
  if (!task) throw new HttpError(404, GONE);
  return { ctx, date: day, id: task.id, task };
}

const dayState = (ctx: Context, date: string) => ctx.files.get(paths.state(date))?.data as DayState | null | undefined;

function addedTask(ctx: Context, date: string, id: string): AddedTask | undefined {
  return dayState(ctx, date)?.added.find((a) => a.id === id);
}

/** Where a tick or dismissal is stored: the task's record, the day's state, or when undoing, wherever it was put. */
function storedIn(ctx: Context, date: string, task: Task, change: { done?: boolean; dismissed?: boolean }): { record: boolean; state: boolean } {
  if (change.done === undefined && change.dismissed === undefined) return { record: false, state: false };
  if (change.done || change.dismissed) {
    const across = tracksAcrossDays(task, date, ctx.today);
    return { record: across, state: !across };
  }
  const record = (ctx.files.get(paths.tasks)?.data as TasksFile | null | undefined)?.tasks[recordKey(task)];
  const state = dayState(ctx, date);
  return {
    record: Boolean(change.done === false ? record?.finishedAt || record?.days?.[ctx.today] : record?.dismissedAt),
    state: Boolean(change.done === false ? state?.done[task.id] : state?.dismissed[task.id]),
  };
}

/**
 * Ticks, unticks, dismisses or restores a task, or sets its importance and
 * kind; edits title, time or category of tasks you added.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  return handle(
    req,
    async () => {
      const body = await readBody<PatchBody>(req);
      const importance = v.importance(body.importance);
      const ongoing = v.ongoing(body.ongoing);
      const tick = {
        done: typeof body.done === 'boolean' ? body.done : undefined,
        dismissed: typeof body.dismissed === 'boolean' ? body.dismissed : undefined,
      };
      const { ctx, date, id, task } = await locate(params);
      if (tick.dismissed && !isFinal(task, ctx.today)) {
        throw new HttpError(400, 'An ongoing task stays until the day before it’s due. Tick it off for today, or make it a one-off task.');
      }
      const editing = ['title', 'start', 'end', 'colorKey'].some((k) => k in body);

      let edits: Partial<AddedTask> | undefined;
      let timeChanged = false;
      if (editing) {
        const current = addedTask(ctx, date, id);
        if (!current) throw new HttpError(400, 'Only tasks you added can be edited. Change calendar events in Google Calendar.');
        const had = task.start && !task.allDay ? { start: hhmmIn(task.start, ctx.timezone), end: task.end && hhmmIn(task.end, ctx.timezone) } : {};
        const start = v.time(body.start, 'start');
        const end = start ? (v.time(body.end, 'end') ?? defaultEnd(start)) : undefined;
        // Only when it changed: an event made longer in Google Calendar would be cut back to this day.
        timeChanged = 'start' in body && (start !== had.start || end !== had.end);
        if (timeChanged && start && end! <= start) throw new HttpError(400, 'The end time must be after the start');

        edits = {
          title: 'title' in body ? v.title(body.title) : task.title,
          colorKey: 'colorKey' in body ? v.colorKey(body.colorKey) : task.colorKey,
          ...(timeChanged && {
            allDay: !start,
            start: start && atLocalTime(date, start, ctx.timezone).toISOString(),
            end: end && atLocalTime(date, end, ctx.timezone).toISOString(),
          }),
        };

        if (id.startsWith('gcal:') && googleConfigured()) {
          const colour = parseColorKey(edits.colorKey!);
          const event: Partial<NewEvent> = { title: edits.title, timeZone: ctx.timezone };
          if (colour?.kind === 'event') event.colorId = colour.colorId;
          if (timeChanged) Object.assign(event, edits.start && edits.end ? { start: new Date(edits.start), end: new Date(edits.end) } : { date });
          const calendarId = current.calendarId ?? writeTarget(current.colorKey, ctx).calendarId;
          await patchEvent(await googleToken(), calendarId, id.slice('gcal:'.length), event);
        }
      }

      const now = new Date().toISOString();
      const stored = storedIn(ctx, date, task, tick);
      const message = tick.done ? `Done: ${id}` : `Update ${id}`;
      let latest: Context | undefined;

      if (edits || stored.state) {
        latest = await mutateDay(
          date,
          (state, view) => {
            if (![...allTasks(view), ...view.dismissed].some((t) => t.id === id)) throw new HttpError(404, GONE);
            if (stored.state) {
              if (tick.done === true) state.done[id] = now;
              if (tick.done === false) delete state.done[id];
              if (tick.dismissed === true) state.dismissed[id] = now;
              if (tick.dismissed === false) delete state.dismissed[id];
            }
            if (edits) {
              const a = state.added.find((x) => x.id === id);
              if (!a) throw new HttpError(400, 'Only tasks you added can be edited');
              Object.assign(a, edits, { editedAt: now }, timeChanged && { timeEditedAt: now });
              if (a.allDay) {
                delete a.start;
                delete a.end;
              }
            }
          },
          message,
        );
      }

      if (stored.record || importance !== undefined || ongoing !== undefined) {
        latest = await mutateTasks(
          date,
          (file) => {
            let next = file;
            if (stored.record) next = editRecord(next, recordKey(task), (r) => updateRecord(r, task, tick, ctx.today, now));
            if (importance !== undefined || ongoing !== undefined) {
              next = editRecord(next, choiceKey(task), (r) => {
                if (importance !== undefined) r.importance = importance ?? undefined;
                if (ongoing !== undefined) r.ongoing = ongoing ?? undefined;
              });
            }
            return next!;
          },
          message,
          latest,
        );
      }

      // A tick made earlier today now means what it does for the new type.
      const tickedAt = task.progress?.[ctx.today] ?? (task.doneAt && localDateOf(task.doneAt, ctx.timezone) === ctx.today ? task.doneAt : undefined);
      const changed = ongoing !== undefined && tickedAt && tick.done === undefined && latest ? findTask(latest, date, id) : undefined;
      if (changed && tickedAt && changed.ongoing !== task.ongoing) {
        latest = await mutateTasks(
          date,
          (file) => editRecord(file, recordKey(task), (r) => retick(r, changed, ctx.today, tickedAt)),
          message,
          latest,
        );
        if (dayState(latest, date)?.done[id]) latest = await mutateDay(date, (state) => void delete state.done[id], message, latest);
      }

      latest ??= await loadContext([date]);
      return { ...focusPayload(latest), view: viewFor(latest, date) };
    },
    { write: true },
  );
}

/** Deletes a task you added, and its Google Calendar event. */
export async function DELETE(req: NextRequest, { params }: Params) {
  return handle(
    req,
    async () => {
      const { ctx, date, id } = await locate(params);
      const current = addedTask(ctx, date, id);
      if (!current) throw new HttpError(400, 'Only tasks you added can be deleted. Dismiss other tasks instead.');
      if (id.startsWith('gcal:') && googleConfigured()) {
        const calendarId = current.calendarId ?? writeTarget(current.colorKey, ctx).calendarId;
        await deleteEvent(await googleToken(), calendarId, id.slice('gcal:'.length));
      }
      const now = new Date().toISOString();
      const latest = await mutateDay(
        date,
        (state) => {
          state.added = state.added.filter((a) => a.id !== id);
          delete state.done[id];
          // Hide the synced calendar copy until the next sync drops it.
          if (id.startsWith('gcal:')) state.dismissed[id] = now;
          else delete state.dismissed[id];
        },
        `Delete ${id}`,
      );
      return { ...focusPayload(latest), view: viewFor(latest, date) };
    },
    { write: true },
  );
}
