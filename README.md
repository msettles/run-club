<p align="center"><img src="public/runclub.png" alt="Run Club" width="260" /></p>

# Run Club

An installable web app (PWA) for running clubs: run schedule, code-word check-ins, leaderboards, milestones and badges, GPX routes with turn-by-turn directions, old-app history claims, announcements and phone notifications.

**Run Club** is the platform. Each club runs its own copy with its own name, theme, icons and Firebase project.

## 🦫 First club: Woodland Woodchuckers

> *"Pounding trails & pavement — one burrow at a time!"*

This repository currently builds the Woodland Woodchuckers app: the installed app name, approved woodchuck-face install icon, colours and wording are all Woodland's. The browser tab icon and the footer's "Built with Run Club" credit are the platform's.

Starting another club? See [`docs/new-club-setup.md`](docs/new-club-setup.md) (fork, edit, deploy) and [`docs/club-extraction-plan.md`](docs/club-extraction-plan.md) (the plan to gather every club-specific setting into one place).

**Live:** [Woodland Woodchuckers](https://woodland-woodchuckers.web.app) · **Release:** 1.7.0 · **Stack:** React 18 · TypeScript · Vite 6 · Tailwind 3 · Firebase 13 (Auth, Firestore, Hosting, Cloud Messaging; Cloud Functions for the calendar feed and assisted check-in) · Leaflet / OpenStreetMap

**First official release: Run Club 1.7.0**, ahead of Woodland Woodchuckers’ first use in practice during the week of November 30, 2026 ([release notes](docs/releases/1.7.0.md)). Includes manual social sharing and separate total/milestone run counts.

![CI](https://github.com/msettles/run-club/actions/workflows/ci.yml/badge.svg)

---

## Help and documentation

**Project website:** [Run Club overview and help](https://msettles.github.io/run-club/). The live Woodland club application remains on Firebase Hosting.

- **Using the app:** [Runner guide](docs/help/runner-guide.md), [Organizer and admin guide](docs/help/organizer-guide.md), [Troubleshooting and FAQ](docs/help/troubleshooting.md).
- **Maintaining it:** [Setup and deployment](setup.md), [roles and permissions](docs/roles-and-permissions.md), [current status](docs/documentation-status.md).
- **All guides:** [Documentation index](docs/README.md).

## What it does

**Runners**
- **Schedule:** upcoming runs, soonest first, with **Show prior runs** for past ones. Includes routes, distances, pace groups, RSVP and **Add to calendar** (.ics).
- **Check-in:** by the run's **code word**, one check-in per runner per run.
  - Check-in opens **2 hours before the start** and closes at **midnight**.
  - The table QR code (`/?checkin=true`) opens whichever run is open right now. If two runs are open, the code word decides which.
- **Totals:** runs, miles (from the route chosen at check-in), weekly streaks, milestone gear and badges.
- **My Runs:** private dated attendance and mileage, recorded run/route links, plus a separate undated-credit summary. Display pages retain the full history.
- **Old-app history:** at sign-up or from **profile → Claim historical runs**, runners claim their old sign-in names (typo-tolerant search). Each name can only be claimed once. Shared dated runs across claimed names count once; undated credits remain additive. Only explicit run tags award special-event credit.
- **Bell:** club announcements and received push notifications, with read/unread and **Mark all as read**.
- **Phone notifications:** turned on per device, from **Enable Alerts** or the profile menu. iPhones need the Home Screen app.
- **Install app:** from the banner or the footer link.

**Organizers** (event-night tools)
- Create and edit runs, including the code word. A run isn't live until its code word is saved, and the code word locks once check-in opens.
- **Run Night / Table Mode:** live attendance, route/activity/pet headcounts, private code word, pending gear and confirmed assisted check-in for registered runners within the normal window.
- Route Studio and per-run **Check-ins** with runner details and gear handouts.
- Staff actions appear in their own **Organizer tools** row, below runner actions. They are absent for guests and ordinary members.

**Admins** (Admin dashboard)
- **Runners & Claims:** promote or demote roles, delete runners, assign or unclaim old-app names, and import the old app's CSV exports.
- **Club maintenance:** pause member/organizer mutations during repairs while retaining admin access.
- **Check-In Log** (recent 60-day scope; older records are retained and accessible through per-run Check-ins), **Milestones & Gear** queue, **Badges & Special Events**.
- **Push Alerts:** post announcements, and see how many devices have notifications on.
- **Delete a run:** rolls back each runner's runs, miles, badges and streaks.

## Getting started

Use Node.js 24.12+ (`nvm use` reads `.nvmrc`). Rules tests also need Java 21+.

```bash
npm ci
npm ci --prefix functions  # server builds and the complete test suite
cp .env.example .env    # fill in Firebase web config (or leave blank for local mode)
npm run dev             # http://localhost:5173
```

- **Without Firebase values**, the app runs in **local mode** with sample data in browser storage. There's no sign-in in that mode.
- **With them**, it uses the live Firebase project, so take care: that's real data.

| `.env` variable | Where it comes from |
|---|---|
| `VITE_FIREBASE_API_KEY` … `VITE_FIREBASE_APP_ID` | Firebase console → Project settings → Your apps (web) |
| `VITE_FIREBASE_VAPID_KEY` | Project settings → Cloud Messaging → Web Push certificates (public key) |

`.env` is git-ignored. Never commit real member data either: `data/` (the old-app exports) is git-ignored too.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run typecheck` | TypeScript, no output |
| `npm run audit:dependencies` | Report dependency advisories; any severity fails |
| `npm run lint` | ESLint (errors fail; `any` is a warning for now) |
| `npm run build` | Type-check + production build into `dist/` |
| `npm test` | Unit tests for club logic (Vitest) |
| `npm run test:watch` | Unit tests in watch mode |
| `npm run test:resolver` | Verify the pinned resolver fork and Workbox compatibility |
| `npm run test:integration` | Store integration tests against Firestore emulator (run separately from rules tests; both use port 8085) |
| `npm run build:functions` | Type-check and build the active server functions |
| `npm run check:bundle` | Verify lazy bundle boundaries and size limits |
| `npm run typecheck:browser` | Type-check browser tests and fixtures |
| `npm run test:browser` | Chromium and mobile WebKit regression tests |
| `npm run test:rules` | Firestore security-rules tests in the emulator (needs Java 21+) |
| `npx firebase deploy --only firestore:rules,hosting` | Deploy rules + site (**always deploy both together**) |

**CI** (`.github/workflows/ci.yml`) runs a dependency audit, type-check, lint, unit tests, Cloud Functions build, resolver compatibility tests, production build/bundle checks, store integration tests and the rules tests, plus a separate Chromium/mobile WebKit job, on every PR and every push to `main`.

## How it's put together

```
src/
  App.tsx                    tabs, check-in routing (QR / Quick Check-in), bell
  services/
    storage.ts               app data + Firestore reads/writes (useClubStore)
    firebase.ts              Firebase init (env-driven; local mode if unset)
    authService.ts           Google + email-link sign-in
    push.ts                  phone notifications (FCM sign-up, received pushes)
    install.ts               "Install app" prompt (banner + footer)
  components/                screens and modals (AdminDashboard, CheckInModal, RunCard, …)
  utils/
    checkInWindow.ts         check-in windows, upcoming/prior runs
    legacy.ts                old-app CSV import, fuzzy name match, streaks, badge recompute
    routeEngine/             GPX → turn-by-turn directions (OpenStreetMap / Overpass)
    calendar.ts              .ics export
    memberKey.ts             hashed IDs (leaderboard key, code-word lookup key)
    roles.ts                 owner account + admin/organizer checks
public/push-sw.js            push-only service worker (scope /push/)
firestore.rules              security rules (see the summary at the top of the file)
tests/firestore.rules.test.mjs
docs/                        user guides, operational instructions, status and plans
functions/src/               calendar and assisted check-in; inactive Meta source
```

**Firestore, in short** (details at the top of `firestore.rules`):

| Who can read | Collections |
|---|---|
| Public | `runs`, `routes`, `members` (leaderboard, keyed by hashed email, no emails), `meetup_events` (one per run: window, routes, no code word), `announcements`, badges, settings |
| Owner + staff | `users` (profiles), `checkins` (`{runId}_{email}`), `milestone_alerts` |
| Staff only | `meetup_secrets` (code words) |
| Signed-in, get only | `meetup_codes` (code-word lookup, unique per day) |
| Signed-in | `legacy_index`, `legacy_profiles` (old-app names and claim locks) |
| Claimer + staff | `legacy_history` |
| Admins | `push_devices` |
| Server only | `assisted_checkins` (private staff audit), `social_posts`, `social_images` (local social publishing implementation; public image delivery uses its dedicated endpoint) |

**Roles:** `woodlandwoodchuckers@gmail.com` is the only hardcoded owner (always admin). Everyone else's role (`member` / `organizer` / `admin`) is set by an admin in Runners & Claims.

## Hosting, calendar and backups

Core client services have no-cost quotas; this repository does not guarantee zero cost for every feature. The live `/calendar.ics` subscription feed uses the `calendar` Cloud Function. Production function deployment requires Blaze; review billing, quotas and budget alerts for the actual project. [Firebase function deployment requirements](https://firebase.google.com/docs/functions/get-started#deploy-functions-to-a-production-environment).

Deploy rules and hosting together. Deploy the calendar function separately when provisioning a new club or changing its server code: `npm run build:functions`, then `npx firebase deploy --only functions:calendar --project YOUR_PROJECT_ID`. The deploy commands in this README do not reset data.

A recoverable one-time cutover backup was restored and verified. The owner declined paid recurring backups because of cost; a separate USD 2 monthly alert-only billing budget is configured for the owner-approved recipients. CSV imports/exports are not a complete disaster-recovery backup. See [backup-and-restore.md](docs/backup-and-restore.md).

## Push notifications

Today (**Plan A**): devices sign up in the app, and admins send from **Firebase console → Messaging → New campaign → Notifications**, targeting the web app.

The November 14 push review found no app-side sender or automatic reminder scheduler. Active server functions are now `calendar` and `assistedCheckIn`; neither sends pushes. The sender proposal is in [`docs/push-notifications-plan-b.md`](docs/push-notifications-plan-b.md). Review current billing/quotas before implementing it.

## Run Night and member self-service

Deployed in 1.6.3: staff **Run Night / Table Mode** (live counts, gear and assisted check-in) and profile-menu **My Runs** / **Claim historical runs**. Assisted check-in uses the authenticated `assistedCheckIn` server function and preserves the normal window; matching hosting/server deployment is described in the [1.6.3 release](docs/releases/1.6.3.md). See [feature behavior and activation](docs/run-night-and-self-service.md).

## Social run posts

The deployed UI previews one branded route-map photo per attached route and an editable caption after saving a run. Once activated, a separate explicit action will publish the photos together as one Facebook multi-photo post / Instagram carousel. Two routes produce two photos. Manual sharing offers Share photos on supported devices, caption copying, ordered photo downloads, and links to open Instagram/Facebook. These options are the default until the service reports configured Meta accounts; they remain available afterward. The Meta server exports are inactive. Club account setup, secret configuration, selective service deployment and live acceptance remain required; no real posts have been sent by this change. See [social publishing setup and status](docs/social-publishing.md).

## More

- [`docs/tooling-maintenance.md`](docs/tooling-maintenance.md): dependency override history.
- [`docs/resolver-fork.md`](docs/resolver-fork.md): pinned resolver fork, Node requirement and zero-advisory follow-up.

- [`setup.md`](setup.md): Firebase project setup
- [`BRANDING.md`](BRANDING.md): logos and colours
- [`docs/route-creation-architecture-plan.md`](docs/route-creation-architecture-plan.md): route engine design. The original Python prototype has been removed; `src/utils/routeEngine/` is the source of truth.

## License

[PolyForm Noncommercial License 1.0.0](LICENSE). Free to use, change and share for noncommercial purposes, including by running clubs. Commercial use needs separate permission from the author.

Copies and forks must keep the `LICENSE` file, including its `Required Notice` line crediting the original repository, https://github.com/msettles/run-club. Third-party code under `vendor/` and in `node_modules/` keeps its own licence.

Run Club was first made for the Woodland Woodchuckers community.

### Browser regression tests

Run `npx playwright install chromium webkit` once, then `npm run test:browser`. Use Node 24 as required above. `npm run typecheck:browser` checks the suite and its fixtures. CI installs the browsers and runs the suite separately.

These tests use synthetic local data with Firebase disabled and external requests blocked. They cover check-in, onboarding, staff tools, route imports, personal history, historical claiming, role-based action groups and social previews in Chromium and mobile WebKit; they do not replace real-device push, GPS, OAuth or installed-PWA upgrade checks. See [the browser and device checklist](docs/browser-device-testing.md).

### Go-live data policy

The owner designated **1.7.0** as the first official release on November 30, 2026, with first club use in practice planned for that week. Launch preparation and owner acceptance completed November 13, and the November 18, 25 and 26 attendance update is reconciled. Preserve the existing accounts, claims, routes, attendance and rewards. The [readiness review](docs/go-live-readiness-review.md) records the dated migration baseline; [documentation status](docs/documentation-status.md) records subsequent release decisions. First-week use is planned, not yet recorded as completed.

The [go-live reset policy](docs/go-live-policy.md) records the completed retained-staff scope and rules for any separately requested reset. Do not repeat the reset merely because another release is deployed.

Records are retained indefinitely. There is no automatic deletion: users and check-ins are admin-only deletions; organizers or admins may delete runs and routes, subject to existing integrity safeguards.
