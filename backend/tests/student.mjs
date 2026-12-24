// Run with node --import tsx --test tests/student.mjs against a local MongoDB server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import express from 'express';
import mongoose from 'mongoose';
import { signToken } from '../src/middleware/auth.ts';
import queries from '../src/routes/queries.ts';
import { Notification } from '../src/models/Messaging.ts';
import User from '../src/models/User.ts';
import { errorHandler } from '../src/middleware/error.ts';
import student from '../src/routes/student.ts';
import publicRoutes from '../src/routes/public.ts';
import LeadConfig from '../src/models/LeadConfig.ts';
import Lead, { LeadActivity } from '../src/models/Lead.ts';
import Student from '../src/models/Student.ts';
import { studentPassword } from '../src/utils/student.ts';

function passwordOrder(value) {
  assert.equal(value.length, 8);
  const groups = [/[a-z]/, /[0-9]/, /[A-Z]/, /[^a-zA-Z0-9\s]/];
  const order = [...value].map(c => groups.findIndex(pattern => pattern.test(c)));
  assert.deepEqual([...order].sort(), [0, 0, 1, 1, 2, 2, 3, 3]);
  return order.join('');
}

test('student passwords use two characters per category and shuffle on every issue', () => {
  process.env.JWT_SECRET = randomUUID();
  let previous = '';
  for (let i = 0; i < 1000; i++) {
    const order = passwordOrder(studentPassword());
    assert.notEqual(order, previous);
    previous = order;
  }
});

test('website registration, email-only OTP and payment before submission', async t => {
  Object.assign(process.env, { NODE_ENV: 'development', JWT_SECRET: randomUUID(), SMTP_HOST: '', SMS_API_URL: '',
    STUDENT_GMAIL_USER: '', STUDENT_GMAIL_PASS: '',
    RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '', APP_URL: 'http://localhost:5173' });
  const db = 'student_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:27017/' + db, { serverSelectionTimeoutMS: 4000 });
  const app = express();
  app.use(express.json());
  app.use('/student', student);
  app.use('/queries', queries);
  app.use('/public', publicRoutes);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  const previews = [];
  t.after(async () => {
    server.close();
    for (const file of previews) await unlink(file).catch(() => {});
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  await LeadConfig.create({ key: 'main', formFields: [
    { key: 'school', label: 'School', type: 'text', step: 'Academic', required: false },
    { key: 'showAddress', label: 'Address needed', type: 'radio', options: ['Yes', 'No'], step: 'Academic' },
    { key: 'address', label: 'Address', type: 'text', step: 'Academic', showIfKey: 'showAddress', showIfValue: 'Yes' },
    { key: 'declare', label: 'Declaration', type: 'agree', step: 'Declaration' },
  ], requiredDocs: [], defaultFee: 500 });
  let session = '';
  const request = async (route, body, status = 200, key = session, method = body === undefined ? 'GET' : 'POST') => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + route, {
      method, body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', 'x-student-session': key },
    });
    const data = await response.json();
    assert.equal(response.status, status, route + ' ' + (data.message || response.status));
    return data;
  };
  const input = { email: 'student@example.com', name: 'Test Student', phone: '9000000085', course: 'BCA',
    state: 'Bihar', city: 'Madhubani', level: 'UG', qualification: 'Diploma', consent: true,
    landing_page: 'https://www.mithilaiom.edu.in/programs/bca' };
  const prior = await request('/public/enquiry', { ...input, email: 'unused@example.com' }, 201);
  previews.push(join(tmpdir(), 'vidyqora-student-preview', prior.id + '-login.html'));
  await Lead.updateOne({ _id: prior.id }, { deletedAt: new Date() });
  const { id } = await request('/public/enquiry', input, 201);
  assert.notEqual(id, prior.id);
  const preview = async suffix => {
    const file = join(tmpdir(), 'vidyqora-student-preview', id + '-' + suffix);
    previews.push(file);
    return readFile(file, 'utf8');
  };
  const html = await preview('login.html');
  assert.ok(html.includes('href="http://localhost:5173/student"'));
  assert.ok(html.includes('Username</td><td>' + input.email));
  const password = html.match(/Password<\/td><td><b>([^<]+)/)[1];
  await request('/public/enquiry', input, 201);
  assert.equal(await Student.countDocuments({ phone: input.phone }), 1);
  assert.equal(await Student.countDocuments({ lead: id }), 1);
  await request('/public/apply', input, 403);
  session = (await request('/student/login', { email: input.email, password, fromCredentialLink: true })).session;
  assert.equal(await LeadActivity.countDocuments({ lead: id, 'meta.event': 'credentialLink' }), 1);
  await request('/student/application', {}, 403);
  await request('/student/otp/send', { channel: 'phone' }, 400);
  await request('/student/otp/verify', { channel: 'phone', code: '123456' }, 400);
  assert.equal(await LeadActivity.countDocuments({ lead: id, type: 'sms' }), 0);
  {
    const channel = 'email';
    await request('/student/profile', input, 403);
    await request('/student/otp/send', { channel });
    await request('/student/otp/send', { channel }, 429);
    const verification = await preview('email.html');
    assert.ok(verification.includes('font-size:16px'));
    assert.ok(verification.includes('font-size:32px'));
    assert.ok(verification.includes('expires in 5 minutes'));
    assert.equal(await preview('login.html'), html);
    const code = verification.match(/>(\d{6})</)[1];
    await request('/student/otp/verify', { channel, code: '000000' }, 400);
    await request('/student/otp/verify', { channel, code });
    await request('/student/otp/verify', { channel, code }, 400);
  }
  const selections = { programFB: 'MBA', countryFB: '', cityFB: 'Kathmandu - Ward 5', qualificationFB: 'Completed Graduation' };
  await request('/student/profile', { ...input, level: 'PG' }, 400);
  await request('/student/application', {}, 409);
  await request('/student/profile', { ...input, ...selections, alternate: '+9779800000000' });
  const query = { body: 'When does the course begin?', group: 'Admission Query', category: 'Course Details', form: 'general' };
  const advisor = await User.create({ name: 'Course Advisor', email: 'advisor@example.org', password: randomUUID(), role: 'counsellor' });
  await Lead.updateOne({ _id: id }, { owner: advisor._id });
  const captcha = await request('/student/captcha');
  const answer = [...captcha.svg.matchAll(/>(\w)<\/text>/g)].map(m => m[1]).join('');
  assert.equal(answer.length, 6);
  await request('/student/queries', { ...query, captcha: 'wrong1', captchaToken: captcha.token }, 400);
  await request('/student/queries', { ...query, category: 'Hostel', captcha: answer, captchaToken: captcha.token }, 400);
  await request('/student/queries', { ...query, captcha: answer.toUpperCase(), captchaToken: captcha.token }, 201);
  const profile = await request('/student/me');
  assert.equal(profile.queries[0].body, 'When does the course begin?');
  assert.equal(profile.queries[0].meta.category, 'Course Details');
  const inbox = 'http://127.0.0.1:' + server.address().port + '/queries';
  assert.equal((await fetch(inbox)).status, 401);
  const staff = await User.create({ name: 'Test Admin', email: 'admin@example.org', password: randomUUID(), role: 'admin' });
  const headers = { Authorization: 'Bearer ' + signToken(staff._id) };
  const list = async (q = '') => {
    const response = await fetch(inbox + '?q=' + encodeURIComponent(q), { headers });
    assert.equal(response.status, 200);
    return response.json();
  };
  const results = await list();
  assert.equal(results.total, 1);
  const entry = results.items[0];
  assert.equal(entry._id, profile.queries[0]._id);
  assert.equal(entry.body, query.body);
  assert.equal(entry.student._id, id);
  assert.equal(entry.student.name, input.name);
  assert.equal(entry.student.email, input.email);
  assert.equal(entry.student.phone, input.phone);
  assert.equal(entry.student.extra, undefined);
  assert.equal((await list(entry.student.leadNo)).total, 1);
  assert.equal((await list('course details')).total, 1);
  assert.equal((await list('.*')).total, 0);
  assert.equal(entry.assignee.name, advisor.name);
  assert.equal(await Notification.countDocuments({ user: advisor._id, link: '/queries' }), 1);
  const assignedHeaders = { Authorization: 'Bearer ' + signToken(advisor._id) };
  const assigned = async () => (await fetch(inbox + '/assigned', { headers: assignedHeaders })).json();
  assert.equal((await assigned()).total, 1);
  const reply = (body, auth = headers, queryId = entry._id) => fetch(inbox + '/' + queryId + '/replies', {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ body }),
  });
  assert.equal((await reply('No permission', assignedHeaders)).status, 403);
  assert.equal((await reply('  ')).status, 400);
  assert.equal((await reply('x'.repeat(2001))).status, 400);
  assert.equal((await reply('Not a query', headers, id)).status, 404);
  assert.equal((await reply('Classes begin in July.')).status, 201);
  assert.equal((await reply('Please check the timetable.')).status, 201);
  const replies = (await request('/student/queries'))[0].meta.replies;
  assert.deepEqual(replies.map(r => r.body), ['Classes begin in July.', 'Please check the timetable.']);
  assert.equal(replies[0].author, staff.name);
  assert.equal(replies[0].user, undefined);
  assert.equal((await request('/student/me')).queries[0].meta.replies.length, 2);
  const filtered = async status => (await fetch(inbox + '?status=' + status, { headers })).json();
  assert.equal((await filtered('replied')).total, 1);
  assert.equal((await filtered('pending')).total, 0);
  await Lead.updateOne({ _id: id }, { $unset: { owner: 1 } });
  assert.equal((await assigned()).total, 0);
  assert.equal((await filtered('unassigned')).total, 1);
  await Lead.updateOne({ _id: id }, { owner: staff._id });
  assert.equal((await list()).items[0].assignee.name, staff.name);
  assert.equal((await assigned()).total, 0);
  await Lead.updateOne({ _id: id }, { $unset: { owner: 1 } });
  await User.updateOne({ _id: staff._id }, { role: 'counsellor' });
  assert.equal((await fetch(inbox, { headers })).status, 403);
  const communications = await request('/student/communications');
  assert.ok(communications.some(c => c.subject === 'Verify your email address' && c.body === ''));
  assert.equal((await request('/student/communications?year=2001')).length, 0);
  assert.equal(profile.profileComplete, true);
  assert.ok(!profile.app);
  assert.ok(!(await Lead.findById(id)).application);
  assert.equal(await LeadActivity.countDocuments({ lead: id, type: 'application' }), 0);
  const edit = await LeadActivity.findOne({ lead: id, 'meta.event': 'studentProfile' });
  assert.ok(edit.meta.changes.some(c => c.key === 'cityFB' && c.to === selections.cityFB));
  const updated = { ...input, level: undefined, country: 'Nepal', state: 'Bagmati', city: 'Kathmandu', alternate: '+9779800000000' };
  await request('/student/profile', { ...updated, country: 'Invalid' }, 400);
  for (const course of ['MBA', 'BBA', 'MCA', 'BCA']) {
    await request('/student/profile', { ...updated, course });
    const current = await request('/student/me');
    assert.equal(current.country, 'Nepal');
    assert.equal(current.course, course);
    assert.equal((await Lead.findById(id)).level, ['MBA', 'MCA'].includes(course) ? 'PG' : 'UG');
  }
  const { token } = await request('/student/application', {});
  assert.equal((await request('/student/application', {})).token, token);
  assert.equal(await LeadActivity.countDocuments({ lead: id, type: 'application' }), 1);
  assert.equal(profile.alternate, '+9779800000000');
  const { application } = await request('/public/apply/' + token);
  const saved = await Lead.findById(id);
  assert.equal(application.answers.country, 'Nepal');
  for (const [key, value] of Object.entries(selections)) {
    assert.equal(profile[key], value);
    assert.equal(saved.extra[key], value);
    assert.equal(application.answers[key], value);
  }
  assert.equal((await Student.findOne({ lead: id })).phoneVerified, undefined);
  const url = '/public/apply/' + token;
  await request(url, undefined, 403, '');
  await request(url + '/pay/verify', { test: true }, 400);
  const update = (answers, status = 200) => request(url, { answers }, status, session, 'PUT');
  const submit = (consent, status = 400) => request(url + '/submit', { consent }, status);
  assert.match((await submit(true)).message, /School/);
  assert.match((await request(url + '/documents', {}, 400)).message, /School/);
  await update({ school: '  ', showAddress: 'Yes' });
  const progress = (await request('/student/me')).app;
  assert.deepEqual(progress.progress[0], { name: 'Academic', filled: 2, total: 4 });
  assert.equal(progress.answers, undefined);
  assert.match((await submit(true)).message, /School.*Address/);
  await update({ school: 'Test School', showAddress: 'No', declare: 'false' });
  assert.match((await submit(true)).message, /Declaration/);
  await update({ declare: true });
  await LeadConfig.updateOne({ key: 'main' }, { $push: { formFields: { $each: [
    { key: 'guardianName', label: 'Guardian name', type: 'text', step: 'Contact' },
    { key: 'emergencyPhone', label: 'Emergency phone', type: 'phone', step: 'Contact' },
  ] } } });
  await update({ guardianName: 'Test123', emergencyPhone: '12345678901' });
  assert.match((await submit(true)).message, /Guardian name.*Emergency phone/);
  await update({ guardianName: "Anne-Marie O'Neil", emergencyPhone: '12345x67890' });
  assert.match((await submit(true)).message, /Emergency phone/);
  await update({ emergencyPhone: '9876543210' });
  assert.match((await submit(false)).message, /locked/);
  await LeadConfig.updateOne({ key: 'main' }, { $pull: { formFields: { key: { $in: ['guardianName', 'emergencyPhone'] } } } });
  await LeadConfig.updateOne({ key: 'main' }, { $push: { formFields: {
    key: 'signature', label: 'Signature', type: 'file', step: 'Upload', required: false,
  } } });
  assert.match((await submit(true)).message, /Signature/);
  await LeadConfig.updateOne({ key: 'main' }, { $pull: { formFields: { key: 'signature' } } });
  for (const consent of [undefined, false, 'true']) assert.match((await submit(consent)).message, /locked/);
  const draft = (await submit(true, 200)).application;
  const pending = (await request('/student/me')).app;
  assert.equal(pending.awaitingPayment, true);
  assert.equal(pending.payment.status, 'pending');
  assert.deepEqual(pending.progress, draft.progress);
  assert.deepEqual(pending.progress[0], { name: 'Academic', filled: 3, total: 3 });
  assert.ok(draft.submissionConsentAt);
  await update({ school: 'Changed' }, 400);
  await request(url + '/documents', {}, 400);
  await request(url + '/documents/0', undefined, 400, session, 'DELETE');
  await submit(true);
  assert.equal(draft.awaitingPayment, true);
  assert.equal(draft.status, 'draft');
  assert.equal((await request(url + '/pay', {})).gateway, 'test');
  const final = (await request(url + '/pay/verify', { test: true })).application;
  assert.equal(final.status, 'submitted');
  await update({ school: 'Changed' }, 400);
  assert.equal((await request(url)).application.answers.school, 'Test School');
  assert.equal(final.payment.status, 'paid');
  const paid = (await request('/student/me')).app;
  assert.equal(paid.payment.status, 'paid');
  assert.ok(paid.payment.paidAt && paid.payment.receiptNo && paid.submittedAt);
  await request(url + '/pay/verify', { test: true });
  const events = await LeadActivity.find({ lead: id }).sort({ createdAt: 1, _id: 1 }).lean();
  assert.deepEqual(events.slice(-2).map(e => e.type), ['payment', 'application']);
  assert.equal(events.filter(e => e.type === 'payment').length, 1);
  assert.ok(!JSON.stringify(events).includes(password));
  await request('/student/logout', {});
  await request(url, undefined, 403);
  await request('/student/login', { email: input.email, password: 'invalid' }, 403);
  session = (await request('/student/login', { email: input.email, password })).session;
  await request(url);

  // Local SMTP sink exercises the actual mail transport without contacting a provider.
  const messages = [];
  const smtp = createServer(socket => {
    let buffer = '', message = null;
    socket.setEncoding('utf8');
    socket.write('220 localhost ESMTP\r\n');
    socket.on('data', chunk => {
      buffer += chunk;
      while (buffer.includes('\r\n')) {
        const line = buffer.slice(0, buffer.indexOf('\r\n'));
        buffer = buffer.slice(line.length + 2);
        if (message !== null) {
          if (line !== '.') { message += line + '\n'; continue; }
          messages.push(message);
          message = null;
        } else if (line.startsWith('EHLO')) { socket.write('250-localhost\r\n250 AUTH PLAIN\r\n'); continue; }
        else if (line.startsWith('AUTH ')) { socket.write('235 OK\r\n'); continue; }
        else if (line === 'DATA') { message = ''; socket.write('354 Send message\r\n'); continue; }
        else if (line === 'QUIT') { socket.end('221 Bye\r\n'); return; }
        socket.write('250 OK\r\n');
      }
    });
  });
  smtp.listen(0, '127.0.0.1');
  await once(smtp, 'listening');
  t.after(() => smtp.close());
  Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.address().port),
    SMTP_USER: 'local', SMTP_PASS: 'test', SMTP_FROM: 'admissions@example.com' });
  const next = { ...input, email: 'Another.Student@example.com', phone: '9000000086' };
  const mailed = await request('/public/enquiry', next, 201);
  await request('/public/enquiry', next, 201);
  assert.equal(messages.length, 1);
  const mail = messages[0].replace(/=\n/g, '').replace(/=3D/g, '=');
  assert.ok(mail.includes('To: another.student@example.com'));
  assert.ok(mail.includes('Username: another.student@example.com'));
  assert.ok(mail.includes('href="http://localhost:5173/student"'));
  const temporary = mail.match(/Password: (\S+)/)[1];
  passwordOrder(temporary);
  await request('/student/login', { email: next.email, password: temporary });
  assert.equal(await LeadActivity.countDocuments({ lead: mailed.id, type: 'email', 'meta.status': 'sent' }), 1);
});
