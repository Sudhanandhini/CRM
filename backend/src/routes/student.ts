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
import { credentials, sendVerificationCode, matches, sessionQuery, studentPassword, verified } from '../utils/student.js';
import { openApplicationFor } from '../utils/applications.js';

const r = Router();
const limit = (max: number) => rateLimit({ windowMs: 15 * 60000, limit: max, message: { message: 'Too many attempts. Try again in 15 minutes.' } });
const clean = (v: unknown) => typeof v === 'string' ? v.trim().slice(0, 200) : '';
r.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

r.post('/login', limit(15), ah(async (req, res) => {
  const s = await Student.findOne({ email: clean(req.body.email).toLowerCase() }).select('+password');
  const failed = new HttpError(403, 'Incorrect or expired credentials. Request a new temporary password if needed.');
  if (!s || (s.temporaryUntil && s.temporaryUntil <= new Date()) ||
      typeof req.body.password !== 'string' || !await bcrypt.compare(req.body.password, s.password)) throw failed;
  const lead = await Lead.findById(s.lead);
  if (!lead || !matches(s, lead)) throw failed;
  const session = crypto.randomBytes(32).toString('hex');
  const result = await Student.updateOne({ _id: s._id, password: s.password }, {
    session: hashKey(session), sessionUntil: new Date(Date.now() + 2 * 3600000),
  });
  if (!result.matchedCount) throw failed;
  await logActivity(lead, 'verification', 'Student signed in to the portal');
  res.json({ session });
}));

// Only reissue an initial credential. A public request cannot replace a chosen password.
r.post('/resend', limit(5), ah(async (req, res) => {
  const s = await Student.findOneAndUpdate({ email: clean(req.body.email).toLowerCase(), temporaryUntil: { $ne: null },
    $or: [{ lastReset: null }, { lastReset: { $lt: new Date(Date.now() - 600000) } }] }, { lastReset: new Date() }).select('+passwordOrderTag');
  if (s) {
    const lead = await Lead.findById(s.lead);
    if (lead && matches(s, lead)) {
      const { password: pass, passwordOrderTag } = studentPassword(s.email, s.passwordOrderTag);
      const updated = await Student.updateOne({ _id: s._id, temporaryUntil: s.temporaryUntil }, {
        password: await bcrypt.hash(pass, 12), passwordOrderTag, temporaryUntil: new Date(Date.now() + 86400000), session: null,
      });
      if (updated.matchedCount) await credentials(lead, pass);
    }
  }
  res.json({ ok: true });
}));

r.use(ah(async (req, res, next) => {
  const s = await Student.findOne(sessionQuery(req.get('x-student-session')));
  const lead = s && await Lead.findById(s.lead);
  if (!s || !lead || !matches(s, lead)) throw new HttpError(401, 'Sign in again to continue.');
  Object.assign(res.locals, { s, lead });
  next();
}));

r.post('/logout', ah(async (req, res) => {
  await Student.updateOne(sessionQuery(req.get('x-student-session')), { session: null });
  res.json({ ok: true });
}));

r.get('/me', ah(async (_req, res) => {
  const { s, lead } = res.locals;
  const app = lead.application && await Application.findById(lead.application).select('applicationNo status awaitingPayment course fee payment.status payment.receiptNo');
  const messages = await LeadActivity.find({ lead: lead._id, 'meta.portal': true, type: { $in: ['email', 'sms'] } })
    .select('title createdAt meta.status').sort({ createdAt: -1 }).limit(20);
  res.json({ name: lead.name, email: s.email, phone: s.phone, alternate: s.alternate || '', state: lead.state || '',
    city: lead.city || '', course: lead.course, qualification: s.qualification || '',
    programFB: lead.extra?.programFB || '', qualificationFB: lead.extra?.qualificationFB || '',
    countryFB: lead.extra?.countryFB || '', cityFB: lead.extra?.cityFB || '',
    emailVerified: !!s.emailVerified, app, messages });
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

r.post('/profile', ah(async (req, res) => {
  const { s, lead } = res.locals;
  if (!verified(s)) throw new HttpError(403, 'Verify your email before continuing.');
  const { name, alternate, city, state, course, qualification } = req.body;
  const fb = { programFB: clean(req.body.programFB), qualificationFB: clean(req.body.qualificationFB),
    countryFB: clean(req.body.countryFB), cityFB: clean(req.body.cityFB) };
  if (!lead.application && ((req.body.level && req.body.level !== (['BBA','BCA'].includes(course) ? 'UG' : 'PG')) ||
      (fb.programFB && !['MBA','MCA','BBA','BCA','Not Sure - Help Me Choose'].includes(fb.programFB)) ||
      (fb.qualificationFB && !['Appearing in Class 12','Completed Class 12','Appearing in Graduation','Completed Graduation','Working Professional'].includes(fb.qualificationFB)) ||
      (fb.countryFB && !['India', 'Nepal'].includes(fb.countryFB)) || (fb.cityFB && !fb.countryFB))) {
    throw new HttpError(400, 'Check your program, course and optional FB selections.');
  }
  if (![name, city, state, qualification].every(clean) || !['BBA','BCA','MBA','MCA'].includes(course) ||
      (alternate && !/^[6-9]\d{9}$/.test(clean(alternate)))) throw new HttpError(400, 'Check your profile details.');
  const cfg = await LeadConfig.getMain();
  if (!cfg.formOpen && !lead.application) throw new HttpError(400, 'Applications are currently closed.');
  const locked = await Student.updateOne({ _id: s._id, $or: [{ starting: null }, { starting: { $lt: new Date(Date.now() - 60000) } }] }, { starting: new Date() });
  if (!locked.matchedCount) throw new HttpError(409, 'Your application is opening. Please wait.');
  try {
    const fresh = await Lead.findById(s.lead);
    if (!fresh || !matches(s, fresh)) throw new HttpError(409, 'Contact details changed. Please contact admissions.');
    if (!fresh.application) {
      Object.assign(fresh, { name: clean(name), city: clean(city), state: clean(state), course, level: course.startsWith('M') ? 'PG' : 'UG',
        extra: { ...fresh.extra, ...fb, qualification: clean(qualification), alternate: clean(alternate) } });
      await fresh.save();
      await Student.updateOne({ _id: s._id }, { alternate: clean(alternate), qualification: clean(qualification) });
      await logActivity(fresh, 'verification', 'Student completed the profile');
    }
    const { token, created, application } = await openApplicationFor(fresh);
    if (created) {
      application.answers = { ...fb, city: fresh.city, state: fresh.state, qualification: clean(qualification) };
      await application.save();
      await logActivity(fresh, 'application', 'Application started for ' + fresh.course);
    }
    res.json({ token });
  } finally {
    await Student.updateOne({ _id: s._id }, { starting: null });
  }
}));

export default r;
