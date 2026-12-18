const { createApp } = require('../app');
const { eq } = require('drizzle-orm');
const { t } = require('../db');
const mailer = require('../services/mailer');
const clock = require('../services/clock');
const workflow = require('../services/workflow');
const { useDb, makeProject, patch } = require('./helpers');

useDb();
const app = createApp();

async function setup() {
  const ctx = await makeProject(app, { deadline: '2099-12-31' });
  return ctx;
}
const node = (extra = {}) => ({
  team: 'aiml',
  title: 'Train the model',
  details: 'Use the March data',
  tasks: ['Clean data', 'Run training'],
  mode: 'new',
  deadline: '2099-03-01',
  ...extra,
});
const list = async (user, url) =>
  (await user.agent.get(`${url}/workflow`).expect(200)).body.nodes;

describe('workflow', () => {
  const post = (user, url, body) => user.agent.post(`${url}/workflow/nodes`).send(body);
  const edit = (user, url, id, body) =>
    user.agent.patch(`${url}/workflow/nodes/${id}`).send(body);
  const delay = (user, url, id, body) =>
    user.agent.post(`${url}/workflow/nodes/${id}/delay`).send(body);

  it('grows routes: a step beside another shares its deadline, a new one comes after it', async () => {
    const { lead, url } = await setup();
    await post(lead, url, node({ mode: 'same' })).expect(400); // nothing to sit beside yet
    const first = (await post(lead, url, node()).expect(201)).body.node;
    await post(lead, url, node({ mode: 'new', deadline: '2099-04-01' })).expect(400); // after which step?
    // Beside the first step: same deadline, whatever is sent.
    const beside = (
      await post(
        lead,
        url,
        node({
          mode: 'same',
          from: first._id,
          team: 'hardware',
          title: 'Build the rig',
          deadline: undefined,
        }),
      ).expect(201)
    ).body.node;
    expect(beside.deadline).toBe('2099-03-01');
    expect(beside.parentId).toBeNull();
    // A step after one needs a later date than it.
    await post(lead, url, node({ from: first._id, deadline: '2099-03-01' })).expect(400);
    const after = (
      await post(
        lead,
        url,
        node({
          from: first._id,
          team: 'integration',
          title: 'Put it together',
          deadline: '2099-04-01',
        }),
      ).expect(201)
    ).body.node;
    expect(after.parentId).toBe(first._id);
    // Each route goes on by itself: the other first step gets its own next step.
    const second = (
      await post(
        lead,
        url,
        node({
          from: beside._id,
          team: 'python',
          title: 'Test the rig',
          deadline: '2099-03-20',
        }),
      ).expect(201)
    ).body.node;
    expect(second.parentId).toBe(beside._id);
    const nodes = await list(lead, url);
    expect(nodes.map((n) => [n.stage, n.team])).toEqual([
      [0, 'aiml'],
      [0, 'hardware'],
      [1, 'integration'],
      [1, 'python'],
    ]);
    expect(nodes[0].tasks).toEqual([
      { text: 'Clean data', done: false },
      { text: 'Run training', done: false },
    ]);
  });

  it('lets the whole team read it but only the admin change it', async () => {
    const { lead, member, approver, url } = await setup();
    await post(lead, url, node()).expect(201);
    expect(await list(member, url)).toHaveLength(1);
    expect(await list(approver, url)).toHaveLength(1);
    await post(member, url, node()).expect(403);
    const [{ _id }] = await list(lead, url);
    await edit(member, url, _id, { status: 'done' }).expect(403);
    await member.agent.delete(`${url}/workflow/nodes/${_id}`).expect(403);
  });

  it('moves a step and its route together, and reconnects the route when a step is deleted', async () => {
    const { lead, url } = await setup();
    const a = (await post(lead, url, node()).expect(201)).body.node;
    const b = (
      await post(lead, url, node({ from: a._id, team: 'python', deadline: '2099-05-01' }))
    ).body.node;
    const c = (
      await post(
        lead,
        url,
        node({ from: b._id, team: 'hardware', deadline: '2099-06-01' }),
      )
    ).body.node;
    await edit(lead, url, b._id, { deadline: '2099-03-01' }).expect(400); // not after the step before it
    await edit(lead, url, b._id, {
      deadline: '2099-05-11',
    }).expect(200);
    expect((await list(lead, url)).map((n) => n.deadline)).toEqual([
      '2099-03-01',
      '2099-05-11',
      '2099-06-11', // the step after it keeps its gap
    ]);
    await lead.agent.delete(`${url}/workflow/nodes/${b._id}`).expect(204);
    const left = await list(lead, url);
    expect(left.map((n) => [n._id, n.stage, n.parentId])).toEqual([
      [a._id, 0, null],
      [c._id, 1, a._id],
    ]);
  });

  it('pushes only the delayed route back, and stretches the project end to match', async () => {
    const { lead, member, url } = await setup();
    await patch(t.users, eq(t.users.id, member.id), { team: 'hardware' });
    const a = (await post(lead, url, node({ deadline: '2099-12-20' }))).body.node;
    const b = (
      await post(
        lead,
        url,
        node({ from: a._id, team: 'hardware', title: 'Build', deadline: '2099-12-28' }),
      )
    ).body.node;
    const side = (
      await post(
        lead,
        url,
        node({ mode: 'same', from: a._id, team: 'python', title: 'Side' }),
      )
    ).body.node;
    const send = jest.spyOn(mailer, 'send').mockResolvedValue();
    await delay(member, url, a._id, { days: 2 }).expect(403);
    await delay(lead, url, a._id, { days: 0 }).expect(400);
    const res = await delay(lead, url, a._id, {
      days: 6,
      reason: 'Parts arrived late',
    }).expect(200);
    expect(res.body.nodes.map((n) => [n.deadline, n.delayedDays])).toEqual([
      ['2099-12-26', 6],
      ['2099-12-20', 0],
      ['2100-01-03', 0],
    ]);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: member.email }));
    send.mockRestore();
    // Planned for 31 Dec; six days late means the project ends 6 Jan.
    const end = async () =>
      (await lead.agent.get(`${url}/workflow`).expect(200)).body.projectDeadline;
    expect(await end()).toBe('2100-01-06');
    // A delay on a route that is not the longest does not move the end, only its own steps.
    await delay(lead, url, side._id, { days: 1 }).expect(200);
    expect(await end()).toBe('2100-01-06');
    expect((await list(lead, url))[1].deadline).toBe('2099-12-21');
    // Ahead of schedule takes days off, but never past the step before it.
    await delay(lead, url, b._id, { days: -3 }).expect(200);
    await delay(lead, url, b._id, { days: -30 }).expect(400);
    await edit(lead, url, a._id, { status: 'done' }).expect(200);
    await edit(lead, url, b._id, { status: 'done' }).expect(200);
    await delay(lead, url, b._id, { days: 1 }).expect(409);
  });

  it('joins two routes into one step that follows both, and keeps its dates sensible', async () => {
    const { lead, url } = await setup();
    const a = (await post(lead, url, node({ deadline: '2099-03-01' }))).body.node;
    const b = (
      await post(
        lead,
        url,
        node({ mode: 'same', from: a._id, team: 'python', title: 'Side' }),
      )
    ).body.node;
    await post(
      lead,
      url,
      node({ from: a._id, joinWith: a._id, deadline: '2099-04-01' }),
    ).expect(400);
    await post(
      lead,
      url,
      node({ from: a._id, joinWith: b._id, deadline: '2099-03-01' }),
    ).expect(400);
    const joined = (
      await post(
        lead,
        url,
        node({
          from: a._id,
          joinWith: b._id,
          team: 'integration',
          title: 'Together',
          deadline: '2099-04-01',
        }),
      ).expect(201)
    ).body.node;
    expect(joined.parentId).toBe(a._id);
    expect(joined.joinParentIds).toEqual([b._id]);
    expect(joined.stage).toBe(1);
    const dates = async () => (await list(lead, url)).map((n) => n.deadline);
    // Delaying one of the two routes pushes the joined step; the other route stays put.
    await delay(lead, url, b._id, { days: 10 }).expect(200);
    expect(await dates()).toEqual(['2099-03-01', '2099-03-11', '2099-04-11']);
    // It keeps its gap after the route that moved, so it moves with it too.
    await delay(lead, url, a._id, { days: 2 }).expect(200);
    expect(await dates()).toEqual(['2099-03-03', '2099-03-11', '2099-04-13']);
    // Deleting one route's step leaves the joined step following the other.
    await lead.agent.delete(`${url}/workflow/nodes/${a._id}`).expect(204);
    const left = await list(lead, url);
    expect(left.map((n) => [n.parentId, n.joinParentIds])).toEqual([
      [null, []],
      [b._id, []],
    ]);
  });

  it('locks a step until the steps before it are done, and holds it by the latest finish', async () => {
    const { lead, url } = await setup();
    const a = (await post(lead, url, node({ deadline: '2099-03-10' }))).body.node;
    const s = (
      await post(
        lead,
        url,
        node({ mode: 'same', from: a._id, team: 'python', title: 'Side' }),
      )
    ).body.node;
    const m = (
      await post(
        lead,
        url,
        node({
          from: a._id,
          joinWith: s._id,
          team: 'integration',
          title: 'Together',
          deadline: '2099-04-10',
        }),
      )
    ).body.node;
    // Nothing on the joined step moves while the steps leading in are open.
    await edit(lead, url, m._id, { status: 'in_progress' }).expect(409);
    await edit(lead, url, m._id, { tasks: [{ text: 'x', done: true }] }).expect(409);
    await edit(lead, url, m._id, { title: 'Together now' }).expect(200); // wording is fine
    // One finishes early: the joined step is still locked, and nothing shifts.
    clock.set(new Date('2099-03-05T09:00:00Z'));
    await edit(lead, url, s._id, { status: 'done' }).expect(200);
    await edit(lead, url, m._id, { status: 'in_progress' }).expect(409);
    expect((await list(lead, url)).map((n) => n.deadline)).toEqual([
      '2099-03-10',
      '2099-03-10',
      '2099-04-10',
    ]);
    // The other finishes late: the joined step keeps its gap after that real finish.
    clock.set(new Date('2099-03-14T09:00:00Z'));
    await edit(lead, url, a._id, { status: 'done' }).expect(200);
    expect((await list(lead, url)).map((n) => [n.deadline, n.delayedDays])).toEqual([
      ['2099-03-14', 4],
      ['2099-03-10', 0],
      ['2099-04-14', 0],
    ]);
    await edit(lead, url, m._id, { status: 'in_progress' }).expect(200);
  });

  it("lets a team lead edit their own team's steps, but not move or delete them", async () => {
    const { lead, member, approver, url } = await setup();
    await patch(t.users, eq(t.users.id, member.id), {
      team: 'aiml',
      designation: 'Team lead',
    });
    await patch(t.users, eq(t.users.id, approver.id), {
      team: 'aiml',
      designation: 'Engineer',
    });
    const mine = (await post(lead, url, node()).expect(201)).body.node;
    const other = (
      await post(
        lead,
        url,
        node({
          from: mine._id,
          team: 'hardware',
          title: 'Build',
          deadline: '2099-04-01',
        }),
      )
    ).body.node;
    await edit(member, url, mine._id, {
      title: 'Train it well',
      status: 'in_progress',
    }).expect(200);
    await edit(member, url, mine._id, {
      tasks: [{ text: 'Clean data', done: true }],
    }).expect(200);
    await edit(member, url, mine._id, { deadline: '2099-03-05' }).expect(403);
    await edit(member, url, mine._id, { team: 'python' }).expect(403);
    await edit(member, url, other._id, { title: 'Nope' }).expect(403); // another team's step
    await edit(approver, url, mine._id, { title: 'Nope' }).expect(403); // not a lead
    await member.agent.delete(`${url}/workflow/nodes/${mine._id}`).expect(403);
    await delay(member, url, mine._id, { days: 1 }).expect(403);
    expect((await list(lead, url))[0].title).toBe('Train it well');
  });

  it('reminds the right team once a day about steps that are near or late', async () => {
    const { lead, member, approver, url } = await setup();
    await patch(t.users, eq(t.users.id, member.id), { team: 'aiml' });
    await patch(t.users, eq(t.users.id, approver.id), { team: 'python' });
    await lead.agent
      .post(`${url}/workflow/nodes`)
      .send(node({ deadline: '2099-03-01' }))
      .expect(201);
    const send = jest.spyOn(mailer, 'send').mockResolvedValue();
    clock.set(new Date('2099-02-27T08:00:00Z')); // two days before
    expect(await workflow.remindDueSteps()).toBe(1);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: member.email,
        subject: expect.stringContaining('Train the model'),
      }),
    );
    expect(await workflow.remindDueSteps()).toBe(0); // same day: nothing again
    clock.set(new Date('2099-03-02T08:00:00Z')); // a day late
    expect(await workflow.remindDueSteps()).toBe(1);
    send.mockRestore();
  });
});
