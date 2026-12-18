# Hydrone Workflow — follow-up for the next Claude Code session

Read this first. It says where this project came from, what it depends on, and
what is left to do.

## What this is

A small, separate web app that shows **only the Workflow flowchart** of the
Hydrone Project Tracker. People sign in as **Admin** or **Employee**, see the
projects they are on, pick one, and the flowchart opens. What they can do
depends on who they are:

| Who                                                   | Can do                                                                                                                  |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Project admin (`projectRole = lead`)                  | Everything: add steps (same / different deadline), join routes, edit, change timing (delay or ahead), delete            |
| Team lead (employee whose designation is "Team lead") | Edit the wording, tick tasks and set status on **their own team's** steps. Cannot move dates, change the team or delete |
| Everyone else on the project                          | View only                                                                                                               |
| Global admin who is not on the project                | View only                                                                                                               |

## Where it came from

Copied (not linked) on 2026-12-19 from **`C:\PROGRAMS\Hydrone_tracker`**, branch
`ayush-dev`, commit `0eb17e1` ("Add project workflow flowchart, login redesign,
and boss setup tools"). That repo is the **Hydrone Project Tracker**; it stays
the source of truth for everything except this flowchart UI.

## It shares the tracker's database and logins — important

- **Same Supabase database** (`DATABASE_URL` in `server/.env`). Same `users`,
  `projects`, `project_members` and `workflow_nodes` tables. Passwords and roles
  are exactly the tracker's: people are created, given a team / designation and
  added to projects **in the tracker**, never here. There is no sign-up.
- **This app does not own the schema and must not run migrations.** The tracker
  does (`npm run db:migrate -w server` there, migrations 0005–0008 are the
  workflow tables). `server/drizzle/` and `server/src/db/schema.js` are a
  **read-only mirror** used for typing and for the in-memory test database.
  If the tracker's schema changes, re-copy those two from the tracker.
  `drizzle.config.js` and `db/migrate.js` were deliberately not copied.
- `JWT_SECRET` in `.env` was copied from the tracker, so a session cookie from one
  app is accepted by the other when both run on the same host. Use a different
  secret if you want them isolated; sign-in still works either way because it
  checks the password hash.
- A change made here shows up in the tracker immediately and vice versa.

## What was copied, and from where

Paths are relative to the tracker repo.

| Here                                                                                                                             | From                             | Notes                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `server/src/services/workflow.js`                                                                                                | same                             | **The core.** All rules: routes, joins, locks, delays, late finish, team-lead limits, project end date |
| `server/src/routes/workflow.js`                                                                                                  | same                             | GET / POST / PATCH / delay / DELETE under `/api/projects/:projectId/workflow`                          |
| `server/src/routes/auth.js`                                                                                                      | **rewritten** from the tracker's | login, logout, me, change password only. No register, no invites                                       |
| `server/src/routes/projects.js`                                                                                                  | **rewritten**                    | read-only: list my projects, get one (`project` + `myRole`)                                            |
| `server/src/middleware/*`, `services/{http,users,dates,clock,teams,notify,mailer,whatsapp,projectStore}.js`, `config.js`, `db/*` | same                             | Unchanged apart from default ports (API 4100, client 5174)                                             |
| `server/src/tests/workflow.test.js`                                                                                              | same                             | `signAll()` line removed                                                                               |
| `server/src/tests/helpers.js`                                                                                                    | **rewritten**                    | Seeds users and an active project straight into the test DB                                            |
| `client/components/workflow.jsx`                                                                                                 | same                             | **The flowchart UI** (nodes, edges, plus buttons, join, popup, forms, delay panel)                     |
| `client/components/ui/*`, `shared.jsx`, `info-tip.jsx`, `link.jsx`, `brand/*`, `themed-toaster.jsx`                              | same                             | Shared building blocks                                                                                 |
| `client/components/auth/auth-page.jsx`                                                                                           | same, text changed               | Admin / Employee sign-in; demo shortcut removed                                                        |
| `client/lib/{api,auth,portal,labels,utils,validate}.js`, `app/globals.css`, `app/layout.js`, `[portal]/*` routing                | same                             | `/boss` and `/employee` sections keep separate cookies, as in the tracker                              |
| `client/app/[portal]/(app)/{layout,page}.jsx`, `projects/[projectId]/page.jsx`                                                   | **new**                          | Top bar, project list, one page that renders `<Workflow />`                                            |

Not copied on purpose: meetings, tasks, feed, signing, reports, WhatsApp relay,
Zoom, LLM "buddy", employee management, cron jobs, the dashboard sidebar.

## Flow of the app

1. `/` — Admin / Employee switch + email and password (`/api/auth/login`).
2. `/boss` or `/employee` — list of the projects you are on (a global admin sees all).
3. `/…/projects/<id>` — the flowchart. `canEdit` = `myRole === 'lead'` and the
   project is not `completed`. The server enforces the same rules again.

## Running it locally

```
npm install                 # once, in this folder
npm run dev:server          # API   http://localhost:4100
npm run dev:client          # web   http://localhost:5174  (proxies /api to 4100)
npm test                    # 8 workflow tests, in-memory database
npm run lint
```

`server/.env` already exists (gitignored). It was built from the tracker's
`server/.env` (database URL, JWT secret, mail settings) with ports changed, so
it talks to the **real** Supabase data. Be careful: edits are live.
`server/.env.example` documents each key.

Verified when this folder was created: `npm test` 8/8, `eslint` and `prettier`
clean, `next build` succeeds, the API boots against the real database and
`/api/health` answers `connected`. The UI has **not** been clicked through in a
browser here yet.

## Things to know

- **Reminders.** `workflow.remindDueSteps` exists in the service but is **not
  scheduled here**. The tracker's daily job already runs it on the shared
  database, and running it twice would be wasteful. Don't add a job unless the
  tracker's is switched off.
- **Notifications** on late finishes / date moves still go out from this app
  through `notify` (email, WhatsApp if the person opted in), so keep the mail
  settings in `.env` if you want them.
- Next.js here has breaking changes: read `client/AGENTS.md` and
  `node_modules/next/dist/docs/` before changing Next code. `shadcn` is pinned to
  `4.23.1` because 4.24 stopped exporting `tailwind.css`.
- Gotcha from the tracker: never run `db` queries inside an open
  `db.transaction` on PGlite (single connection, it deadlocks). Read first.
- ESLint here does not flag undefined identifiers: a missing icon import caused
  a runtime "Illegal constructor" once. Check imports by hand.
- Prettier reformats code, so scripted string replacements must match its output.

## Left to do

1. Click through it in a browser: sign in as a boss, as a team lead and as a plain
   employee, and confirm the edit rights in the table above.
2. Decide the extras the user wants beyond "pretty basic": e.g. a project switcher
   inside the flowchart page, a link back to the tracker.
3. **New GitHub repo and new Vercel project.** Nothing was committed or pushed
   (the user asked for that to wait). `git init` is also still to do. Deploy as
   two services like the tracker (`vercel.json` is ready). Set `DATABASE_URL`,
   `JWT_SECRET`, `CLIENT_ORIGIN` (the tracker had a "Cross-origin request
   refused" problem when this was missing) and the mail keys in Vercel.
4. Optional: a copy of the tracker's `NEW-CLIENT-SETUP.md` ideas if this ever needs
   its own database; today it deliberately does not.
