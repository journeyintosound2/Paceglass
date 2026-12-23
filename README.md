# Paceglass

A private drink tracker for people who want to cut back or take a break from alcohol.

Every day on the calendar is a glass. Log drinks as you go and it fills up. An alcohol-free day stays clear. Along the way, Paceglass tells you what you might be gaining and what might feel hard at that stage, so the rough patches make sense when they arrive.

> **Status:** prototype (v0.6.0). It's built for testing on a phone, not yet for public release.

## What it does

- **Tap as you go.** Pick what you're drinking, then tap the big glass each time you have one. There's an undo straight after, and a pace note ("Last drink 25 min ago").
- **Calendar.** Each day shows how full its glass was. Tap any past day to fill it in, add drinks, change the total or mark it alcohol-free. A day only counts as alcohol-free when you say so; a blank day stays "not filled in".
- **A day runs from 4 am to 4 am,** so a drink after midnight belongs to the night it was part of.
- **Daily check-in.** Two taps for mood and how strong cravings were. Insights then shows both over time, and compares your mood after alcohol-free days with your mood after drinking days.
- **Plan tonight.** Choose a number before the first drink. The glass shows a line at your plan and Paceglass tells you when you reach it.
- **Daily read.** A one-minute idea with one thing to try, from a set of 21 that repeats.
- **Milestones.** Quiet acknowledgement for alcohol-free days in a row and in total, days filled in, weeks within your limit and cravings ridden out.
- **Take a break for a set length.** Choose the number of days, see the countdown, and choose what happens at the finish line.
- **Toolkit.** The craving timer, a one-minute breathing exercise, tonight's plan, withdrawal signs, your reasons, every read and the support lines, in one place.
- **Daily reminder.** Adds a repeating event to your phone's calendar at a time you choose. It uses a calendar file rather than push notifications, so it works without a server.
- **Patterns.** Which days of the week are your biggest, when in the evening most drinks are tapped in, and which drink makes up most of your total.
- **Australian standard drinks.** A standard drink is 10 g of alcohol. There are presets for schooners, middies, cans, wine, sparkling, spirits and premixes, and you can add your own from the size and ABV on the label.
- **My drinks.** Tap the pencil to edit the list: × removes a drink (with undo), **+** adds one, tapping a drink changes it, and holding and dragging reorders the list. There are also **Move earlier/later** buttons in each drink's edit screen. Each drink has an icon: beer, red wine, white wine, spirit or can.
- **Step-down plans.** For someone drinking heavily, Paceglass builds a week-by-week taper from where they are now (say 70 a week) to where they want to be (10 a week, or alcohol-free). Each step has its own weekly and daily limit. Alcohol-free days only start once a step is down to about 4 a day. At the start of each step there's a check-in: if the last step went over, the user can repeat it. An "I'm getting withdrawal symptoms" button shows the signs that need 000 and can slow the plan down (back up to the last comfortable level for a week, then about 10% a week).
- **Three goals:**
  - **Cut back:** weekly and daily limits, defaulting to the NHMRC guideline of 10 a week and 4 a day.
  - **Take a break:** a set period alcohol-free.
  - **Stop drinking.**
- **Insights.** Money not spent, drinks avoided and kilojoules not consumed, week-by-week totals, your patterns, mood and cravings, milestones, and a timeline of your current alcohol-free stretch with "what you might notice" and "what might feel hard" for each stage.
- **Craving timer.** Ride out an urge for 15 minutes, with practical tips and your own reasons shown back to you.
- **Safety first.** Anyone drinking heavily sees a clear warning about alcohol withdrawal, whichever goal they chose: before stopping or taking a break, and before cutting back by more than half in one go without a step-down plan. While someone is drinking heavily, Paceglass suggests keeping days steady and does not suggest a sudden alcohol-free day. Australian support lines are always one tap away.
- **Personal codes (optional).** With Firebase set up, people sign in with a personal code (like `K7QM-3XRP`) that an admin creates for them, and their log is saved to the cloud so it's backed up and works across devices. The security rules let only that person read their log. Anyone can also **continue without signing in**, which keeps everything on that device only.
- **Admin console.** `admin.html`, linked as **Admin console** in the app. Admins sign in with email and password to create people and their codes, issue new codes, and pause or remove access.

## Try it on your computer

You need any static web server; opening `index.html` directly from the file system won't work, because the app uses JavaScript modules.

```bash
# Option 1: Node
npx serve .

# Option 2: Python
python3 -m http.server 8080
```

Then open http://localhost:8080 (or the port shown).

## Put it on GitHub and test it on your phone

1. In GitHub Desktop, choose **File → Add local repository** and pick this folder. When it says it isn't a repository yet, click **create a repository**.
2. Commit everything, then click **Publish repository**. It can be public or private. GitHub Pages on a private repo needs a paid plan.
3. On github.com, open the repository and go to **Settings → Pages**. Under "Build and deployment", choose **Deploy from a branch**, then pick `main` and `/ (root)` and save.
4. After a minute or so the site is live at `https://<your-username>.github.io/Paceglass/`.
5. Open that link on your phone:
   - **iPhone (Safari):** tap **Share → Add to Home Screen**.
   - **Android (Chrome):** tap **⋮ → Install app** or **Add to Home screen**.

   It then opens full-screen like an app and works offline after the first visit.

Each person's data stays on their own phone until Firebase is set up; then it's saved to their own account. Testers never see each other's logs.

## Accounts and the admin console (Firebase)

Follow [`docs/FIREBASE-SETUP.md`](docs/FIREBASE-SETUP.md) to create the Firebase project, paste its settings into `js/firebase-config.js`, publish `firestore.rules` and make your account an admin. No passwords or admin emails are stored in this repository.

How it works:

1. In the admin console, you add someone by name. Paceglass makes them an 8-character code from an alphabet with no look-alike characters (no 0/O or 1/I/L).
2. Behind the scenes, the code signs in to a hidden Firebase Authentication account. Firebase does the checking and rate-limits guessing.
3. The person taps **Sign in** in the app and enters the code. Their log saves to `userData/{their id}`, keyed by person rather than by code, so issuing a new code doesn't lose anything.
4. You can issue a new code, pause access or remove someone at any time.

## Project layout

```
index.html              App shell: the five screens, tab bar and sheets
css/styles.css          All styles, with light and dark themes
js/app.js               Rendering and interactions for the app, plus sign-in and cloud saving
admin.html              Admin console page
js/admin.js             Admin console: sign in, create people and codes, new code, pause, remove
js/codes.js             Personal codes: generate, tidy what people type, map to the hidden sign-in account
css/admin.css           Admin console layout (builds on styles.css)
js/cloud.js             Firebase sign-in and Firestore saving (SDK loaded from Google's CDN)
js/firebase-config.js   Your Firebase project's web settings (empty = local-only mode)
firestore.rules         Security rules to paste into the Firebase console
js/store.js             Data model, saving to localStorage, backup import/export
js/sync.js              Merging the device copy with the cloud copy, day by day
js/content.js           The 21 daily reads, and the mood and craving scales
js/reminders.js         Builds the calendar file for the daily reminder
js/stats.js             Weekly totals, streaks, savings, patterns, milestones, break progress
js/insights.js          Timeline and plan-stage content, messages, safety text, support lines
js/plan.js              Step-down plan maths: build, current step, repeat a step, slow down
js/limits.js            Which limits apply on a given day (plan step or Settings)
js/drinks.js            Standard drink formula, Australian presets, My drinks helpers
js/drink-icons.js       The five drink icons
js/dates.js             Local-date helpers (days are stored as YYYY-MM-DD)
js/glass.js             The glass drawing used across the app
sw.js                   Service worker for offline use
manifest.webmanifest    Install details (name, icons, colours)
icons/                  App icons
tests/                  Unit tests for the logic modules
docs/                   Roadmap and content sources
```

The logic modules (`store`, `sync`, `stats`, `insights`, `drinks`, `dates`, `reminders`) are plain functions with no page access, so they can be tested in Node and reused later if the app moves to React Native or gets wrapped for the app stores.

## Running the tests

```bash
npm test
```

This needs Node 20 or later. GitHub Actions runs the tests on every push (`.github/workflows/test.yml`).

## How the data is stored

Everything is saved under one key, `paceglass:v1`, in the browser's localStorage:

```json
{
  "version": 2,
  "settings": { "goalMode": "cutback", "weeklyLimit": 10, "dailyLimit": 4, "...": "..." },
  "settingsAt": 1798000000000,
  "days": {
    "2026-10-12": {
      "entries": [{ "id": "…", "t": "2026-10-12T08:47:00.000Z", "label": "Schooner", "std": 1.6 }],
      "manual": 0,
      "note": "",
      "af": false,
      "mood": 4,
      "crave": 1,
      "cap": 2,
      "m": 1798000000000,
      "x": []
    }
  },
  "cleared": {}
}
```

A day's total is its entries plus `manual`, which is any amount added or taken away by hand in the calendar. A day is alcohol-free only when `af` is true, which happens when someone marks it or sets its total to 0. A day with no drinks and no `af` is "not filled in", and does not count towards alcohol-free time, streaks or savings. `mood` (1 to 5) and `crave` (0 to 3) are the daily check-in, and `cap` is tonight's plan.

Days are keyed by the Paceglass day, which runs from 4 am to 4 am (`DAY_START_HOUR` in `js/dates.js`).

For syncing, each day carries `m` (when it last changed) and `x` (ids of drinks that were removed), and `cleared` records days that were wiped. Logs saved by versions before 0.6 are upgraded when opened; their zero-total days are kept as alcohol-free, because that is what the older version meant by them.

In local-only mode, clearing browser data deletes the log; that's why Settings has **Save a backup**.

When signed in, the same state is stored per person under `paceglass:v1:{memberId}` on the device and in Firestore at `userData/{memberId}` as a JSON string.

The two copies are **merged day by day** (`js/sync.js`), not swapped:

- Drinks logged on either copy are kept. A drink removed on one copy stays removed.
- For everything else on a day (note, check-in, a total set by hand), the more recently changed copy of that day wins.
- Settings come from whichever copy changed them last.
- A log kept without signing in is added to the account the first time that person signs in on the device.
- Paceglass never uploads before it has downloaded. If the download fails on a device with no copy of the log, it asks you to try again instead of starting a new, empty log.
- The app opens straight away from the device copy and syncs in the background. Changes save about a second after each edit and are kept on the device while offline.
- Signing out removes the copy from the device once it is saved to the account. If it has not been saved yet (for example, offline), Paceglass says so and keeps it unless you choose otherwise.

## Look and feel

A calm, app-like look: the Inter typeface, a soft page, white rounded cards and bold pill buttons, with one strong moment on each screen (the deep-blue glass card on Today, the green progress card on Insights). The colour tokens are at the top of `css/styles.css`, with a dark theme that follows the device or the choice in Settings. Animation is switched off for people who ask their device for reduced motion.

## Content and wording

The health information is general and written for adults. Each claim is listed with its source in [`docs/CONTENT-SOURCES.md`](docs/CONTENT-SOURCES.md). Wording guidelines:

- Say "you might notice", never "you will".
- No shame and no red. Going over a limit turns the glass violet, not red, and a slip is described as part of the process.
- Always keep a route to real help: GP, the hotline, and 000 in an emergency.

## Disclaimer

Paceglass offers general information, not medical advice. The pace note is not a blood alcohol estimate and must never be used to decide whether someone can drive. Anyone who drinks heavily every day should talk to a GP before stopping, because alcohol withdrawal can be dangerous.

See [`docs/ROADMAP.md`](docs/ROADMAP.md) for what's planned next.
