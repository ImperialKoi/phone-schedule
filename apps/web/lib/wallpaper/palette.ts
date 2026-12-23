export interface Palette {
  ink: string;
  inkSoft: string;
  inkFaded: string;
  red: string;
  green: string;
  highlighter: string;
  panel: string;
  /** Adapts a category or priority colour so it reads on this background. */
  tint: (hex: string) => string;
}

/** Dark ink on white paper. */
export const PAPER: Palette = {
  ink: '#1d2740',
  inkSoft: '#59627a',
  inkFaded: '#a2a7b3',
  red: '#c0392b',
  green: '#2e7d32',
  highlighter: 'rgba(255, 214, 10, 0.42)',
  panel: 'rgba(251, 250, 247, 0.86)',
  tint: (hex) => hex,
};

/** Mixes a `#rrggbb` colour with white. */
function lighten(hex: string, amount: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const mix = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - amount) + 255 * amount);
  return `#${[1, 3, 5].map((i) => mix(i).toString(16).padStart(2, '0')).join('')}`;
}

/** Light ink for the animated night scenes. */
export const NIGHT: Palette = {
  ink: '#f4f7ff',
  inkSoft: '#c3cee4',
  inkFaded: '#8c99b5',
  red: '#ffa79b',
  green: '#a5e8b0',
  highlighter: 'rgba(255, 206, 84, 0.34)',
  panel: 'rgba(9, 15, 30, 0.55)',
  // Google's darker colours (Blueberry, Grape, Graphite) disappear on a night sky.
  tint: (hex) => lighten(hex, 0.38),
};
