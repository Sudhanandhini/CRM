import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import express from 'express';
import leads from '../src/routes/leads.ts';
import Lead, { LeadActivity } from '../src/models/Lead.ts';

const db = 'crm_duplicates_test_' + new mongoose.Types.ObjectId();
await mongoose.connect('mongodb://127.0.0.1:27017/' + db);
const owner = new mongoose.Types.ObjectId();
const app = express();
app.use((req, res, next) => {
  req.user = { role: req.headers.role || 'admin', _id: owner };
  next();
});
app.use('/leads', leads);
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
  console.log('Duplicate grouping, search, visibility and enquiry history passed');
} finally {
  server.close();
  if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
