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
    <nav className="mb-5 flex items-center gap-1 text-sm font-medium">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={path === l.href ? 'page' : undefined}
          className={`rounded-xl px-3 py-1.5 transition ${path === l.href ? 'bg-ink text-desk' : 'text-ink hover:bg-ink/10'}`}
        >
          {l.label}
        </Link>
      ))}
      <button onClick={signOut} className="ml-auto rounded-xl px-3 py-1.5 text-ink hover:bg-ink/10">
        Sign out
      </button>
    </nav>
  );
}
