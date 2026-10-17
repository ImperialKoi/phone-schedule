'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/', label: 'Today' },
  { href: '/stats', label: 'Stats' },
  { href: '/settings', label: 'Settings' },
];

export function Nav() {
  const path = usePathname();
  async function signOut() {
    await fetch('/api/logout', { method: 'POST' });
    window.location.href = '/login';
  }
  return (
    <nav className="mb-6 flex items-center gap-1 font-type text-sm">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={`rounded-full px-3 py-1.5 transition ${path === l.href ? 'bg-ink text-paper' : 'text-ink-soft hover:bg-line/60'}`}
        >
          {l.label}
        </Link>
      ))}
      <button onClick={signOut} className="ml-auto rounded-full px-3 py-1.5 text-ink-soft hover:bg-line/60">
        Sign out
      </button>
    </nav>
  );
}
