# Today

Your Google Calendar day as a to-do list, on the web and on your phone's lock screen.

<img src="docs/lock-screen.jpg" width="270" align="right" alt="The lock screen: a handwritten to-do list on white paper, sectioned by colour">

1. **Calendar sync.** A scheduled GitHub Action reads today's and tomorrow's events from Google Calendar every 30 minutes.
2. **Web app.** A Next.js app on Vercel, behind a password. It shows the day sectioned by event colour. You can tick tasks off, add tasks (written to Google Calendar too), dismiss them, and see stats.
3. **Phone app.** An Expo app for Android. It sets the lock-screen wallpaper to today's list, drawn on white wrinkled paper, and checks for changes every 15–30 minutes.

There's no database. Everything lives as JSON on a `data` branch of this repo.

**Also included:**
- Unfinished tasks roll over to the next day, whether they came from the calendar or you added them.
- The task in progress is highlighted, the next one is marked, and late ones show in red.
- When everything is done, a short celebration plays and the list moves on to tomorrow.
- Quick-add parsing: "gym 6pm #health".
- Streaks and stats.

<br clear="right">

## How it fits together

```
Google Calendar ◀── write-back (tasks you add) ──────────────┐
   │ read                                                    │
   ▼  GitHub Action (every 30 min + "Sync now")               │
repo branch `data` ◀── GitHub API ── Next.js on Vercel ───────┘
                                     web UI · /api/* · /api/wallpaper (renders the JPEG)
                                          ▲
                                          │ device token
                                     Expo app ─ sets the lock screen
```

Each file on the `data` branch has exactly one writer, so writes never conflict:

| File | Written by | Holds |
|---|---|---|
| `calendar/<date>.json` | Action | The day's events (today and tomorrow, refreshed each run) |
| `calendars.json` | Action | Your calendars, their colours and time zone |
| `carry/<date>.json` | Action | Tasks rolled over into that day (first run after midnight) |
| `stats.json` | Action | One summary per finished day, plus streaks |
| `state/<date>.json` | Web app | Ticks, dismissals and tasks you added |
| `settings.json` | Web app | Category names and order, lock-screen options |
| `background.jpg` | Web app | Your uploaded lock-screen background, if you set one |

```
packages/shared   types and the rules: merging a day, rollover, today/tomorrow, now/next, quick-add, stats
scripts           sync-calendar (run by the Action), google-auth, hash-password, seed-local
apps/web          Next.js: pages, API routes, wallpaper renderer
apps/mobile       Expo app + modules/lockscreen-wallpaper (a small Kotlin module)
.github/workflows sync-calendar.yml, ci.yml
```

## Setup

Allow about 45 minutes. You need accounts on GitHub, Google Cloud, Vercel and Expo; their free tiers are enough.

### 1. Put the code on GitHub

Create a **private** repository, then:

```sh
git add -A && git commit -m "Initial commit"
git remote add origin git@github.com:<you>/<repo>.git
git push -u origin main
```

A private repo gets 2,000 free Actions minutes a month. The sync uses about 1,100.

### 2. Google Calendar access

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Google Calendar API**.
2. Open **Google Auth Platform → Branding/Audience** and configure the consent screen as **External**. Add yourself as a test user.
   Publishing needs four Branding fields filled in. Nobody reviews them for a personal app:
   - **App name:** anything, e.g. `Today`.
   - **Support email:** your Gmail address.
   - **Home page:** your Vercel URL.
   - **Privacy policy:** your Vercel URL + `/privacy` (a page the web app serves without login).

   Add `<your-app>.vercel.app` under **Authorized domains**. If you haven't deployed yet, do step 5 first (the app runs without the Google variables) and come back.
3. **Publish the app** (Audience → *Publish app*, status **In production**). While the status is *Testing*, Google expires refresh tokens after 7 days and the sync stops. You don't need verification for personal use.
4. Go to **Clients → Create client → Desktop app**, and copy the client ID and secret.
5. Get a refresh token. Google warns the app is unverified; choose *Advanced → Go to …*.

   ```sh
   GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… npm run google-auth -w @reminder/scripts
   ```

### 3. Turn on the sync

1. Add the three Google values from step 2 as repository secrets. On GitHub, open the repo's **Settings → Secrets and variables → Actions**, click **New repository secret**, enter a name and value, and click **Add secret**. Do this three times:
   - `GOOGLE_CLIENT_ID`: the client ID
   - `GOOGLE_CLIENT_SECRET`: the client secret
   - `GOOGLE_REFRESH_TOKEN`: the refresh token `google-auth` printed

   You don't add a GitHub token here: the workflow gets its own automatically.
2. Open **Actions → Sync calendar → Run workflow**. The first run creates the `data` branch.
3. Check the times in `sync-calendar.yml`. They're for `America/Toronto`; change `timezone:` if you move.

### 4. GitHub token for the web app

Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new):
- **Repository access:** only this repo.
- **Contents:** read and write.
- **Actions:** read and write.

This token goes into Vercel only (step 5, as `GH_TOKEN`), not into the Actions secrets. Set a reminder for when it expires. The web app shows a banner when GitHub stops accepting it.

### 5. Deploy the web app to Vercel

1. Import the repo in Vercel and set the **Root Directory** to `apps/web`. `vercel.json` already stops pushes to the `data` branch from triggering deploys.
2. Make the secrets:

   ```sh
   npm run hash-password -w @reminder/scripts   # prints APP_PASSWORD_HASH=…
   openssl rand -hex 32                         # SESSION_SECRET
   openssl rand -hex 32                         # DEVICE_TOKEN (the phone's key)
   ```

3. Add these environment variables:

   | Variable | Value |
   |---|---|
   | `GH_TOKEN` | the token from step 4 |
   | `GH_REPO` | `<you>/<repo>` |
   | `DATA_BRANCH` | `data` |
   | `APP_PASSWORD_HASH` | from `hash-password` |
   | `SESSION_SECRET` | random, 32+ characters |
   | `DEVICE_TOKEN` | random, 32+ characters |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | the same three Google values you added as Actions secrets in step 3 (not the GitHub token). They let the web app add your tasks to Google Calendar; without them, tasks are only added to the app |
   | `TIMEZONE` | `America/Toronto` (used until the first sync says otherwise) |

4. Deploy, sign in, and name your colours under **Settings → Categories**.

### 6. Phone app (Redmi K50 Pro)

It's a development build, because the lock-screen module is native code that Expo Go doesn't include. EAS builds it in the cloud, so you don't need Android Studio.

```sh
npm install -g eas-cli
cd apps/mobile
eas login
eas init                                         # links the app to your Expo account
eas build --platform android --profile preview   # an installable APK
```

Open the build link on the phone and install the APK (allow installs from your browser when asked). Then open the app:

1. **Setup → Test the lock screen.** Tap *Lock screen only*, lock the phone, and check three things: the sample list shows, the home screen didn't change, and it isn't dimmed. If it doesn't show, try *Lock + home*. **Do this first.** HyperOS has changed how wallpapers work across versions, and this is the part most likely to need adjusting.
2. **Setup → Server.** Enter your Vercel URL and the `DEVICE_TOKEN`, then tap *Save and connect*.
3. **Setup → Keep it running.** Work through the checklist. On Xiaomi, background apps are stopped unless Autostart is on, Battery saver is set to *No restrictions*, and the app is locked in Recents. Turn off *Wallpaper carousel* too, or it replaces the image.
4. **Lock screen tab.** Choose how often to check (15 minutes is the most Android allows) and whether to set the image on the lock screen only or on both screens.

To iterate on the app's JavaScript, build the `development` profile once, then run `npm start -w @reminder/mobile` and open the project from the dev client.

## Local development

Without Google or GitHub, the web app reads and writes a local folder:

```sh
npm install
npx tsx scripts/seed-local.ts                  # sample today/tomorrow in data-local/
cp apps/web/.env.example apps/web/.env.local   # then fill APP_PASSWORD_HASH, SESSION_SECRET, DEVICE_TOKEN
npm run dev                                    # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm test` | vitest: merging, rollover, today/tomorrow, now/next, quick-add, dates and DST, stats, Google event normalising |
| `npm run typecheck` | every workspace |
| `npx tsx apps/web/scripts/render-sample.ts --out x.jpg [--mode busy\|tomorrow] [--at 14:20]` | renders the lock screen for a made-up day |
| `npm run texture -w @reminder/web` | regenerates the paper texture (`--seed`, `--strength`) |
| `npx tsx scripts/sync-calendar.ts --data-dir data-local --offline --today 2026-10-18` | runs the rollover and stats without Google |
| `… --dry-run` (with the Google variables set) | prints what the sync would write |

## How things behave

- **Categories** come from Google Calendar colours. An event's own colour wins. An event without one takes its calendar's colour, which becomes its own category. Name and order categories in Settings.
- **Rollover.** At the first sync after midnight, every task that isn't done or dismissed moves to the new day with "↻ since Thu". The exception: a repeating or multi-day calendar event that's also on the new day, so it doesn't show twice. Dismiss (✕, or long-press on the phone) to drop a task without doing it.
- **Finishing the day.** When nothing is left today, the web app, the phone app and the lock screen all switch to tomorrow, with an "All done for today" banner. A task added today brings them back.
- **Quick-add.** `call mum tomorrow 14:30`, `dentist 3-4pm #health`, `read 30m`, `pay rent fri #errands`. A bare hour from 1 to 7 means pm ("dinner at 7"). `#tag` matches a category name or a Google colour name (`#peacock`).
- **Write-back.** Tasks you add become Google Calendar events in the category's colour: timed tasks are 30 minutes unless you give an end, untimed tasks are all-day events. Deleting the task deletes the event. The web app has a switch to keep a task local; tasks added on the phone always go to the calendar.
- **Background.** In **Settings → Lock screen**, upload any image to use behind the list instead of the paper. It's cropped to the phone's shape around the centre and applies straight away; the phone picks it up on its next check, with no reinstall. On busy or dark images, turn on **Light panel behind the list** so the list stays readable. **Use the paper** switches back.
- **Lock-screen refresh.** The phone sends the last image's ETag, so most checks are a tiny "not modified". It also refreshes when the app opens and right after you tick or add something.
- **Streaks** count consecutive days where nothing rolled over. Days with no tasks don't break a streak.

## Troubleshooting

- **The app closes as soon as it opens.** Builds made before this fix had Expo SDK 58's code shrinking (R8) turned on, which breaks Android's WorkManager at launch. `app.json` now turns it off through `expo-build-properties`; rebuild with `eas build --platform android --profile preview`. The APK is built for 64-bit ARM phones only (`buildArchs`), which covers the K50 Pro and almost every phone since 2017.
- **The lock screen doesn't change.** Run the test in Setup. If *Lock screen only* doesn't show but *Lock + home* does, keep *Lock + home*. Check that Wallpaper carousel is off.
- **It stops updating overnight.** That's background restrictions: go through the Setup checklist again. The Lock screen tab's "Recent checks" shows what ran and when.
- **"The last calendar sync failed".** Open the run from the banner. `invalid_grant` means the Google refresh token expired: publish the consent screen (step 2.3) and run `google-auth` again.
- **Scheduled runs are late.** GitHub delays scheduled workflows when it's busy. Use *Sync now*.
