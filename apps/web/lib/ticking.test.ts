import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, boardTasks, type AddedTask, type BoardTask, type CalendarEvent, type MutationPayload, type TasksFile } from '@reminder/shared';
import { patchEvent } from '@reminder/shared/google';

// The task API against a local data folder: what a tick does, and where it's stored.

vi.mock('@reminder/shared/google', async (original) => ({
  ...(await original<object>()),
  refreshAccessToken: async () => 'token',
  patchEvent: vi.fn(),
}));

const TZ = 'America/Toronto';
const today = '2026-10-18';
const d = (n: number) => addDays(today, n);
const at = (date: string) => new Date(`${date}T12:00:00-04:00`);

const event = (id: string, title: string, start: string, end = addDays(start, 1), colorId = '5'): CalendarEvent => ({
  id,
  calendarId: 'me@example.com',
  title,
  colorId,
  allDay: true,
  start,
  end,
});
const timed = (id: string, title: string, start: string, end: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  ...event(id, title, start.slice(0, 10)),
  allDay: false,
  start: `${start}:00-04:00`,
  end: `${end}:00-04:00`,
  ...extra,
});
const events = [event('mail', 'Email sponsors', d(5)), event('essay', 'Essay due', d(3)), event('fair', 'Science fair', d(-1), d(3))];

let dir: string;
let api: {
  GET: typeof import('@/app/api/focus/route').GET;
  POST: typeof import('@/app/api/day/[date]/tasks/route').POST;
  PATCH: typeof import('@/app/api/day/[date]/tasks/[id]/route').PATCH;
};

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'reminder-'));
  vi.stubEnv('DATA_DIR', dir);
  vi.stubEnv('DEVICE_TOKEN', 'test-token');
  vi.stubEnv('SESSION_SECRET', 'x'.repeat(64));
  api = {
    GET: (await import('@/app/api/focus/route')).GET,
    POST: (await import('@/app/api/day/[date]/tasks/route')).POST,
    PATCH: (await import('@/app/api/day/[date]/tasks/[id]/route')).PATCH,
  };
});

async function write(file: string, content: unknown) {
  await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
  await writeFile(path.join(dir, file), JSON.stringify(content));
}

/** What a sync writes: the calendar from that day on, and optionally the day's rollover. */
async function sync(from: string, all: CalendarEvent[], carry?: object[]) {
  for (let n = 0; n <= 12; n++) {
    const date = addDays(from, n);
    const on = (e: CalendarEvent) => (e.allDay ? e.start <= date && date < e.end : e.start.slice(0, 10) <= date && date <= e.end.slice(0, 10));
    await write(`calendar/${date}.json`, { date, timezone: TZ, events: all.filter(on) });
  }
  if (carry) await write(`carry/${from}.json`, { date: from, from: addDays(from, -1), tasks: carry });
}

/** A task added in the app and written to Google Calendar. */
const added = (id: string, title: string, createdAt: string, extra: Partial<AddedTask> = {}): AddedTask => ({
  id: `gcal:${id}`,
  title,
  allDay: true,
  colorKey: 'event:5',
  calendarId: 'me@example.com',
  createdAt,
  ...extra,
});

beforeEach(async () => {
  await rm(dir, { recursive: true, force: true });
  await sync(d(-1), events);
  const calendar = { id: 'me@example.com', name: 'Me', color: '#9fc6e7', accessRole: 'owner', primary: true, selected: true };
  await write('calendars.json', { timezone: TZ, calendars: [calendar] });
  vi.useFakeTimers({ now: at(today), toFake: ['Date'] });
  vi.mocked(patchEvent).mockClear();
});

afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

const request = (method: string, body?: unknown) =>
  new NextRequest('http://localhost/api', { method, headers: { authorization: 'Bearer test-token' }, ...(body ? { body: JSON.stringify(body) } : {}) });

async function payload(date: string): Promise<MutationPayload> {
  vi.setSystemTime(at(date));
  return (await (await api.GET(request('GET'))).json()) as MutationPayload;
}
/** What's on the list on a day. */
const on = async (date: string): Promise<BoardTask[]> => boardTasks((await payload(date)).board);
const titles = async (date: string) => (await on(date)).map((t) => t.title).sort();

async function change(title: string, body: unknown, task?: BoardTask) {
  const t = task ?? (await on(new Date().toISOString().slice(0, 10))).find((x) => x.title === title)!;
  const res = await api.PATCH(request('PATCH', body), { params: Promise.resolve({ date: t.date, id: encodeURIComponent(t.id) }) });
  return { status: res.status, task: t, ...((await res.json()) as MutationPayload & { error?: string }) };
}
const stored = async <T,>(file: string) => JSON.parse(await readFile(path.join(dir, file), 'utf8')) as T;

describe('ticking off', () => {
  it('finishes a one-off task for good, days ahead', async () => {
    const res = await change('Email sponsors', { done: true });
    expect(boardTasks(res.board).map((t) => t.title)).not.toContain('Email sponsors');
    for (const n of [1, 5, 6]) expect(await titles(d(n))).not.toContain('Email sponsors');
  });

  it('clears an ongoing task for today only, until the day before it’s due', async () => {
    const res = await change('Essay due', { done: true });
    expect(boardTasks(res.board).map((t) => t.title)).not.toContain('Essay due');
    expect(res.board.done).toMatchObject([{ title: 'Essay due', final: false }]);
    expect(await titles(d(1))).toContain('Essay due');

    vi.setSystemTime(at(d(2)));
    await change('Essay due', { done: true });
    for (const n of [2, 3, 4]) expect(await titles(d(n))).not.toContain('Essay due');
  });

  it('brings an unfinished ongoing task back as overdue', async () => {
    const overdue = (await on(d(4))).find((t) => t.title === 'Essay due')!;
    expect(overdue).toMatchObject({ daysLeft: -1, final: true, carriedFrom: d(3), priority: 'high' });
    await change('Essay due', { done: true }, overdue);
    expect(await titles(d(4))).not.toContain('Essay due');
  });

  it('treats an event over several days as one task', async () => {
    expect((await titles(today)).filter((t) => t === 'Science fair')).toHaveLength(1);
    await change('Science fair', { done: true });
    expect(await titles(today)).not.toContain('Science fair');
    expect(await titles(d(1))).toContain('Science fair');
    await change('Science fair', { done: true });
    for (const n of [1, 2, 3]) expect(await titles(d(n))).not.toContain('Science fair');
  });

  it('can be undone, whether it was for today or for good', async () => {
    for (const title of ['Email sponsors', 'Essay due', 'Science fair']) {
      const { task } = await change(title, { done: true });
      const res = await change(title, { done: false }, task);
      expect(boardTasks(res.board).map((t) => t.title)).toContain(title);
      expect(res.board.done).toEqual([]);
    }
    expect((await stored<TasksFile>('tasks.json')).tasks).toEqual({});
  });

  it('works from a page left open since yesterday', async () => {
    const fair = (await on(today)).find((t) => t.title === 'Science fair')!;
    vi.setSystemTime(at(d(1)));
    const res = await change('Science fair', { done: true }, fair);
    expect(res.status).toBe(200);
    expect(boardTasks(res.board).map((t) => t.title)).not.toContain('Science fair');
  });
});

describe('dismissing', () => {
  it('is refused for an ongoing task until the day before it’s due', async () => {
    expect((await change('Essay due', { dismissed: true })).status).toBe(400);
    vi.setSystemTime(at(d(2)));
    expect((await change('Essay due', { dismissed: true })).status).toBe(200);
    expect(await titles(d(3))).not.toContain('Essay due');
  });

  it('is allowed once the task is made one-off', async () => {
    expect((await change('Essay due', { ongoing: false })).status).toBe(200);
    const res = await change('Essay due', { dismissed: true });
    expect(res.board.dismissed.map((t) => t.title)).toEqual(['Essay due']);
  });
});

describe('changing the type of a task ticked off today', () => {
  it('to ongoing brings it back tomorrow', async () => {
    const { task } = await change('Email sponsors', { done: true });
    const res = await change('Email sponsors', { ongoing: true }, task);
    expect(res.board.done).toMatchObject([{ title: 'Email sponsors', final: false }]);
    expect(await titles(d(1))).toContain('Email sponsors');
  });

  it('to one-off finishes it for good', async () => {
    const { task } = await change('Essay due', { done: true });
    const res = await change('Essay due', { ongoing: false }, task);
    expect(res.board.done).toMatchObject([{ title: 'Essay due', final: true }]);
    expect(await titles(d(1))).not.toContain('Essay due');
  });
});

describe('changes made in Google Calendar', () => {
  const yesterday = `${d(-1)}T16:00:00Z`;

  it('move a task that was added in the app', async () => {
    const dentist = added('dentist', 'Dentist', `${today}T14:00:00Z`, { allDay: false, start: `${d(3)}T19:00:00Z`, end: `${d(3)}T19:30:00Z` });
    await write(`state/${d(3)}.json`, { date: d(3), done: {}, dismissed: {}, added: [dentist] });
    const res = await payload(today);
    expect(boardTasks(res.board).filter((t) => t.title === 'Dentist')).toMatchObject([{ due: d(3) }]);

    await sync(today, [...events, timed('dentist', 'Dentist', `${d(5)}T15:00`, `${d(5)}T15:30`)]);
    const moved = await payload(today);
    expect(boardTasks(moved.board).filter((t) => t.title === 'Dentist')).toMatchObject([{ due: d(5) }]);
    expect(moved.reminders.map((r) => r.date)).toEqual([d(5)]);
  });

  it('delete a task that was added in the app, once a sync has had the chance to see it', async () => {
    const state = { date: d(3), done: {}, dismissed: {}, added: [added('cake', 'Buy cake', yesterday), added('new', 'Added just now', `${today}T14:00:00Z`)] };
    await write(`state/${d(3)}.json`, state);
    expect(await titles(today)).toContain('Buy cake');
    await sync(today, events, []);
    expect(await titles(today)).not.toContain('Buy cake');
    expect(await titles(today)).toContain('Added just now');
  });

  it('don’t affect tasks in a calendar that isn’t synced', async () => {
    const state = { date: d(3), done: {}, dismissed: {}, added: [added('cake', 'Buy cake', yesterday, { calendarId: 'hidden@example.com' })] };
    await write(`state/${d(3)}.json`, state);
    await sync(today, events, []);
    expect(await titles(today)).toContain('Buy cake');
  });

  it('reschedule an overdue task', async () => {
    const essay = events.find((e) => e.id === 'essay')!;
    expect((await on(d(4))).find((t) => t.title === 'Essay due')).toMatchObject({ daysLeft: -1 });
    await sync(d(4), [{ ...essay, start: d(9), end: d(10) }], [
      { id: 'carry:gcal:essay', originalId: 'gcal:essay', title: 'Essay due', colorKey: 'event:5', firstDate: d(3), eventId: 'essay' },
    ]);
    expect((await on(d(4))).filter((t) => t.title === 'Essay due')).toMatchObject([{ due: d(9), source: 'calendar' }]);
  });

  it('don’t bring back a one-off that was ticked off ahead of time', async () => {
    await change('Email sponsors', { done: true });
    await sync(today, [event('mail', 'Email sponsors', d(7))]);
    expect(await titles(today)).not.toContain('Email sponsors');
    expect(await titles(d(7))).not.toContain('Email sponsors');
  });

  it('keep an event’s length when its title is edited in the app', async () => {
    for (const name of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN']) vi.stubEnv(name, 'x');
    await write(`state/${d(1)}.json`, { date: d(1), done: {}, dismissed: {}, added: [added('camp', 'Camp', yesterday)] });
    await sync(today, [event('camp', 'Camp', d(1), d(4))]);
    const res = await change('Camp', { title: 'Science camp', start: null, end: null, colorKey: 'event:5' });
    expect(boardTasks(res.board)).toContainEqual(expect.objectContaining({ title: 'Science camp', due: d(3) }));
    const sent = vi.mocked(patchEvent).mock.calls[0]![3];
    expect(sent).toMatchObject({ title: 'Science camp' });
    expect(Object.keys(sent)).not.toEqual(expect.arrayContaining(['date']));
    expect(Object.keys(sent)).not.toEqual(expect.arrayContaining(['start']));

    await change('Science camp', { title: 'Science camp', start: '09:00', end: '10:00', colorKey: 'event:5' });
    expect(vi.mocked(patchEvent).mock.calls[1]![3]).toMatchObject({ start: new Date(`${d(1)}T13:00:00Z`) });
  });
});

describe('tasks more than a month ahead', () => {
  /** What the sync writes for a later day with something on it. */
  const later = async (date: string, on: CalendarEvent[], syncedOn = today) => {
    await write(`calendar/${date}.json`, { date, timezone: TZ, events: on });
    await write('calendars.json', { ...(await stored<object>('calendars.json')), laterSyncedOn: syncedOn });
  };
  const add = async (date: string, title: string) => {
    const body = { title, colorKey: 'event:5', addToCalendar: false };
    return (await (await api.POST(request('POST', body), { params: Promise.resolve({ date }) })).json()) as MutationPayload;
  };

  it('are on the list as soon as they are added, in deadline order', async () => {
    await add('2028-06-01', 'Graduate');
    const res = await add('2027-02-28', 'Science project');
    expect(res.warning).toBeUndefined();
    expect(boardTasks(res.board).slice(-2)).toMatchObject([
      { title: 'Science project', due: '2027-02-28', priority: 'low' },
      { title: 'Graduate', due: '2028-06-01', priority: 'low' },
    ]);
    expect(await titles(today)).toEqual(expect.arrayContaining(['Science project', 'Graduate', 'Email sponsors']));
    // Every day until it's due, and then it's overdue.
    for (const day of ['2027-01-28', '2027-01-29', '2027-02-28', '2027-03-01']) expect(await titles(day)).toContain('Science project');
  });

  it('come from Google Calendar too', async () => {
    await later('2027-04-10', [event('trip', 'Spring trip', '2027-04-10', '2027-04-14')]);
    expect((await on(today)).at(-1)).toMatchObject({ title: 'Spring trip', due: '2027-04-13' });
  });

  it('can be ticked off, and undone', async () => {
    await later('2027-04-10', [event('trip', 'Book trip', '2027-04-10')]);
    await add('2027-02-28', 'Buy skis');
    for (const title of ['Book trip', 'Buy skis']) {
      const res = await change(title, { done: true });
      expect(boardTasks(res.board).map((t) => t.title)).not.toContain(title);
      const undone = await change(title, { done: false }, res.board.done.find((t) => t.title === title));
      expect(boardTasks(undone.board).map((t) => t.title)).toContain(title);
      await change(title, { done: true });
      for (const n of [0, 1, 40]) expect(await titles(d(n))).not.toContain(title);
    }
  });

  it('leave the list when they are deleted or moved in Google Calendar', async () => {
    const yesterday = at(d(-1)).toISOString();
    await write(`state/2027-02-28.json`, { date: '2027-02-28', done: {}, dismissed: {}, added: [added('a', 'Deleted', yesterday), added('b', 'Moved', yesterday)] });
    expect(await titles(today)).toEqual(expect.arrayContaining(['Deleted', 'Moved']));
    await sync(today, events, []);
    await later('2027-02-28', []);
    await later('2027-03-05', [event('b', 'Moved', '2027-03-05')]);
    expect((await on(today)).filter((t) => ['Deleted', 'Moved'].includes(t.title))).toMatchObject([{ title: 'Moved', due: '2027-03-05' }]);
  });

  it('stay when only the nearer days could be synced', async () => {
    const yesterday = at(d(-1)).toISOString();
    await write(`state/2027-02-28.json`, { date: '2027-02-28', done: {}, dismissed: {}, added: [added('a', 'New', yesterday)] });
    // Still where it was before it moved to yesterday.
    const carried = { id: 'carry:gcal:c', originalId: 'gcal:c', eventId: 'c', title: 'Dentist', colorKey: 'event:5', firstDate: d(-1) };
    await sync(today, events, [carried]);
    await later('2027-02-28', [event('c', 'Dentist', '2027-02-28')], d(-1));
    expect(await on(today)).toEqual(expect.arrayContaining([expect.objectContaining({ title: 'New' }), expect.objectContaining({ title: 'Dentist', due: d(-1) })]));
    await later('2027-02-28', []);
    expect(await titles(today)).not.toContain('New');
  });

  it('are no longer overdue when moved there', async () => {
    const carried = { id: 'carry:gcal:c', originalId: 'gcal:c', eventId: 'c', title: 'Dentist', colorKey: 'event:5', firstDate: d(-1) };
    await sync(today, events, [carried]);
    expect((await on(today)).find((t) => t.title === 'Dentist')).toMatchObject({ due: d(-1) });
    await later('2027-03-05', [event('c', 'Dentist', '2027-03-05')]);
    expect((await on(today)).filter((t) => t.title === 'Dentist')).toMatchObject([{ due: '2027-03-05' }]);
  });
});

describe('when the sync stops running', () => {
  it('keeps unfinished tasks on the list', async () => {
    for (const n of [4, 5, 8]) expect((await on(d(n))).find((t) => t.title === 'Essay due')).toMatchObject({ carriedFrom: d(3) });
  });
});
