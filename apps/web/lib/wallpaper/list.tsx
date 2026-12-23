import { LEGEND_GAPS, M, type WallpaperGroup, type WallpaperModel, type WallpaperTask } from './model';
import type { Palette } from './palette';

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

/** An empty checkbox in the category's colour. */
function Box({ f, color, p }: { f: number; color: string; p: Palette }) {
  const size = Math.round(f * 0.72);
  return (
    <div
      style={{
        display: 'flex',
        // Only the title gives way when it's long.
        flexShrink: 0,
        width: size,
        height: size,
        marginRight: Math.round(f * 0.42),
        borderRadius: Math.round(size * (p.clean ? 1 : 0.3)),
        border: `${Math.max(2, Math.round(f * 0.09))}px solid ${color}`,
        // A light fill, so the colour reads at a glance.
        backgroundColor: `${color}33`,
        ...(p.clean ? {} : { transform: 'rotate(-3deg)' }),
      }}
    />
  );
}

function Row({ t, f, timeColumn, p }: { t: WallpaperTask; f: number; timeColumn: number; p: Palette }) {
  const labelColor = t.mark === 'overdue' ? p.red : p.inkSoft;
  const icon = Math.round(f * M.time * 1.05);
  return (
    <div style={{ display: 'flex', alignItems: 'center', height: Math.round(f * M.row), position: 'relative' }}>
      <Box f={f} color={p.tint(t.color)} p={p} />
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexShrink: 0,
          whiteSpace: 'nowrap',
          width: timeColumn,
          fontFamily: p.fonts.small,
          fontSize: Math.round(f * M.time),
          fontWeight: t.mark === 'now' || t.mark === 'next' ? 700 : 400,
          color: labelColor,
        }}
      >
        {t.carried ? <Rollover size={icon} color={labelColor} /> : null}
        {t.carried ? <div style={{ width: Math.round(f * 0.12) }} /> : null}
        {t.label}
      </div>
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
                backgroundColor: p.highlighter,
                borderRadius: Math.round(f * 0.3),
                ...(p.clean ? {} : { transform: 'rotate(-1deg)' }),
              }}
            />
          ) : null}
          <div
            style={{
              // Positioned, or the highlighter would be drawn over the ink.
              position: 'relative',
              fontFamily: p.fonts.title,
              fontSize: Math.round(f * p.titleScale),
              fontWeight: t.mark === 'now' ? 700 : 400,
              color: p.ink,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {t.title}
          </div>
        </div>
        {t.mark === 'next' ? (
          <div style={{ display: 'flex', marginLeft: Math.round(f * 0.3) }}>
            <Arrow size={Math.round(f * 0.62)} color={p.inkSoft} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Group({ g, f, timeColumn, p }: { g: WallpaperGroup; f: number; timeColumn: number; p: Palette }) {
  const titleSize = Math.round(f * M.groupTitle);
  const color = p.tint(g.color);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', marginTop: Math.round(f * M.groupGap) }}>
      <div style={{ display: 'flex', alignItems: 'center', height: Math.round(titleSize * M.groupTitleLine) }}>
        <div
          style={{
            display: 'flex',
            fontFamily: p.fonts.title,
            fontWeight: 700,
            ...(p.clean
              ? { fontSize: Math.round(f * 0.72), color: p.heading?.(g.color) ?? color }
              : {
                  fontSize: titleSize,
                  color: p.ink,
                  paddingLeft: Math.round(f * 0.15),
                  paddingRight: Math.round(f * 0.3),
                  // Marker stroke in the priority colour behind the lower half of the name.
                  backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0) 48%, ${color}88 48%, ${color}88 88%, rgba(0,0,0,0) 88%)`,
                }),
          }}
        >
          {g.name}
        </div>
      </div>
      {g.tasks.map((t, i) => (
        <Row key={i} t={t} f={f} timeColumn={timeColumn} p={p} />
      ))}
    </div>
  );
}

function Legend({ items, f, p }: { items: WallpaperModel['legend']; f: number; p: Palette }) {
  const size = Math.round(f * M.legend);
  const dot = Math.round(size * LEGEND_GAPS.dotSize);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        height: Math.round(f * M.legendLine),
        marginTop: Math.round(f * M.legendGap),
        fontFamily: p.fonts.small,
        fontSize: size,
        color: p.inkSoft,
      }}
    >
      {items.map((c, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', flexShrink: 0, whiteSpace: 'nowrap', marginRight: Math.round(size * LEGEND_GAPS.item) }}>
          <div style={{ display: 'flex', width: dot, height: dot, borderRadius: Math.round(dot * (p.clean ? 1 : 0.3)), marginRight: Math.round(size * LEGEND_GAPS.dot), backgroundColor: p.tint(c.color) }} />
          {c.name}
        </div>
      ))}
    </div>
  );
}

/** The date, then everything there is to do by priority. */
export function TaskList({ m, p }: { m: WallpaperModel; p: Palette }) {
  const f = m.font;
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {m.banner ? (
        <div style={{ display: 'flex', alignItems: 'center', height: Math.round(f * M.bannerLine), color: p.green, fontFamily: p.fonts.title, fontWeight: 700, fontSize: Math.round(f * 0.85 * p.titleScale) }}>
          <Check size={Math.round(f * 0.85)} color={p.green} />
          <div style={{ width: Math.round(f * 0.25) }} />
          {m.banner}
        </div>
      ) : null}
      <div style={{ display: 'flex', fontFamily: p.fonts.title, fontWeight: 700, fontSize: Math.round(f * M.weekday * p.titleScale), lineHeight: M.weekdayLine / p.titleScale, color: p.ink }}>
        {m.weekday}
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          height: Math.round(f * M.subline * M.sublineLine),
          fontFamily: p.fonts.small,
          fontSize: Math.round(f * M.subline),
          color: p.inkSoft,
        }}
      >
        {m.subline}
      </div>
      <div style={{ height: Math.round(f * M.headerGap) }} />
      {m.groups.map((g, i) => (
        <Group key={i} g={g} f={f} timeColumn={m.timeColumn} p={p} />
      ))}
      {m.more ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            height: Math.round(f * M.more),
            paddingLeft: Math.round(f * 1.14),
            fontFamily: p.fonts.small,
            fontSize: Math.round(f * 0.62),
            color: p.inkSoft,
          }}
        >
          {`+ ${m.more} more`}
        </div>
      ) : null}
      {m.empty ? (
        <div style={{ display: 'flex', marginTop: Math.round(f * M.groupGap), fontFamily: p.fonts.title, fontSize: Math.round(f * p.titleScale), color: p.inkSoft }}>{m.empty}</div>
      ) : null}
      {m.legend.length ? <Legend items={m.legend} f={f} p={p} /> : null}
    </div>
  );
}
