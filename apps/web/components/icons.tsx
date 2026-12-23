type P = { className?: string };

const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  viewBox: '0 0 24 24',
  'aria-hidden': true,
};

export const CheckIcon = ({ className = 'size-4' }: P) => (
  <svg {...base} strokeWidth={3} className={className}>
    <path d="M4 12.5 9.5 18 20 6" />
  </svg>
);
export const XIcon = ({ className = 'size-4' }: P) => (
  <svg {...base} className={className}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);
export const PencilIcon = ({ className = 'size-4' }: P) => (
  <svg {...base} className={className}>
    <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />
  </svg>
);
export const TrashIcon = ({ className = 'size-4' }: P) => (
  <svg {...base} className={className}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </svg>
);
export const RolloverIcon = ({ className = 'size-3.5' }: P) => (
  <svg {...base} className={className}>
    <path d="M20 12a8 8 0 1 1-4.5-7.2" />
    <path d="M15 1.8l1.2 3.6-3.6 1.2" />
  </svg>
);
export const ArrowIcon = ({ className = 'size-4' }: P) => (
  <svg {...base} className={className}>
    <path d="M3 12h16M13 6l6 6-6 6" />
  </svg>
);
export const SyncIcon = ({ className = 'size-4' }: P) => (
  <svg {...base} className={className}>
    <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4" />
  </svg>
);
export const CalendarIcon = ({ className = 'size-3.5' }: P) => (
  <svg {...base} className={className}>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </svg>
);
export const MoreIcon = ({ className = 'size-4' }: P) => (
  <svg {...base} strokeWidth={3.4} className={className}>
    <path d="M5 12h.01M12 12h.01M19 12h.01" />
  </svg>
);
