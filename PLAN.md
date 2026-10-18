# Plan: Google Calendar → web to-do list → phone lock screen

## Context
One system that:
1. Pulls today's events from Google Calendar.
2. Shows them as a to-do list in a web app behind a login. The list is sectioned by each event's Calendar colour, shows times, and lets you tick tasks off and add new ones.
3. Keeps the lock screen of a Redmi K50 Pro (1440×3200) showing that list on a white, slightly wrinkled paper background, refreshed every 15–30 min.

Constraints: no database (all data lives in the GitHub repo), and GitHub Actions does the updating.

The starting folder `/Users/daniel/Documents/reminder-on-phone` is empty, so this is a new project. The Mac has Node 26 and npm 11, but no JDK, Android SDK, adb or gh. Time zone: America/Toronto.

## Your decisions
- **Edits:** the backend commits directly to the repo through the GitHub API. Calendar syncing, rollover and stats run in a scheduled GitHub Action.
- **Login:** a single password.
- **Features beyond the core:**
  - Now/next highlighting.
  - Every unfinished task rolls over to the next day, whether it came from the calendar or you added it.
  - When the whole day is done: a congratulations animation, then tomorrow's list.
  - Tick off and add tasks from the phone app.
  - Quick-add parsing.
  - Tasks you add are written to Google Calendar.
  - Stats and streaks.

## Architecture
```
Google Calendar ◀───────────── write-back (tasks you add) ─────────────┐
   │ read                                                              │
   ▼  GitHub Action: every 30 min, plus "Sync now"                      │
GitHub repo, branch `data`  ◀── GitHub API (GraphQL reads, REST writes) ─┤
   ▲                                                                   │
   └────────────────────────── Next.js on Vercel ──────────────────────┘
                                web UI + /api/* + /api/wallpaper (renders a JPEG)
                                     ▲
                                     │ device token: polls the wallpaper (ETag), ticks off, adds tasks
                               Expo app on the K50 Pro ─ WallpaperManager.setStream(…, FLAG_LOCK)
```

**Files on the `data` branch.** Each file has exactly one writer.

| File | Writer | Contents |
|---|---|---|
| `calendar/<date>.json` | Action | That day's events; today and tomorrow are refreshed on every run |
| `calendars.json` | Action | Your calendars: name, colour, access role, time zone |
| `carry/<date>.json` | Action | Tasks rolled into that day; written once, on the first run after midnight |
| `stats.json` | Action | One summary row per finished day, plus streaks |
| `state/<date>.json` | Backend | Ticks, dismissals, tasks you added |
| `settings.json` | Backend | Category names and order, wallpaper options |

**Key design choices**
- **The `data` branch is an orphan branch.** Code stays on `main`. `vercel.json` sets `"git": {"deploymentEnabled": {"data": false}}`, so data commits never redeploy the site or clutter the code history.
- **The Action writes with plain git.** It checks out `data`, writes its files, commits, and pushes, retrying with `git pull --rebase` up to 3 times. Because it never touches files the backend writes, those rebases can't conflict.
- **The backend reads with one GraphQL query** that fetches every file it needs, with each file's blob `oid`. It writes with a REST Contents PUT carrying that `sha`. A 409 or 422 conflict triggers a re-read and retry; every mutation is idempotent ("mark X done"), so retries are safe.
- **The wallpaper is rendered on the server.** Expo background tasks run headless JS and can't render views. Server rendering also gives the web app a pixel-exact preview.
- **Hosting is Vercel Hobby (free).** GitHub can't serve an endpoint.
- **Stack:** TypeScript everywhere, in an npm workspaces monorepo.

## Repo layout
```
packages/shared/src/   types · colors · dates · merge (buildDayView, computeCarry, focusDay, nowNext) · quick-add · stats
scripts/               google-auth.ts · hash-password.ts · sync-calendar.ts · make-paper-texture.ts
apps/web/              Next.js (App Router, Tailwind, SWR)
  app/(app)/page.tsx · settings/ · stats/ · app/login/
  app/api/day/[date]/… · api/settings · api/sync · api/stats · api/wallpaper · api/login
  lib/github-store.ts · lib/google-calendar.ts · lib/auth.ts · lib/wallpaper/{layout.tsx,render.ts}
  assets/paper.jpg · assets/fonts/*.ttf · proxy.ts (Next 16's name for middleware) · vercel.json
apps/mobile/           Expo SDK 58 development build
  app/(tabs)/{today,wallpaper,setup}.tsx · src/wallpaperTask.ts · src/api.ts
  modules/lockscreen-wallpaper/   local Expo module (Kotlin)
.github/workflows/     sync-calendar.yml · ci.yml
```

## Shared logic (`packages/shared`): the rules everything uses
**Task IDs**
- Calendar events use `gcal:<eventId>`.
- Tasks you add with write-back on also use `gcal:<eventId>`; the backend gets the event ID from the insert call. When the next sync brings the event in, the calendar copy and the added copy merge into one.
- Local-only tasks use `local:<uuid>`.
- Rolled-over tasks use `carry:<originalId>` and keep `firstDate`.

**Colour keys**
- An event with its own colour gets `event:<1–11>`. One without inherits its calendar's colour and gets `calendar:<calendarId>`.
- `colors.ts` holds the names and hex values the Calendar UI shows: 1 Lavender #7986CB, 2 Sage #33B679, 3 Grape #8E24AA, 4 Flamingo #E67C73, 5 Banana #F6BF26, 6 Tangerine #F4511E, 7 Peacock #039BE5, 8 Graphite #616161, 9 Blueberry #3F51B5, 10 Basil #0B8043, 11 Tomato #D50000.
- Don't use the hex values from the API's `colors.get`; it still returns the old palette.

**`buildDayView(date)`**
- Combines `calendar/<date>` + `carry/<date>` + `state/<date>` + `settings`. Done and dismissed status comes from `state`.
- Sections follow the category order. Inside a section: carried tasks (tagged "↻ since Thu"), then all-day tasks, then timed tasks by start, then untimed tasks.

**`computeCarry(prevView)`**: the rollover
- Every task that is neither done nor dismissed rolls into the next day, from any source, including tasks that already rolled over before.
- One exception: a calendar task is not carried when the same event or recurring series is on the next day's calendar. This covers multi-day events and daily repeats such as "Gym", which would otherwise appear twice.
- If `carry/<today>` doesn't exist yet (the midnight run is late), the backend computes the same result in memory from yesterday. The IDs match, so ticks made in the meantime carry over.
- A tick sent against a past day's task is applied to its carried copy in today.

**`focusDay(now)`**: what the list and wallpaper show
- Normally today.
- If every task today is done or dismissed, or there were none, they switch to tomorrow with an "All done today ✓" banner.
- If a new task arrives today, the view switches back to today on its own.

**`nowNext(view, now)`**
- A task in progress is marked "now".
- The first upcoming undone task is marked "next".
- Undone timed tasks whose time has passed are marked "overdue".

**`quick-add.ts`**
- Uses chrono-node for dates and times ("6pm", "tomorrow 14:30", "fri 3-4pm").
- `30m` and `1h` set the duration (default 30 min).
- `#tag` matches a category name or colour name, case-insensitively and by prefix.
- Whatever text is left becomes the title.
- Both the web app and the phone app show a live preview while you type.

**`stats.ts`** produces each day's summary: `{date, total, done, dismissed, carriedOut, perCategory}`. A streak counts consecutive perfect days (`carriedOut == 0`). Days with no tasks neither extend nor break it.

## Part 1 — GitHub Action (calendar sync, rollover, stats)
**One-time auth: `scripts/google-auth.ts`, run locally**
- Uses a Desktop OAuth client with a loopback redirect.
- Scopes: `calendar.events` (read and write events) and `calendar.calendarlist.readonly`.
- Prints the refresh token. Store it, the client ID and the secret as `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REFRESH_TOKEN`, both as Actions secrets and as Vercel environment variables (the backend needs them for write-back).

**Each run: `scripts/sync-calendar.ts --data-dir data`, via `tsx`, using plain `fetch` with no Google SDK**
1. Refresh the access token.
2. List calendars: keep the ones marked `selected`, minus `settings.calendars.excluded`, and write `calendars.json`.
3. List events for today and tomorrow in the calendar's time zone, with `singleEvents=true`. Drop events you declined and `workingLocation` events. Normalise the rest, keeping `recurringEventId`.
4. Write `calendar/<date>.json`, but only if something changed.
5. If `carry/<today>.json` is missing, run `computeCarry` on yesterday's view and write the file, and add yesterday's summary to `stats.json`. Both steps are safe to repeat if a midnight run was late or skipped.
6. Commit and push.

`--dry-run` prints the result instead of writing it.

**`.github/workflows/sync-calendar.yml`**
```yaml
on:
  schedule:
    - cron: '7,37 6-23 * * *'   # avoids the busy :00 slot
      timezone: America/Toronto
    - cron: '3 0 * * *'          # new day: rollover and stats
      timezone: America/Toronto
  workflow_dispatch:
concurrency: { group: calendar-sync }
permissions: { contents: write }
```
- The job checks out `main`, then checks out `data` into `./data`. It runs on Node 24 with the npm cache and `timeout-minutes: 5`.
- That's about 37 runs a day, roughly 1,100 of the 2,000 free private-repo minutes a month.
- The web app reads "last synced" and any failure from the Actions API (the latest run), so the job never commits just to record its status.

## Part 2 — Web app (Next.js on Vercel)
**Today page**
- Sections by colour category, with times and the now/next/overdue marks, updated every minute.
- Tick off (struck through) and untick; dismiss (✕).
- Quick-add bar with a parse preview and an "Add to Google Calendar" toggle (on by default).
- Edit and delete tasks you added.
- Progress such as "3/9" and the current streak.
- "Sync now" (`workflow_dispatch`) next to the last-sync status, with a red banner if syncing fails or the GitHub token is rejected.
- **When you tick the last task:** canvas-confetti and "All done for today!" play for about 2.5 s, then the page slides to tomorrow's list with a "Back to today" link. The animation plays once per day (remembered in localStorage).

**Settings page**
- A name for each colour key in use, with the section order and whether it shows on the wallpaper.
- Calendars to exclude, and the calendar new tasks are written to.
- Wallpaper options, with a live preview in a phone frame showing the clock area: completed tasks struck through or hidden, safe-area top/bottom, and text size.

**Stats page** (reads `stats.json` plus today, drawn with simple SVG)
- Completion over the last 30 days.
- Completion % by category.
- Current and best streak.
- The tasks rolled over most often.

**API.** `[date]` is `today`, `tomorrow` or `YYYY-MM-DD`. Every write returns the freshly merged view, which sidesteps GitHub's read-after-write lag.
- `GET /api/day/[date]` returns the view plus `allDone`.
- `POST /api/day/[date]/tasks` takes `{title, start?, end?, allDay?, colorKey, addToCalendar}`.
- `PATCH` and `DELETE /api/day/[date]/tasks/[id]` handle ticks, dismissals and edits.
- `GET` and `PUT /api/settings`, `POST /api/sync`, `GET /api/stats`, `GET /api/wallpaper`, `POST /api/login`.

**Write-back** (`lib/google-calendar.ts`)
- The backend refreshes its token and calls `events.insert`.
  - Timed tasks become events of the parsed length, default 30 min.
  - Untimed tasks become all-day events.
- Where the event goes depends on the category:
  - `event:<n>`: the configured calendar (primary by default), with `colorId=n`.
  - `calendar:<id>`: that calendar, if you have write access to it.
- Deleting a task you added also deletes its event, after a confirmation. Edits are sent with `events.patch`.

**Auth** (`lib/auth.ts`, `proxy.ts`)
- `scripts/hash-password.ts` produces an scrypt hash for `APP_PASSWORD_HASH`.
- Login checks the password with a timing-safe compare and adds a fixed 1 s delay on failure.
- It sets a `jose` HS256 session cookie (`SESSION_SECRET`): HttpOnly, Secure, SameSite=Lax, valid for 30 days.
- Routes that change data also check the `Origin` header.
- The phone app sends `Authorization: Bearer DEVICE_TOKEN`.

**Vercel environment variables**
- `GH_TOKEN`: a fine-grained PAT for this repo only, with Contents and Actions read/write.
- `GH_REPO` and `DATA_BRANCH=data`.
- `APP_PASSWORD_HASH`, `SESSION_SECRET`, `DEVICE_TOKEN`.
- The three `GOOGLE_*` values.

### Wallpaper renderer (`apps/web/lib/wallpaper/`, Node runtime)
**Caching**
- `GET /api/wallpaper?w=1440&h=3200` renders `focusDay(now)`.
- The `ETag` is a hash of the renderer version, the view, the now/next state, the streak, the wallpaper settings and the size.
- If `If-None-Match` matches, the endpoint returns 304 without rendering.

**Layout** (Satori, flexbox JSX)
- A date header with progress and the streak; when the view has moved on, it shows "All done today ✓ — tomorrow".
- One section per category, with a colour marker.
- Each task shows its time and title. "Now" gets a highlighter swash, "next" an arrow, and overdue times are in red ink. Done tasks get a hand-drawn strike and faded ink. Carried tasks get a ↻ tag.
- Text shrinks to fit; if it still doesn't fit, the list ends with "+N more".
- Everything stays inside the safe area. By default the top 30% is left for the HyperOS clock and the bottom 12% for the shortcuts.

**Image pipeline**
- resvg renders a transparent PNG.
- sharp composites it onto `assets/paper.jpg` and outputs a JPEG of about 0.5–1 MB. A PNG of paper grain would be several MB.
- `next.config` sets `outputFileTracingIncludes` so fonts and the texture are bundled into the function.

**Paper texture.** `scripts/make-paper-texture.ts` generates the texture once at 1440×3200: crumpled-and-flattened white paper, built as a height field from a branching network of sharp creases, lit in floating point, with fibre mottling and grain. A CC0 photo texture can replace it.

**Fonts.** OFL-licensed: a handwriting face for titles (for example Kalam) and a clean face for times.

## Part 3 — Expo app (Redmi K50 Pro)
**Build**
- Expo SDK 58, as a development build: the app has custom native code, so Expo Go won't work.
- Built with EAS Build in the cloud, because this Mac has no JDK or Android SDK.
- The `development` profile is for iterating (JS hot-reloads over Metro). The `preview` profile produces the APK you use day to day.

**Native module** `modules/lockscreen-wallpaper` (Kotlin, created with `npx create-expo-module --local`)
- `setWallpaper(path, target: 'lock' | 'both')` calls `WallpaperManager.setStream(FileInputStream(path), null, true, FLAG_LOCK [| FLAG_SYSTEM])`.
- `getScreenSize()` reads real pixels from `WindowManager.maximumWindowMetrics`, so it still works if you switch between WQHD+ and FHD+.
- `openAutostartSettings()` opens Xiaomi Security's Autostart screen, falling back to the app details page.
- `app.json` permissions: `android.permission.SET_WALLPAPER` and `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`.

**Background refresh** (`src/wallpaperTask.ts`)
- `TaskManager.defineTask` runs at module scope, imported from the root layout, and calls `refreshWallpaper()`.
- `refreshWallpaper()` requests `/api/wallpaper` with the bearer token and `If-None-Match`:
  - 304 means nothing changed.
  - 200 means: save the file, call `setWallpaper`, store the ETag and time, and add an entry to the on-device log.
- The task is registered with `BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 15 })`. The interval is in minutes; WorkManager schedules it and needs a network connection.
- The same refresh also runs when the app opens and right after any tick or add.

**Tabs**
- **Today**
  - Shows the `focusDay` list with now/next marks; tap to tick, swipe to dismiss, pull to refresh.
  - A quick-add input with the shared parser and a live preview. Tasks are added to Google Calendar through the backend.
  - Finishing the last task plays a Reanimated congratulations animation, then slides to tomorrow.
- **Wallpaper**
  - The current image, the last update and its result, and Refresh now.
  - Auto-update on/off and the interval (15/30/60 min).
  - Lock-only or both screens, and the log.
- **Setup**
  - The server URL and device token (stored in SecureStore).
  - A Xiaomi checklist with a button for each step:
    1. Turn Autostart on.
    2. Set Battery saver to No restrictions.
    3. Lock the app in Recents.
    4. Turn off Wallpaper carousel/Glance.
    5. Check whether dark mode dims the wallpaper.

## Build order
0. **Test the riskiest part first, on the phone.** Build a blank Expo app with the native module and a button that sets a bundled test image, lock-only or both. On the K50 Pro, check:
   - the lock screen changes;
   - the home screen stays the same;
   - the image isn't dimmed;
   - it survives a reboot.

   Note the HyperOS version (Settings → About phone).
1. Monorepo scaffold, `packages/shared` with vitest (merge, carry, focus, nowNext, quick-add, stats), the private repo, the orphan `data` branch, and `ci.yml`.
2. Part 1: `google-auth.ts`, then `sync-calendar.ts` in dry-run mode, then the workflow including rollover and stats.
3. Part 2: `github-store`, auth, the API, the Today page and quick-add, write-back, settings; deploy to Vercel.
4. Wallpaper: the texture, the renderer, `/api/wallpaper`, the preview.
5. Part 3: the background task, the Today tab with tick and add, the Wallpaper and Setup tabs; an EAS preview APK.
6. The all-done animations and the stats page, then a week of daily use and tuning.

## Risks and fallbacks
- **HyperOS lock screen.** HyperOS 3 reportedly moved wallpaper handling into its lock-screen editor. Writing only the lock screen may not show up, and wallpapers set through the API may be dimmed. Step 0 settles this. Fallbacks: set both screens (I'll ask you first), or pre-brighten the image.
- **Xiaomi kills background work.** On Xiaomi, swiping the app away from Recents counts as killing it. The checklist covers this. If that still isn't reliable, switch to a foreground service with a silent persistent notification.
- **Google refresh token.** While the consent screen is in "Testing", refresh tokens expire after 7 days. Publish it to **In production**; you'll click through an unverified-app warning once. A failing sync shows as a red run in Actions and as a banner in the web app.
- **Rollover noise.** Calendar events you didn't tick, such as meetings you attended, will roll over. That is what you asked for. Dismissing them is one tap, and the recurring and multi-day exception stops duplicates.
- **Scheduled Actions can run late, or be skipped when GitHub is busy.** "Sync now", the off-the-hour cron times and the in-memory carry fallback cover this.
- **The PAT will expire.** Set a reminder to renew it; the web app shows a banner when GitHub returns 401.

## One-time setup you'll do
1. GitHub: a private repo and a fine-grained PAT (this repo only; Contents and Actions read/write).
2. Google Cloud:
   1. Create a project and enable the Calendar API.
   2. Set up the OAuth consent screen as External and publish it to **In production**.
   3. Create a Desktop OAuth client.
   4. Run `npx tsx scripts/google-auth.ts` and store the secrets in Actions and in Vercel.
3. Run `npx tsx scripts/hash-password.ts`. Generate `SESSION_SECRET` and `DEVICE_TOKEN` with `openssl rand -hex 32`.
4. Vercel: import the repo, set the root directory to `apps/web`, and add the environment variables.
5. An Expo account for EAS Build. On the phone, allow installing unknown apps.

## Verification
- `npm test`: vitest tables for:
  - `buildDayView`: ordering and unknown colours.
  - `computeCarry`: every source rolls over; recurring and multi-day events don't duplicate; carries chain across days.
  - `focusDay`: all done, an empty day, and a task arriving after the day was done.
  - `nowNext` around boundaries.
  - quick-add: about 20 phrases.
  - stats and streaks.
  - date handling on DST days.
- `npx tsx scripts/sync-calendar.ts --dry-run`: compare the output with Google Calendar. Then run the workflow from the Actions tab: commits land on `data` in under a minute, and the 00:03 run writes `carry/` and `stats.json`.
- `npm run dev -w apps/web` against a `data-dev` branch:
  - Log in.
  - Add "test 6pm #work": a Google Calendar event appears in the right colour, and after the next sync it doesn't show twice.
  - Tick, untick and dismiss; reload and confirm the state is kept.
  - Tick everything: the confetti plays, then tomorrow's list appears.
  - `/api/wallpaper` returns a JPEG, and repeating the request with `If-None-Match` returns 304.
- Rollover check: leave a calendar task and an added task unticked overnight. Both appear in the morning with ↻, and a daily recurring event appears only once.
- After deploying: pushes to `data` don't trigger Vercel builds, and "Sync now" updates the list within about a minute.
- Phone:
  - Repeat the step 0 checks.
  - Tick and add from the Today tab: the lock screen redraws within seconds.
  - Leave it overnight: the new day's wallpaper is there by about 00:30.
  - Reboot: the task is still registered (`getStatusAsync` and the log).
  - In development, force runs with `triggerTaskWorkerForTestingAsync()`.
