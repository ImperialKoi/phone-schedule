'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { addDays, monthDay, shortWeekday, type DaySummary } from '@reminder/shared';
import { fetcher } from '@/lib/client';
import type { StatsPayload } from '@/lib/types';

const BAR = '#5c6bc0'; // single-series column colour (validated against the paper surface)
const GRID = '#e4dfd3';

export function StatsScreen() {
  const { data, error } = useSWR<StatsPayload>('/api/stats', fetcher, { revalidateOnFocus: true });
  if (error && !data) return <p className="text-overdue">Couldn&apos;t load stats: {error.message}</p>;
  if (!data) return <div className="h-64 animate-pulse rounded-2xl bg-paper" aria-label="Loading" />;

  const { today, streak } = data;
  return (
    <main className="space-y-6">
      <h1 className="font-hand text-5xl font-bold">Stats</h1>

      <div className="grid grid-cols-3 gap-3">
        <Tile label="Current streak" value={`${streak.current}`} unit={streak.current === 1 ? 'day' : 'days'} />
        <Tile label="Best streak" value={`${streak.best}`} unit={streak.best === 1 ? 'day' : 'days'} />
        <Tile label="Today" value={`${today.done}/${today.total}`} unit="done" />
      </div>
      <p className="-mt-3 font-type text-xs text-ink-soft">A streak counts days where nothing rolled over. Days with no tasks don&apos;t break it.</p>

      <Card title="Last 30 days" subtitle="Share of each day's tasks finished">
        <DaysChart days={data.days} todayDate={today.date} />
      </Card>

      <Card title="By category" subtitle="Last 30 days">
        {data.categories.length ? (
          <ul className="space-y-3">
            {data.categories.map((c) => {
              const pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
              return (
                <li key={c.colorKey}>
                  <div className="mb-1 flex items-baseline justify-between text-sm">
                    <span className="flex items-center gap-2">
                      <span className="size-2.5 rounded-sm" style={{ background: c.color }} />
                      {c.name}
                    </span>
                    <span className="font-type text-xs text-ink-soft">
                      {pct}% · {c.done}/{c.total}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-line/60">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: c.color }} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty />
        )}
      </Card>

      <Card title="Rolled over most" subtitle="Tasks that kept moving to the next day">
        {data.rollovers.length ? (
          <ol className="divide-y divide-line">
            {data.rollovers.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="size-2.5 shrink-0 rounded-sm" style={{ background: r.color }} />
                <span className="min-w-0 flex-1 truncate">{r.title}</span>
                <span className="font-type text-xs text-ink-soft">
                  {r.count} {r.count === 1 ? 'time' : 'times'}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-ink-soft">Nothing has rolled over yet.</p>
        )}
      </Card>
    </main>
  );
}

function Tile({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="rounded-2xl bg-paper p-4 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
      <p className="text-xs text-ink-soft">{label}</p>
      <p className="mt-1 whitespace-nowrap text-2xl font-semibold sm:text-3xl">
        {value} <span className="text-sm font-normal text-ink-soft">{unit}</span>
      </p>
    </div>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-paper p-5 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
      <h2 className="font-hand text-2xl font-bold">{title}</h2>
      <p className="mb-4 text-xs text-ink-soft">{subtitle}</p>
      {children}
    </section>
  );
}

function Empty() {
  return <p className="text-sm text-ink-soft">Stats appear after your first full day.</p>;
}

/** One column per day: the share of that day's tasks that got done. */
function DaysChart({ days, todayDate }: { days: DaySummary[]; todayDate: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const byDate = new Map(days.map((d) => [d.date, d]));
  const series = Array.from({ length: 30 }, (_, i) => {
    const date = addDays(todayDate, i - 30);
    return { date, d: byDate.get(date) };
  });
  if (!days.length) return <Empty />;

  const W = 600;
  const H = 200;
  const left = 38;
  const right = 18; // room for the end label beside the last column
  const top = 22; // room for the end label above a 100% column
  const bottom = 24;
  const plotH = H - bottom - top;
  const slot = (W - left - right) / series.length;
  // Thin columns that leave air in each slot.
  const bar = Math.min(24, slot * 0.6);
  const y = (v: number) => top + plotH * (1 - v);
  const last = [...series].reverse().find((s) => s.d && s.d.total > 0);

  return (
    <div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Daily completion over the last 30 days">
          {[0, 0.5, 1].map((v) => (
            <g key={v}>
              <line x1={left} x2={W - right} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
              <text x={left - 6} y={y(v) + 4} textAnchor="end" className="fill-ink-soft font-type text-[13px] tabular-nums">
                {v * 100}%
              </text>
            </g>
          ))}
          {series.map((s, i) => {
            const x = left + i * slot + (slot - bar) / 2;
            const rate = s.d && s.d.total ? s.d.done / s.d.total : null;
            const barTop = rate === null ? y(0) : y(rate);
            const h = y(0) - barTop;
            const r = Math.min(4, h);
            return (
              <g key={s.date}>
                {rate !== null && h > 0 ? (
                  // 4px rounded data end, square at the baseline.
                  <path
                    d={`M${x},${y(0)} V${barTop + r} Q${x},${barTop} ${x + r},${barTop} H${x + bar - r} Q${x + bar},${barTop} ${x + bar},${barTop + r} V${y(0)} Z`}
                    fill={BAR}
                    opacity={hover === null || hover === i ? 1 : 0.55}
                  />
                ) : null}
                {i % 7 === 2 ? (
                  <text x={x + bar / 2} y={H - 6} textAnchor="middle" className="fill-ink-soft font-type text-[13px]">
                    {monthDay(s.date).replace(/^(\w{3})\w*/, '$1')}
                  </text>
                ) : null}
                {/* Hit area: the whole slot, taller than the bar. */}
                <rect
                  x={left + i * slot}
                  y={top}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  tabIndex={0}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                />
              </g>
            );
          })}
          {last?.d ? (
            <text
              x={left + series.indexOf(last) * slot + slot / 2}
              y={y(last.d.done / last.d.total) - 7}
              textAnchor="middle"
              className="fill-ink font-type text-[13px] font-bold"
            >
              {Math.round((last.d.done / last.d.total) * 100)}%
            </text>
          ) : null}
        </svg>
        {hover !== null ? <Tooltip s={series[hover]!} left={((left + hover * slot + slot / 2) / W) * 100} /> : null}
      </div>
      <button type="button" onClick={() => setTable(!table)} className="mt-3 font-type text-xs text-ink-soft underline">
        {table ? 'Hide table' : 'Show as table'}
      </button>
      {table ? (
        <table className="mt-2 w-full text-left text-sm">
          <thead className="font-type text-xs text-ink-soft">
            <tr>
              <th className="py-1 font-normal">Day</th>
              <th className="py-1 text-right font-normal">Done</th>
              <th className="py-1 text-right font-normal">Rolled over</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {[...series].reverse().map((s) => (
              <tr key={s.date} className="border-t border-line">
                <td className="py-1">
                  {shortWeekday(s.date)} {monthDay(s.date)}
                </td>
                <td className="py-1 text-right">{s.d ? `${s.d.done}/${s.d.total}` : '–'}</td>
                <td className="py-1 text-right">{s.d ? s.d.carriedOut : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}

function Tooltip({ s, left }: { s: { date: string; d?: DaySummary }; left: number }) {
  const pct = s.d && s.d.total ? Math.round((s.d.done / s.d.total) * 100) : null;
  return (
    <div
      className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg bg-ink px-3 py-2 text-xs text-paper shadow-lg"
      style={{ left: `${Math.min(88, Math.max(12, left))}%` }}
    >
      <p className="text-sm font-semibold">{pct === null ? 'No tasks' : `${pct}%`}</p>
      <p className="opacity-80">
        {shortWeekday(s.date)} {monthDay(s.date)}
        {s.d && s.d.total ? ` · ${s.d.done} of ${s.d.total} done` : ''}
      </p>
    </div>
  );
}
