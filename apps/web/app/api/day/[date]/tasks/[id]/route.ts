import type { NextRequest } from 'next/server';
import { allTasks, atLocalTime, carriedIdFor, parseColorKey, type AddedTask, type DayState } from '@reminder/shared';
import { deleteEvent, patchEvent, type NewEvent } from '@reminder/shared/google';
import { defaultEnd } from '@reminder/shared/quick-add';
import { focusPayload, loadContext, mutateDay, paths, resolveDay, type Context } from '@/lib/data';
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
}

async function locate(params: Params['params']) {
  const { date: ref, id: rawId } = await params;
  let id = v.taskId(rawId);
  const ctx = await loadContext([ref, 'today']);
  let date = resolveDay(ref, ctx.today);
  if (!date) throw new HttpError(400, 'Use today, tomorrow or YYYY-MM-DD');
  if (date < ctx.today) {
    // The day is over and its unfinished tasks rolled over: act on today's copy.
    date = ctx.today;
    id = carriedIdFor(id);
  }
  return { ctx, date, id };
}

function addedTask(ctx: Context, date: string, id: string): AddedTask | undefined {
  return (ctx.files.get(paths.state(date))?.data as DayState | null)?.added.find((a) => a.id === id);
}

/** Ticks, unticks, dismisses or restores a task; edits title, time or category of tasks you added. */
export async function PATCH(req: NextRequest, { params }: Params) {
  return handle(
    req,
    async () => {
      const body = await readBody<PatchBody>(req);
      const { ctx, date, id } = await locate(params);
      const editing = ['title', 'start', 'end', 'colorKey'].some((k) => k in body);

      let edits: Partial<AddedTask> | undefined;
      if (editing) {
        const current = addedTask(ctx, date, id);
        if (!current) throw new HttpError(400, 'Only tasks you added can be edited. Change calendar events in Google Calendar.');
        const startHHMM = 'start' in body ? v.time(body.start, 'start') : undefined;
        const timed = 'start' in body ? Boolean(startHHMM) : !current.allDay;
        edits = {
          title: 'title' in body ? v.title(body.title) : current.title,
          colorKey: 'colorKey' in body ? v.colorKey(body.colorKey) : current.colorKey,
          allDay: !timed,
        };
        if (timed && startHHMM) {
          const endHHMM = v.time(body.end, 'end') ?? defaultEnd(startHHMM);
          if (endHHMM <= startHHMM) throw new HttpError(400, 'The end time must be after the start');
          edits.start = atLocalTime(date, startHHMM, ctx.timezone).toISOString();
          edits.end = atLocalTime(date, endHHMM, ctx.timezone).toISOString();
        } else if (!timed) {
          edits.start = undefined;
          edits.end = undefined;
        }

        if (id.startsWith('gcal:') && googleConfigured()) {
          const colour = parseColorKey(edits.colorKey!);
          const change: Partial<NewEvent> = { title: edits.title, timeZone: ctx.timezone };
          if (colour?.kind === 'event') change.colorId = colour.colorId;
          if (edits.allDay) change.date = date;
          else if (edits.start && edits.end) Object.assign(change, { start: new Date(edits.start), end: new Date(edits.end) });
          else if (current.start && current.end) Object.assign(change, { start: new Date(current.start), end: new Date(current.end) });
          const calendarId = current.calendarId ?? writeTarget(current.colorKey, ctx).calendarId;
          await patchEvent(await googleToken(), calendarId, id.slice('gcal:'.length), change);
        }
      }

      const now = new Date().toISOString();
      const result = await mutateDay(
        date,
        (state, view) => {
          if (![...allTasks(view), ...view.dismissed].some((t) => t.id === id)) throw new HttpError(404, 'That task is no longer on this day');
          if (body.done === true) state.done[id] = now;
          if (body.done === false) delete state.done[id];
          if (body.dismissed === true) state.dismissed[id] = now;
          if (body.dismissed === false) delete state.dismissed[id];
          if (edits) {
            const a = state.added.find((x) => x.id === id);
            if (!a) throw new HttpError(400, 'Only tasks you added can be edited');
            Object.assign(a, edits, { editedAt: now });
            if (a.allDay) {
              delete a.start;
              delete a.end;
            }
          }
        },
        body.done === true ? `Done: ${id}` : `Update ${id}`,
      );
      return { ...focusPayload(result.ctx), view: result.view };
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
      const result = await mutateDay(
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
      return { ...focusPayload(result.ctx), view: result.view };
    },
    { write: true },
  );
}
