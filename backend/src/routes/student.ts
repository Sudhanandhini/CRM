import { sendUpload, checkUploads } from '../middleware/upload.js';
import { accountLimit } from '../middleware/accountLimit.js';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import Student from '../models/Student.js';
import User from '../models/User.js';
import Lead, { LeadActivity } from '../models/Lead.js';
import Application from '../models/Application.js';
import LeadConfig from '../models/LeadConfig.js';
import { ah, HttpError } from '../middleware/auth.js';
import { hashKey, logActivity } from '../utils/leads.js';
import { sendVerificationCode, matches, sessionQuery, verified } from '../utils/student.js';
import { openApplicationFor } from '../utils/applications.js';
import { applicationProgress } from '../utils/applicationProgress.js';
import { notifyUsers } from '../utils/notify.js';
import { UPLOAD_DIR } from '../middleware/upload.js';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs/promises';

const r = Router();
const limit = (max: number) => rateLimit({ windowMs: 15 * 60000, limit: max, message: { message: 'Too many attempts. Try again in 15 minutes.' } });
const clean = (v: unknown) => typeof v === 'string' ? v.trim().slice(0, 200) : '';
r.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const dummyHash = bcrypt.hashSync(crypto.randomUUID(), 12); // same response time for unknown emails
r.post('/login', limit(15), accountLimit(), ah(async (req, res) => {
  const s = await Student.findOne({ email: clean(req.body.email).toLowerCase() }).select('+password');
  const failed = new HttpError(403, 'Incorrect email address or password.');
  const valid = await bcrypt.compare(typeof req.body.password === 'string' ? req.body.password : '', s?.password || dummyHash);
  if (!s || !valid) throw failed;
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
  res.locals.signedIn = { name: lead.name };
  res.json({ session });
}));

r.use(ah(async (req, res, next) => {
  const s = await Student.findOne(sessionQuery(req.get('x-student-session')));
  const lead = s && await Lead.findById(s.lead);
  if (!s || !lead || !matches(s, lead)) throw new HttpError(401, 'Sign in again to continue.');
  Object.assign(res.locals, { s, lead });
  next();
}));

// Text captcha for the query form. The answer is never stored: the token is an HMAC of
// the answer, this session and the expiry time, so it only works for this student.
const captchaSign = (session: string, answer: string, expires: number) =>
  crypto.createHmac('sha256', process.env.JWT_SECRET!).update(`captcha:${hashKey(session)}:${answer.toLowerCase()}:${expires}`).digest('hex');

r.get('/captcha', limit(60), ah(async (req, res) => {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const answer = Array.from({ length: 6 }, () => chars[crypto.randomInt(chars.length)]).join('');
  const expires = Date.now() + 10 * 60000;
  const n = (a: number, b: number) => a + crypto.randomInt(b - a + 1);
  const lines = Array.from({ length: 5 }, () => `<line x1="${n(0, 40)}" y1="${n(0, 40)}" x2="${n(100, 140)}" y2="${n(0, 40)}" stroke="hsl(${n(0, 360)},60%,60%)" stroke-width="${n(1, 2)}"/>`).join('');
  const text = [...answer].map((c, i) => `<text x="${12 + i * 20}" y="${n(26, 32)}" transform="rotate(${n(-18, 18)} ${18 + i * 20} 22)" font-size="${n(20, 25)}" font-family="Arial" fill="#222">${c}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="40" viewBox="0 0 140 40"><rect width="140" height="40" fill="#f6f6f6"/>${lines}${text}</svg>`;
  res.json({ svg, token: `${expires}.${captchaSign(req.get('x-student-session') || '', answer, expires)}` });
}));

const QUERY_CATEGORIES: Record<string, string[]> = {
  'General Query': ['Hostel', 'Infrastructure', 'Transport', 'Other General Queries'],
  'Admission Query': ['Course Details', 'Eligibility Criteria', 'Form Correction', 'Fees Details', 'Scholarship', 'Admission Status', 'Other Admission Queries'],
  'Payment Query': ['Payment Failed', 'Refund', 'Receipt Not Received'],
  'Technical Query': ['Login Issue', 'Document Upload', 'Other Technical Issues'],
};
const queryUpload = multer({
  storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (_req, f, cb) => cb(null, crypto.randomBytes(12).toString('hex') + path.extname(f.originalname).toLowerCase()) }),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, f, cb) => ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png'].includes(path.extname(f.originalname).toLowerCase())
    ? cb(null, true) : cb(new HttpError(400, 'Attach a PDF, DOC, DOCX, JPG, JPEG or PNG file.')),
}).single('attachment');
const removeUpload = (f?: Express.Multer.File) => f && fs.unlink(f.path).catch(() => undefined);

const studentQueries = (lead: unknown) => LeadActivity.aggregate([
  { $match: { lead, type: 'note', 'meta.event': 'studentQuery' } },
  { $set: { latest: { $ifNull: ['$meta.lastReplyAt', '$createdAt'] } } },
  { $sort: { latest: -1, _id: -1 } }, { $limit: 50 },
  { $project: { body: 1, createdAt: 1, 'meta.group': 1, 'meta.category': 1, 'meta.form': 1, 'meta.attachment': 1,
    'meta.replies.body': 1, 'meta.replies.createdAt': 1, 'meta.replies.author': 1 } },
]);

r.get('/queries/:id/attachment', ah(async (req, res) => {
  const query = await LeadActivity.findOne({ _id: req.params.id, lead: res.locals.lead._id, type: 'note', 'meta.event': 'studentQuery' });
  sendUpload(res, query?.meta?.attachment);
}));

r.get('/queries', ah(async (_req, res) => {
  res.json(await studentQueries(res.locals.lead._id));
}));

r.post('/queries', limit(10), (req, res, next) => queryUpload(req, res, (e: any) => next(e?.code === 'LIMIT_FILE_SIZE' ? new HttpError(400, 'The attachment must be 2 MB or smaller.') : e)), checkUploads, ah(async (req, res) => {
  const { s, lead } = res.locals;
  try {
    if (!verified(s)) throw new HttpError(403, 'Verify your email before sending a query.');
    const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
    if (!body || body.length > 500) throw new HttpError(400, 'Describe your query in up to 500 characters.');
    const [group, category] = [clean(req.body.group), clean(req.body.category)];
    if (!QUERY_CATEGORIES[group]?.includes(category)) throw new HttpError(400, 'Select a query category.');
    const form = lead.application && req.body.form === 'application'
      ? await Application.findById(lead.application).select('applicationNo course') : null;
    const [expires, signature] = String(req.body.captchaToken || '').split('.');
    const expected = captchaSign(req.get('x-student-session') || '', clean(req.body.captcha), Number(expires));
    if (!signature || Number(expires) < Date.now() || signature.length !== expected.length ||
        !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new HttpError(400, 'The captcha text does not match. Try the new image.');
    const attachment = req.file ? { name: clean(req.file.originalname), path: `/uploads/${req.file.filename}`, size: req.file.size } : undefined;
    const formLabel = form ? `${form.course} application ${form.applicationNo || ''}`.trim() : 'General (no application)';
    await logActivity(lead, 'note', 'Student submitted a query', {
      body, meta: { event: 'studentQuery', group, category, form: formLabel, attachment },
    });
    // A notification failure must not undo an accepted upload or prompt a duplicate submission.
    if (lead.owner) {
      try {
        const owner = await User.findOne({ _id: lead.owner, active: true }).select('role');
        if (owner) await notifyUsers([owner._id], { title: `Student query: ${category}`, body: `${lead.name}: ${body.slice(0, 120)}`,
          link: owner.role === 'accounts' ? `/leads/${lead._id}` : '/queries' });
      } catch (error) { console.error('Student query notification failed', error); }
    }
    res.status(201).json({ ok: true });
  } catch (e) { await removeUpload(req.file); throw e; }
}));

r.get('/communications', ah(async (req, res) => {
  const { lead } = res.locals;
  const filter: Record<string, unknown> = { lead: lead._id, $or: [
    { type: { $in: ['email', 'sms'] }, 'meta.event': { $ne: 'credentialLink' },
      'meta.status': { $nin: process.env.NODE_ENV === 'production' ? ['failed', 'draft', 'preview'] : ['failed', 'draft'] } },
    ...(lead.application ? [{ type: 'application', 'meta.event': 'applicationCorrection', 'meta.application': lead.application }] : []),
  ] };
  const year = Number(req.query.year); const month = Number(req.query.month);
  if (year >= 2000 && year <= 2100) {
    const from = month >= 1 && month <= 12 ? new Date(year, month - 1, 1) : new Date(year, 0, 1);
    const to = month >= 1 && month <= 12 ? new Date(year, month, 1) : new Date(year + 1, 0, 1);
    filter.createdAt = { $gte: from, $lt: to };
  }
  const items = await LeadActivity.find(filter).select('type title body createdAt meta.portal meta.attachment').sort({ createdAt: -1 }).limit(200);
  // Portal emails (credentials, codes) never store their contents. Staff emails and SMS show their message.
  res.json(items.map(a => ({ _id: a._id, type: a.type, createdAt: a.createdAt,
    subject: a.title.replace(/^Email: /, ''), body: a.meta?.portal ? '' : a.body || '' })));
}));

r.post('/logout', ah(async (req, res) => {
  await Student.updateOne(sessionQuery(req.get('x-student-session')), { session: null });
  res.json({ ok: true });
}));

r.get('/application-review', ah(async (_req, res) => {
  const { lead } = res.locals;
  const review = lead.application && await Application.findOne({ _id: lead.application, lead: lead._id })
    .select('status reviewRemarks reviewedAt').lean();
  res.json(review || null);
}));

r.get('/me', ah(async (_req, res) => {
  const { s, lead } = res.locals;
  const saved = lead.application && await Application.findById(lead.application)
    .select('applicationNo status reviewRemarks reviewedAt awaitingPayment submittedAt course fee payment.status payment.receiptNo payment.paidAt answers documents.label phone email');
  let app: Record<string, unknown> | null = null;
  if (saved) {
    const cfg = await LeadConfig.getMain();
    const { applicationNo, status, awaitingPayment, submittedAt, course, fee, payment, _id } = saved;
    app = { _id, applicationNo, status, reviewRemarks: saved.reviewRemarks, reviewedAt: saved.reviewedAt, awaitingPayment, submittedAt, course, fee, payment,
      progress: applicationProgress(saved, cfg.formFields, cfg.requiredDocs).sections };
  }
  const queries = await studentQueries(lead._id);
  res.json({ queries, queryCategories: QUERY_CATEGORIES, joined: s.createdAt, name: lead.name, email: s.email, phone: s.phone, alternate: s.alternate || '', state: lead.state || '',
    country: lead.country || 'India', city: lead.city || '', course: lead.course, qualification: s.qualification || '',
    programFB: lead.extra?.programFB || '', qualificationFB: lead.extra?.qualificationFB || '',
    countryFB: lead.extra?.countryFB || '', cityFB: lead.extra?.cityFB || '',
    profileComplete: !!(s.profileCompletedAt || app), emailVerified: !!s.emailVerified, app });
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
        application.answers = { programFB, qualificationFB, countryFB, cityFB, country: fresh.country, city: fresh.city, state: fresh.state, qualification: locked.qualification };
        await application.save();
        await logActivity(fresh, 'application', 'Application started for ' + fresh.course);
      }
      return res.json({ token });
    }
    if (fresh.application) throw new HttpError(409, 'Your application has already started. Open it from your dashboard.');
    const { name, alternate, city, state, course, qualification } = req.body;
    const country = clean(req.body.country ?? fresh.country ?? 'India');
    if (!country || (!['India', 'Nepal'].includes(country) && country !== fresh.country)) throw new HttpError(400, 'Select a valid country.');
    // Older clients still send these fields. Preserve existing values when omitted.
    const fb = Object.fromEntries(['programFB', 'qualificationFB', 'countryFB', 'cityFB']
      .filter(key => key in req.body).map(key => [key, clean(req.body[key])]));
    if ((req.body.level && req.body.level !== (['BBA','BCA'].includes(course) ? 'UG' : 'PG')) ||
        (fb.programFB && !['MBA','MCA','BBA','BCA','Not Sure - Help Me Choose'].includes(fb.programFB)) ||
        (fb.qualificationFB && !['Appearing in Class 12','Completed Class 12','Appearing in Graduation','Completed Graduation','Working Professional'].includes(fb.qualificationFB)) ||
        (fb.countryFB && !['India', 'Nepal'].includes(fb.countryFB))) {
      throw new HttpError(400, 'Check your program, course and optional FB selections.');
    }
    if (![name, city, state, qualification].every(clean) || !['BBA','BCA','MBA','MCA'].includes(course) ||
        (alternate && !/^(?:[6-9]\d{9}|\+9779\d{9})$/.test(clean(alternate)))) throw new HttpError(400, 'Check your profile details.');
    const values = { name: clean(name), country, city: clean(city), state: clean(state), course, level: course.startsWith('M') ? 'PG' : 'UG' };
    const extra = { ...fb, qualification: clean(qualification), alternate: clean(alternate) };
    const before = { ...fresh.extra, name: fresh.name, country: fresh.country, city: fresh.city, state: fresh.state, level: fresh.level, course: fresh.course,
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
