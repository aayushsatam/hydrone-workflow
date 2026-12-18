// The teams an employee can belong to. Names shown on screen are in
// client/lib/labels.js, under the same keys.
const TEAMS = ['hydrogen_cell', 'aiml', 'python', 'hardware', 'integration'];

// Display names for documents (the app screens use client/lib/labels.js).
const TEAM_NAMES = {
  hydrogen_cell: 'Hydrogen cell',
  aiml: 'AIML',
  python: 'Python',
  hardware: 'Hardware',
  integration: 'Integration',
};

module.exports = { TEAMS, TEAM_NAMES };
