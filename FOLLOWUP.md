# Hydrone Workflow: changes to port to the Tracker

Hydrone Workflow (this repo) and the Tracker share one live database and the same accounts. Every change below was made here first. Make the same changes in the Tracker (`C:\PROGRAMS\Hydrone_tracker`) so both apps behave the same.

Files to copy or mirror (same paths in the Tracker):

| This repo | What changed |
|---|---|
| `server/src/db/schema.js` | new `mergeGroup` column on `workflowNodes` |
| `server/drizzle/0009_workflow_merge_group.sql` + `meta/_journal.json` entry idx 9 | migration for that column |
| `server/src/services/workflow.js` | merge/unmerge, `above`, free-text team, days-based delay |
| `server/src/routes/workflow.js` | new routes, GET returns delay totals |
| `server/src/tests/workflow.test.js` | updated and new tests |
| `client/components/workflow.jsx` | whole flowchart rewrite |
| `client/lib/labels.js` | `teamName` fallback, new `teamKey()` |
| `client/components/ui/date-picker.jsx` | calendar start month |
| `client/app/globals.css` | removed flowchart animations (login/blob keyframes are Workflow-only) |

## 1. Database (do this once, the column may already exist)

The live database is shared. The column was already added by running:

```sql
ALTER TABLE "workflow_nodes" ADD COLUMN IF NOT EXISTS "merge_group" text;
```

In the Tracker: add `mergeGroup: text('merge_group')` to `workflowNodes` in `schema.js`, add `0009_workflow_merge_group.sql` and its journal entry. Because of `IF NOT EXISTS` it is safe to run again. Hydrone Workflow itself must not run migrations; the Tracker owns them.

## 2. Server (`services/workflow.js`, `routes/workflow.js`)

**Team is free text.**
- `createSchema.team` is `z.string().trim().min(1, 'Enter a team').max(40)`. Any name is accepted, not only the preset teams.
- Client side, `teamKey(name)` maps a typed name back to a preset key if it matches one, and `teamName(key)` falls back to the typed text.

**Add a step above (same deadline).**
- `createSchema` gets `above: z.boolean().optional()`. With `above`, the new step is inserted directly above `from` and sibling `position`s shift down.
- `joinWith` accepts a string or an array. Duplicates give a 400.
- Mode `new` (the + on the right) automatically uses every merge-group mate of `from` as parents.

**Merge groups.**
- `workflow_nodes.merge_group` (text, nullable). Steps with the same key AND the same deadline are drawn as one merged line.
- The value `'split'` means "explicitly unmerged", so old multi-parent steps are not re-derived as merged.
- Old data (a step with 2+ parents of one deadline and no merge keys) is treated as a merged group on the client with key `legacy-<childId>`. Nothing was written to the live DB for this.
- `POST /workflow/merge {ids}`: all must share a deadline. Reuses an existing non-split key or makes a new uuid. Every follower of any member gets all members as parents. Then `renumber`.
- `POST /workflow/unmerge {id, ids?}`: sets `mergeGroup = 'split'` for the group (or for the given legacy ids).
- `tidyGroups` clears groups with fewer than 2 members or mixed deadlines. It runs from `removeNode` and from `updateNode` when a deadline changes.
- Also added, lead only: `POST /workflow/nodes/:nodeId/unjoin` (drop one parent of a step, used by the "detach" buttons for old joins across deadlines) and `POST /workflow/nodes/:nodeId/attach` (add a parent; refuses loops, duplicates and a parent whose deadline is not before the step's).
- Careful: the client builds URLs like `${base}/merge`, where `base` already ends in `/workflow`. A doubled `/workflow/workflow` caused "not found" earlier.

**Delay is now counted in days, planned dates never move.**
- Old behaviour: delaying a step shifted that step's date and every later date.
- New behaviour in `delayNode`: `delayedDays += input.days` (negative allowed, meaning ahead), set `delayReason`, notify the affected teams. No date changes.
- `delayTotals(nodes)`: for each step, own `delayedDays` + the MAX of its parents' totals (not the sum), with a cycle guard.
- `projectDelay(nodes)`: the max total over steps that nothing follows.
- `GET /workflow` returns every node with `delayTotal`, plus `projectDeadline` (the planned end, unchanged) and `projectDelay`.
- `tellTeams` mails "now N days behind/ahead (planned <date>)".
- Marking a step done late: if the lateness is more than its current total, `delayedDays` grows by the difference. No date shifting.
- `remindDueSteps` treats a step as due on `deadline + max(0, total)`.
- Admin deadline edits still use `moveEnd` / `planShift` / `shiftDeadlines`; those are unchanged.
- Exports added: `delayTotals`, `projectDelay`, `mergeSchema`, `mergeNodes`, `unmergeSchema`, `unmergeNodes`, `unjoinSchema`, `attachSchema`, `attachNode`.

**Tests.** 14 pass here. New or rewritten: free-text teams, three-way join, `above`, unjoin, attach, merge/unmerge, merging steps that already have followers, and the delay tests (dates stay put, `delayTotal` cascades, worst route wins, ahead-of-schedule removes days).

## 3. Client flowchart (`components/workflow.jsx`)

Rewritten as a static, no-animation chart.

**Layout.**
- Columns are the distinct deadlines in increasing date order, wherever a step was added.
- Each step has two small outlined plus buttons: one on the right (new deadline, a new column) and one above (same deadline). They are always available, also after the chart is finished.
- Steps on the same deadline show a merge button between neighbours. Merged steps are one line with a junction box on it; the junction has a + (new block after all of them) and a red unlink button (unmerge).
- Merge and unmerge use clearly different icons.
- Lines from steps with nothing after them run to the deadline end node. After unmerge they scatter back into separate lines.
- Lines are routed around steps in the columns in between (free-lane search). Vertical order inside a column follows the mean y of the parents, then `position`, with merged steps packed together.
- Old joins across different deadlines get "detach" buttons that call unjoin.

**Zoom and pan.** CSS transform with pointer events: pinch, drag, wheel, +/- buttons. 100% means the whole chart fits the view. A Reset button returns to it.

**Optimistic updates.** A `shown` state holds a guessed result so merge, unmerge, detach and add feel immediate; the server answer replaces it.

**Delay display.**
- `withDelay(nodes)` repeats the server's `delayTotals` on the client so optimistic changes also show correctly; `overrun(nodes)` repeats `projectDelay`.
- Step card: bold red `+Nd` and a red "!" when `delayTotal > 0`, blue `-Nd` when ahead. Overdue and "due in" labels use deadline + delay.
- Step dialog: red box "Running N days behind · expected <date>", the reason, and how many days came from this step versus earlier ones.
- End node: planned end plus the delay, in red, with "+Nd · planned <date>".
- Delay panel: before saving, shows how far behind this step and everything after it will be, and the new project end next to the planned one. Toast says "Delay added" or "Days recovered".

## 4. Date picker (`components/ui/date-picker.jsx`)

The calendar used to open on today's month even when the choosable dates were elsewhere. Now it opens on the selected date, else on `min` (the day after the previous step's deadline), else today. Both the initial `view` and `onOpenChange` use `parse(value)?.date ?? minDate ?? today`.

## 5. Things to remember

- Hydrone Workflow only shows the flowchart; the Tracker keeps everything else. Messages that point to the Tracker must keep saying "Tracker".
- Login, project chooser, top bar and the "Hydrone Workflow" name are Workflow-only. Do not port those.
- This Next.js has breaking changes (`client/AGENTS.md`): read `node_modules/next/dist/docs/` before touching Next-specific code.
- ESLint here does not catch undefined identifiers (a missing icon import caused a runtime error). Check imports by hand or by a build and a click-through.
- Run after porting: prettier, eslint, `npm test`, `next build`.
