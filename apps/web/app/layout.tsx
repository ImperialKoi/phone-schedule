import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';

// The same faces the lock-screen image uses.
const kalam = localFont({
  src: [
    { path: '../assets/fonts/Kalam-Regular.ttf', weight: '400' },
    { path: '../assets/fonts/Kalam-Bold.ttf', weight: '700' },
  ],
  variable: '--font-kalam',
});
const courier = localFont({
  src: [
    { path: '../assets/fonts/CourierPrime-Regular.ttf', weight: '400' },
    { path: '../assets/fonts/CourierPrime-Bold.ttf', weight: '700' },
  ],
  variable: '--font-courier',
});

export const metadata: Metadata = {
  title: 'Today',
  description: 'Your day from Google Calendar, as a to-do list.',
};

export const viewport: Viewport = {
  themeColor: '#f1eee6',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${kalam.variable} ${courier.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
