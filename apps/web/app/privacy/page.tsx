import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Privacy policy' };

/** Public page, required by Google's OAuth consent screen. */
export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-10 leading-relaxed">
      <h1 className="font-hand text-4xl font-bold">Privacy policy</h1>
      <p>
        This is a personal app with a single user: the person who deployed it. It shows that person&apos;s Google Calendar as a
        to-do list and on their phone&apos;s lock screen.
      </p>
      <h2 className="font-hand text-2xl font-bold">What it accesses</h2>
      <p>
        With the owner&apos;s permission, it reads the owner&apos;s calendar list and events, and creates, edits and deletes events
        that the owner adds through the app. It doesn&apos;t access anyone else&apos;s data.
      </p>
      <h2 className="font-hand text-2xl font-bold">Where data is kept</h2>
      <p>
        Event titles, times and colours, and which tasks are done, are stored as files in the owner&apos;s private GitHub repository.
        Nothing is sold, shared with third parties or used for advertising.
      </p>
      <h2 className="font-hand text-2xl font-bold">Removing access</h2>
      <p>
        Access can be revoked at any time from your Google Account under Security → Third-party apps with account access. Deleting
        the repository deletes the stored data.
      </p>
    </main>
  );
}
