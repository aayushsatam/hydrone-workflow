'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Flag,
  GitFork,
  Lock,
  Merge,
  Minus,
  Plus,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import { InfoTip } from '@/components/info-tip';
import { Confirm, ErrorNote, Loading, useLoad } from '@/components/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { TEAMS, formatDay, teamName } from '@/lib/labels';
import { cn } from '@/lib/utils';

// ------------------------------------------------------------------ sizes
const NODE_W = 172;
const START_W = 150;
const FINISH_W = 150;
const PLUS_SIZE = 34;
const PLUS_OFFSET = 12; // a route's + sits just after its last step
const GAP = 80; // between columns: room for the lines to bend and for a +
const ROW = 14; // between steps that sit side by side
const PAD_X = 40;
const PAD_Y = 46;

// One colour per team, all in the blue to violet family of the theme.
const TEAM_STYLE = {
  hydrogen_cell: { accent: '#0891b2' },
  aiml: { accent: '#6d4aff' },
  python: { accent: '#2147f5' },
  hardware: { accent: '#0284c7' },
  integration: { accent: '#0d9488' },
};
const styleOf = (team) => TEAM_STYLE[team] ?? { accent: '#2147f5' };

// ------------------------------------------------------------------ dates
const pad = (n) => String(n).padStart(2, '0');
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const daysFrom = (iso) =>
  Math.round(
    (Date.parse(`${iso}T00:00:00`) - Date.parse(`${todayIso()}T00:00:00`)) / 864e5,
  );
const addDay = (iso, n) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const short = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  });

/** How a step stands against its deadline. */
function timing(node) {
  if (node.status === 'done') return { key: 'done', label: 'Done' };
  const days = daysFrom(node.deadline);
  if (days < 0) return { key: 'late', label: `${-days}d overdue` };
  if (days === 0) return { key: 'soon', label: 'Due today' };
  if (days <= 2) return { key: 'soon', label: `Due in ${days}d` };
  return { key: 'ok', label: `${days}d left` };
}

const STATUS_NAME = { pending: 'Not started', in_progress: 'In progress', done: 'Done' };
/** "Tomorrow", "In 5 days", "3 days ago" in plain words. */
function whenWords(iso) {
  const d = daysFrom(iso);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  return d > 0 ? `In ${d} days` : `${-d} days ago`;
}

// ------------------------------------------------------------------ layout
const parentsOf = (n) => [n.parentId, ...(n.joinParentIds ?? [])].filter(Boolean);
const isMerge = (n) => (n.joinParentIds ?? []).length > 0;

/** Who has steps after them, by any route. */
function childrenOf(nodes) {
  const kids = new Map();
  for (const n of nodes) {
    for (const p of parentsOf(n)) {
      if (!kids.has(p)) kids.set(p, []);
      kids.get(p).push(n);
    }
  }
  return kids;
}

/**
 * Node and line sizes that suit the room there is: wider screens get roomy nodes, tight ones
 * get slimmer nodes and shorter lines, and many routes side by side get shorter nodes.
 */
function fitDims(nodes, availW) {
  const kids = childrenOf(nodes);
  const depth = nodes.reduce((max, n) => Math.max(max, n.stage + 1), 1);
  const natural = START_W + FINISH_W + NODE_W * depth + GAP * (depth + 1);
  let f = 1;
  if (availW > 0) f = Math.min(1, Math.max(0.8, (availW - 16 - PAD_X * 2) / natural));
  const nodeW = Math.round(NODE_W * f);
  // Boxes are all one size, tall enough to write the longest title out in full.
  const perLine = Math.max(8, Math.floor((nodeW - 38) / 7.6));
  const lines = Math.min(
    6,
    Math.max(1, ...nodes.map((n) => Math.ceil(n.title.length / perLine))),
  );
  return {
    nodeW,
    nodeH: 40 + lines * 18,
    startW: Math.round(START_W * f),
    finishW: Math.round(FINISH_W * f),
    gap: Math.round(GAP * f),
    leaves: nodes.filter((n) => !kids.has(n.id)).length,
  };
}

const curve = (x1, y1, x2, y2) => {
  const dx = (x2 - x1) * 0.5;
  return `M${x1} ${y1} C${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
};

/**
 * A route's way to the deadline: straight along its own row, which no step occupies, then a
 * bend in the free gap before the deadline. It never passes behind another step.
 */
const toDeadline = (x1, y1, x2, y2, gap) => {
  const bend = Math.max(x1, x2 - gap * 0.55);
  if (Math.abs(y1 - y2) < 1) return `M${x1} ${y1} H${x2}`;
  const dx = (x2 - bend) * 0.5;
  return `M${x1} ${y1} H${bend} C${bend + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
};

/**
 * Every box and every line. Each route runs left to right from the first node; a route's
 * last step carries a + (for the admin) to carry it on, and every route ends at the deadline.
 * Two last steps side by side can be joined: their lines meet at one shared +.
 */
function buildLayout(nodes, canEdit, d, joining) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const kids = childrenOf(nodes);
  const pitch = d.nodeH + ROW;
  const colX = (depth) => PAD_X + d.startW + d.gap + depth * (d.nodeW + d.gap);
  const rowY = (r) => PAD_Y + d.nodeH / 2 + r * pitch;
  const maxDepth = nodes.reduce((max, n) => Math.max(max, n.stage), -1);

  // Rows. Steps that follow one step take rows by route; a step that joins routes sits
  // in the middle of the routes it joins, and what follows it carries on from its row.
  const treeKids = (n) => (kids.get(n.id) ?? []).filter((c) => !isMerge(c));
  const centre = new Map();
  let row = 0;
  const place = (node) => {
    const next = treeKids(node);
    if (!next.length) {
      centre.set(node.id, rowY(row));
      row += 1;
      return;
    }
    next.forEach(place);
    const ys = next.map((c) => centre.get(c.id));
    centre.set(node.id, (Math.min(...ys) + Math.max(...ys)) / 2);
  };
  const placeAt = (node, y) => {
    centre.set(node.id, y);
    const [first, ...rest] = treeKids(node);
    if (first) placeAt(first, y);
    rest.forEach(place);
  };
  nodes.filter((n) => !n.parentId || !byId.has(n.parentId)).forEach(place);
  const merges = nodes.filter(isMerge).sort((a, b) => a.stage - b.stage);
  for (
    let pass = 0;
    pass < merges.length && merges.some((m) => !centre.has(m.id));
    pass += 1
  ) {
    for (const m of merges) {
      const ps = parentsOf(m);
      if (centre.has(m.id) || !ps.every((p) => centre.has(p))) continue;
      const ys = ps.map((p) => centre.get(p));
      placeAt(m, (Math.min(...ys) + Math.max(...ys)) / 2);
    }
  }
  const lastY = nodes.length ? Math.max(...centre.values()) : rowY(0);
  const height = Math.max(lastY + d.nodeH / 2 + PAD_Y, d.nodeH + PAD_Y * 2);
  const mid = height / 2;

  const finishX = colX(maxDepth + 1);
  const boxes = [];
  const edges = [];
  const roots = nodes.filter((n) => parentsOf(n).length === 0);
  const rootYs = roots.map((r) => centre.get(r.id));
  const startY = roots.length ? (Math.min(...rootYs) + Math.max(...rootYs)) / 2 : mid;
  const finishY = mid;
  boxes.push({
    key: 'start',
    kind: 'start',
    x: PAD_X,
    cy: startY,
    w: d.startW,
    h: d.nodeH,
  });
  boxes.push({
    key: 'finish',
    kind: 'finish',
    x: finishX,
    cy: finishY,
    w: d.finishW,
    h: d.nodeH,
  });
  const startRight = PAD_X + d.startW;

  if (!nodes.length && canEdit) {
    const px = startRight + d.gap / 2 - PLUS_SIZE / 2;
    boxes.push({
      key: 'plus-first',
      kind: 'plus',
      first: true,
      x: px,
      cy: mid,
      w: PLUS_SIZE,
      h: PLUS_SIZE,
      depth: 0,
    });
    edges.push({
      key: 'e-s-p',
      depth: 0,
      state: 'idle',
      d: curve(startRight, startY, px, mid),
    });
    edges.push({
      key: 'e-p-f',
      depth: 1,
      state: 'idle',
      d: toDeadline(px + PLUS_SIZE, mid, finishX, finishY, d.gap),
    });
  } else if (!nodes.length) {
    edges.push({
      key: 'e-s-f',
      depth: 0,
      state: 'idle',
      d: curve(startRight, startY, finishX, finishY),
    });
  }

  // Last steps with a + of their own, top to bottom; neighbours at the same depth can join.
  const leaves = nodes
    .filter((n) => !kids.has(n.id))
    .sort((a, b) => centre.get(a.id) - centre.get(b.id));
  let joined = new Set();
  if (joining) {
    const i = leaves.findIndex((n) => n.id === joining[0]);
    const j = leaves.findIndex((n) => n.id === joining[1]);
    if (
      i >= 0 &&
      j >= 0 &&
      Math.abs(i - j) === 1 &&
      leaves[i].stage === leaves[j].stage
    ) {
      joined = new Set(joining);
    }
  }

  for (const node of nodes) {
    const x = colX(node.stage);
    const cy = centre.get(node.id);
    boxes.push({
      key: node.id,
      kind: 'node',
      node,
      x,
      cy,
      w: d.nodeW,
      h: d.nodeH,
      depth: node.stage,
    });
    const ps = parentsOf(node)
      .map((id) => byId.get(id))
      .filter(Boolean);
    if (!ps.length) {
      edges.push({
        key: `e-s-${node.id}`,
        depth: 0,
        state: 'done',
        d: curve(startRight, startY, x, cy),
      });
    }
    for (const parent of ps) {
      edges.push({
        key: `e-${parent.id}-${node.id}`,
        depth: node.stage,
        state: parent.status === 'done' ? 'done' : 'live',
        d: curve(colX(parent.stage) + d.nodeW, centre.get(parent.id), x, cy),
      });
    }
  }

  for (const node of leaves) {
    const x = colX(node.stage);
    const cy = centre.get(node.id);
    const right = x + d.nodeW;
    if (!canEdit) {
      edges.push({
        key: `e-${node.id}-f`,
        depth: node.stage + 1,
        state: node.status === 'done' ? 'done' : 'live',
        d: toDeadline(right, cy, finishX, finishY, d.gap),
      });
    } else if (!joined.has(node.id)) {
      const px = right + PLUS_OFFSET;
      boxes.push({
        key: `plus-${node.id}`,
        kind: 'plus',
        from: node,
        x: px,
        cy,
        w: PLUS_SIZE,
        h: PLUS_SIZE,
        depth: node.stage + 1,
      });
      edges.push({
        key: `e-${node.id}-p`,
        depth: node.stage + 1,
        state: 'idle',
        d: curve(right, cy, px, cy),
      });
      edges.push({
        key: `e-p-${node.id}-f`,
        depth: node.stage + 2,
        state: 'idle',
        d: toDeadline(px + PLUS_SIZE, cy, finishX, finishY, d.gap),
      });
    }
  }

  if (canEdit) {
    for (let i = 0; i < leaves.length - 1; i += 1) {
      const a = leaves[i];
      const b = leaves[i + 1];
      if (a.stage !== b.stage) continue;
      const pairJoined = joined.has(a.id) && joined.has(b.id);
      const x = colX(a.stage) + d.nodeW;
      const ya = centre.get(a.id);
      const yb = centre.get(b.id);
      if (pairJoined) {
        const px = x + PLUS_OFFSET + 26;
        const my = (ya + yb) / 2;
        edges.push({
          key: `j-${a.id}`,
          depth: a.stage + 1,
          state: 'live',
          d: curve(x, ya, px, my),
        });
        edges.push({
          key: `j-${b.id}`,
          depth: a.stage + 1,
          state: 'live',
          d: curve(x, yb, px, my),
        });
        edges.push({
          key: `j-f-${a.id}`,
          depth: a.stage + 2,
          state: 'idle',
          d: toDeadline(px + PLUS_SIZE, my, finishX, finishY, d.gap),
        });
        boxes.push({
          key: `jp-${a.id}`,
          kind: 'plus',
          direct: true,
          from: a,
          joinWith: b,
          x: px,
          cy: my,
          w: PLUS_SIZE,
          h: PLUS_SIZE,
          depth: a.stage + 1,
        });
        boxes.push({
          key: `ju-${a.id}`,
          kind: 'unjoin',
          x: px + PLUS_SIZE - 8,
          cy: my - PLUS_SIZE / 2 - 2,
          w: 18,
          h: 18,
          depth: a.stage + 1,
        });
      } else if (!joined.has(a.id) && !joined.has(b.id)) {
        const px = x + PLUS_OFFSET + PLUS_SIZE / 2;
        const my = (ya + yb) / 2;
        boxes.push({
          key: `jb-${a.id}`,
          kind: 'join',
          pair: [a.id, b.id],
          x: px - 11,
          cy: my,
          w: 22,
          h: 22,
          depth: a.stage + 1,
        });
      }
    }
  }
  return { boxes, edges, height, width: finishX + d.finishW + PAD_X };
}

const ARROW = { done: '#2147f5', live: '#2147f5', idle: '#8da0ee' };

const EDGE = {
  done: { base: '#2147f5', flow: '#ffffff', width: 3, flowWidth: 1.5 },
  live: { base: '#a9b9ff', flow: '#2147f5', width: 3, flowWidth: 2.4 },
  idle: { base: '#8da0ee', flow: null, width: 2.2, flowWidth: 0 },
};

function useStill() {
  const [still, setStill] = useState(false);
  useEffect(() => {
    setStill(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);
  return still;
}

// ------------------------------------------------------------------ pieces
function StartCard({ project }) {
  return (
    <div className="flex h-full w-full items-center rounded-lg bg-[#0f1d66] px-3.5 py-2 text-white">
      <p className="text-sm leading-snug font-semibold break-words">{project.title}</p>
    </div>
  );
}

function FinishCard({ end, delay }) {
  const late = delay > 0;
  return (
    <div
      className={cn(
        'flex h-full w-full flex-col justify-center gap-1 rounded-lg border bg-white px-3.5 py-2',
        late ? 'border-red-300 bg-red-50 text-red-600' : 'border-edge',
      )}
    >
      <p className="flex items-center gap-1.5 text-sm font-bold whitespace-nowrap">
        <Flag className={cn('size-4 shrink-0', !late && 'text-brand-3')} />
        {formatDay(end)}
      </p>
      {delay !== 0 && (
        <p className="text-xs font-medium whitespace-nowrap text-brand-6">
          <b className={late ? 'text-red-600' : 'text-sky-700'}>
            {late ? '+' : '-'}
            {Math.abs(delay)}d
          </b>{' '}
          · was {short(addDay(end, -delay))}
        </p>
      )}
    </div>
  );
}

function StepCard({ node, mine, locked, onOpen }) {
  const look = styleOf(node.team);
  const state = timing(node);
  const slipped = node.delayedDays > 0;
  const hot = state.key === 'late' || slipped;
  return (
    <button
      type="button"
      onClick={onOpen}
      title={`${teamName(node.team)}${node.tasks.length ? ` · ${node.tasks.filter((t) => t.done).length}/${node.tasks.length} tasks` : ''}`}
      className={cn(
        'relative flex h-full w-full flex-col justify-between overflow-hidden rounded-lg border border-edge bg-white py-2 pr-3 pl-4 text-left shadow-sm transition',
        node.status === 'done' && 'bg-surface-2',
        locked && 'bg-surface-2/60 opacity-75',
        'hover:border-primary/50 hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none',
        mine && 'border-primary ring-1 ring-primary',
      )}
    >
      <span
        className="absolute inset-y-0 left-0 w-1.5"
        style={{ background: look.accent }}
      />
      <span
        className={cn(
          'flex items-center gap-1.5 text-xs font-medium whitespace-nowrap text-brand-6',
          hot && 'font-bold text-red-600',
        )}
      >
        {node.status === 'done' ? (
          <Check className="size-3.5 shrink-0 text-primary" strokeWidth={3} />
        ) : locked ? (
          <Lock className="size-3 shrink-0" />
        ) : (
          <span
            className={cn(
              'size-2 shrink-0 rounded-full border-2',
              node.status === 'in_progress'
                ? 'border-primary bg-primary'
                : 'border-brand-4',
            )}
          />
        )}
        {short(node.deadline)}
        {hot && (
          <span className="grid size-3.5 place-items-center rounded-full bg-red-600 text-[9px] leading-none font-black text-white">
            !
          </span>
        )}
        {node.delayedDays !== 0 && (
          <span className={slipped ? undefined : 'text-sky-700'}>
            {slipped ? '+' : ''}
            {node.delayedDays}d
          </span>
        )}
      </span>
      <span
        className={cn(
          'font-heading text-[13px] leading-[18px] font-semibold break-words',
          node.status === 'done' && 'text-brand-6',
        )}
      >
        {node.title}
      </span>
    </button>
  );
}

function PlusButton({ direct, onPick }) {
  const [open, setOpen] = useState(false);
  const button = (
    <button
      type="button"
      aria-label="Add a step"
      onClick={direct ? () => onPick('new') : undefined}
      className="relative grid size-[34px] place-items-center rounded-full bg-primary text-white  transition duration-200 hover:scale-110 active:scale-95"
    >
      <Plus className="relative size-[18px]" strokeWidth={2.8} />
    </button>
  );
  return (
    <div className="relative size-[34px]">
      {direct ? (
        button
      ) : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>{button}</PopoverTrigger>
          <PopoverContent side="top" align="center" className="w-48 space-y-1 p-1.5">
            {[
              ['same', GitFork, 'Same deadline'],
              ['new', ArrowRight, 'Different deadline'],
            ].map(([mode, Icon, title]) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onPick(mode);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-semibold transition hover:bg-surface-2"
              >
                <Icon className="size-4 text-primary" />
                {title}
              </button>
            ))}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ forms
function StepForm({
  mode,
  limited,
  node,
  lastDeadline,
  stageDeadline,
  onSave,
  onCancel,
}) {
  const editing = mode === 'edit';
  const min = editing ? undefined : lastDeadline ? addDay(lastDeadline, 1) : todayIso();
  const [team, setTeam] = useState(node?.team ?? '');
  // One box: the first line names the job, any further lines become its tasks.
  const [text, setText] = useState(
    node ? [node.title, ...node.tasks.map((t) => t.text)].join('\n') : '',
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);

  async function submit(event) {
    event.preventDefault();
    const [title = '', ...rest] = text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const picked = formRef.current?.elements.deadline?.value;
    if (!limited && !team) return setError('Choose a team.');
    if (!title) return setError('Describe the task.');
    if (!limited && mode !== 'same' && !picked) return setError('Pick a date.');
    setBusy(true);
    setError('');
    try {
      if (editing) {
        const before = new Map(node.tasks.map((t) => [t.text, t.done]));
        const changes = {
          ...(!limited && { team }),
          title,
          tasks: rest.map((line) => ({ text: line, done: before.get(line) ?? false })),
        };
        if (!limited && picked && picked !== node.deadline) changes.deadline = picked;
        await onSave(changes);
      } else {
        await onSave({
          team,
          title,
          tasks: rest,
          mode,
          ...(mode === 'new' && { deadline: picked }),
        });
      }
      toast.success(editing ? 'Step updated' : 'Step added');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-4">
      {!limited && (
        <div className="space-y-1.5">
          <Label>Team</Label>
          <Select value={team} onValueChange={setTeam}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Choose a team" />
            </SelectTrigger>
            <SelectContent>
              {TEAMS.map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="wf-text">Task</Label>
        <Textarea
          id="wf-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          placeholder={'What needs to be done\nExtra lines become a checklist'}
        />
      </div>

      {!limited && (
        <div className="space-y-1.5">
          <Label htmlFor="wf-deadline">Deadline</Label>
          {mode === 'same' ? (
            <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm font-medium">
              {formatDay(stageDeadline)}
            </p>
          ) : (
            <DatePicker
              id="wf-deadline"
              name="deadline"
              defaultValue={node?.deadline ?? ''}
              min={min}
              required
            />
          )}
        </div>
      )}

      <ErrorNote error={error} inline />
      <div className="flex gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={busy} className="flex-1">
          {busy ? 'Saving…' : editing ? 'Save' : 'Add'}
        </Button>
      </div>
    </form>
  );
}

function DelayPanel({ node, endDate, onSubmit, onCancel }) {
  const [dir, setDir] = useState(1); // 1 late, -1 ahead
  const [days, setDays] = useState(1);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signed = dir * (Number(days) || 0);
  const valid =
    Number.isInteger(Number(days)) && Number(days) >= 1 && Number(days) <= 365;

  async function go() {
    setBusy(true);
    setError('');
    try {
      await onSubmit({ days: signed, reason });
      toast.success(dir > 0 ? 'Flow pushed back' : 'Flow moved up');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-edge bg-surface-2/50 p-4">
      <p className="text-sm font-bold">Change the timing</p>
      <div className="grid grid-cols-2 gap-1 rounded-full border border-edge bg-card p-1">
        {[
          [1, 'Running late'],
          [-1, 'Ahead of schedule'],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setDir(value)}
            className={cn(
              'h-9 rounded-full text-sm font-semibold transition',
              dir === value
                ? value > 0
                  ? 'bg-red-600 text-white shadow-md'
                  : 'bg-primary text-primary-foreground shadow-md'
                : 'text-brand-6 hover:text-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <Input
          type="number"
          min={1}
          max={365}
          value={days}
          onChange={(e) => setDays(e.target.value)}
          className="w-24"
          aria-label="Number of days"
        />
        <span className="text-sm font-medium">day{Number(days) === 1 ? '' : 's'}</span>
      </div>
      <Input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (optional), e.g. parts arrived late"
        maxLength={300}
        aria-label="Reason"
      />
      {valid && (
        <div className="space-y-1 rounded-xl bg-card px-3.5 py-2.5 text-sm ring-1 ring-edge">
          <p>
            This step is due{' '}
            <b className={dir > 0 ? 'text-red-600' : 'text-primary'}>
              {formatDay(addDay(node.deadline, signed))}
            </b>
          </p>
          <p>
            Project ends{' '}
            <b className={dir > 0 ? 'text-red-600' : 'text-primary'}>
              {formatDay(addDay(endDate, signed))}
            </b>
            <span className="text-brand-6"> (was {formatDay(endDate)})</span>
          </p>
          <p className="text-xs text-brand-6">Every later step moves by the same days.</p>
        </div>
      )}
      <ErrorNote error={error} inline />
      <div className="flex gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" className="flex-1" disabled={!valid || busy} onClick={go}>
          {busy ? 'Saving…' : dir > 0 ? 'Push the flow back' : 'Move the flow up'}
        </Button>
      </div>
    </div>
  );
}

function StepDialog({
  node,
  siblings,
  canEdit,
  canWork,
  waiting = [],
  mine,
  onClose,
  onPatch,
  endDate,
  onDelay,
  onDelete,
}) {
  const [editing, setEditing] = useState(false);
  const [delaying, setDelaying] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setEditing(false);
    setDelaying(false);
    setError('');
  }, [node?.id]);
  if (!node) return null;
  const work = canEdit || canWork; // admin, or this team's lead
  const locked = waiting.length > 0; // steps leading in are not done yet
  const done = node.tasks.filter((t) => t.done).length;
  const allTicked = node.tasks.length > 0 && done === node.tasks.length;

  async function run(changes) {
    setError('');
    try {
      await onPatch(node, changes);
    } catch (err) {
      setError(err.message);
    }
  }

  const timingState = timing(node);
  const slipped = node.delayedDays > 0;
  const dueNote =
    node.status === 'done'
      ? 'Completed'
      : timingState.key === 'late'
        ? `${-daysFrom(node.deadline)} days overdue`
        : whenWords(node.deadline).toLowerCase();

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-0 sm:max-w-md">
        <div className="space-y-4 p-5">
          <DialogHeader className="space-y-1 pr-6">
            <DialogTitle className="font-heading text-lg leading-snug font-bold">
              {node.title}
            </DialogTitle>
            <DialogDescription className="text-sm">
              {teamName(node.team)} team · Step {node.stage + 1}
              {siblings.length ? ` · with ${siblings.join(', ')}` : ''}
              {mine ? ' · your team' : ''}
            </DialogDescription>
          </DialogHeader>

          <p className="text-sm">
            <span className="text-brand-6">Due </span>
            <b className={cn((timingState.key === 'late' || slipped) && 'text-red-600')}>
              {formatDay(node.deadline)}
            </b>
            {node.status !== 'done' && (timingState.key === 'late' || slipped) && (
              <b className="text-red-600"> !</b>
            )}
            <span className="text-brand-6"> · {dueNote}</span>
          </p>
          {node.delayedDays !== 0 && (
            <p className={cn('text-sm', slipped ? 'text-red-600' : 'text-sky-700')}>
              {slipped
                ? `Delayed ${node.delayedDays} day${node.delayedDays === 1 ? '' : 's'}`
                : `Ahead by ${-node.delayedDays} day${node.delayedDays === -1 ? '' : 's'}`}
              {node.delayReason ? `: ${node.delayReason}` : ''}
            </p>
          )}

          {editing ? (
            <StepForm
              mode="edit"
              limited={!canEdit}
              node={node}
              onSave={async (changes) => {
                await onPatch(node, changes);
                setEditing(false);
              }}
              onCancel={() => setEditing(false)}
            />
          ) : delaying ? (
            <DelayPanel
              node={node}
              endDate={endDate}
              onCancel={() => setDelaying(false)}
              onSubmit={async (body) => {
                await onDelay(node, body);
                setDelaying(false);
              }}
            />
          ) : (
            <>
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-brand-6">Status</p>
                {locked ? (
                  <p className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm font-medium">
                    <Lock className="size-4 shrink-0 text-brand-6" />
                    Locked until {waiting.map((t) => `“${t}”`).join(' and ')}{' '}
                    {waiting.length > 1 ? 'are' : 'is'} done.
                  </p>
                ) : work ? (
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface-2 p-1">
                    {Object.entries(STATUS_NAME).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => node.status !== value && run({ status: value })}
                        className={cn(
                          'h-8 rounded-md text-sm font-medium transition',
                          node.status === value
                            ? 'bg-primary text-primary-foreground'
                            : 'text-brand-6 hover:text-foreground',
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm font-semibold">
                    {STATUS_NAME[node.status]}
                    {mine && node.status !== 'done' && (
                      <span className="font-normal text-brand-6">
                        {' '}
                        · you will be reminded before the deadline
                      </span>
                    )}
                  </p>
                )}
                {work && !locked && allTicked && node.status !== 'done' && (
                  <button
                    type="button"
                    onClick={() => run({ status: 'done' })}
                    className="text-sm font-semibold text-primary hover:underline"
                  >
                    All tasks ticked. Mark step as done
                  </button>
                )}
              </div>

              {node.details && (
                <p className="text-sm leading-relaxed whitespace-pre-line">
                  {node.details}
                </p>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-brand-6">
                  <span>Tasks</span>
                  {node.tasks.length > 0 && (
                    <span>
                      {done}/{node.tasks.length} done
                    </span>
                  )}
                </div>
                {node.tasks.length === 0 ? (
                  <p className="text-sm text-brand-6">No tasks listed.</p>
                ) : (
                  <ul className="max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-edge">
                    {node.tasks.map((task, i) => (
                      <li key={`${task.text}-${i}`}>
                        <label
                          className={cn(
                            'flex items-center gap-2.5 px-3 py-2 text-sm',
                            work && 'cursor-pointer hover:bg-surface-2/60',
                          )}
                        >
                          <Checkbox
                            checked={task.done}
                            disabled={!work || locked}
                            onCheckedChange={(value) =>
                              run({
                                tasks: node.tasks.map((t, j) =>
                                  j === i ? { ...t, done: value === true } : t,
                                ),
                              })
                            }
                          />
                          <span className={cn(task.done && 'text-brand-6 line-through')}>
                            {task.text}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <ErrorNote error={error} inline />

              {work && (
                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <Button size="sm" onClick={() => setEditing(true)}>
                    Edit
                  </Button>
                  {canEdit && node.status !== 'done' && (
                    <Button size="sm" variant="outline" onClick={() => setDelaying(true)}>
                      Change timing
                    </Button>
                  )}
                  {canEdit && (
                    <Confirm
                      trigger={
                        <Button
                          variant="ghost"
                          size="sm"
                          className="ml-auto text-red-600 hover:text-red-700"
                        >
                          Delete
                        </Button>
                      }
                      title="Delete this step?"
                      description="The step and its tasks are removed from the workflow."
                      confirmLabel="Delete step"
                      onConfirm={() => onDelete(node)}
                    />
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function Workflow({ projectId, project, canEdit }) {
  const { user } = useAuth();
  const base = `/projects/${projectId}/workflow`;
  const { data, error, reload } = useLoad(() => api(base), [base]);
  const [openId, setOpenId] = useState(null);
  const [adding, setAdding] = useState(null); // { mode, from: node | null, joinWith?: node }
  const [joining, setJoining] = useState(null); // [idA, idB]: two routes about to share one +
  const still = useStill();
  const box = useRef(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const ready = Boolean(data);

  const nodes = useMemo(() => data?.nodes ?? [], [data]);
  const dims = useMemo(() => fitDims(nodes, room.w), [nodes, room.w]);
  const { boxes, edges, height, width } = useMemo(
    () => buildLayout(nodes, canEdit, dims, joining),
    [nodes, canEdit, dims, joining],
  );

  // A wide flow shrinks to fit the screen (down to a readable size) before it scrolls.
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const watcher = new ResizeObserver(([entry]) =>
      setRoom({
        w: Math.round(entry.contentRect.width),
        h: Math.round(entry.contentRect.height),
      }),
    );
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [ready]);

  // Pan and zoom: drag (or one finger) to move, pinch or wheel to zoom. `view` stays
  // null until the person touches it, so the chart keeps fitting the screen on its own.
  const [view, setView] = useState(null);
  const viewRef = useRef(null);
  const pointers = useRef(new Map());
  const gesture = useRef({ moved: false, dist: 0 });
  // 100% is the whole flowchart in view. You can go out a little and in a lot from there.
  const fitK = room.w
    ? Math.min(1, (room.w - 16) / width, (room.h - 16) / height || 1)
    : 1;
  const MIN_K = fitK * 0.5;
  const MAX_K = Math.max(fitK * 8, 1.5);
  const fitView = {
    k: fitK,
    x: room.w && width * fitK < room.w ? (room.w - width * fitK) / 2 : 8,
    y: room.h && height * fitK < room.h ? (room.h - height * fitK) / 2 : 8,
  };
  const current = view ?? fitView;
  viewRef.current = current;

  const zoomAt = (factor, cx, cy) => {
    const v = viewRef.current;
    const k = Math.min(MAX_K, Math.max(MIN_K, v.k * factor));
    const f = k / v.k;
    setView({ k, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f });
  };

  const zoomRef = useRef(zoomAt);
  zoomRef.current = zoomAt;

  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomRef.current(
        Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)),
        e.clientX - r.left,
        e.clientY - r.top,
      );
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [ready]);

  const onPointerDown = (e) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current = { moved: false, dist: 0 };
  };
  const onPointerMove = (e) => {
    const map = pointers.current;
    const prev = map.get(e.pointerId);
    if (!prev) return;
    const now = { x: e.clientX, y: e.clientY };
    if (map.size === 1) {
      const dx = now.x - prev.x;
      const dy = now.y - prev.y;
      if (!gesture.current.moved) {
        gesture.current.drag = (gesture.current.drag ?? 0) + Math.abs(dx) + Math.abs(dy);
        if (gesture.current.drag < 8) return;
        gesture.current.moved = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      map.set(e.pointerId, now);
      const v = viewRef.current;
      setView({ ...v, x: v.x + dx, y: v.y + dy });
    } else if (map.size === 2) {
      gesture.current.moved = true;
      const other = [...map.entries()].find(([id]) => id !== e.pointerId)[1];
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(now.x - other.x, now.y - other.y);
      map.set(e.pointerId, now);
      const r = e.currentTarget.getBoundingClientRect();
      const mx = (now.x + other.x) / 2 - r.left;
      const my = (now.y + other.y) / 2 - r.top;
      const pmx = (prev.x + other.x) / 2 - r.left;
      const pmy = (prev.y + other.y) / 2 - r.top;
      const v = viewRef.current;
      const k = Math.min(MAX_K, Math.max(MIN_K, v.k * (before ? after / before : 1)));
      const f = k / v.k;
      // Zoom around the fingers' midpoint, and follow the midpoint as it moves.
      setView({ k, x: mx - (pmx - v.x) * f, y: my - (pmy - v.y) * f });
    }
  };
  const onPointerEnd = (e) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) gesture.current.drag = 0;
  };

  if (!data) return <Loading error={error} />;
  const open = nodes.find((n) => n.id === openId) ?? null;
  // A step is locked until every step leading into it is done.
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const waitingFor = (n) =>
    n.status === 'done'
      ? []
      : parentsOf(n)
          .map((id) => byId.get(id))
          .filter((p) => p && p.status !== 'done');
  // A team lead (a designation the admin sets in Employees) works on their own team's steps.
  const isLead = (user.designation ?? '').trim().toLowerCase() === 'team lead';
  const isLeadOf = (n) =>
    !canEdit &&
    isLead &&
    Boolean(user.team) &&
    user.team === n.team &&
    project.status !== 'completed';
  // The server works the end out: planned end, plus days lost, minus days gained.
  const endDate = data.projectDeadline ?? project.deadline;
  // Days lost or gained along the route that ends last: that is what moves the end date.
  const totalDelay = (() => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    let node = nodes.reduce((m, n) => (!m || n.deadline > m.deadline ? n : m), null);
    let sum = 0;
    while (node) {
      sum += node.delayedDays || 0;
      node = node.parentId ? byId.get(node.parentId) : null;
    }
    return sum;
  })();
  const done = nodes.filter((n) => n.status === 'done').length;
  const late = nodes.filter((n) => timing(n).key === 'late').length;
  const mineNodes = nodes.filter((n) => user.team && n.team === user.team);
  const mineWaiting = mineNodes.filter((n) => n.status !== 'done');
  const nextMine = [...mineWaiting].sort((a, b) =>
    a.deadline.localeCompare(b.deadline),
  )[0];

  const patch = async (node, changes) => {
    await api(`${base}/nodes/${node.id}`, { method: 'PATCH', body: changes });
    await reload();
  };
  const delay = async (node, body) => {
    await api(`${base}/nodes/${node.id}/delay`, { method: 'POST', body });
    await reload();
  };
  const remove = async (node) => {
    await api(`${base}/nodes/${node.id}`, { method: 'DELETE' });
    setOpenId(null);
    await reload();
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-3 py-3 sm:px-6 sm:py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="font-heading text-xl font-bold tracking-tight">Workflow</h2>
        <InfoTip label="About the workflow">
          {canEdit
            ? 'Click the + at the end of a route to carry it on. "Same deadline" puts another team beside that step. "Different deadline" adds the next step after it. Every route grows on its own. Click any step to see its tasks. If a step runs late, open it and change its timing: the steps after it move and the project end follows.'
            : 'Each step shows which team does what, and by when. Click a step to see its tasks. Your team gets a reminder two days before a deadline, and on the day.'}
        </InfoTip>
        {nodes.length > 0 && (
          <>
            <span className="rounded-full border border-edge bg-surface-2 px-3 py-1 text-sm font-medium">
              {done} of {nodes.length} steps done
            </span>
            {late > 0 && (
              <span className="rounded-full bg-red-50 px-3 py-1 text-sm font-semibold text-red-600 ring-1 ring-red-200">
                {late} overdue
              </span>
            )}
          </>
        )}
        {!canEdit && user.team && mineNodes.length > 0 && (
          <span className="flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground shadow-md shadow-primary/25">
            <Users className="size-4" />
            {teamName(user.team)}:{' '}
            {nextMine
              ? `${mineWaiting.length} waiting · next due ${short(nextMine.deadline)}`
              : 'all done'}
          </span>
        )}
      </div>

      <div
        ref={box}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        className="relative min-h-0 flex-1 cursor-grab touch-none overflow-hidden rounded-2xl border border-edge bg-white select-none active:cursor-grabbing [background-image:radial-gradient(var(--dots)_1px,transparent_1px)] [background-size:24px_24px]"
      >
        <div
          className="absolute top-0 left-0 will-change-transform"
          style={{
            width,
            height,
            transform: `translate(${current.x}px, ${current.y}px) scale(${current.k})`,
            transformOrigin: '0 0',
          }}
        >
          <div className="absolute top-0 left-0" style={{ width, height }}>
            <svg
              className="pointer-events-none absolute inset-0"
              width={width}
              height={height}
              aria-hidden="true"
            >
              <defs>
                {Object.entries(ARROW).map(([state, color]) => (
                  <marker
                    key={state}
                    id={`wf-arrow-${state}`}
                    viewBox="0 0 10 10"
                    refX="8.5"
                    refY="5"
                    markerWidth="9"
                    markerHeight="9"
                    markerUnits="userSpaceOnUse"
                    orient="auto"
                  >
                    <path d="M1 1.5 L9 5 L1 8.5 z" fill={color} />
                  </marker>
                ))}
              </defs>
              {edges.map((edge, i) => {
                const look = EDGE[edge.state];
                const arrow = /-p$/.test(edge.key)
                  ? undefined
                  : `url(#wf-arrow-${edge.state})`;
                const delay = 0.15 + edge.depth * 0.22;
                return (
                  <g key={edge.key}>
                    {edge.state === 'idle' ? (
                      <path
                        d={edge.d}
                        fill="none"
                        stroke={look.base}
                        strokeWidth={look.width}
                        strokeLinecap="round"
                        strokeDasharray="5 7"
                        markerEnd={arrow}
                      />
                    ) : (
                      <>
                        <path
                          d={edge.d}
                          pathLength="1"
                          fill="none"
                          stroke={look.base}
                          strokeWidth={look.width}
                          strokeLinecap="round"
                          className="wf-edge-base"
                          markerEnd={arrow}
                          style={{ animationDelay: `${delay}s` }}
                        />
                        <path
                          d={edge.d}
                          fill="none"
                          stroke={look.flow}
                          strokeWidth={look.flowWidth}
                          strokeLinecap="round"
                          className="wf-edge-flow"
                          opacity="0.9"
                          style={{ animationDelay: `${delay + 0.6}s` }}
                        />
                      </>
                    )}
                    {edge.state === 'live' && !still && (
                      <circle r="4" fill="#fff" stroke="#2147f5" strokeWidth="2.2">
                        <animateMotion
                          dur={`${3 + (i % 3) * 0.5}s`}
                          begin={`${delay + 1}s`}
                          repeatCount="indefinite"
                          path={edge.d}
                        />
                      </circle>
                    )}
                  </g>
                );
              })}
            </svg>

            {boxes.map((box, i) => (
              <div
                key={box.key}
                className="wf-node absolute"
                style={{
                  left: box.x,
                  top: box.cy - box.h / 2,
                  width: box.w,
                  height: box.h,
                  animationDelay: `${0.05 + (box.depth ?? 0) * 0.22 + (i % 5) * 0.03}s`,
                }}
              >
                {box.kind === 'start' && <StartCard project={project} />}
                {box.kind === 'finish' && <FinishCard end={endDate} delay={totalDelay} />}
                {box.kind === 'plus' && (
                  <PlusButton
                    direct={box.first || box.direct}
                    onPick={(mode) =>
                      setAdding({ mode, from: box.from ?? null, joinWith: box.joinWith })
                    }
                  />
                )}
                {box.kind === 'join' && (
                  <button
                    type="button"
                    title="Join these two routes into one"
                    aria-label="Join these two routes into one"
                    onClick={() => setJoining(box.pair)}
                    className="grid size-full place-items-center rounded-full border border-primary/40 bg-white text-primary shadow-md transition hover:scale-125 hover:bg-primary hover:text-primary-foreground"
                  >
                    <Merge className="size-3 rotate-90" strokeWidth={2.6} />
                  </button>
                )}
                {box.kind === 'unjoin' && (
                  <button
                    type="button"
                    title="Keep the routes separate"
                    aria-label="Keep the routes separate"
                    onClick={() => setJoining(null)}
                    className="grid size-full place-items-center rounded-full border border-edge bg-white text-brand-6 shadow-sm transition hover:text-red-600"
                  >
                    <X className="size-3" strokeWidth={3} />
                  </button>
                )}
                {box.kind === 'node' && (
                  <StepCard
                    node={box.node}
                    mine={Boolean(user.team) && box.node.team === user.team}
                    locked={waitingFor(box.node).length > 0}
                    onOpen={() => setOpenId(box.node.id)}
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        <div
          className="absolute right-3 bottom-3 z-10 flex items-center gap-1 rounded-full border border-line bg-white/90 p-1 shadow-lg backdrop-blur"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => zoomAt(0.8, room.w / 2, room.h / 2)}
            className="grid size-10 place-items-center rounded-full text-foreground transition hover:bg-hover active:scale-95"
          >
            <Minus className="size-5" />
          </button>
          <span className="w-12 text-center text-xs font-medium text-muted-foreground tabular-nums">
            {Math.round((current.k / fitK) * 100)}%
          </span>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => zoomAt(1.25, room.w / 2, room.h / 2)}
            className="grid size-10 place-items-center rounded-full text-foreground transition hover:bg-hover active:scale-95"
          >
            <Plus className="size-5" />
          </button>
          <button
            type="button"
            aria-label="Reset to 100%"
            title="Reset to 100%"
            onClick={() => setView(null)}
            className="grid size-10 place-items-center rounded-full bg-primary text-white transition hover:opacity-90 active:scale-95"
          >
            <RotateCcw className="size-4" />
          </button>
        </div>
        <p className="pointer-events-none absolute bottom-4 left-4 text-xs text-muted-foreground sm:hidden">
          Pinch to zoom · drag to move
        </p>
      </div>

      {!canEdit && nodes.length === 0 && (
        <p className="text-center text-sm text-brand-6">
          The admin has not added any steps yet.
        </p>
      )}

      <StepDialog
        node={open}
        siblings={
          open
            ? nodes
                .filter(
                  (n) =>
                    (n.parentId ?? null) === (open.parentId ?? null) && n.id !== open.id,
                )
                .map((n) => n.title)
            : []
        }
        canEdit={canEdit}
        canWork={Boolean(open && isLeadOf(open))}
        waiting={open ? waitingFor(open).map((p) => p.title) : []}
        mine={Boolean(open && user.team && open.team === user.team)}
        onClose={() => setOpenId(null)}
        onPatch={patch}
        endDate={endDate}
        onDelay={delay}
        onDelete={remove}
      />

      <Dialog open={Boolean(adding)} onOpenChange={(value) => !value && setAdding(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading text-lg font-bold">New step</DialogTitle>
            <DialogDescription className="sr-only">
              Pick a team, describe the task and set the deadline.
            </DialogDescription>
          </DialogHeader>
          {adding && (
            <StepForm
              mode={adding.mode}
              lastDeadline={
                adding.joinWith
                  ? [adding.from.deadline, adding.joinWith.deadline].sort().pop()
                  : adding.from?.deadline
              }
              stageDeadline={adding.from?.deadline}
              onSave={async (body) => {
                await api(`${base}/nodes`, {
                  method: 'POST',
                  body: {
                    ...body,
                    ...(adding.from && { from: adding.from.id }),
                    ...(adding.joinWith && { joinWith: adding.joinWith.id }),
                  },
                });
                setAdding(null);
                setJoining(null);
                await reload();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
