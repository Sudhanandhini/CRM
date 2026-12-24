import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import express from 'express';
import mongoose from 'mongoose';
import { protect } from '../src/middleware/auth.ts';
import { errorHandler } from '../src/middleware/error.ts';
import { UPLOAD_DIR } from '../src/middleware/upload.ts';
import auth from '../src/routes/auth.ts';
import users from '../src/routes/users.ts';
import documents from '../src/routes/documents.ts';
import User from '../src/models/User.ts';
import Lead from '../src/models/Lead.ts';
import { DocFile, Folder } from '../src/models/Document.ts';

process.env.JWT_SECRET = randomUUID();
const db = 'crm_privacy_test_' + new mongoose.Types.ObjectId();
await mongoose.connect('mongodb://127.0.0.1:27017/' + db);
const app = express();
app.use(express.json());
app.use('/api/auth', auth);
app.use('/api/users', protect, users);
app.use('/api/documents', protect, documents);
app.use(errorHandler);
const server = app.listen(0, '127.0.0.1');
const fileName = randomBytes(12).toString('hex') + '.txt';
const filePath = join(UPLOAD_DIR, fileName);
const browser = { 'X-CRM-Request': '1' };
const request = async (path, status, headers = {}, body, method = body ? 'POST' : 'GET') => {
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
    method, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.equal(response.status, status, path + ' returned ' + response.status);
  return response;
};
try {
  const password = randomUUID();
  const staff = await User.create({ name: 'Test Admin', role: 'admin', email: 'admin@example.org', password });
  const login = async email => {
    const response = await request('auth/login', 200, browser, { email, password });
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    const result = await response.json();
    assert.ok(!result.token && !result.user.password && !result.user.sessionVersion);
    return { ...browser, cookie: cookie.split(';')[0] };
  };
  const admin = await login(staff.email);
  await request('auth/me', 401, { cookie: admin.cookie });
  const profile = { name: 'Advisor', email: 'advisor@example.org', role: 'counsellor' };
  await request('users', 400, admin, profile);
  await request('users', 400, admin, { ...profile, password: 'too short' });
  const advisor = await User.create({ ...profile, password });
  const session = await login(profile.email);
  const lead = await Lead.create({ name: 'Sample Student', source: 'Website', owner: advisor._id });
  const folder = await Folder.create({ name: 'Example', lead: lead._id });
  await writeFile(filePath, 'private example', { flag: 'wx' });
  const file = await DocFile.create({ folder: folder._id, name: 'example.txt', path: '/uploads/' + fileName });
  const url = 'documents/files/' + file._id + '/download';
  await request(url, 401);
  const response = await request(url, 200, session);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.equal(await response.text(), 'private example');
  await Lead.updateOne({ _id: lead._id }, { owner: staff._id });
  await request(url, 403, session);
  await request(url, 200, admin);
  await file.softDelete(staff);
  await request(url, 404, admin);
  const changed = await request('auth/password', 200, session, { currentPassword: password, newPassword: randomUUID() }, 'PUT');
  await request('auth/me', 401, session);
  const renewed = { ...browser, cookie: changed.headers.get('set-cookie').split(';')[0] };
  await request('auth/me', 200, renewed);
  for (const active of [false, true]) await request('users/' + advisor._id, 200, admin, { active }, 'PUT');
  await request('auth/me', 401, renewed);
  await request('auth/logout', 204, admin, {});
  await request('auth/me', 401, admin);
  console.log('Staff session, password and private file checks passed');
} finally {
  server.close();
  await unlink(filePath).catch(() => {});
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
