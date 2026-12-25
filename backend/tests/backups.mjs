import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import mongoose from 'mongoose';
import backups from '../src/routes/backups.ts';
import { ensureDailyBackup, history, storage, backupDay } from '../src/utils/backups.ts';
import { unpackBackup } from '../src/utils/unpackBackup.ts';
import { signToken } from '../src/middleware/auth.ts';
import { errorHandler } from '../src/middleware/error.ts';

process.env.JWT_SECRET = randomBytes(32).toString('hex');
const key = process.env.BACKUP_KEY = randomBytes(32).toString('hex');
const dir = process.env.BACKUP_DIR = await mkdtemp(join(tmpdir(), 'crm-backups-'));
await mongoose.connect('mongodb://127.0.0.1:27017/test_backup_' + new mongoose.Types.ObjectId());
const app = express();
app.use('/backups', backups);
app.use(errorHandler);
const server = app.listen(0, '127.0.0.1');
try {
  const db = mongoose.connection.db;
  const { insertedIds } = await db.collection('users').insertMany(['admin', 'manager'].map(role => ({ active: true, role, email: role + '@example.org' })));
  const example = { name: 'Private data', created: new Date(), _id: new mongoose.Types.ObjectId() };
  await db.collection('leads').insertOne(example);
  await db.collection('leads').createIndex({ name: 1 });
  const day = n => Date.UTC(2026, 0, n - 1, 18, 30);
  assert.equal(backupDay(day(1) - 1), '2025-12-31');
  for (let n = 1; n <= 7; n++) await ensureDailyBackup(day(n));
  assert.equal((await history()).length, 7);
  process.env.BACKUP_KEY = randomBytes(32).toString('hex');
  await assert.rejects(ensureDailyBackup(day(8)));
  assert.equal((await history()).at(-1).day, '2026-01-01');
  process.env.BACKUP_KEY = key;
  for (const n of [8, 9]) {
    await Promise.all([ensureDailyBackup(day(n)), ensureDailyBackup(day(n))]);
    const list = await history();
    assert.equal(list.length, 7);
    assert.equal(list.at(-1).day, backupDay(day(n - 6)));
  }
  const request = (path, id) => fetch('http://127.0.0.1:' + server.address().port + '/backups' + path, {
    headers: id ? { authorization: 'Bearer ' + signToken(id) } : {},
  });
  assert.equal((await request('')).status, 401);
  assert.equal((await request('/2026-01-09', insertedIds[1])).status, 403);
  assert.equal((await request('/2026-01-01', insertedIds[0])).status, 404);
  const res = await request('/2026-01-09', insertedIds[0]);
  assert.equal(res.status, 200);
  const bytes = Buffer.from(await res.arrayBuffer());
  const path = join(storage(), '2026-01-09.vqbackup');
  assert.deepEqual(bytes, await readFile(path));
  assert.ok(!bytes.includes('Private data'));
  await unpackBackup(path, join(dir, 'output'));
  const doc = mongoose.mongo.BSON.deserialize(await readFile(join(dir, 'output', 'leads.bson')));
  assert.deepEqual(doc, example);
  assert.ok(JSON.parse(await readFile(join(dir, 'output', 'leads.metadata.json'))).indexes.some(i => i.name === 'name_1'));
  bytes[20] ^= 1;
  await writeFile(join(dir, 'bad'), bytes);
  await assert.rejects(unpackBackup(join(dir, 'bad'), join(dir, 'bad-output')));
  console.log('Day 8/9 rotation, failed run, admin access and encrypted BSON recovery passed');
} finally {
  server.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await rm(dir, { recursive: true, force: true });
}
