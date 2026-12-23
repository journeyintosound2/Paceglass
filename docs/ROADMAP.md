# Roadmap

## Now: v0.1 prototype

- [x] Tap-as-you-go logging with presets, custom drinks and undo
- [x] Calendar of glasses; edit any past day
- [x] Goals: cut back, take a break, stop
- [x] Insights timeline (gains and hard parts), weekly chart, savings
- [x] Craving timer with the user's own reasons
- [x] Withdrawal safety warning and Australian support lines
- [x] Offline, installable, private (localStorage), backup and restore

## v0.2

- [x] Step-down plan builder for heavier drinkers, with per-step limits, check-ins, "repeat that step" and "slow my plan down"
- [x] Plan-stage content: what you might notice and what might feel hard as drinking comes down
- [x] Withdrawal symptoms sheet (000 signs, milder signs, what to do)
- [x] Restyled to match Mills Maths Tools

## v0.3

- [x] Firebase sign-in and cloud saving, invite-only
- [x] Admin console: add people (invite email), resend invite, pause or restore access, remove

## v0.4

- [x] Personal sign-in codes instead of email, created in the admin console
- [x] "Continue without signing in" for local-only use
- [x] New code, edit, pause and remove in the admin console

## v0.5

- [x] Editable "My drinks": add, change, remove (with undo), hold-and-drag to reorder, drink icons
- [x] Refresh button and automatic updates

## v0.6

- [x] Syncing merges the device and the account day by day, so signing in, a second device or a failed download can no longer drop entries
- [x] Withdrawal warning based on how much someone drinks, whichever goal they chose
- [x] Blank days no longer count as alcohol-free; a day runs from 4 am to 4 am
- [x] Daily mood and craving check-in, with charts and plain-language findings
- [x] "Plan tonight" with a line on the glass
- [x] Milestones, break length with a countdown and a finish-line choice
- [x] Toolkit tab: craving timer, breathing, withdrawal signs, reasons, 21 daily reads, support lines
- [x] Daily reminder through the phone's calendar
- [x] Patterns: day of the week, time of evening, drink types
- [x] New look, and a confirmation before restoring a backup, deleting data or signing out with unsaved changes

## Next: things to learn from testing

- Is tapping the glass obvious, or does it need a separate "Add" button?
- Does the calendar reminder work well enough on iPhone and Android, or is push worth the extra setup?
- Which daily reads feel helpful, and which feel preachy?
- Do the pattern and mood findings read as useful or as judgement?

## Planned

- **Account deletion.** Let people delete their own log and sign-in from Settings, and have replaced or removed codes' hidden sign-in accounts deleted automatically. The second needs a small Cloud Function. "Delete all data" in Settings currently clears the log on the device and in the account, but not the sign-in itself.
- **Privacy and consent step** before first use, and admin notes that the person they are about cannot read (this needs a change to `firestore.rules`).
- **Keep past limits.** Weeks are currently judged against today's limits, so changing a limit changes how past weeks look.
- **App Check.** Turn on Firebase App Check to limit the project to the real app.
- **Push reminders,** if the calendar reminder is not enough. On iPhone, web push only works once the app is added to the home screen (iOS 16.4+).
- **End-to-end encryption** of the saved log, so not even the Firebase project owner could read it.
- **App stores.** Wrap the same code with Capacitor for iOS and Android if wider distribution is wanted.
- **Accessibility audit.** Screen-reader pass with VoiceOver and TalkBack.
- **Clinical review.** Have a GP or AOD clinician review the content and the withdrawal-warning thresholds.
