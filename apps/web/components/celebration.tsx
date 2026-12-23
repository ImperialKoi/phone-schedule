'use client';

import confetti from 'canvas-confetti';
import { useEffect } from 'react';

/** Full-screen "all done" moment, for a day with nothing left that's due. */
export function Celebration({ streak }: { streak: number }) {
  useEffect(() => {
    const colors = ['#eef3fc', '#a9b8d2', '#eef3fc', '#58d6a4', '#eef3fc', '#ffb454'];
    const end = Date.now() + 900;
    confetti({ particleCount: 90, spread: 75, origin: { y: 0.6 }, colors, shapes: ['circle'], disableForReducedMotion: true });
    const frame = () => {
      confetti({ particleCount: 4, angle: 60, spread: 55, origin: { x: 0 }, colors, shapes: ['circle'], disableForReducedMotion: true });
      confetti({ particleCount: 4, angle: 120, spread: 55, origin: { x: 1 }, colors, shapes: ['circle'], disableForReducedMotion: true });
      if (Date.now() < end) requestAnimationFrame(frame);
    };
    frame();
  }, []);

  return (
    <div role="status" className="fixed inset-0 z-50 grid place-items-center bg-desk/90">
      <div className="card animate-pop-in px-10 py-8 text-center">
        <p className="text-4xl font-bold tracking-tight text-done">All done!</p>
        <p className="mt-1 text-ink">Everything for today is finished.</p>
        {streak > 1 ? <p className="mt-3 text-sm text-ink-soft">{streak}-day streak</p> : null}
      </div>
    </div>
  );
}
