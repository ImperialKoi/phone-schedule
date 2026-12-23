// A winter night, in the colours of the animated wallpapers (src/scenes).
export const colors = {
  /** Behind everything. Near black, which an OLED screen hardly has to light. */
  desk: '#080F1E',
  /** Groups of rows, sheets and bars. */
  paper: '#111B31',
  /** What can be typed in or tapped, on either of those. */
  field: '#1B2844',
  line: '#22304F',
  ink: '#EEF3FC',
  inkSoft: '#A9B8D2',
  inkFaded: '#8292B2',
  /** The aurora: progress, and what's switched on or done. */
  done: '#58D6A4',
  doneWash: '#58D6A41F',
  /** The cabin's windows: what's happening now. */
  now: '#FFB454',
  highlight: '#FFB45421',
  overdue: '#FF8F85',
  /** The chosen one of several. */
  chosen: '#34487A',
};

/** The phone's own typeface throughout, so there are no fonts to load. */
export const type = {
  title: { fontSize: 30, lineHeight: 38, fontWeight: '700', letterSpacing: -0.4, color: colors.ink },
  heading: { fontSize: 17, lineHeight: 23, fontWeight: '600', color: colors.ink },
  body: { fontSize: 15, lineHeight: 21, color: colors.ink },
  note: { fontSize: 13, lineHeight: 18, color: colors.inkSoft },
} as const;

/** Flat: a shadow can't be seen on this background, and would still be drawn. */
export const card = { backgroundColor: colors.paper, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 } as const;

export const input = {
  backgroundColor: colors.field,
  borderRadius: 12,
  paddingHorizontal: 12,
  paddingVertical: 10,
  fontSize: 16,
  color: colors.ink,
} as const;

/** What a text box takes as props rather than style. Selected text has to stay readable, so its colour is see-through. */
export const inputColors = {
  placeholderTextColor: colors.inkFaded,
  cursorColor: colors.done,
  selectionHandleColor: colors.done,
  selectionColor: `${colors.done}55`,
};

/** The three priorities, brighter than on paper (see PRIORITY_STYLE). */
export const priorityColors = { high: colors.overdue, medium: colors.now, low: colors.done };

/** Mixes a `#rrggbb` colour with white: Google's darker ones (Blueberry, Grape) disappear on a night sky. */
export function onNight(hex: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  return `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.62 + 97).toString(16).padStart(2, '0')).join('')}`;
}
