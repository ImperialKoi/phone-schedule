'use client';

import confetti from 'canvas-confetti';
import { useEffect } from 'react';

/** Full-screen "all done" moment shown before the list moves on to tomorrow. */
export function Celebration({ streak }: { streak: number }) {
  useEffect(() => {
    const colors = ['#7986CB', '#33B679', '#F6BF26', '#E67C73', '#039BE5', '#8E24AA'];
    const end = Date.now() + 900;
    confetti({ particleCount: 90, spread: 75, origin: { y: 0.6 }, colors, disableForReducedMotion: true });
    const frame = () => {
      confetti({ particleCount: 4, angle: 60, spread: 55, origin: { x: 0 }, colors, disableForReducedMotion: true });
      confetti({ particleCount: 4, angle: 120, spread: 55, origin: { x: 1 }, colors, disableForReducedMotion: true });
      if (Date.now() < end) requestAnimationFrame(frame);
    };
    frame();
  }, []);

  return (
    <div role="status" className="fixed inset-0 z-50 grid place-items-center bg-desk/80 backdrop-blur-sm">
      <div className="animate-pop-in -rotate-1 rounded-2xl bg-paper px-10 py-8 text-center shadow-xl">
        <p className="font-hand text-5xl font-bold text-done">All done!</p>
        <p className="mt-2 font-hand text-xl text-ink">Everything on today&apos;s list is finished.</p>
        {streak > 1 ? <p className="mt-3 font-type text-sm text-ink-soft">{streak}-day streak</p> : null}
        <p className="mt-4 font-type text-xs text-ink-faded">Here&apos;s tomorrow…</p>
      </div>
    </div>
  );
}
