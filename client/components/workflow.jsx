'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Flag,
  Lock,
  Merge,
  Minus,
  Plus,
  RotateCcw,
  Unlink,
  Users,
} from 'lucide-react';
import { InfoTip } from '@/components/info-tip';
import { Confirm, ErrorNote, Loading, useLoad } from '@/components/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDay, teamKey, teamName } from '@/lib/labels';
import { cn } from '@/lib/utils';

// ------------------------------------------------------------------ sizes
const NODE_W = 172;
const START_W = 150;
const FINISH_W = 150;
const GAP = 96; // between columns: room for the lines to bend and for a merge point
const JOIN_AT = 40; // a merge point sits this far right of its column
const ROW = 28; // between steps that sit side by side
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
// A team typed by hand gets a steady colour from its name.
const EXTRA = [
  '#0891b2',
  '#6d4aff',
  '#2147f5',
  '#0284c7',
  '#0d9488',
  '#7c3aed',
  '#0e7490',
];
const styleOf = (team) =>
  TEAM_STYLE[team] ?? {
    accent: team
      ? EXTRA[
          [...team.toLowerCase()].reduce((h, c) => h + c.charCodeAt(0), 0) % EXTRA.length
        ]
      : '#2147f5',
  };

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

/** Days behind for every step: its own delay plus the worst of the steps leading into it. */
function withDelay(list) {
  const byId = new Map(list.map((n) => [n.id, n]));
  const memo = new Map();
  const total = (n, seen = new Set()) => {
    if (memo.has(n.id)) return memo.get(n.id);
    if (seen.has(n.id)) return 0;
    seen.add(n.id);
    let before = 0;
    for (const id of parentsOf(n)) {
      const p = byId.get(id);
      if (p) before = Math.max(before, total(p, seen));
    }
    const t = (n.delayedDays || 0) + before;
    memo.set(n.id, t);
    return t;
  };
  return list.map((n) => ({ ...n, delayTotal: total(n) }));
}
/** How far the project runs over: the worst total among the last steps. */
function overrun(list) {
  const parents = new Set(list.flatMap((n) => parentsOf(n)));
  return list
    .filter((n) => !parents.has(n.id))
    .reduce((m, n) => Math.max(m, n.delayTotal || 0), 0);
}

/** How a step stands against its deadline, counting the days lost before it. */
function timing(node) {
  if (node.status === 'done') return { key: 'done', label: 'Done' };
  const days = daysFrom(addDay(node.deadline, Math.max(0, node.delayTotal || 0)));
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

/**
 * Node and line sizes that suit the room there is: wider screens get roomy nodes, tight ones
 * get slimmer nodes and shorter lines, and long titles make taller nodes.
 */
function fitDims(nodes, availW) {
  const cols = Math.max(1, new Set(nodes.map((n) => n.deadline)).size);
  const natural = START_W + FINISH_W + NODE_W * cols + GAP * (cols + 1);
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
  };
}

const curve = (x1, y1, x2, y2) => {
  if (Math.abs(y1 - y2) < 1) return `M${x1} ${y1} H${x2}`;
  const dx = (x2 - x1) * 0.5;
  return `M${x1} ${y1} C${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
};

/**
 * The whole chart. Columns are the deadlines in date order, so a step always sits to the right
 * of anything earlier, wherever it was added. Steps with one deadline stack in a column.
 * Steps that are merged share one line (through a + to carry it on); a line with nothing after
 * it runs to the project deadline. Lines go around steps that stand in their way.
 */
function buildLayout(nodes, canEdit, d) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const dates = [...new Set(nodes.map((n) => n.deadline))].sort();
  const colIdx = new Map(dates.map((x, i) => [x, i]));
  const col = (n) => colIdx.get(n.deadline);
  const colX = (i) => PAD_X + d.startW + d.gap + i * (d.nodeW + d.gap);
  const pitch = d.nodeH + ROW;
  const rowY = (r) => PAD_Y + d.nodeH / 2 + r * pitch;
  const rightOf = (n) => colX(col(n)) + d.nodeW;
  const kids = new Map();
  for (const n of nodes) {
    for (const p of parentsOf(n)) kids.set(p, [...(kids.get(p) ?? []), n]);
  }

  // Merges that count: two or more steps with one deadline.
  const byKey = new Map();
  for (const n of nodes) {
    if (n.mergeGroup && n.mergeGroup !== 'split') {
      byKey.set(n.mergeGroup, [...(byKey.get(n.mergeGroup) ?? []), n]);
    }
  }
  // Steps joined the old way (one step following several, no merge key yet) count as merged
  // too, until someone unmerges them.
  for (const c of nodes) {
    const ps = parentsOf(c)
      .map((id) => byId.get(id))
      .filter(Boolean);
    if (
      ps.length >= 2 &&
      ps.every((p) => !p.mergeGroup && p.deadline === ps[0].deadline) &&
      !ps.some((p) => [...byKey.values()].some((g) => g.includes(p)))
    ) {
      byKey.set(`legacy-${c.id}`, ps);
    }
  }
  const groups = [];
  const groupOf = new Map();
  for (const [key, members] of byKey) {
    if (members.length < 2 || members.some((m) => m.deadline !== members[0].deadline)) {
      continue;
    }
    // The merged line carries on into every step that follows any of the merged steps.
    const next = nodes.filter((c) => members.some((m) => parentsOf(c).includes(m.id)));
    const group = {
      key,
      members,
      ids: new Set(members.map((m) => m.id)),
      next,
      legacy: key.startsWith('legacy-'),
    };
    groups.push(group);
    for (const m of members) groupOf.set(m.id, group);
  }

  // Rows: each column in order, every step level with what it follows, merged steps together.
  const centre = new Map();
  const order = new Map();
  const want = (n) => {
    const ys = parentsOf(n)
      .map((id) => centre.get(id))
      .filter((v) => v !== undefined);
    return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : undefined;
  };
  dates.forEach((date, ci) => {
    const here = nodes.filter((n) => n.deadline === date);
    const rank = (n) => want(n) ?? -1e6 + n.position;
    const sorted = [...here].sort(
      (a, b) =>
        rank(a) - rank(b) ||
        a.position - b.position ||
        String(a.createdAt).localeCompare(String(b.createdAt)),
    );
    const out = [];
    const placed = new Set();
    for (const n of sorted) {
      if (placed.has(n.id)) continue;
      const g = groupOf.get(n.id);
      for (const m of g ? sorted.filter((x) => g.ids.has(x.id)) : [n]) {
        placed.add(m.id);
        out.push(m);
      }
    }
    let prev = null;
    for (const n of out) {
      const y = Math.max(prev === null ? rowY(0) : prev + pitch, want(n) ?? -Infinity);
      centre.set(n.id, y);
      prev = y;
    }
    order.set(ci, out);
  });
  const lastY = nodes.length ? Math.max(...centre.values()) : rowY(0);
  const height = Math.max(lastY + d.nodeH / 2 + PAD_Y + ROW, d.nodeH + PAD_Y * 2);
  const finishX = colX(dates.length);
  const finishY = height / 2;
  const roots = nodes.filter((n) => !parentsOf(n).some((id) => byId.has(id)));
  const startY = roots.length
    ? roots.reduce((a, n) => a + centre.get(n.id), 0) / roots.length
    : finishY;
  const startRight = PAD_X + d.startW;

  // Lines run straight along their row; where a step is in the way they use a free lane.
  const blocked = (from, to) => {
    const spans = [];
    for (let k = from + 1; k < to; k += 1) {
      for (const n of order.get(k) ?? []) {
        spans.push([
          centre.get(n.id) - d.nodeH / 2 - 6,
          centre.get(n.id) + d.nodeH / 2 + 6,
        ]);
      }
    }
    return spans.sort((a, b) => a[0] - b[0]);
  };
  const freeLane = (y, spans) => {
    if (!spans.some(([a, b]) => y > a && y < b)) return y;
    const merged = [];
    for (const [a, b] of spans) {
      const last = merged[merged.length - 1];
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    const lanes = [merged[0][0] - 4];
    for (let i = 0; i < merged.length - 1; i += 1) {
      lanes.push((merged[i][1] + merged[i + 1][0]) / 2);
    }
    lanes.push(merged[merged.length - 1][1] + 4);
    return lanes.reduce((best, c) => (Math.abs(c - y) < Math.abs(best - y) ? c : best));
  };
  const route = (x1, y1, x2, y2, fromCol, toCol) => {
    const spans = blocked(fromCol, toCol);
    if (!spans.length) return curve(x1, y1, x2, y2);
    const lane = freeLane(y1, spans);
    const bend = Math.max(x1 + d.gap, x2 - d.gap * 0.55);
    const dx = (x2 - bend) * 0.5;
    const tail = `C${bend + dx} ${lane}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
    if (lane === y1) return `M${x1} ${y1} H${bend} ${tail}`;
    const xa = x1 + d.gap * 0.5;
    const k = d.gap * 0.25;
    return `M${x1} ${y1} C${x1 + k} ${y1}, ${xa - k} ${lane}, ${xa} ${lane} H${bend} ${tail}`;
  };

  const boxes = [];
  const edges = [];
  const line = (key, state, path, arrow = true) =>
    edges.push({ key, state, d: path, arrow });
  const stateOf = (n) => (n.status === 'done' ? 'done' : 'live');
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

  if (!nodes.length) {
    if (canEdit) {
      const px = (startRight + finishX) / 2 - 13;
      boxes.push({ key: 'first', kind: 'first', x: px, cy: finishY, w: 26, h: 26 });
      line('s-p', 'live', curve(startRight, finishY, px, finishY), false);
      line('p-f', 'live', curve(px + 26, finishY, finishX, finishY));
    } else {
      line('s-f', 'live', curve(startRight, finishY, finishX, finishY));
    }
  }

  for (const n of roots) {
    line(
      `s-${n.id}`,
      'done',
      route(startRight, startY, colX(col(n)), centre.get(n.id), -1, col(n)),
    );
  }
  for (const n of nodes) {
    for (const pid of parentsOf(n)) {
      const p = byId.get(pid);
      if (!p || groupOf.get(pid)?.next.includes(n)) continue;
      line(
        `e-${pid}-${n.id}`,
        stateOf(p),
        route(
          rightOf(p),
          centre.get(pid),
          colX(col(n)),
          centre.get(n.id),
          col(p),
          col(n),
        ),
      );
    }
    // A step with nothing after it, and not merged, runs to the deadline.
    if (!kids.has(n.id) && !groupOf.has(n.id)) {
      line(
        `f-${n.id}`,
        stateOf(n),
        route(rightOf(n), centre.get(n.id), finishX, finishY, col(n), dates.length),
      );
    }
  }

  for (const g of groups) {
    const first = g.members[0];
    const jx = rightOf(first) + JOIN_AT;
    const ys = g.members.map((m) => centre.get(m.id));
    const jy = ys.reduce((a, b) => a + b, 0) / ys.length;
    const state = g.members.every((m) => m.status === 'done') ? 'done' : 'live';
    for (const m of g.members) {
      line(
        `j-${m.id}`,
        stateOf(m),
        curve(rightOf(m), centre.get(m.id), jx - 13, jy),
        false,
      );
    }
    if (g.next.length) {
      for (const c of g.next) {
        line(
          `jo-${g.key}-${c.id}`,
          state,
          route(jx + 13, jy, colX(col(c)), centre.get(c.id), col(first), col(c)),
        );
      }
    } else {
      line(
        `jf-${g.key}`,
        state,
        route(jx + 13, jy, finishX, finishY, col(first), dates.length),
      );
    }
    if (canEdit) {
      boxes.push({
        key: `jp-${g.key}`,
        kind: 'junction',
        group: g,
        x: jx - 13,
        cy: jy,
        w: 26,
        h: 26,
      });
      boxes.push({
        key: `ju-${g.key}`,
        kind: 'unmerge',
        group: g,
        x: jx - 11,
        cy: jy - 30,
        w: 22,
        h: 22,
      });
    }
  }

  for (const n of nodes) {
    const g = groupOf.get(n.id);
    boxes.push({
      key: n.id,
      kind: 'node',
      node: n,
      x: colX(col(n)),
      cy: centre.get(n.id),
      w: d.nodeW,
      h: d.nodeH,
      topFrom: g ? g.members[0] : n,
      right: canEdit && !g,
    });
  }

  // A step that follows several steps of different deadlines (joined the old way) cannot be
  // drawn as one merged line; each of its incoming lines gets an unmerge button instead.
  if (canEdit) {
    for (const n of nodes) {
      const ps = parentsOf(n)
        .map((id) => byId.get(id))
        .filter(Boolean);
      if (ps.length < 2 || ps.every((p) => groupOf.get(p.id)?.next.includes(n))) continue;
      for (const p of ps) {
        const t = 0.5;
        boxes.push({
          key: `dt-${p.id}-${n.id}`,
          kind: 'detach',
          child: n.id,
          parent: p.id,
          x: rightOf(p) + d.gap * 0.5 - 11,
          cy: centre.get(p.id) + (centre.get(n.id) - centre.get(p.id)) * t,
          w: 22,
          h: 22,
        });
      }
    }
  }

  // Between neighbours of one deadline: merge them, or add one to the merge the other is in.
  if (canEdit) {
    for (const [ci, list] of order) {
      for (let i = 0; i < list.length - 1; i += 1) {
        const a = list[i];
        const b = list[i + 1];
        const ga = groupOf.get(a.id);
        const gb = groupOf.get(b.id);
        if (ga && ga === gb) continue;
        const ids = new Set([a.id, b.id, ...(ga?.ids ?? []), ...(gb?.ids ?? [])]);
        boxes.push({
          key: `mb-${a.id}-${b.id}`,
          kind: 'merge',
          ids: [...ids],
          x: colX(ci) + d.nodeW * 0.78 - 11,
          cy: (centre.get(a.id) + centre.get(b.id)) / 2,
          w: 22,
          h: 22,
        });
      }
    }
  }
  return { boxes, edges, height, width: finishX + d.finishW + PAD_X };
}

const EDGE_COLOR = { done: '#2147f5', live: '#8da0ee' };

// ------------------------------------------------------------------ pieces
function StartCard({ project }) {
  return (
    <div className="flex h-full w-full items-center rounded-lg bg-[#0f1d66] px-3.5 py-2 text-white">
      <p className="text-sm leading-snug font-semibold break-words">{project.title}</p>
    </div>
  );
}

function FinishCard({ planned, delay }) {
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
        {formatDay(addDay(planned, Math.max(0, delay)))}
      </p>
      {delay !== 0 && (
        <p className="text-xs font-medium whitespace-nowrap text-brand-6">
          <b className={late ? 'text-red-600' : 'text-sky-700'}>
            {late ? '+' : '-'}
            {Math.abs(delay)}d
          </b>{' '}
          · planned {short(planned)}
        </p>
      )}
    </div>
  );
}

function StepCard({ node, mine, locked, onOpen }) {
  const look = styleOf(node.team);
  const state = timing(node);
  const slipped = node.delayTotal > 0;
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
        {node.delayTotal !== 0 && (
          <span className={slipped ? undefined : 'text-sky-700'}>
            {slipped ? '+' : ''}
            {node.delayTotal}d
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

const ROUND =
  'grid place-items-center rounded-full border border-primary/50 bg-white text-primary shadow-sm transition-colors hover:bg-primary hover:text-white focus-visible:outline-2';

/** A small + on a step's edge: above it for the same deadline, at its right for a new one. */
function MiniPlus({ className, label, onClick }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(ROUND, 'absolute z-10 size-6', className)}
    >
      <Plus className="size-3.5" strokeWidth={3} />
    </button>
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
  const [team, setTeam] = useState(node ? teamName(node.team) : '');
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
    if (!limited && !team.trim()) return setError('Enter a team.');
    if (!title) return setError('Describe the task.');
    if (!limited && mode !== 'same' && !picked) return setError('Pick a date.');
    setBusy(true);
    setError('');
    try {
      if (editing) {
        const before = new Map(node.tasks.map((t) => [t.text, t.done]));
        const changes = {
          ...(!limited && { team: teamKey(team) }),
          title,
          tasks: rest.map((line) => ({ text: line, done: before.get(line) ?? false })),
        };
        if (!limited && picked && picked !== node.deadline) changes.deadline = picked;
        await onSave(changes);
      } else {
        await onSave({
          team: teamKey(team),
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
          <Label htmlFor="wf-team">Team</Label>
          <Input
            id="wf-team"
            value={team}
            onChange={(e) => setTeam(e.target.value)}
            maxLength={40}
            autoComplete="off"
            placeholder="Type the team name"
          />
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

function DelayPanel({ node, plannedEnd, preview, onSubmit, onCancel }) {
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
      toast.success(dir > 0 ? 'Delay added' : 'Days recovered');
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
      {valid &&
        (() => {
          const after = preview(node.id, signed);
          const tone = (n) => (n > 0 ? 'text-red-600' : 'text-primary');
          return (
            <div className="space-y-1 rounded-xl bg-card px-3.5 py-2.5 text-sm ring-1 ring-edge">
              <p>
                This step and everything after it:{' '}
                <b className={tone(after.step)}>
                  {after.step > 0
                    ? `${after.step} days behind`
                    : after.step < 0
                      ? `${-after.step} days ahead`
                      : 'on plan'}
                </b>
              </p>
              <p>
                Project ends{' '}
                <b className={tone(after.project)}>
                  {formatDay(addDay(plannedEnd, Math.max(0, after.project)))}
                </b>
                <span className="text-brand-6"> (planned {formatDay(plannedEnd)})</span>
              </p>
              <p className="text-xs text-brand-6">
                Planned dates stay as they are. Days add up along the steps that follow.
              </p>
            </div>
          );
        })()}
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
  plannedEnd,
  preview,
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
  const slipped = node.delayTotal > 0;
  const dueNote =
    node.status === 'done'
      ? 'Completed'
      : timingState.key === 'late'
        ? `${-daysFrom(addDay(node.deadline, Math.max(0, node.delayTotal || 0)))} days overdue`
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
          {node.delayTotal !== 0 && (
            <p
              className={cn(
                'rounded-lg px-3 py-2 text-sm font-semibold',
                slipped ? 'bg-red-50 text-red-600' : 'bg-sky-50 text-sky-700',
              )}
            >
              {slipped
                ? `Running ${node.delayTotal} day${node.delayTotal === 1 ? '' : 's'} behind`
                : `Ahead by ${-node.delayTotal} day${node.delayTotal === -1 ? '' : 's'}`}
              {slipped &&
                ` · expected ${formatDay(addDay(node.deadline, node.delayTotal))}`}
              {node.delayedDays !== 0 && node.delayedDays !== node.delayTotal && (
                <span className="block text-xs font-medium">
                  {Math.abs(node.delayedDays)} from this step, the rest from earlier steps
                </span>
              )}
              {node.delayReason ? (
                <span className="block text-xs font-medium">{node.delayReason}</span>
              ) : null}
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
              plannedEnd={plannedEnd}
              preview={preview}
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
  const box = useRef(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const ready = Boolean(data);

  // A merge or unmerge shows at once; the server's answer replaces it a moment later.
  const [shown, setShown] = useState(null);
  const nodes = useMemo(() => withDelay(shown ?? data?.nodes ?? []), [shown, data]);
  const dims = useMemo(() => fitDims(nodes, room.w), [nodes, room.w]);
  const { boxes, edges, height, width } = useMemo(
    () => buildLayout(nodes, canEdit, dims),
    [nodes, canEdit, dims],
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
  // Planned end never moves. Delay is counted in days on top of it.
  const plannedEnd = data.projectDeadline ?? project.deadline;
  const totalDelay = overrun(nodes);
  const preview = (id, signed) => {
    const next = withDelay(
      nodes.map((n) =>
        n.id === id ? { ...n, delayedDays: (n.delayedDays || 0) + signed } : n,
      ),
    );
    return { step: next.find((n) => n.id === id).delayTotal, project: overrun(next) };
  };
  const done = nodes.filter((n) => n.status === 'done').length;
  const late = nodes.filter((n) => timing(n).key === 'late').length;
  const mineNodes = nodes.filter((n) => user.team && n.team === user.team);
  const mineWaiting = mineNodes.filter((n) => n.status !== 'done');
  const nextMine = [...mineWaiting].sort((a, b) =>
    a.deadline.localeCompare(b.deadline),
  )[0];

  const act = async (path, body, guess) => {
    if (guess) setShown(guess(nodes));
    try {
      const res = await api(`${base}${path}`, { method: 'POST', body });
      if (res?.nodes) setShown(res.nodes);
      await reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setShown(null);
    }
  };
  const mergeNow = (ids) =>
    act('/merge', { ids }, (all) => {
      const keys = new Set(
        all
          .filter((n) => ids.includes(n.id))
          .map((n) => n.mergeGroup)
          .filter((k) => k && k !== 'split'),
      );
      const key = [...keys][0] ?? `new-${ids.join('-')}`;
      return all.map((n) =>
        ids.includes(n.id) || keys.has(n.mergeGroup) ? { ...n, mergeGroup: key } : n,
      );
    });
  const unmergeNow = (group) =>
    act(
      '/unmerge',
      {
        id: group.members[0].id,
        ...(group.legacy && { ids: group.members.map((m) => m.id) }),
      },
      (all) => all.map((n) => (group.ids.has(n.id) ? { ...n, mergeGroup: 'split' } : n)),
    );
  const detachNow = (child, parent) =>
    act(`/nodes/${child}/unjoin`, { parent }, (all) =>
      all.map((n) => {
        if (n.id !== child) return n;
        const rest = parentsOf(n).filter((id) => id !== parent);
        return { ...n, parentId: rest[0] ?? null, joinParentIds: rest.slice(1) };
      }),
    );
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
            ? 'The + above a step adds another step with the same deadline. The + at its right adds the next step with a later deadline. Steps with the same deadline can be merged into one line with the small button between them, and unmerged again. Steps always sit in date order. Click any step to see its tasks. If a step runs late, open it and change its timing: the steps after it move and the project end follows.'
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
                {Object.entries(EDGE_COLOR).map(([state, color]) => (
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
              {edges.map((edge) => (
                <path
                  key={edge.key}
                  d={edge.d}
                  fill="none"
                  stroke={EDGE_COLOR[edge.state]}
                  strokeWidth={2.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  markerEnd={edge.arrow ? `url(#wf-arrow-${edge.state})` : undefined}
                />
              ))}
            </svg>

            {boxes.map((box) => (
              <div
                key={box.key}
                className="group/node absolute"
                style={{
                  left: box.x,
                  top: box.cy - box.h / 2,
                  width: box.w,
                  height: box.h,
                }}
              >
                {box.kind === 'start' && <StartCard project={project} />}
                {box.kind === 'finish' && (
                  <FinishCard planned={plannedEnd} delay={totalDelay} />
                )}
                {box.kind === 'first' && (
                  <button
                    type="button"
                    aria-label="Add the first step"
                    title="Add the first step"
                    onClick={() => setAdding({ mode: 'new', from: null })}
                    className={cn(ROUND, 'size-full')}
                  >
                    <Plus className="size-4" strokeWidth={3} />
                  </button>
                )}
                {box.kind === 'junction' && (
                  <button
                    type="button"
                    aria-label="Add the next step after the merged steps"
                    title="Add the next step after the merged steps (new deadline)"
                    onClick={() => setAdding({ mode: 'new', from: box.group.members[0] })}
                    className={cn(ROUND, 'size-full')}
                  >
                    <Plus className="size-4" strokeWidth={3} />
                  </button>
                )}
                {box.kind === 'unmerge' && (
                  <button
                    type="button"
                    aria-label="Unmerge: give each step its own line"
                    title="Unmerge: give each step its own line"
                    onClick={() => unmergeNow(box.group)}
                    className="grid size-full place-items-center rounded-full border border-red-300 bg-red-50 text-red-600 shadow-sm transition-colors hover:bg-red-600 hover:text-white"
                  >
                    <Unlink className="size-3" strokeWidth={2.6} />
                  </button>
                )}
                {box.kind === 'detach' && (
                  <button
                    type="button"
                    aria-label="Unmerge: split this branch off into its own line"
                    title="Unmerge: split this branch off into its own line"
                    onClick={() => detachNow(box.child, box.parent)}
                    className="grid size-full place-items-center rounded-full border border-red-300 bg-red-50 text-red-600 shadow-sm transition-colors hover:bg-red-600 hover:text-white"
                  >
                    <Unlink className="size-3" strokeWidth={2.6} />
                  </button>
                )}
                {box.kind === 'merge' && (
                  <button
                    type="button"
                    aria-label="Merge these steps into one line"
                    title="Merge these steps into one line"
                    onClick={() => mergeNow(box.ids)}
                    className="grid size-full place-items-center rounded-full border border-primary/40 bg-primary/10 text-primary shadow-sm transition-colors hover:bg-primary hover:text-white"
                  >
                    <Merge className="size-3 rotate-90" strokeWidth={2.6} />
                  </button>
                )}
                {box.kind === 'node' && (
                  <>
                    <StepCard
                      node={box.node}
                      mine={Boolean(user.team) && box.node.team === user.team}
                      locked={waitingFor(box.node).length > 0}
                      onOpen={() => setOpenId(box.node.id)}
                    />
                    {canEdit && (
                      <MiniPlus
                        className="-top-[14px] left-1/2 -translate-x-1/2"
                        label="Add a step above, with the same deadline"
                        onClick={() =>
                          setAdding({ mode: 'same', from: box.topFrom, above: true })
                        }
                      />
                    )}
                    {box.right && (
                      <MiniPlus
                        className="top-1/2 -right-[14px] -translate-y-1/2"
                        label="Add the next step, with a new deadline"
                        onClick={() => setAdding({ mode: 'new', from: box.node })}
                      />
                    )}
                  </>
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
            className="grid size-10 place-items-center rounded-full text-foreground transition hover:bg-hover"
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
            className="grid size-10 place-items-center rounded-full text-foreground transition hover:bg-hover"
          >
            <Plus className="size-5" />
          </button>
          <button
            type="button"
            aria-label="Reset to 100%"
            title="Reset to 100%"
            onClick={() => setView(null)}
            className="grid size-10 place-items-center rounded-full bg-primary text-white transition hover:opacity-90"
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
        plannedEnd={plannedEnd}
        preview={preview}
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
                  ? [adding.from.deadline, ...adding.joinWith.map((n) => n.deadline)]
                      .sort()
                      .pop()
                  : adding.from?.deadline
              }
              stageDeadline={adding.from?.deadline}
              onSave={async (body) => {
                await api(`${base}/nodes`, {
                  method: 'POST',
                  body: {
                    ...body,
                    ...(adding.from && { from: adding.from.id }),
                    ...(adding.above && { above: true }),
                    ...(adding.joinWith && {
                      joinWith: adding.joinWith.map((n) => n.id),
                    }),
                  },
                });
                setAdding(null);
                await reload();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
