const { Router } = require('express');
const { requireProjectRole } = require('../middleware/auth');
const { parse } = require('../services/http');
const service = require('../services/workflow');
const { canView } = require('./projects');

// Mounted under /api/projects/:projectId (after requireAuth).
const router = Router({ mergeParams: true });
const leadOnly = requireProjectRole(['lead']);

const present = (n) => ({ ...n, _id: n.id });

// Anyone on the project may look; only its admin changes it.
router.get('/workflow', canView, async (req, res) => {
  const project = await service.loadProject(req.params.projectId);
  const nodes = await service.listNodes(req.params.projectId);
  const totals = service.delayTotals(nodes);
  res.json({
    nodes: nodes.map((n) => ({ ...present(n), delayTotal: totals.get(n.id) ?? 0 })),
    // The planned end, and how many days the flow is behind it.
    projectDeadline: project.deadline,
    projectDelay: service.projectDelay(nodes),
  });
});

router.post('/workflow/nodes', leadOnly, async (req, res) => {
  const input = parse(service.createSchema, req.body);
  const project = await service.loadProject(req.params.projectId);
  const node = await service.addNode(project, req.user, input);
  res.status(201).json({ node: present(node) });
});

// The admin edits anything; a team lead (set in the Employees section) works on their own
// team's steps. The service decides which, so any project member gets this far.
router.patch('/workflow/nodes/:nodeId', canView, async (req, res) => {
  const input = parse(service.updateSchema, req.body);
  const project = await service.loadProject(req.params.projectId);
  const admin = req.membership?.projectRole === 'lead';
  const node = await service.updateNode(project, req.params.nodeId, input, {
    admin,
    user: req.user,
  });
  res.json({ node: present(node) });
});

router.post('/workflow/nodes/:nodeId/delay', leadOnly, async (req, res) => {
  const input = parse(service.delaySchema, req.body);
  const project = await service.loadProject(req.params.projectId);
  const nodes = await service.delayNode(project, req.params.nodeId, input);
  res.json({ nodes: nodes.map(present) });
});

router.post('/workflow/nodes/:nodeId/unjoin', leadOnly, async (req, res) => {
  const input = parse(service.unjoinSchema, req.body);
  const project = await service.loadProject(req.params.projectId);
  const nodes = await service.unjoinNode(project, req.params.nodeId, input);
  res.json({ nodes: nodes.map(present) });
});

router.post('/workflow/nodes/:nodeId/attach', leadOnly, async (req, res) => {
  const input = parse(service.attachSchema, req.body);
  const project = await service.loadProject(req.params.projectId);
  const nodes = await service.attachNode(project, req.params.nodeId, input);
  res.json({ nodes: nodes.map(present) });
});

router.post('/workflow/merge', leadOnly, async (req, res) => {
  const input = parse(service.mergeSchema, req.body);
  const project = await service.loadProject(req.params.projectId);
  const nodes = await service.mergeNodes(project, input);
  res.json({ nodes: nodes.map(present) });
});

router.post('/workflow/unmerge', leadOnly, async (req, res) => {
  const input = parse(service.unmergeSchema, req.body);
  const project = await service.loadProject(req.params.projectId);
  const nodes = await service.unmergeNodes(project, input);
  res.json({ nodes: nodes.map(present) });
});

router.delete('/workflow/nodes/:nodeId', leadOnly, async (req, res) => {
  const project = await service.loadProject(req.params.projectId);
  await service.removeNode(project, req.params.nodeId);
  res.status(204).end();
});

module.exports = router;
