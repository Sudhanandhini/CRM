import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import leads from '../src/routes/leads.ts';
import Lead, { LeadActivity } from '../src/models/Lead.ts';
import Application from '../src/models/Application.ts';
import { leadHandlers } from '../src/utils/leadReports.ts';
import { nextOwner } from '../src/utils/leads.ts';
import User from '../src/models/User.ts';

const db = 'crm_sections_test_' + new mongoose.Types.ObjectId();
await mongoose.connect('mongodb://127.0.0.1:27017/' + db);
const owner = new mongoose.Types.ObjectId();
const app = express();
app.use(express.json());
app.use((req, res, next) => {
  req.user = { role: req.headers.role || 'admin', _id: owner };
  next();
});
app.use('/leads', leads);
app.use((err, req, res, next) => res.status(err.status || err.statusCode || 500).send(err.message));
const server = app.listen(0, '127.0.0.1');
try {
  async function request(path, role = 'admin', body, status = 200) {
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/leads/' + path, {
      method: body ? 'PUT' : 'GET', headers: { role, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const text = await res.text();
    assert.equal(res.status, status, text.slice(0, 200));
    if (status === 200) return JSON.parse(text);
  }
  const now = new Date();
  const rows = await Lead.create([
    { name: 'Assigned', source: 'Website', owner },
    { name: 'Unassigned', source: 'Direct' },
    { name: 'Archived', source: 'Website', owner, deletedAt: now },
  ]);
  for (const lead of rows) {
    await LeadActivity.create({ lead: lead._id, user: owner, type: 'followup', title: 'Call', dueAt: new Date(now - 60000) });
    await LeadActivity.create({ lead: lead._id, user: owner, type: 'call', title: 'Called' });
    await Application.create({ lead: lead._id, token: String(lead._id), name: lead.name, phone: '123', email: 'test@example.org',
      fee: 100, payment: { status: 'paid', paidAt: now } });
  }
  await Lead.insertMany(Array.from({ length: 101 }, () => ({
    name: 'Idle', stage: 'Hot', lastActivityAt: new Date(now - 30 * 86400000),
  })));
  await LeadActivity.create({ lead: rows[0]._id, user: owner, type: 'followup', title: 'Review',
    body: 'Check documents', dueAt: new Date(now.getTime() + 2 * 86400000) });
  const pending = await request('pending');
  assert.equal((await request('?untouched=true')).total, pending.counts.untouched);
  assert.equal((await request('?untouched=true', 'counsellor')).total, 1);
  await Lead.updateOne({ _id: rows[0]._id }, { firstContactAt: now });
  assert.equal((await request('?untouched=true&q=Assigned', 'counsellor')).total, 0);
  await Lead.updateOne({ _id: rows[0]._id }, { $unset: { firstContactAt: 1 } });
  assert.equal(pending.counts.upcoming, 1);
  assert.equal(pending.upcoming[0].body, 'Check documents');
  assert.equal(pending.untouched.find(l => l.name === 'Assigned').openTasks, 2);
  assert.equal(pending.counts.idle, 101);
  assert.equal(pending.idle.length, 100);
  assert.equal(pending.counts.overdue, 2);
  assert.equal(pending.byOwner.find(o => !o._id).overdue, 1);
  const mine = await request('pending', 'counsellor');
  assert.equal(mine.counts.overdue, 1);
  assert.equal(mine.overdue[0].lead.leadNo, rows[0].leadNo);
  assert.equal(mine.untouched[0].nextTask.title, 'Call');
  await request('followups/' + mine.overdue[0]._id, 'counsellor', { done: true, outcome: 'Done' });
  assert.equal((await request('pending')).counts.overdue, 1);
  const updated = await request('pending', 'counsellor');
  assert.equal(updated.untouched[0].nextTask.body, 'Check documents');
  assert.equal(updated.untouched[0].openTasks, 1);
  const analytics = await request('analytics?source=Website');
  assert.equal(analytics.total, 1);
  assert.equal(analytics.owners[0].calls, 1);
  assert.equal(analytics.owners[0].followUpsDone, 1);
  assert.equal(analytics.revenue.amount, 100);
  assert.equal((await request('analytics')).revenue.amount, 200);
  assert.equal((await request('analytics', 'counsellor')).revenue.amount, 100);
  await request('analytics?from=2026-02-02&to=2026-01-01', 'admin', undefined, 400);
  const req = { user: { role: 'admin' }, query: { source: 'Website' } };
  assert.equal((await leadHandlers['lead-owners'](req)).rows[0].calls, 1);
  assert.equal((await leadHandlers['lead-sources'](req)).rows.length, 1);
  const cfg = await request('config');
  await request('config', 'counsellor', { noActivityDays: 3 }, 403);
  await request('config', 'admin', { noActivityDays: 0 }, 400);
  await request('config', 'admin', { stages: [...cfg.stages, cfg.stages[0]] }, 400);
  cfg.stages[0].subStages = ['First', ' Second ', ''];
  const saved = await request('config', 'admin', { stages: cfg.stages, noActivityDays: 4 });
  assert.deepEqual(saved.stages[0].subStages, ['First', 'Second']);
  assert.equal((await request('config')).noActivityDays, 4);
  const people = await User.create(['One', 'Two', 'Three'].map(name => ({
    name, email: name + '@example.org', role: 'counsellor', password: String(new mongoose.Types.ObjectId()),
  })));
  const owners = people.map(person => ({ user: String(person._id), active: true }));
  const rule = { field: 'course', value: ' MBA ', owners: [owners[1].user, owners[2].user] };
  await request('config', 'admin', { owners, rules: [{ ...rule, owners: [] }] }, 400);
  await request('config', 'admin', { owners, rules: [{ ...rule, value: '  ' }] }, 400);
  const updatedRules = await request('config', 'admin', { owners, rules: [rule] });
  assert.equal(updatedRules.rules[0].value, 'MBA');
  assert.ok(updatedRules.rules[0]._id);
  assert.equal(String(await nextOwner({ course: ' mba ' })), owners[1].user);
  assert.equal(String(await nextOwner({ course: 'MBA' })), owners[2].user);
  assert.equal(String(await nextOwner({ course: 'BCA' })), owners[0].user);
  owners[1].active = false;
  await request('config', 'admin', { owners, rules: updatedRules.rules });
  assert.equal(String(await nextOwner({ course: 'MBA' })), owners[2].user);
  console.log('Pending, analytics, source exports and settings checks passed');
} finally {
  server.close();
  if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
