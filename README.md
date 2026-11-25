# Aura Planner

Aura Planner turns long-term goals into weekly plans with tasks, scheduled hours, and progress tracking.

Built with Node.js, Express, EJS, vanilla JavaScript, CSS, and JSON account storage. The MVP includes a public landing page, account sign-in, and a planner with task scheduling, hours tracking, monthly statistics, and backup import/export.

## Run locally

Use Node.js 22.12 or newer and npm.

```sh
npm ci
cp .env.example .env
node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'
```

Put the generated value in `SESSION_SECRET` in `.env`. Run `npm start` and open [Aura Planner](http://127.0.0.1:3000/). Use `npm run dev` to restart the server automatically after code changes.

The first start creates `data/users.json`. Keep this directory private. Run one Aura process per data directory. The account file is atomically replaced, and registration writes are serialized within that process.

For deployment behind one trusted HTTPS reverse proxy that terminates TLS and sets the forwarded protocol header, use `NODE_ENV=production` and `TRUST_PROXY=1`. The Express server itself listens over HTTP. Sessions use Express's in-memory development store for this phase, so restarting signs users out and multiple instances do not share sessions.

## Temporary planner storage

Accounts are stored on the server. Phase 3 creates a dated plan with 1–104 weeks, 1–20 goals, and customizable arcs. Express validates onboarding and returns the generated plan. Plans and theme preferences are temporarily stored in the browser under keys that include the authenticated account ID. This prevents accidental mixing between accounts in normal use. Browser storage is accessible to anyone with access to the same browser profile and origin, so it is not a security boundary. Authenticated server-side plan persistence is a later phase.

Phase 1 and Phase 2 storage keys are left intact. Onboarding can export the account’s previous Phase 2 data when it exists on this origin. Phase 3 accepts its own backup format. Keep earlier backups for use with their original version. Reset only removes the current Phase 3 plan.

## Project conventions

Keep each file focused and give major sections short comments, including labeled CSS sections. Use descriptive names and straightforward control flow. Explain the reasoning behind validation, security, data handling, and algorithms where the code alone leaves it unclear. Improve inherited names and module boundaries when working on the relevant feature. Preserve the existing planner behavior and visual design.
