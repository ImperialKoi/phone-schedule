import type { ReactNode } from 'react';
import { M, type WallpaperModel, type WallpaperSection, type WallpaperTask, type WallpaperUpcoming } from './model';

// Ink colours on white paper.
const INK = '#1d2740';
const INK_SOFT = '#59627a';
const INK_FADED = '#a2a7b3';
const RED = '#c0392b';
const GREEN = '#2e7d32';
const HIGHLIGHTER = 'rgba(255, 214, 10, 0.42)';
const PANEL = 'rgba(251, 250, 247, 0.86)';

const HAND = 'Kalam';
const TYPE = 'Courier Prime';

function Check({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path d="M4 12.5 L9.5 18 L20 6" stroke={color} strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Arrow({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path d="M3 12 H19 M13 6 L19 12 L13 18" stroke={color} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Rollover({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path d="M20 12 A8 8 0 1 1 15.5 4.8" stroke={color} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M15 1.8 L16.2 5.4 L12.6 6.6" stroke={color} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Box({ f, color, done }: { f: number; color: string; done: boolean }) {
  const size = Math.round(f * 0.72);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        marginRight: Math.round(f * 0.42),
        borderRadius: Math.round(size * 0.3),
        border: `${Math.max(2, Math.round(f * 0.06))}px solid ${done ? INK_FADED : color}`,
        transform: 'rotate(-3deg)',
      }}
    >
      {done ? <Check size={Math.round(size * 0.95)} color={INK_SOFT} /> : null}
    </div>
  );
}

function Row({ t, f, color, timeColumn }: { t: WallpaperTask; f: number; color: string; timeColumn: number }) {
  const labelColor = t.done ? INK_FADED : t.mark === 'overdue' ? RED : INK_SOFT;
  const icon = Math.round(f * M.time * 1.05);
  return (
    <div style={{ display: 'flex', alignItems: 'center', height: Math.round(f * M.row), position: 'relative' }}>
      <Box f={f} color={color} done={t.done} />
      {timeColumn ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            width: timeColumn,
            fontFamily: TYPE,
            fontSize: Math.round(f * M.time),
            fontWeight: t.mark === 'now' || t.mark === 'next' ? 700 : 400,
            color: labelColor,
          }}
        >
          {t.carried ? <Rollover size={icon} color={labelColor} /> : null}
          {t.carried ? <div style={{ width: Math.round(f * 0.12) }} /> : null}
          {t.label ?? ''}
        </div>
      ) : null}
      <div style={{ display: 'flex', flexGrow: 1, flexShrink: 1, minWidth: 0, alignItems: 'center' }}>
        <div style={{ display: 'flex', position: 'relative', maxWidth: '100%' }}>
          {t.mark === 'now' ? (
            // Highlighter stroke over the task in progress.
            <div
              style={{
                position: 'absolute',
                left: -Math.round(f * 0.18),
                right: -Math.round(f * 0.22),
                top: Math.round(f * 0.12),
                bottom: Math.round(f * 0.02),
                backgroundColor: HIGHLIGHTER,
                borderRadius: Math.round(f * 0.3),
                transform: 'rotate(-1deg)',
              }}
            />
          ) : null}
          <div
            style={{
              fontFamily: HAND,
              fontSize: f,
              fontWeight: t.mark === 'now' ? 700 : 400,
              color: t.done ? INK_FADED : INK,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {t.title}
          </div>
          {t.done ? (
            <div
              style={{
                position: 'absolute',
                left: -Math.round(f * 0.12),
                right: -Math.round(f * 0.12),
                top: '54%',
                height: Math.max(3, Math.round(f * 0.075)),
                backgroundColor: INK_SOFT,
                borderRadius: 4,
                transform: 'rotate(-1.4deg)',
              }}
            />
          ) : null}
        </div>
        {t.mark === 'next' ? (
          <div style={{ display: 'flex', marginLeft: Math.round(f * 0.3) }}>
            <Arrow size={Math.round(f * 0.62)} color={INK_SOFT} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function SectionBlock({ s, f, timeColumn }: { s: WallpaperSection; f: number; timeColumn: number }) {
  const titleSize = Math.round(f * M.sectionTitle);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', marginTop: Math.round(f * M.sectionGap) }}>
      <div style={{ display: 'flex', alignItems: 'center', height: Math.round(titleSize * M.sectionTitleLine) }}>
        <div
          style={{
            display: 'flex',
            fontFamily: HAND,
            fontWeight: 700,
            fontSize: titleSize,
            color: INK,
            paddingLeft: Math.round(f * 0.15),
            paddingRight: Math.round(f * 0.3),
            // Marker stroke in the category colour behind the lower half of the name.
            backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0) 52%, ${s.color}66 52%, ${s.color}66 88%, rgba(0,0,0,0) 88%)`,
          }}
        >
          {s.name}
        </div>
        <div style={{ display: 'flex', flexGrow: 1 }} />
        <div style={{ display: 'flex', fontFamily: TYPE, fontSize: Math.round(f * 0.62), color: INK_SOFT }}>
          {`${s.done}/${s.total}`}
        </div>
      </div>
      {s.tasks.map((t, i) => (
        <Row key={i} t={t} f={f} color={s.color} timeColumn={timeColumn} />
      ))}
      {s.more ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            height: Math.round(f * M.more),
            paddingLeft: Math.round(f * 1.14),
            fontFamily: TYPE,
            fontSize: Math.round(f * 0.62),
            color: INK_SOFT,
          }}
        >
          {`+ ${s.more} more`}
        </div>
      ) : null}
    </div>
  );
}

function UpcomingBlock({ items, f, timeColumn }: { items: WallpaperUpcoming[]; f: number; timeColumn: number }) {
  const titleSize = Math.round(f * M.sectionTitle);
  // Same footprint as a checkbox, so the titles line up with the day's list.
  const box = Math.round(f * 0.72);
  const dot = Math.round(f * 0.36);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', marginTop: Math.round(f * M.sectionGap) }}>
      <div style={{ display: 'flex', alignItems: 'center', height: Math.round(titleSize * M.sectionTitleLine) }}>
        <div
          style={{
            display: 'flex',
            fontFamily: HAND,
            fontWeight: 700,
            fontSize: titleSize,
            color: INK,
            paddingLeft: Math.round(f * 0.15),
            paddingRight: Math.round(f * 0.3),
            backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0) 52%, ${INK_FADED}66 52%, ${INK_FADED}66 88%, rgba(0,0,0,0) 88%)`,
          }}
        >
          Coming up
        </div>
      </div>
      {items.map((u, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', height: Math.round(f * M.row) }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: box, height: box, marginRight: Math.round(f * 0.42) }}>
            <div style={{ display: 'flex', width: dot, height: dot, borderRadius: dot, backgroundColor: u.color }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', width: timeColumn, fontFamily: TYPE, fontSize: Math.round(f * M.time), color: INK_SOFT }}>
            {u.label}
          </div>
          <div style={{ display: 'flex', flexGrow: 1, flexShrink: 1, minWidth: 0 }}>
            <div style={{ fontFamily: HAND, fontSize: f, color: u.priority ? INK : INK_SOFT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {u.title}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function WallpaperLayout({ m }: { m: WallpaperModel }): ReactNode {
  const f = m.font;
  return (
    <div
      style={{
        width: m.width,
        height: m.height,
        // Satori defaults to content-box, which would add the padding outside the screen.
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        paddingTop: m.padTop,
        paddingBottom: m.padBottom,
        paddingLeft: m.padSide,
        paddingRight: m.padSide,
        color: INK,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          ...(m.panel
            ? { backgroundColor: PANEL, borderRadius: Math.round(f * M.panelRadius), padding: Math.round(f * M.panelPad) }
            : {}),
        }}
      >
        {m.banner ? (
          <div style={{ display: 'flex', alignItems: 'center', height: Math.round(f * M.bannerLine), color: GREEN, fontFamily: HAND, fontWeight: 700, fontSize: Math.round(f * 0.85) }}>
            <Check size={Math.round(f * 0.85)} color={GREEN} />
            <div style={{ width: Math.round(f * 0.25) }} />
            {m.banner}
          </div>
        ) : null}
        <div style={{ display: 'flex', fontFamily: HAND, fontWeight: 700, fontSize: Math.round(f * M.weekday), lineHeight: M.weekdayLine, color: INK }}>
          {m.weekday}
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            height: Math.round(f * M.subline * M.sublineLine),
            fontFamily: TYPE,
            fontSize: Math.round(f * M.subline),
            color: INK_SOFT,
            letterSpacing: 1,
          }}
        >
          {m.subline}
        </div>
        <div style={{ height: Math.round(f * M.headerGap) }} />
        {m.sections.map((s, i) => (
          <SectionBlock key={i} s={s} f={f} timeColumn={m.timeColumn} />
        ))}
        {m.empty ? (
          <div style={{ display: 'flex', marginTop: Math.round(f * M.sectionGap), fontFamily: HAND, fontSize: f, color: INK_SOFT }}>{m.empty}</div>
        ) : null}
        {m.upcoming.length ? <UpcomingBlock items={m.upcoming} f={f} timeColumn={m.timeColumn} /> : null}
      </div>
    </div>
  );
}
