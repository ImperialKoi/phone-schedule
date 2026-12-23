# Today

Your Google Calendar day as a to-do list, on the web and on your phone's lock screen.

<img src="docs/lock-screen.jpg" width="270" align="right" alt="The lock screen: a handwritten to-do list on white paper, in high, medium and low priority sections">

1. **Calendar sync.** A scheduled GitHub Action reads your events from today on from Google Calendar every 30 minutes.
2. **Web app.** A Next.js app on Vercel, behind a password. It shows everything you have to do, by priority. You can tick tasks off, add tasks (written to Google Calendar too), dismiss them, and see stats.
3. **Phone app.** An Expo app for Android. It sets the lock-screen wallpaper to the same list, drawn on white wrinkled paper, and checks for changes every 15–30 minutes. Before a task with a time, it sends a notification and then rings an alarm.

There's no database. Everything lives as JSON on a `data` branch of this repo.

**Also included:**
- Every task is high, medium or low priority, from how important it is and how soon it's due.
- Ongoing tasks, like a long assignment, come back each day until you finish them.
- Unfinished tasks roll over to the next day, whether they came from the calendar or you added them.
- The task in progress is highlighted, the next one is marked, and late ones show in red.
- When everything due today is done, a short celebration plays.
- Quick-add parsing: "gym 6pm #health", "essay fri !high".
- Streaks and stats.
- Animated winter wallpapers for the phone: Aurora, Cabin, First snow, Frosted window and Frozen lake, with the list on top.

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
| `calendar/<date>.json` | Action | The day's events, refreshed each run (every day for the next month, then only days with something on them) |
| `calendars.json` | Action | Your calendars, their colours and time zone, and when the days over a month ahead were last synced |
| `carry/<date>.json` | Action | Tasks rolled over into that day (first run after midnight) |
| `stats.json` | Action | One summary per finished day, plus streaks |
| `state/<date>.json` | Web app | Ticks, dismissals and tasks you added |
| `tasks.json` | Web app | Each task's importance and kind when you've set them, and progress on ongoing tasks |
| `settings.json` | Web app | Category names, importance and order, lock-screen options |
| `background.jpg` | Web app | Your uploaded lock-screen background, if you set one |

```
packages/shared   types and the rules: merging a day, rollover, priority, the list, now/next, quick-add, stats
scripts           sync-calendar (run by the Action), google-auth, hash-password, seed-local, update-app
apps/web          Next.js: pages, API routes, wallpaper renderer
apps/mobile       Expo app + modules/lockscreen-wallpaper and modules/task-alarms (small Kotlin modules) + src/scenes (the animated wallpapers)
.github/workflows sync-calendar.yml, ci.yml, app-update.yml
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
4. **Setup → Alarms and reminders.** Allow what the checklist asks for, then tap *Test the alarm* and lock the phone. A notification should come after 5 seconds and the alarm after 15, over the lock screen, even on silent. On Xiaomi, *Show on Lock screen* and *Open new windows while running in the background* have to be allowed by hand.
5. **Lock screen tab.** Choose how often to check (15 minutes is the most Android allows) and whether to set the image on the lock screen only or on both screens. For an animated wallpaper, see [below](#animated-wallpapers).

You only install an APK like this once. Later changes reach the phone as updates, without a reinstall: see the next section. To try JavaScript changes live while you work, build the `development` profile once, then run `npm start -w @reminder/mobile` and open the project from the dev client.

## Animated wallpapers

On the app's **Lock screen** tab, pick a scene, tap **Turn on the animation**, and choose the home and lock screens if Android asks. Then lock the phone and look. Xiaomi doesn't let other apps animate the lock screen on every phone and version. If yours stays still or shows something else, choose **Still picture** under *On the lock screen*: the home screen moves, and the lock screen gets a still picture of the scene with your list, redrawn whenever the list changes. If neither helps, try setting one of Xiaomi's own live wallpapers on both screens first (in Themes), then turn this on again.

The list only shows while the phone is locked, unless you turn on **Show the list on the home screen too**.

**What it costs.**
- **Storage:** the scenes are drawn by a few KB of code each. There are no videos or image files behind them, only small stills: thumbnails for the picker, and one behind the title of the app's tabs.
- **Battery:** nothing is drawn while the screen is off or an app covers the wallpaper. It moves at 30 frames a second for 20 seconds after the screen comes on, then rests until the next time, or until you tap an empty part of the home screen. In Battery saver it stays still.
- **Memory:** it runs in its own small process without React Native, draws at 1080 pixels wide, and gives its screen buffers back when it rests.

**Adding or changing a scene.** Each is one file in `apps/mobile/src/scenes`, written in GLSL; `types.ts` explains the format. The app hands the finished shaders to the native side, so new scenes reach the phone as an ordinary app update. To see them without a phone, in `apps/mobile` (needs Google Chrome):

```sh
npx tsx tools/scenes.ts preview scenes.html   # a page that plays every scene
npx tsx tools/scenes.ts check                 # do they compile, and does the list stay readable
npx tsx tools/scenes.ts thumbs                # the picker's thumbnails, after changing a scene
npx tsx tools/scenes.ts headers               # the stills behind the app's titles, and the web app's
```

A new scene also needs a line in `src/scenes/thumbnails.ts` and `src/scenes/headers.ts`, and its crop in `HEADER_CROP` in `tools/scenes.ts`.

## Updating the phone app

The app updates itself over the air with [EAS Update](https://docs.expo.dev/eas-update/introduction/). Change the code, then publish:

```sh
npm run update-app                        # asks for a message
npm run update-app -- -m "Bigger font"
```

This typechecks the app, then uploads its JavaScript and images. The phone does the rest by itself: it looks for an update when the app opens, when it comes back to the front, and in the background along with the lock-screen check, and downloads it. The new version takes over the next time the app starts, or when you come back to it after five minutes or more. If you're using the app when an update arrives, an **A new version is ready** banner on Today lets you restart straight away. **Setup → App updates** shows which version is running and has **Check for updates**.

If a new version crashes while starting, the app goes back to the previous one by itself. To take a bad update back for good, run `eas update:rollback` in `apps/mobile`.

**What still needs a new APK.** An update can only change JavaScript, images and fonts. Each build records a fingerprint of its native side: `app.json`, the native packages and their versions, everything in `modules/`, and the scripts in `apps/mobile/package.json`. It only runs updates with the same fingerprint, shown as *runtime* under **Setup → App updates**. After you change any of those, `update-app` stops and asks you to build a new APK (`eas build --platform android --profile preview` in `apps/mobile`). Install it over the old one, without deleting that first: your settings stay, and updates carry on from there.

**Publishing on push.** Turn this on to have every change you push reach the phone by itself. The *Update phone app* workflow runs `update-app` whenever `apps/mobile/` or `packages/shared/` changes on `main`, after the tests pass, with the commit message as the update's message. To turn it on, create a token on [expo.dev](https://expo.dev) under **Account settings → Access tokens**, then add it as a repository secret named `EXPO_TOKEN`, as in step 3. Until then the workflow skips itself. Once it's on, push instead of running `update-app`, or the phone downloads the same change twice.

## Local development

Without Google or GitHub, the web app reads and writes a local folder:

```sh
npm install
npx tsx scripts/seed-local.ts                  # a sample few weeks in data-local/
cp apps/web/.env.example apps/web/.env.local   # then fill APP_PASSWORD_HASH, SESSION_SECRET, DEVICE_TOKEN
npm run dev                                    # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm test` | vitest: merging, rollover, priority, ongoing tasks, the list, reminders, now/next, quick-add, dates and DST, stats, Google event normalising, lock-screen fitting |
| `npm run typecheck` | every workspace |
| `npm run update-app` | publishes the phone app's JavaScript as an update (see above) |
| `npx tsx apps/web/scripts/render-sample.ts --out x.jpg [--mode busy\|done] [--at 14:20]` | renders the lock screen for a made-up day |
| `npm run texture -w @reminder/web` | regenerates the paper texture (`--seed`, `--strength`) |
| `npx tsx scripts/sync-calendar.ts --data-dir data-local --offline --today 2026-10-18` | runs the rollover and stats without Google |
| `… --dry-run` (with the Google variables set) | prints what the sync would write |

## How things behave

- **Categories** come from Google Calendar colours. An event's own colour wins. An event without one takes its calendar's colour, which becomes its own category. Name and order categories in Settings on the web, or in the phone app's Categories tab. On the list, each task's checkbox has its category's colour.
- **Priority.** Each task has an importance, and the closer its deadline, the higher it goes:

  | Importance | High priority | Medium priority | Low priority |
  |---|---|---|---|
  | High | due within 3 days | within 14 days | later |
  | Medium | due today | within 7 days | later |
  | Low | never | due today or tomorrow | later |

  Overdue counts as due today. The importance is worked out until you set it: work to hand in or prepare for (words like *due*, *project*, *test*, *homework*) and school categories are high, repeating events are low, and the rest is medium. Set it for a whole category in **Settings → Categories**, or for one task by editing it (long-press on the phone). What you set for a task wins over its category.
- **Ongoing and one-off tasks.** Ticking off a one-off task removes it for good. Ticking off an ongoing task removes it for today, and it's back tomorrow. From the day before it's due, ticking it off finishes it for good. Until then it can't be dismissed either, but you can make it one-off. Assignments, projects, tests, school categories and events that last several days are ongoing; meetings, calls and repeating events are one-off. Change it in the same places as the importance. An event longer than a day is one task, due on its last day.
- **What's on the list.** Everything, from overdue to however far ahead, highest priority first. The lock screen shrinks its text to fit it all, and if that isn't enough, leaves out the lowest priorities and latest deadlines first and says how many. A repeating event shows once, at its next date (if that's within three years). Birthdays that Google adds from your contacts only show up 30 days ahead. A category set to *next only* does the same for tasks with the same name that aren't one series; that's the default for a category with "club" in its name.
- **Reminders and alarms (phone).** Before a task with a time, the phone sends a notification 15 minutes ahead and rings an alarm 5 minutes ahead. A task that's added or moved too late for its notification gets it straight away. Both have a *Check off* button, which also works offline: the tick is sent once there's a connection. Ticking the task off anywhere cancels its alarm, though a tick on the web only reaches the phone at its next check. Alarms are set for the next week. After the phone restarts, they come back once it has been unlocked. Turn them off in **Setup → Alarms and reminders**.
- **Rollover.** At the first sync after midnight, every task that isn't done or dismissed moves to the new day with "↻ since Thu". The exception: a repeating or multi-day calendar event that's also on the new day, so it doesn't show twice. Dismiss (✕, or long-press on the phone) to drop a one-off task without doing it.
- **Finishing the day.** When everything on today's calendar is ticked off, an "All done for today" banner shows above the rest of the list. An event that lasts several days has to be ticked off for each day.
- **Quick-add.** `call mum tomorrow 14:30`, `dentist 3-4pm #health`, `read 30m`, `pay rent fri #errands`, `essay feb 28`. A date without a year is the next one, this year or later. To pick a day instead, use the calendar icon: a picked day wins over one you typed. A bare hour from 1 to 7 means pm ("dinner at 7"). `#tag` matches a category name or a Google colour name (`#peacock`). `!high`, `!medium` or `!low` sets the importance, and `!ongoing` or `!once` the kind.
- **Write-back.** Tasks you add become Google Calendar events in the category's colour: timed tasks are 30 minutes unless you give an end, untimed tasks are all-day events. Deleting the task deletes the event. The web app has a switch to keep a task local; tasks added on the phone always go to the calendar.
- **Background.** In **Settings → Lock screen**, upload any image to use behind the list instead of the paper. It's cropped to the phone's shape around the centre and applies straight away; the phone picks it up on its next check, with no reinstall. On busy or dark images, turn on **Light panel behind the list** so the list stays readable. **Use the paper** switches back.
- **Animated wallpapers.** The server sends only the list, as a transparent image in light or dark ink to suit the scene, and the phone draws it over the moving scene. The uploaded background is only used by the still wallpaper; every other lock-screen setting applies to both.
- **Lock-screen refresh.** The phone sends the last image's ETag, so most checks are a tiny "not modified". It also refreshes when the app opens and right after you tick or add something.
- **Streaks** count consecutive days where nothing rolled over. Days with no tasks don't break a streak.

## Troubleshooting

- **The app closes as soon as it opens.** Builds made before this fix had Expo SDK 58's code shrinking (R8) turned on, which breaks Android's WorkManager at launch. `app.json` now turns it off through `expo-build-properties`; rebuild with `eas build --platform android --profile preview`. The APK is built for 64-bit ARM phones only (`buildArchs`), which covers the K50 Pro and almost every phone since 2017.
- **An update doesn't arrive.** Open **Setup → App updates** and tap **Check for updates**. It should say `preview`; if it says the app is off, you installed the development build. If the runtime there differs from the one `update-app` printed, the APK predates your last native change: build and install a new one.
- **The lock screen doesn't change.** Run the test in Setup. If *Lock screen only* doesn't show but *Lock + home* does, keep *Lock + home*. Check that Wallpaper carousel is off.
- **The animated wallpaper disappeared.** Android drops a live wallpaper when its app is force-stopped, which "clear all" in Recents may do on Xiaomi: lock the app in Recents (Setup, step 3) and turn the animation on again.
- **"Live Wallpaper Picker is missing".** The phone's own screen for turning on live wallpapers (`com.android.wallpaper.livepicker`) is removed or disabled, and no app can turn one on without it. Connect the phone by USB with USB debugging on. If `adb shell pm list packages -d livepicker` lists it, it's disabled: run `adb shell pm enable --user 0 com.android.wallpaper.livepicker`. If only `adb shell pm list packages -u livepicker` lists it, it was removed: run `adb shell cmd package install-existing --user 0 com.android.wallpaper.livepicker`.
- **"This scene couldn't be drawn".** The message under the scenes on the Lock screen tab says why. The wallpaper falls back to a plain colour until you choose another scene.
- **The alarm doesn't ring, or only a notification shows.** Open **Setup → Alarms and reminders** and check that nothing in the list is missing, then run the test. On Xiaomi, check Autostart and *Open new windows while running in the background* too. Swiping the app away in Recents can cancel its alarms until you open it again, so lock it there.
- **It stops updating overnight.** That's background restrictions: go through the Setup checklist again. The Lock screen tab's "Recent checks" shows what ran and when.
- **"The last calendar sync failed".** Open the run from the banner. `invalid_grant` means the Google refresh token expired: publish the consent screen (step 2.3) and run `google-auth` again.
- **Scheduled runs are late.** GitHub delays scheduled workflows when it's busy. Use *Sync now*.
