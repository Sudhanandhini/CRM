import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import Student from '../models/Student.js';
import Lead, { LeadActivity } from '../models/Lead.js';
import Application from '../models/Application.js';
import LeadConfig from '../models/LeadConfig.js';
import { ah, HttpError } from '../middleware/auth.js';
import { hashKey, logActivity } from '../utils/leads.js';
import { sendVerificationCode, matches, sessionQuery, verified } from '../utils/student.js';
import { openApplicationFor } from '../utils/applications.js';

const r = Router();
const limit = (max: number) => rateLimit({ windowMs: 15 * 60000, limit: max, message: { message: 'Too many attempts. Try again in 15 minutes.' } });
const clean = (v: unknown) => typeof v === 'string' ? v.trim().slice(0, 200) : '';
r.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

r.post('/login', limit(15), ah(async (req, res) => {
  const s = await Student.findOne({ email: clean(req.body.email).toLowerCase() }).select('+password');
  const failed = new HttpError(403, 'Incorrect email address or password.');
  if (!s || typeof req.body.password !== 'string' || !await bcrypt.compare(req.body.password, s.password)) throw failed;
  const lead = await Lead.findById(s.lead);
  if (!lead || !matches(s, lead)) throw failed;
  const session = crypto.randomBytes(32).toString('hex');
  const result = await Student.updateOne({ _id: s._id, password: s.password }, {
    session: hashKey(session), sessionUntil: new Date(Date.now() + 2 * 3600000),
  });
  if (!result.matchedCount) throw failed;
  if (req.body.fromCredentialLink === true) {
    await logActivity(lead, 'email', 'Credential email link used to sign in', {
      meta: { portal: true, event: 'credentialLink', to: s.email },
    });
  }
  await logActivity(lead, 'verification', 'Student signed in to the portal', {
    meta: { event: 'login', sourceIp: req.ip },
  });
  res.json({ session });
}));

r.use(ah(async (req, res, next) => {
  const s = await Student.findOne(sessionQuery(req.get('x-student-session')));
  const lead = s && await Lead.findById(s.lead);
  if (!s || !lead || !matches(s, lead)) throw new HttpError(401, 'Sign in again to continue.');
  Object.assign(res.locals, { s, lead });
  next();
}));

r.post('/queries', limit(10), ah(async (req, res) => {
  const { s, lead } = res.locals;
  if (!verified(s)) throw new HttpError(403, 'Verify your email before sending a query.');
  const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
  if (!body || body.length > 1000) throw new HttpError(400, 'Enter a question of up to 1,000 characters.');
  await logActivity(lead, 'note', 'Student submitted a query', { body, meta: { event: 'studentQuery' } });
  res.status(201).json({ ok: true });
}));

r.post('/logout', ah(async (req, res) => {
  await Student.updateOne(sessionQuery(req.get('x-student-session')), { session: null });
  res.json({ ok: true });
}));

r.get('/me', ah(async (_req, res) => {
  const { s, lead } = res.locals;
  const app = lead.application && await Application.findById(lead.application).select('applicationNo status awaitingPayment course fee payment.status payment.receiptNo');
  const messages = await LeadActivity.find({ lead: lead._id, 'meta.portal': true, 'meta.event': { $ne: 'credentialLink' }, type: { $in: ['email', 'sms'] } })
    .select('title createdAt meta.status').sort({ createdAt: -1 }).limit(20);
  const queries = await LeadActivity.find({ lead: lead._id, type: 'note', 'meta.event': 'studentQuery' })
    .select('body createdAt').sort({ createdAt: -1 }).limit(30);
  res.json({ queries, name: lead.name, email: s.email, phone: s.phone, alternate: s.alternate || '', state: lead.state || '',
    city: lead.city || '', course: lead.course, qualification: s.qualification || '',
    programFB: lead.extra?.programFB || '', qualificationFB: lead.extra?.qualificationFB || '',
    countryFB: lead.extra?.countryFB || '', cityFB: lead.extra?.cityFB || '',
    profileComplete: !!(s.profileCompletedAt || app), emailVerified: !!s.emailVerified, app, messages });
}));

const digest = (id: string, code: string) =>
  crypto.createHmac('sha256', process.env.JWT_SECRET!).update('student:' + id + ':email:' + code).digest('hex');

r.post('/otp/:action', limit(40), ah(async (req, res) => {
  const { s, lead } = res.locals;
  if (req.body.channel !== 'email') throw new HttpError(400, 'Only email verification is supported.');
  const query = { _id: s._id, emailVerified: null, ...sessionQuery(req.get('x-student-session')) };
  if (req.params.action === 'send') {
    const code = crypto.randomInt(100000, 1000000).toString();
    const updated = await Student.updateOne({ ...query, $or: [{ 'emailCode.retryAt': null }, { 'emailCode.retryAt': { $lte: new Date() } }] },
      { emailCode: { digest: digest(s.id, code), expires: new Date(Date.now() + 300000), retryAt: new Date(Date.now() + 60000), attempts: 0 } });
    if (!updated.matchedCount) throw new HttpError(429, 'Wait one minute before requesting another code.');
    const status = await sendVerificationCode(lead, code);
    if (status === 'failed') throw new HttpError(503, 'Delivery failed. Contact admissions or try again later.');
    return res.json({ status });
  }
  if (req.params.action !== 'verify') throw new HttpError(400, 'Invalid action');
  const filter = { ...query, 'emailCode.expires': { $gt: new Date() }, 'emailCode.attempts': { $lt: 5 } };
  const updated = await Student.updateOne({ ...filter, 'emailCode.digest': digest(s.id, clean(req.body.code)) },
    { $set: { emailVerified: new Date() }, $unset: { emailCode: 1 } });
  if (!updated.matchedCount) {
    await Student.updateOne({ ...filter, 'emailCode.digest': s.emailCode?.digest }, { $inc: { 'emailCode.attempts': 1 } });
    throw new HttpError(400, 'Incorrect or expired code. Request a new code after five attempts.');
  }
  await logActivity(lead, 'verification', 'Email verified by OTP');
  res.json({ ok: true });
}));

// Serialize profile saves and application creation for this student.
r.post(['/profile', '/application'], ah(async (req, res) => {
  const { s, lead } = res.locals;
  if (!verified(s)) throw new HttpError(403, 'Verify your email before continuing.');
  const starting = req.path === '/application';
  const locked = await Student.findOneAndUpdate({ _id: s._id, $or: [{ starting: null }, { starting: { $lt: new Date(Date.now() - 60000) } }] }, { starting: new Date() });
  if (!locked) throw new HttpError(409, 'A previous request is still processing. Please try again.');
  try {
    const fresh = await Lead.findById(s.lead);
    if (!fresh || !matches(s, fresh)) throw new HttpError(409, 'Contact details changed. Please contact admissions.');
    if (starting) {
      if (!fresh.application && !locked.profileCompletedAt) throw new HttpError(409, 'Save your profile before starting an application.');
      if (!fresh.application && !(await LeadConfig.getMain()).formOpen) throw new HttpError(400, 'Applications are currently closed.');
      const { token, created, application } = await openApplicationFor(fresh);
      if (created) {
        const { programFB, qualificationFB, countryFB, cityFB } = fresh.extra || {};
        application.answers = { programFB, qualificationFB, countryFB, cityFB, city: fresh.city, state: fresh.state, qualification: locked.qualification };
        await application.save();
        await logActivity(fresh, 'application', 'Application started for ' + fresh.course);
      }
      return res.json({ token });
    }
    if (fresh.application) throw new HttpError(409, 'Your application has already started. Open it from your dashboard.');
    const { name, alternate, city, state, course, qualification } = req.body;
    const fb = { programFB: clean(req.body.programFB), qualificationFB: clean(req.body.qualificationFB),
      countryFB: clean(req.body.countryFB), cityFB: clean(req.body.cityFB) };
    if ((req.body.level && req.body.level !== (['BBA','BCA'].includes(course) ? 'UG' : 'PG')) ||
        (fb.programFB && !['MBA','MCA','BBA','BCA','Not Sure - Help Me Choose'].includes(fb.programFB)) ||
        (fb.qualificationFB && !['Appearing in Class 12','Completed Class 12','Appearing in Graduation','Completed Graduation','Working Professional'].includes(fb.qualificationFB)) ||
        (fb.countryFB && !['India', 'Nepal'].includes(fb.countryFB))) {
      throw new HttpError(400, 'Check your program, course and optional FB selections.');
    }
    if (![name, city, state, qualification].every(clean) || !['BBA','BCA','MBA','MCA'].includes(course) ||
        (alternate && !/^(?:[6-9]\d{9}|\+9779\d{9})$/.test(clean(alternate)))) throw new HttpError(400, 'Check your profile details.');
    const values = { name: clean(name), city: clean(city), state: clean(state), course, level: course.startsWith('M') ? 'PG' : 'UG' };
    const extra = { ...fb, qualification: clean(qualification), alternate: clean(alternate) };
    const before = { ...fresh.extra, name: fresh.name, city: fresh.city, state: fresh.state, level: fresh.level, course: fresh.course,
      qualification: locked.qualification, alternate: locked.alternate };
    const changes = Object.entries({ ...values, ...extra })
      .filter(([key, value]) => (before[key] || '') !== value)
      .map(([key, value]) => ({ key, from: before[key] || '', to: value }));
    Object.assign(fresh, values, { extra: { ...fresh.extra, ...extra } });
    await fresh.save();
    await Student.updateOne({ _id: s._id }, { alternate: extra.alternate, qualification: extra.qualification,
      profileCompletedAt: locked.profileCompletedAt || new Date() });
    if (changes.length || !locked.profileCompletedAt) {
      await logActivity(fresh, 'edit', 'Student updated the lead profile', {
        meta: { event: 'studentProfile', changes, course, level: fresh.level, city: fresh.city, state: fresh.state },
      });
    }
    res.json({ profileComplete: true });
  } finally {
    await Student.updateOne({ _id: s._id }, { starting: null });
  }
}));

export default r;
