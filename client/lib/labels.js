// Plain-English names for everything the API returns.
export const ROLES = {
  lead: { label: 'Admin', help: 'Manages the project and publishes reports' },
  member: { label: 'Employee', help: 'Sends weekly check-ins and does tasks' },
  approver: { label: 'Approver', help: 'Signs off and reads reports' },
};

// Keys match server/src/services/teams.js.
export const TEAMS = [
  ['hydrogen_cell', 'Hydrogen cell'],
  ['aiml', 'AIML'],
  ['python', 'Python'],
  ['hardware', 'Hardware'],
  ['integration', 'Integration'],
];

// Teams are typed by hand on each step, so an unknown key is shown as it was typed.
export const teamName = (key) => TEAMS.find(([value]) => value === key)?.[1] ?? key ?? '';

// A typed name that matches a preset ("AIML", "hydrogen cell") is stored as that preset's key.
export const teamKey = (typed) => {
  const text = (typed ?? '').trim().toLowerCase();
  return (
    TEAMS.find(([k, label]) => k === text || label.toLowerCase() === text)?.[0] ??
    (typed ?? '').trim()
  );
};

/** "AIML · Engineer", or '' for someone with neither. */
export const teamLine = (person) =>
  [teamName(person.team), person.designation].filter(Boolean).join(' · ');

// Suggestions only: any designation can be typed.
export const DESIGNATIONS = [
  'Team lead',
  'Senior engineer',
  'Engineer',
  'Junior engineer',
  'Technician',
  'Intern',
];

// The roles offered on screen. The admin manages everything.
export const CHOOSABLE_ROLES = ['member', 'lead'];

export const PROJECT_STATUS = {
  draft: { label: 'Draft', tone: 'neutral' },
  pending_signatures: { label: 'Waiting for signatures', tone: 'warn' },
  active: { label: 'Active', tone: 'good' },
  completed: { label: 'Completed', tone: 'neutral' },
};

export const TASK_STATUS = {
  not_started: 'Not started',
  in_progress: 'In progress',
  blocked: 'Blocked',
  done: 'Done',
};

export const HEALTH = {
  on_track: { label: 'On track', tone: 'good' },
  at_risk: { label: 'At risk', tone: 'warn' },
  off_track: { label: 'Off track', tone: 'bad' },
};

export const hasStarted = (meeting) => new Date(meeting.scheduledAt) <= new Date();

export function meetingStatus(meeting) {
  if (meeting.status === 'completed') return { label: 'Done', tone: 'good' };
  if (meeting.status === 'missed') return { label: 'Missed: no minutes', tone: 'bad' };
  if (meeting.status === 'cancelled') return { label: 'Cancelled', tone: 'neutral' };
  if (meeting.status === 'superseded') return { label: 'Replaced', tone: 'neutral' };
  return hasStarted(meeting)
    ? { label: 'Needs minutes', tone: 'warn' }
    : { label: 'Upcoming', tone: 'info' };
}

export const formatDateTime = (value) =>
  new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const formatDay = (value) =>
  new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { dateStyle: 'medium' });
