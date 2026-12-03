# Epoch

Epoch is a web planner for breaking long-term goals into weekly plans, daily tasks, and time budgets.

- **Course** — SOEN 287 — Web Programming, Fall 2026
- **Author** — Ghaith Obeid
- **Live website** — [https://epoch-production-79679e4a.up.railway.app](https://epoch-production-79679e4a.up.railway.app)

## Technologies Used

- Node.js and Express for the server, with EJS templates for the pages.
- HTML, CSS, and plain JavaScript for the interface, with Canvas for the animated office.
- JSON files for storage, bcryptjs for password hashing, and express-session for login sessions.

## Main Features

- **Registration and login** — Create an account and sign in to your planner.
- **Long-term planning** — Set goals and divide your plan into phases called arcs and individual weeks.
- **Tasks and deliverables** — Track daily tasks and weekly deliverables.
- **Drag and drop** — Move tasks between days and the weekly deliverables list.
- **Hours and budgets** — Log hours by goal and compare your weekly total with your budget.
- **Progress and streaks** — Review completed weeks, monthly statistics, and daily streaks.
- **Animated office** — Watch pixel-art characters that represent your goals.
- **Plan management and history** — Edit or extend the active plan and revisit archived plans.
- **Optional leaderboard** — Choose whether to share your display name and progress with other signed-in users.
- **Account settings** — Update your name, email, or password, or delete your account.

## Setup and Run Instructions

Use Node.js 24 LTS and npm. Run these commands from the project folder.

```sh
npm ci
test -f .env || cp .env.example .env
node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'
```

On Windows PowerShell, use `if (!(Test-Path .env)) { Copy-Item .env.example .env }` for the copy step.

For a new setup, paste the generated value into `SESSION_SECRET` in `.env`. Keep any existing local secret and keep the file private.

```sh
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). For automatic restarts while editing, use `npm run dev`.

## Data Storage and Security

The server creates `data/users.json` and `data/plans.json` on the first local run. Passwords are stored as bcrypt hashes. Sign-in uses server-side sessions, and the server validates submitted data, checks CSRF tokens on changes, and checks plan ownership before allowing access.

## Deployment

Epoch runs on Railway with a persistent volume for accounts, plans, and sessions.

1. Deploy the repository's `main` branch with Railpack. Use one replica and mount a volume at `/app/data`.
2. Set `RAILPACK_NODE_NPM_INSTALL=npm ci`. Leave the build command blank and use `npm start` as the start command.
3. Set `NODE_ENV=production`, `HOST=0.0.0.0`, and `DATA_DIR=/app/data`. Railway supplies `PORT`.
4. Generate a separate `SESSION_SECRET` with the command above and save it in Railway Variables. Keep the same secret and volume across deployments.
5. Generate a public HTTPS domain in Railway and set `TRUST_PROXY=1` for the direct Railway HTTPS proxy.
