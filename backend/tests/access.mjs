// Run with node --import tsx --test tests/access.mjs against a local MongoDB server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { grant, protect } from '../src/middleware/auth.ts';
import { audit } from '../src/middleware/audit.ts';
import { errorHandler } from '../src/middleware/error.ts';
import auth from '../src/routes/auth.ts';
import backups from '../src/routes/backups.ts';
import users from '../src/routes/users.ts';
import applications from '../src/routes/applications.ts';
import documents from '../src/routes/documents.ts';
import leads from '../src/routes/leads.ts';
import notifications from '../src/routes/notifications.ts';
import permissions from '../src/routes/permissions.ts';
import queries from '../src/routes/queries.ts';
import reports from '../src/routes/reports.ts';
import security from '../src/routes/security.ts';
import student from '../src/routes/student.ts';
import AuditLog from '../src/models/AuditLog.ts';
import Application from '../src/models/Application.ts';
import Lead, { LeadActivity } from '../src/models/Lead.ts';
import { Folder, DocFile } from '../src/models/Document.ts';
import { Notification } from '../src/models/Messaging.ts';
import Settings from '../src/models/Settings.ts';
import Student from '../src/models/Student.ts';
import User from '../src/models/User.ts';

test('access control and security log', async t => {
  Object.assign(process.env, { NODE_ENV: 'development', JWT_SECRET: randomUUID(), SMTP_HOST: '', SMS_API_URL: '', STUDENT_GMAIL_USER: '', STUDENT_GMAIL_PASS: '' });
  const db = 'access_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:27017/' + db, { serverSelectionTimeoutMS: 4000 });
  const app = express();
  app.use(express.json());
  app.use('/api', audit);
  const staff = { users, leads, applications, documents, notifications, permissions, reports };
  app.use('/api/auth/login', (req, res, next) => (req.get('x-limit') ? strict : (_a, _b, n) => n())(req, res, next));
  const strict = rateLimit({ windowMs: 60000, limit: 2, skipSuccessfulRequests: true, validate: false });
  app.use('/api/auth', auth);
  app.use('/api/student', student);
  app.use('/api/queries', queries);
  app.use('/api/backups', backups);
  app.use('/api/security', security);
  const SECTION = { applications: 'formdesk' };
  for (const [name, router] of Object.entries(staff)) app.use('/api/' + name, protect, grant(SECTION[name] || name), router);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    server.close();
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const send = async (method, path, headers = {}, body) => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, { method,
      headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    const text = await response.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: response.status, data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const browser = { 'X-CRM-Request': '1' };
  const password = randomUUID();
  const login = async (email, pass = password) => {
    const r = await send('POST', 'auth/login', browser, { email, password: pass });
    assert.equal(r.status, 200);
    return { headers: { ...browser, cookie: r.cookie }, user: r.data.user };
  };
  const make = (name, role) => User.create({ name, role, email: name.toLowerCase() + '@example.org', password });
  const [root, one, two] = [await make('Root', 'admin'), await make('One', 'counsellor'), await make('Two', 'counsellor')];
  await make('Money', 'accounts');
  const admin = (await login('root@example.org')).headers;
  const other = (await login('two@example.org')).headers;
  const accounts = (await login('money@example.org')).headers;
  const eventually = async (check) => { for (let i = 0; i < 40; i++) { const v = await check(); if (v) return v; await new Promise(r => setTimeout(r, 50)); } assert.fail('not logged'); };

  await t.test('nothing opens without signing in', async () => {
    const id = String(new mongoose.Types.ObjectId());
    let checked = 0;
    for (const [name, router] of Object.entries({ ...staff, backups, security, queries, student })) {
      for (const layer of router.stack.filter(l => l.route)) for (const path of [layer.route.path].flat()) for (const method of Object.keys(layer.route.methods)) {
        if (name === 'student' && path === '/login') continue;
        const url = name + path.replace(/:\w+/g, id);
        const r = await send(method.toUpperCase(), url, browser, method === 'get' ? undefined : {});
        assert.equal(r.status, 401, method + ' ' + url + ' returned ' + r.status);
        checked++;
      }
    }
    assert.ok(checked > 60, 'only ' + checked + ' routes found');
  });

  await t.test('a counsellor cannot reach another counsellor\'s student', async () => {
    const lead = await Lead.create({ name: 'Private Student', phone: '9876500011', email: 'private@example.org', source: 'Website', owner: one._id });
    const folder = await Folder.create({ name: 'Private', lead: lead._id });
    const file = await DocFile.create({ folder: folder._id, name: 'a.pdf', path: '/uploads/' + 'a'.repeat(24) + '.pdf' });
    const task = await LeadActivity.create({ lead: lead._id, type: 'followup', title: 'Call', dueAt: new Date() });
    const query = await LeadActivity.create({ lead: lead._id, type: 'note', title: 'Q', meta: { event: 'studentQuery', attachment: { name: 'a.pdf', path: file.path } } });
    const form = await Application.create({ token: randomUUID(), lead: lead._id, name: 'Private Student', email: 'private@example.org', phone: '9876500011', status: 'submitted' });
    const L = 'leads/' + lead._id;
    for (const [method, path, body] of [
      ['GET', L], ['PUT', L, { name: 'Taken' }], ['PUT', L + '/stage', { stage: 'Lost', remark: 'x' }], ['PUT', L + '/owner', { owner: String(two._id) }],
      ['POST', L + '/activities', { type: 'note', body: 'x' }], ['POST', L + '/followups', { title: 'x', dueAt: new Date(Date.now() + 9e6) }],
      ['PUT', 'leads/followups/' + task._id, { done: true }], ['POST', L + '/email', { subject: 'x', body: 'x' }], ['POST', L + '/sms', { message: 'x' }],
      ['POST', L + '/application-link', {}], ['DELETE', L], ['GET', L + '/queries/' + query._id + '/attachment'], ['GET', 'queries/' + query._id + '/attachment'],
      ['GET', 'documents/lead/' + lead._id], ['GET', 'documents/files/' + file._id + '/download'], ['DELETE', 'documents/files/' + file._id],
      ['GET', 'documents/folders?parent=' + folder._id], ['PUT', 'documents/folders/' + folder._id, { name: 'x' }],
      ['GET', 'applications/' + form._id], ['GET', 'applications'], ['GET', 'leads/export'], ['GET', 'applications/export'],
      ['GET', 'users'], ['POST', 'users', { name: 'X', role: 'admin' }], ['PUT', 'users/' + two._id, { role: 'admin' }],
      ['PUT', 'permissions', {}], ['GET', 'backups'], ['GET', 'security'], ['POST', 'security/sign-out'], ['GET', 'reports/applications'],
    ]) {
      const r = await send(method, path, other, body);
      assert.ok([403, 404].includes(r.status), method + ' ' + path + ' returned ' + r.status);
      assert.ok(!JSON.stringify(r.data).includes('private@example.org'));
    }
    const list = await send('GET', 'leads', other);
    assert.equal(list.data.items.length, 0);
    await send('POST', 'leads/bulk', other, { ids: [String(lead._id)], action: 'delete' });
    const after = await Lead.findById(lead._id).lean();
    assert.deepEqual([after.name, String(after.owner), after.deletedAt], ['Private Student', String(one._id), null]);
    assert.equal((await User.findById(two._id)).role, 'counsellor');
    assert.equal((await send('GET', L, accounts)).status, 403);

    const opened = await send('GET', L, admin);
    assert.equal(opened.status, 200);
    await send('GET', L, admin);
    await eventually(() => AuditLog.exists({ kind: 'view', user: root._id }));
    assert.ok(await AuditLog.exists({ kind: 'refused', user: two._id }));
    await new Promise(r => setTimeout(r, 200));
    assert.equal(await AuditLog.countDocuments({ kind: 'view', target: '/api/' + L }), 1, 'reopening within ten minutes is one entry');
    const log = await send('GET', 'security?kind=view', admin);
    assert.equal(log.data.items[0].about, 'Private Student');
    assert.equal(log.data.total, 1);
  });

  await t.test('sign-ins, exports and attacks are logged without passwords', async () => {
    assert.equal((await send('GET', 'leads/export', admin)).status, 200);
    await eventually(() => AuditLog.exists({ kind: 'export', action: /leads/ }));
    const limited = { ...browser, 'x-limit': '1' };
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await send('POST', 'auth/login', limited, { email: 'one@example.org', password: 'Secret-guess' })).status);
    assert.deepEqual(statuses, [401, 401, 429, 429, 429, 429]);
    await eventually(() => Notification.exists({ user: root._id, title: 'Repeated wrong passwords' }));
    await new Promise(r => setTimeout(r, 200));
    assert.equal(await AuditLog.countDocuments({ action: /^Blocked/ }), 1);
    assert.equal(await Notification.countDocuments({ title: 'Repeated wrong passwords' }), 1);
    await send('POST', 'auth/login', browser, { email: 'MyRealPassword', password: 'Secret-guess' });
    await eventually(() => AuditLog.exists({ kind: 'failed', who: 'Unknown' }));
    const text = JSON.stringify(await AuditLog.find().lean());
    for (const secret of ['Secret-guess', 'MyRealPassword'.toLowerCase(), password]) assert.ok(!text.toLowerCase().includes(secret.toLowerCase()));
    assert.ok(await AuditLog.exists({ kind: 'signin', user: root._id, role: 'admin' }));
  });

  await t.test('a new Super Admin alerts the existing ones', async () => {
    assert.equal((await send('POST', 'users', admin, { name: 'Second', email: 'second@example.org', role: 'admin', password: randomUUID() })).status, 201);
    await eventually(() => Notification.exists({ user: root._id, title: 'New Super Admin account' }));
  });

  await t.test('backups and security open only to a role they are granted to, one section at a time', async () => {
    const status = async (path, who) => (await send('GET', path, who)).status;
    for (const [section, locked] of [['security', 'backups'], ['backups', 'security']]) {
      assert.equal((await send('PUT', 'permissions', admin, { counsellor: [section] })).status, 200);
      assert.equal(await status(section, other), 200);
      assert.equal(await status(locked, other), 403);
      assert.equal(await status(section, accounts), 403);
      assert.equal(await status('permissions', other), 403);
    }
    assert.equal((await send('PUT', 'permissions', admin, { counsellor: [] })).status, 200);
    assert.equal(await status('backups', other), 403);
    assert.equal(await status('security', other), 403);
  });

  await t.test('demo passwords only open the password page on a live site', async () => {
    await User.create({ name: 'Demo', role: 'manager', email: 'demo@example.org', password: 'Manager@123' });
    const dev = await login('demo@example.org', 'Manager@123');
    assert.equal((await send('GET', 'leads', dev.headers)).status, 200); // development keeps working
    process.env.NODE_ENV = 'production';
    try {
      const live = await login('demo@example.org', 'Manager@123');
      assert.equal(live.user.mustChangePassword, true);
      assert.equal((await send('GET', 'auth/me', live.headers)).data.mustChangePassword, true);
      assert.equal((await send('GET', 'leads', live.headers)).status, 403);
      const changed = await send('PUT', 'auth/password', live.headers, { currentPassword: 'Manager@123', newPassword: password });
      assert.equal(changed.status, 200);
      const renewed = { ...browser, cookie: changed.cookie };
      assert.equal((await send('GET', 'leads', renewed)).status, 200);
      assert.equal((await send('GET', 'leads', live.headers)).status, 401);
    } finally { process.env.NODE_ENV = 'development'; }
  });

  await t.test('sign everyone else out', async () => {
    const key = randomUUID();
    const lead = await Lead.create({ name: 'Portal Student', phone: '9876500012', email: 'portal@example.org', source: 'Website' });
    await Student.create({ lead: lead._id, email: 'portal@example.org', phone: '9876500012', password: 'x', session: createHash('sha256').update(key).digest('hex'), sessionUntil: new Date(Date.now() + 9e5) });
    assert.equal((await send('GET', 'student/me', { 'x-student-session': key })).status, 200);
    assert.equal((await send('POST', 'security/sign-out', admin, {})).status, 200);
    assert.equal((await send('GET', 'student/me', { 'x-student-session': key })).status, 401);
    assert.equal((await send('GET', 'leads', other)).status, 401);
    assert.equal((await send('GET', 'leads', admin)).status, 200);
    await login('two@example.org');
  });
});
