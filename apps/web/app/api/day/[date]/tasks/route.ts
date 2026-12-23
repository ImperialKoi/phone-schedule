import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { LOOKAHEAD_DAYS, addDays, atLocalTime, choiceKey, editRecord, monthDay, type AddedTask } from '@reminder/shared';
import { insertEvent } from '@reminder/shared/google';
import { defaultEnd } from '@reminder/shared/quick-add';
import { focusPayload, loadContext, mutateDay, mutateTasks, resolveDay, viewFor, type Context } from '@/lib/data';
import { googleConfigured, googleToken, writeTarget } from '@/lib/google-calendar';
import { handle, HttpError, readBody } from '@/lib/http';
import * as v from '@/lib/validate';

interface NewTaskBody {
  title?: unknown;
  start?: unknown;
  end?: unknown;
  colorKey?: unknown;
  addToCalendar?: unknown;
  importance?: unknown;
  ongoing?: unknown;
}

/** Adds a task, writing it to Google Calendar first unless `addToCalendar` is false. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ date: string }> }) {
  return handle(
    req,
    async () => {
      const { date: ref } = await params;
      const body = await readBody<NewTaskBody>(req);
      const title = v.title(body.title);
      const colorKey = v.colorKey(body.colorKey);
      const importance = v.importance(body.importance) ?? undefined;
      const ongoing = v.ongoing(body.ongoing) ?? undefined;
      const start = v.time(body.start, 'start');
      const end = start ? (v.time(body.end, 'end') ?? defaultEnd(start)) : undefined;
      if (start && end && end <= start) throw new HttpError(400, 'The end time must be after the start');

      const ctx = await loadContext([ref]);
      const requested = resolveDay(ref, ctx.today);
      if (!requested) throw new HttpError(400, 'Use today, tomorrow or YYYY-MM-DD');
      // A page left open past midnight still means "today".
      const date = requested < ctx.today ? ctx.today : requested;

      const startAt = start ? atLocalTime(date, start, ctx.timezone) : undefined;
      const endAt = end ? atLocalTime(date, end, ctx.timezone) : undefined;

      let id = `local:${randomUUID()}`;
      let calendarId: string | undefined;
      let warning: string | undefined;
      if (body.addToCalendar !== false) {
        if (googleConfigured()) {
          // Side effect first, outside the retried state write.
          const target = writeTarget(colorKey, ctx);
          const event = await insertEvent(await googleToken(), target.calendarId, {
            title,
            timeZone: ctx.timezone,
            colorId: target.colorId,
            ...(startAt && endAt ? { start: startAt, end: endAt } : { date }),
          });
          id = `gcal:${event.id}`;
          calendarId = target.calendarId;
        } else {
          warning = 'Google Calendar is not connected, so the task was only added here.';
        }
      }

      if (date > addDays(ctx.today, LOOKAHEAD_DAYS)) {
        warning ??= `Added. It shows on the list from ${monthDay(addDays(date, -LOOKAHEAD_DAYS))}, ${LOOKAHEAD_DAYS} days before.`;
      }

      const task: AddedTask = {
        id,
        title,
        allDay: !startAt,
        colorKey,
        createdAt: new Date().toISOString(),
        ...(startAt && endAt ? { start: startAt.toISOString(), end: endAt.toISOString() } : {}),
        ...(calendarId ? { calendarId } : {}),
      };
      let set: Context | undefined;
      if (importance !== undefined || ongoing !== undefined) {
        set = await mutateTasks(date, (file) => editRecord(file, choiceKey(task), (r) => Object.assign(r, { importance, ongoing })), `Set up "${title}"`);
      }
      const latest = await mutateDay(date, (state) => void state.added.push(task), `Add "${title}"`, set);
      return { ...focusPayload(latest), view: viewFor(latest, date), task, warning };
    },
    { write: true },
  );
}
