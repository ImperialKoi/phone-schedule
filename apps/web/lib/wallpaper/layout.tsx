import type { ReactNode } from 'react';
import { TaskList } from './list';
import { M, type WallpaperModel } from './model';
import { PAPER, type Palette } from './palette';

export function WallpaperLayout({ m, p = PAPER }: { m: WallpaperModel; p?: Palette }): ReactNode {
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
        color: p.ink,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          ...(m.panel
            ? { backgroundColor: p.panel, borderRadius: Math.round(f * M.panelRadius), padding: Math.round(f * M.panelPad) }
            : {}),
        }}
      >
        <TaskList m={m} p={p} />
      </div>
    </div>
  );
}
