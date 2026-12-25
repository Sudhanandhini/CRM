import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import express from 'express';
import leads from '../src/routes/leads.ts';
import Lead, { LeadActivity } from '../src/models/Lead.ts';
import { captureLead } from '../src/utils/leads.ts';
import { errorHandler } from '../src/middleware/error.ts';

const db = 'crm_duplicates_test_' + new mongoose.Types.ObjectId();
await mongoose.connect('mongodb://127.0.0.1:27017/' + db);
const owner = new mongoose.Types.ObjectId();
const app = express();
app.use((req, res, next) => {
  req.user = { role: req.headers.role || 'admin', _id: owner };
  next();
});
app.use('/leads', leads);
app.use(errorHandler);
const server = app.listen(0, '127.0.0.1');
try {
  const [a, b] = await Lead.create([
    { name: 'First', phone: '+91 90000 00000', email: 'FIRST@example.org', owner, enquiries: 2 },
    { name: 'Second', phone: '9000000000' },
    { name: 'Third', email: 'first@example.org' },
    { name: 'Deleted', phone: '9000000000', deletedAt: new Date(), owner },
    { name: 'Blank', email: '' }, { name: 'Empty', email: '' },
  ]);
  assert.ok(a.leadNo && b.leadNo && a.leadNo !== b.leadNo);
  await LeadActivity.create({ lead: a._id, type: 'reenquiry', title: 'Second visit' });
  async function get(query = '', role = 'admin') {
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/leads/duplicates?' + query, { headers: { role } });
    assert.equal(res.status, 200);
    return res.json();
  }
  const data = await get();
  assert.deepEqual(data.counts, { repeat: 1, mobile: 1, email: 1 });
  assert.equal(data.groups.find(g => g.kind === 'repeat').history[0].title, 'Second visit');
  const match = await get('q=' + b.leadNo);
  assert.deepEqual(match.counts, { mobile: 1 });
  assert.equal(match.groups[0].leads.length, 2);
  assert.equal((await get('kind=email')).groups[0].kind, 'email');
  assert.deepEqual((await get('', 'counsellor')).counts, { repeat: 1 });
  assert.equal(data.all, 3);

  // A merged repeat enquiry appears under the contact that matched, and once under all groups.
  const quiet = { notify: false, welcome: false };
  const capture = input => captureLead({ name: 'Merged', source: 'Website', ...input }, quiet);
  const { lead } = await capture({ phone: '9111111111', email: 'merged@example.org' });
  await capture({ phone: '+91 91111 11111', email: 'other@example.org' });
  const merged = 'q=' + lead.leadNo;
  assert.deepEqual((await get(merged)).counts, { repeat: 1, mobile: 1 });
  await capture({ email: 'MERGED@example.org' });
  const both = await get(merged);
  assert.deepEqual(both.counts, { repeat: 1, mobile: 1, email: 1 });
  assert.equal(both.all, 1);
  assert.deepEqual(both.groups.map(g => g.kind), ['repeat']);
  const byMobile = (await get(merged + '&kind=mobile')).groups[0];
  assert.equal(byMobile.value, '9111111111');
  assert.equal(byMobile.leads[0].enquiries, 3);
  assert.equal(byMobile.history.length, 1);

  // Dates use the last enquiry, in whole India days: 19:00 UTC is already the next day.
  await Lead.updateOne({ _id: lead._id }, { lastEnquiryAt: new Date('2026-03-10T19:00:00Z') });
  assert.equal((await get(merged + '&from=2026-03-11&to=2026-03-11')).all, 1);
  assert.deepEqual((await get(merged + '&to=2026-03-10')).counts, {});
  assert.deepEqual((await get(merged + '&from=2026-03-12')).counts, {});
  const invalid = await fetch('http://127.0.0.1:' + server.address().port + '/leads/duplicates?from=invalid');
  assert.equal(invalid.status, 400);
  console.log('Duplicate grouping, search, visibility and enquiry history passed');
} finally {
  server.close();
  if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
