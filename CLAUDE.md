# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Calendario Disponibilità: React web app for D&D (or other TTRPG) groups to mark day-by-day availability, let a "Master" confirm session days from the crossed data, and auto-notify a Telegram group. Backend is Firebase (Firestore + Auth). UI text/strings are in Italian.

## Commands

```bash
npm start                    # Vite dev server against real Firebase project, localhost:3000
npm run start:emulator       # Vite in "emulator" mode (.env.emulator): local Firestore/Auth, notifications disabled
npm run build                # production build to build/
npm run deploy               # build + publish to GitHub Pages (gh-pages -d build)
npm test                     # vitest: src/availability.js and worker/index.js
npm run test:rules           # run firestore.rules.test.mjs against a Firestore emulator (54 cases)
```

To run the emulators for `start:emulator` first: `npx firebase-tools@13 emulators:start --only firestore,auth --project demo-calendario` in a separate terminal (requires Java 17+; firebase-tools 15+ needs Java 21).

There is no lint script. Env vars keep the `REACT_APP_` prefix (`envPrefix` in `vite.config.js`) and are read from `import.meta.env`. Files containing JSX must be named `.jsx`.

## Architecture

Flat structure, no router, no state library — everything is Firebase listeners + React state.

- `src/App.jsx` — auth gate and shell: login, load failure with retry, waiting for Master approval, calendar. Owns `onAuthStateChanged`, first-login nickname assignment, dark mode (follows the system until the user picks a theme, then localStorage key `theme`), and Master-status lookup. Renders `Auth` when logged out, `Calendar` when logged in.
- `src/components/Auth.jsx` — login/signup screen. On signup, the chosen nickname is stashed in `sessionStorage` under `PENDING_NICKNAME_KEY` (see constants.js) rather than written directly to Firestore; `App.jsx`'s `onAuthStateChanged` handler is what actually persists it, avoiding a write race between two places touching the same user document.
- `src/components/Calendar.jsx` — FullCalendar wrapper and all calendar state: realtime subscriptions, bulk multi-day selection, swipe navigation (react-swipeable), Master session toggling, saving answers and firing Telegram notifications. Every tap (empty cell or any player's name) goes through `handleDayTap`. On phones (`MOBILE_QUERY`, portrait or landscape; the same condition is in `index.css`) the look follows the Google Calendar app: flat grid, floating button, and one summary event per day (count + dots, own answer shown by a badge in the cell corner) instead of one chip per player.
- `src/components/DayPanel.jsx` — bottom sheet for one day: who answered what, the user's own answer (one tap saves), Google Calendar link, Master options. `src/components/StatusButtons.jsx` holds the three answer buttons shared with the bulk bar.
- `src/components/SessionDialog.jsx` — second confirmation for every Master action that writes to the group (confirm, edit, cancel, reminder). `src/components/PlayersDialog.jsx` — Master approves or removes players.
- `src/useBackToClose.js` — the phone back button closes the topmost overlay. Any new panel or dialog in the calendar should use it.
- `src/components/SessionOverview.jsx` — next confirmed session (everyone) and best upcoming dates (Master only), fed by a second events subscription from today onwards.
- `src/availability.js` — pure logic, no React or Firebase: day grouping, best dates, next session, missing answers, crown rules (4+ "Disponibile" = gold crown, 4+ "Disponibile"+"Forse" = silver crown, absences never remove a crown), notification rules, date formatting. Tested in `availability.test.js`; change thresholds here.
- `src/firestoreService.js` — all Firestore reads/writes. Real-time data (`events`, `sessionDays`, `users`) uses `onSnapshot` subscriptions, not polling. `saveAvailability` batches multi-date writes into one atomic commit. Offline, Firestore never rejects a write: the promise stays pending, so never `await` a commit directly in the UI, go through `isSynced`. Reads needed before a save come from the local cache for the same reason. Events in the old format (random ID, embedded nickname) stay readable and are replaced one at a time when their owner changes that answer; there is no bulk migration.
- `src/telegramService.js` — `sendTelegram(type, data)` posts to the Worker (`REACT_APP_NOTIFY_URL`) with the user's Firebase ID token, or straight to Make.com (`REACT_APP_MAKE_WEBHOOK_URL`) when the Worker is not configured.
- `worker/` — Cloudflare Worker that forwards notifications to Make.com. It checks membership by reading `members`/`masters` from Firestore with the caller's own token, so it needs the current rules deployed. New notification types must be added to its allow-lists.
- `src/firebaseConfig.js` — Firebase app init with persistent local cache; switches Firestore/Auth to local emulators when `REACT_APP_USE_EMULATOR=true`.
- `src/constants.js`, `src/theme.js` — shared constants (nickname length, sessionStorage key) and MUI light/dark theme definitions.
- `firestore.rules` — the actual security boundary (all `REACT_APP_*` env vars end up in the public JS bundle, so they carry no secrecy). Master privileges are granted purely server-side by creating a doc with the user's UID in the `masters` collection via the Firebase console — there is no in-app way to grant/write it, and no Master password exists anymore. `firestore.rules.test.mjs` is the test suite for these rules (event ownership, Master permissions, nickname validation) and must stay in sync whenever rules change.

### Data model (Firestore collections)

- `users/{uid}`: `{ nickname }` — one per authenticated user, self-writable only. Rules reject an `email` field: profiles are readable by the whole group, and the email already lives in Firebase Auth.
- `events/{date_uid}`: `{ userId, date, eventType }` — the document ID enforces one answer per user per date and makes both immutable. `eventType` is one of `EVENT_TYPES` in `firestoreService.js` (`Disponibile`/`Forse`/`Assente`), which must stay aligned with `isValidEventType` in `firestore.rules`. No nickname here: the UI resolves names from `users`, so nobody can sign as someone else.
- `members/{uid}`: existence = approved by a Master. Without it a signed-up user can only read and write their own profile. Masters pass even without it, and the app adds them on first open. The client treats a denied read of `members` as "old rules, no filter".
- `sessionDays/{date}`: `{ date, startTime?, endTime?, note? }`, doc ID is the `YYYY-MM-DD` date string; existence = that day is confirmed as a session. Writable only by Masters.
- `masters/{uid}`: existence of a doc with a given UID grants Master rights to that user. Write-only from the Firebase console (rules deny all client writes).
- `settings/*`: legacy (old plaintext Master password), now fully locked down — kept only so rules explicitly deny it.

### Telegram notification flow

Rules live in `notificationFor` (`availability.js`), sending in `Calendar.jsx`, all going through `telegramService.js` → Worker → Make.com webhook → Telegram group:
1. Master confirms a session day → `session_confirmed`; edits it → `session_updated`; cancels it → `session_cancelled`; nudges who has not answered → `reminder`. The last three carry a ready-made `text`.
2. A date crosses from <5 to ≥5 "Disponibile" players on save → `five_players` (threshold-crossing only, not on every save above it). The count before the save comes from the local cache (complete from today onwards), the one after from the server. Past dates never notify.
3. A player steps back (lowers or removes their answer) on a confirmed session day, or leaves "Disponibile" on a date that had reached 5 → `status_change`.

## Environment

`.env` needs `REACT_APP_API_KEY`, `REACT_APP_AUTH_DOMAIN`, `REACT_APP_PROJECT_ID`, `REACT_APP_STORAGE_BUCKET`, `REACT_APP_MESSAGING_SENDER_ID`, `REACT_APP_APP_ID`, `REACT_APP_NOTIFY_URL` (or the legacy `REACT_APP_MAKE_WEBHOOK_URL`). None of these are secret (see rules note above); Firestore rules are the real access control, and changes to `firestore.rules` must be deployed separately (`npx firebase-tools deploy --only firestore:rules`) — they are not part of `npm run build`/`deploy`. When both change, deploy the site first: the previous client cannot write under the new rules.
