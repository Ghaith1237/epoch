# Epoch

Epoch turns long-term goals into weekly plans with tasks, scheduled hours, and progress tracking.

Built with Node.js, Express, EJS, vanilla JavaScript, CSS, and private JSON storage. The MVP includes a public landing page, account sign-in, and a planner with task scheduling, hours tracking, monthly statistics, and JSON export.

## Run locally

Use Node.js 24 LTS and npm. The version range in package.json also tells Railpack which Node release line to use.

```sh
npm ci
cp .env.example .env
node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'
```

For a fresh checkout, put the generated value in `SESSION_SECRET` in `.env`. Keep an existing local `.env` if you already have one. Run `npm run dev` for automatic restarts, or `npm start` to run the same server without Nodemon. Open [Epoch](http://127.0.0.1:3000/).

The first local start creates `data/users.json` and `data/plans.json` if they are missing. Set `DATA_DIR` to use another private directory. Both files use atomic replacement, and the account-deletion recovery journal uses the same location. Run one Epoch process per data directory so synchronous updates stay ordered. Keep account files, plan files, the recovery journal, session files and environment values private.

## Railway preparation

Connect the GitHub repository's `main` branch to one Railway service built with Railpack. Use one replica and attach one volume at `/app/data`. The volume persists between deployments. Epoch initializes missing data at startup, after Railway mounts the volume. Start with an empty volume for new deployment data.

| Setting | Value |
|---|---|
| Node.js | 24 LTS via `engines.node` |
| Dependency installation | Set `RAILPACK_NODE_NPM_INSTALL=npm ci` for lockfile-based installation |
| Build command | Leave blank |
| Start command | `npm start` |
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` |
| `PORT` | Supplied by Railway |
| `DATA_DIR` | `/app/data`, the attached volume's mount path |
| `TRUST_PROXY` | `1` for the direct Railway HTTPS edge. Keep the service reachable through that edge only |
| `SESSION_SECRET` | Generate a separate 32-byte random hex secret with the command above and set it in Railway Variables |

Generate a domain under Public Networking and use its HTTPS URL. Railway terminates TLS and forwards the original scheme to Express. Production cookies are Secure, HttpOnly and SameSite=Lax. The browser cookie still lasts for the browser session. Server session files live under `DATA_DIR/sessions`, expire after seven idle days, and are cleaned at startup and hourly. Keep the same volume and secret across restarts to resume valid sessions. Local development uses in-memory sessions.

Use Railway's default On Failure restart policy. An optional deployment health check can use `/`, which responds after private storage initializes. Trial eligibility, volume retention and resource costs depend on Railway's current plan. Check them before the course demo. [Railway quick start](https://docs.railway.com/quick-start) · [Volume setup](https://docs.railway.com/volumes) · [Railpack Node settings](https://railpack.com/languages/node) · [Railway plans](https://docs.railway.com/pricing/plans)

## Planner storage

Express generates each plan from validated onboarding settings. The plan includes an owner ID from the signed-in session, goals, arcs, dated weeks, daily tasks and hours, weekly budgets and deliverables, and a finished flag on each week. The browser requests the active plan after sign-in. Each edit sends a specific change to the server, which checks ownership and validation before saving. Refreshing or signing in on another device loads the confirmed plan.

Phase 1–3 browser data stays under its existing keys. Onboarding offers a download of the most recent previous account backup on this origin. Create a new plan to use permanent storage. Export the active plan in Settings, or export an individual archive from History. Backup import is unavailable.

## Weekly progress

Finish Week awards one segment after the week starts and all its tasks and deliverables are checked. Empty weeks cannot earn credit. Reopen a finished week to change required items. Recorded hours and budgets stay editable. The planning calendar uses America/Toronto for completion, goal credit, consistency and streaks. Older weeks without a finished flag start unfinished.

Plan and arc percentages count explicitly finished weeks. A goal earns a segment independently when a started week has at least one item assigned to that goal and every such item is checked. Its percentage uses the full plan length. Monthly consistency counts weeks after their end date, in the month where they ended.

The daily streak counts consecutive assigned dates with at least one currently checked daily task. Yesterday's streak stays visible until today ends. Unchecking or deleting the only completed task for a date removes that day from the streak.

## Managing plans and History

In Plan, open Edit Plan to rename the plan, a goal or an arc. Extensions append weeks to the final arc or to one new named arc. The maximum is 104 weeks. To adjust neighboring future arcs, transfer an empty boundary week. A week with tasks, deliverables, entered hours, a budget or completion credit cannot be moved.

Finish and archive preserves the entire schedule, including unfinished weeks. Confirming this action makes the plan read-only and frees your active-plan slot. Use History in the profile menu, including during onboarding. Archived goal credit, streaks and consistency use the Toronto date of archival. Week retains all original entries, including any future-dated hours. Archived Stats shows hours through archival. To permanently delete a plan, use Delete Plan from Edit Plan or from its History entry and confirm the named plan.

## Account settings and presentation

Settings is available from the profile menu during onboarding and planning. Email changes, password changes and account deletion require the current password. Changing the password signs out every session for the account. Deleting the account permanently removes its active and archived plans.

During account deletion, a private recovery file records the owner's plans until both JSON writes finish. If the account write fails, the server restores the plans. On startup, an interrupted deletion restores missing plans when the account still exists. If the account is gone, both writes committed and the server removes the recovery file.

Demo Mode in Settings fills the active plan's progress indicators for a presentation. The preview ends on refresh, sign-out, archival, opening an archive or active-plan deletion. The server continues to use the actual completion data.

## Optional leaderboard

Signed-in users can open Leaderboard from the profile menu. Participation is off by default and can be changed in Settings. The board shares consenting users' registered names and limited statistics. A week counts only after its scheduled end in Toronto. Rankings use finished elapsed weeks divided by all elapsed weeks in the active plan, then finished elapsed weeks and display name as tiebreakers.

## Request flow and source map

- Express configures middleware and mounts routes in order. Authentication establishes identity from the session. Plan routes then check ownership before reading records or accepting changes.
- The EJS templates provide the planner's HTML shell. The frontend entry point loads the active plan, chooses the view and queues edits. The API module sends the session's CSRF token with writes.
- Planner routes validate changes before replacing the private JSON snapshot. The browser updates its plan only after the server confirms the save.
- Week and streak rules are shared by the browser and server. The office receives goal data through a callback and handles canvas drawing and movement on its own.

## Project conventions

Keep each file focused and give major sections short comments, including labeled CSS sections. Use descriptive names and straightforward control flow. Explain the reasoning behind validation, security, data handling, and algorithms where the code alone leaves it unclear. Improve inherited names and module boundaries when working on the relevant feature. Preserve the existing planner behavior and visual design.
