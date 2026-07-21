# Reflect

A gamified journaling and thought-pattern tracker. Reflect turns daily reflection into an RPG-style progression system — you set goals, log entries, complete actionables, and earn XP that levels you up through ranks (E → S) as you build the habit.

> ⚠️ **Prototype / early-stage.** This is an experimental prototype, not a production application. Authentication is mocked, data is stored as flat files on the local filesystem, and features are actively changing. Do not use it for real or sensitive personal data. Expect breaking changes and data loss between updates.

## What it does

- **Onboarding & goal calibration** — walks you through defining goals, diagnosing your "system," and generating actionable tracks.
- **Journaling** — per-goal sections with one dated entry each, plus restore/backup support.
- **Gamification** — XP, levels, ranks, daily quests, and level-up overlays to keep momentum.
- **Pattern tracking** — surfaces recurring themes across your entries.
- **Per-user data isolation** — each login email gets its own journal, onboarding state, and progression.

## Tech stack

- [Next.js 16](https://nextjs.org) (App Router) + React 19
- TypeScript
- Tailwind CSS v4
- `lucide-react` for icons
- File-based storage (no database)

## Getting started

Requires Node.js 20+.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Scripts:

- `npm run dev` — start the dev server
- `npm run build` — production build
- `npm run start` — run the production build
- `npm run lint` — run ESLint

## How data & auth work (prototype notes)

- **Auth is mocked.** "Login" stores a user object in `localStorage` (`reflect_auth_user`); there are no passwords, sessions, or real accounts.
- **Storage is flat files.** All data lives under `users/<email-slug>/` on the server's filesystem — journals, onboarding state, XP, and backups. There is no database, migrations, or multi-device sync.
- The client identifies the user to the API via an `x-reflect-user` header.

## Project structure

```
src/
  app/            Routes (landing, login, onboarding, app, dashboard) + API routes
  components/     UI: DailyQuests, StatusWindow, RankBadge, XpToastStack, …
  lib/            Core logic: auth, journal, gamification, patterns, actionables, userData
```

## Status & roadmap

This is in active prototype development. Known limitations:

- Mock authentication — not secure, not multi-tenant safe.
- Filesystem persistence — not suited for deployment to serverless/stateless hosts.
- No automated tests yet.
- APIs and data shapes may change without migration paths.
