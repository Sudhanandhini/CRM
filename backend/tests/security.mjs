// Run with node --import tsx --test tests/security.mjs against a local MongoDB server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import express from 'express';
import ExcelJS from 'exceljs';
import mongoose from 'mongoose';
import { protect } from '../src/middleware/auth.ts';
import { errorHandler } from '../src/middleware/error.ts';
import { UPLOAD_DIR } from '../src/middleware/upload.ts';
import auth from '../src/routes/auth.ts';
import users from '../src/routes/users.ts';
import applications from '../src/routes/applications.ts';
import documents from '../src/routes/documents.ts';
import leads from '../src/routes/leads.ts';
import publicRoutes from '../src/routes/public.ts';
import student from '../src/routes/student.ts';
import User from '../src/models/User.ts';
import Lead from '../src/models/Lead.ts';
import LeadConfig from '../src/models/LeadConfig.ts';
import Application from '../src/models/Application.ts';
import { Folder } from '../src/models/Document.ts';

test('security controls', async t => {
  Object.assign(process.env, { NODE_ENV: 'development', JWT_SECRET: randomUUID(), SMTP_HOST: '', SMS_API_URL: '',
    STUDENT_GMAIL_USER: '', STUDENT_GMAIL_PASS: '', FB_APP_SECRET: '', FB_PAGE_ACCESS_TOKEN: '', GOOGLE_LEAD_KEY: 'google-key',
    RAZORPAY_KEY_ID: 'key', RAZORPAY_KEY_SECRET: 'secret', RAZORPAY_WEBHOOK_SECRET: 'hook' });
  const db = 'security_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:27017/' + db, { serverSelectionTimeoutMS: 4000 });
  const app = express();
  app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { req.rawBody = Buffer.from(buf); } }));
  app.use('/auth', auth);
  app.use('/student', student);
  app.use('/users', protect, users);
  app.use('/applications', protect, applications);
  app.use('/documents', protect, documents);
  app.use('/leads', protect, leads);
  app.use('/public', publicRoutes);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  const realFetch = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = realFetch;
    server.close();
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const send = async (path, status, { headers = {}, body, form, method } = {}) => {
    const response = await realFetch('http://127.0.0.1:' + server.address().port + path, {
      method: method || (body || form ? 'POST' : 'GET'), body: form || (body && (typeof body === 'string' ? body : JSON.stringify(body))),
      headers: { ...headers, ...(!form && { 'Content-Type': 'application/json' }) },
    });
    const text = await response.text();
    assert.equal(response.status, status, path + ' returned ' + response.status + ' ' + text.slice(0, 200));
    try { return JSON.parse(text); } catch { return text; }
  };
  const password = randomUUID();
  const login = async role => {
    await User.create({ name: 'Test ' + role, role, email: role + '@example.org', password });
    const response = await realFetch('http://127.0.0.1:' + server.address().port + '/auth/login', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CRM-Request': '1' }, body: JSON.stringify({ email: role + '@example.org', password }) });
    return { 'X-CRM-Request': '1', cookie: response.headers.get('set-cookie').split(';')[0] };
  };
  const admin = await login('admin');
  const counsellor = await login('counsellor');

  await t.test('Facebook and Google leads need a valid secret', async () => {
    const body = JSON.stringify({ entry: [] });
    const signed = () => ({ 'x-hub-signature-256': 'sha256=' + createHmac('sha256', 'meta').update(body).digest('hex') });
    await send('/public/webhooks/facebook', 503, { body });
    process.env.FB_APP_SECRET = 'meta';
    await send('/public/webhooks/facebook', 401, { body });
    await send('/public/webhooks/facebook', 401, { body, headers: { 'x-hub-signature-256': 'sha256=' + '0'.repeat(64) } });
    await send('/public/webhooks/facebook', 200, { body, headers: signed() });
    await send('/public/webhooks/google', 401, { body: { google_key: 'wrong' } });
    await send('/public/webhooks/google', 401, { body: { google_key: { $ne: '' } } });
    assert.equal(await Lead.countDocuments(), 0);
    await send('/public/webhooks/google', 200, { body: { google_key: 'google-key',
      user_column_data: [{ column_id: 'FULL_NAME', string_value: 'Google Lead' }, { column_id: 'PHONE_NUMBER', string_value: '9876500001' }] } });
    assert.equal(await Lead.countDocuments(), 1);
  });

  await t.test('filters take text only', async () => {
    assert.equal((await send('/users?role=admin', 200, { headers: admin })).length, 1);
    await send('/users?role[$ne]=admin', 200, { headers: admin }).then(list => assert.equal(list.length, 0));
    await Application.create({ token: randomUUID(), name: 'Filter Test', email: 'f@example.org', phone: '9876500002', status: 'draft' });
    assert.equal((await send('/applications?status=draft', 200, { headers: admin })).items.length, 1);
    assert.equal((await send('/applications?course[$ne]=x', 200, { headers: admin })).items.length, 0);
  });

  await t.test('integration keys are hidden from counsellors', async () => {
    const { key } = await send('/leads/config/api-keys', 201, { headers: admin, body: { name: 'Partner' } });
    await send('/public/leads', 401, { headers: { 'x-api-key': 'wrong' }, body: { name: 'X' } });
    const full = await send('/leads/config', 200, { headers: admin });
    assert.equal(full.apiKeys.length, 1);
    assert.ok(!JSON.stringify(full).includes(key) && !full.apiKeys[0].hash);
    const own = await send('/leads/config', 200, { headers: counsellor });
    assert.deepEqual([own.apiKeys, own.rules], [[], []]);
    assert.ok(own.stages.length);
  });

  await t.test('file contents must match the file type', async () => {
    const folder = await Folder.create({ name: 'Security' });
    const files = async (list, status) => {
      const form = new FormData();
      form.append('folder', String(folder._id));
      for (const [name, data] of list) form.append('files', new Blob([data]), name);
      return send('/documents/files', status, { headers: admin, form });
    };
    const stored = async () => (await readdir(UPLOAD_DIR)).length;
    const png = Buffer.from('89504e470d0a1a0a00', 'hex');
    const before = await stored();
    await files([['page.pdf', '<html><script>alert(1)</script>']], 400);
    await files([['program.jpg', Buffer.from('4d5a9000', 'hex')]], 400);
    await files([['good.png', png], ['bad.docx', 'plain text']], 400);
    await files([['empty.pdf', '']], 400);
    await files([['run.exe', 'MZ']], 400);
    assert.equal(await stored(), before, 'refused files must not stay on disk');
    const saved = await files([['a.pdf', '%PDF-1.7 test'], ['b.PNG', png], ['c.txt', 'hello'], ['d.docx', Buffer.from('504b030414', 'hex')]], 201);
    assert.equal(saved.length, 4);
    for (const f of saved) {
      assert.match(f.path, /^\/uploads\/[a-f0-9]{24}\.\w+$/);
      await (await import('node:fs/promises')).unlink(UPLOAD_DIR + f.path.replace('/uploads', ''));
    }
  });

  await t.test('lead import reads Excel and CSV only', async () => {
    const send1 = (name, data, status) => {
      const form = new FormData(); form.append('file', new Blob([data]), name);
      return send('/leads/import', status, { headers: admin, form });
    };
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Leads');
    sheet.addRows([['Name', 'Mobile', 'Email'], ['Excel Lead', '9876500003', 'excel@example.org']]);
    assert.equal((await send1('leads.xlsx', await book.xlsx.writeBuffer(), 200)).created, 1);
    assert.equal((await send1('leads.csv', 'Name,Mobile,Email\nCsv Lead,9876500004,csv@example.org\n', 200)).created, 1);
    await send1('leads.pdf', '%PDF-1.7', 400);
    await send1('leads.xlsx', 'not a workbook', 400);
  });

  await t.test('a payment on any opened checkout is recorded', async () => {
    let n = 0;
    globalThis.fetch = async (url, options) => {
      assert.equal(url, 'https://api.razorpay.com/v1/orders');
      return Response.json({ id: 'order_' + ++n, amount: JSON.parse(options.body).amount });
    };
    const create = async no => {
      const token = randomUUID();
      await Application.create({ token, applicationNo: no, name: 'Pay Test', email: 'p@example.org', phone: '9876500005', status: 'submitted', fee: 500,
        payment: { status: 'pending' } });
      return token;
    };
    const status = async no => (await Application.findOne({ applicationNo: no })).payment;
    const token = await create('PAY-1');
    await Promise.all([1, 2, 3].map(() => send('/public/apply/' + token + '/pay', 200, { method: 'POST' })));
    assert.deepEqual([...(await status('PAY-1')).orderIds].sort(), ['order_1', 'order_2', 'order_3']);
    const hook = order => JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', order_id: order, method: 'upi' } } } });
    await send('/public/webhooks/razorpay', 400, { body: hook('order_1'), headers: { 'x-razorpay-signature': 'bad' } });
    assert.equal((await status('PAY-1')).status, 'pending');
    await send('/public/webhooks/razorpay', 200, { body: hook('order_1'),
      headers: { 'x-razorpay-signature': createHmac('sha256', 'hook').update(hook('order_1')).digest('hex') } });
    assert.deepEqual([(await status('PAY-1')).status, (await status('PAY-1')).orderId], ['paid', 'order_1']);

    const other = await create('PAY-2');
    for (let i = 0; i < 2; i++) await send('/public/apply/' + other + '/pay', 200, { method: 'POST' });
    const checkout = order => ({ razorpay_order_id: order, razorpay_payment_id: 'pay_2',
      razorpay_signature: createHmac('sha256', 'secret').update(order + '|pay_2').digest('hex') });
    await send('/public/apply/' + other + '/pay/verify', 400, { body: checkout('order_1') }); // someone else's order
    await send('/public/apply/' + other + '/pay/verify', 400, { body: { ...checkout('order_4'), razorpay_signature: 'x' } });
    await send('/public/apply/' + other + '/pay/verify', 200, { body: checkout('order_4') });
    assert.equal((await status('PAY-2')).status, 'paid');
    globalThis.fetch = realFetch;
  });

  await t.test('application answers have a size limit', async () => {
    const token = randomUUID();
    await Application.create({ token, name: 'Size Test', email: 's@example.org', phone: '9876500006' });
    await send('/public/apply/' + token, 400, { method: 'PUT', body: { answers: { school: 'x'.repeat(90_000), more: 'y'.repeat(9_000), z: 'z'.repeat(110_000) } } });
    await send('/public/apply/' + token, 200, { method: 'PUT', body: { answers: { school: 'Test School' } } });
  });

  await t.test('repeated wrong passwords pause that account only', async () => {
    const attempt = (email, pass, status) => send('/auth/login', status, { body: { email, password: pass } });
    await attempt('nobody@example.org', 'wrong', 401);
    for (let i = 0; i < 5; i++)
      await Promise.all(Array.from({ length: 10 }, () => attempt('Counsellor@example.org', 'wrong', 401)));
    await attempt('counsellor@example.org', password, 429);
    await attempt('admin@example.org', password, 200);
  });
});
