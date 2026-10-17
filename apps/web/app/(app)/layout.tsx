import { Nav } from '@/components/nav';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-4 sm:pt-8">
      <Nav />
      {children}
    </div>
  );
}
