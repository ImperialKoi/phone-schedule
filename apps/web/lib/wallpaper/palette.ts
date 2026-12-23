export interface Palette {
  /** For titles, and for the small dates and names. */
  fonts: { title: string; small: string };
  /** Multiplies the size of titles: Inter is wider than handwriting. */
  titleScale: number;
  /** Straight, round and unmarked, for the winter scenes. Otherwise it's drawn by hand. */
  clean: boolean;
  ink: string;
  inkSoft: string;
  inkFaded: string;
  red: string;
  green: string;
  highlighter: string;
  panel: string;
  /** Adapts a category or priority colour so it reads on this background. */
  tint: (hex: string) => string;
  /** A priority's name written in its colour, where `tint` isn't dark enough to read. */
  heading?: (hex: string) => string;
}

/** Dark ink on white paper. */
export const PAPER: Palette = {
  fonts: { title: 'Kalam', small: 'Courier Prime' },
  titleScale: 1,
  clean: false,
  ink: '#1d2740',
  inkSoft: '#59627a',
  inkFaded: '#a2a7b3',
  red: '#c0392b',
  green: '#2e7d32',
  highlighter: 'rgba(255, 214, 10, 0.42)',
  panel: 'rgba(251, 250, 247, 0.86)',
  tint: (hex) => hex,
};

const CLEAN = { fonts: { title: 'Inter', small: 'Inter' }, titleScale: 0.84, clean: true };

/** Mixes a `#rrggbb` colour with another. */
function mixed(hex: string, other: number, amount: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const mix = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - amount) + other * amount);
  return `#${[1, 3, 5].map((i) => mix(i).toString(16).padStart(2, '0')).join('')}`;
}

/** Dark ink for the daytime scene, First snow. */
export const DAY: Palette = { ...PAPER, ...CLEAN, inkSoft: '#3f4a66', highlighter: 'rgba(255, 180, 84, 0.45)', heading: (hex) => mixed(hex, 0, 0.42) };

/** Light ink for the night scenes. */
export const NIGHT: Palette = {
  ...CLEAN,
  ink: '#f4f7ff',
  inkSoft: '#c3cee4',
  inkFaded: '#8c99b5',
  red: '#ffa79b',
  green: '#a5e8b0',
  highlighter: 'rgba(255, 180, 84, 0.26)',
  panel: 'rgba(9, 15, 30, 0.55)',
  // Google's darker colours (Blueberry, Grape, Graphite) disappear on a night sky.
  tint: (hex) => mixed(hex, 255, 0.38),
};
