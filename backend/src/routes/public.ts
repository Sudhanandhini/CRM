import { sendUpload } from '../middleware/upload.js';
import { applicationProgress, latestBirthDate, validName, validPhone } from '../utils/applicationProgress.js';
import type { AnyDoc } from '../types.js';
import { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import Lead from '../models/Lead.js';
import LeadConfig from '../models/LeadConfig.js';
import Application from '../models/Application.js';
import User from '../models/User.js';
import { ah, HttpError } from '../middleware/auth.js';
import { uploadFiles, removeUploads, toFiles, UPLOAD_DIR, MAX_FILES } from '../middleware/upload.js';
import { captureLead, mapPayload, logActivity, hashKey, appUrl } from '../utils/leads.js';
import { DocFile } from '../models/Document.js';
import { notifyUsers, sendEmail, emailEnabled } from '../utils/notify.js';
import {
  applicationLink, newToken, byToken, feeFor, nextApplicationNo, fileApplicantDocs, markPaid,
  razorpayOn, testPaymentsAllowed, razorpayOrder, verifyCheckout, verifyRazorpayWebhook, safeEqual,
} from '../utils/applications.js';

/**
 * Routes that work without signing in:
 *  - website enquiry form, Lead API (API key), Facebook / Google lead webhooks
 *  - Form Desk: a student starts an application, fills it in with the secret link, uploads documents and pays.
 */
import Student from '../models/Student.js';
import { matches, sessionQuery, verified } from '../utils/student.js';
import { phoneKey } from '../models/Lead.js';

function programme(data: AnyDoc) {
  const portal = /^https:\/\/www\.mithilaiom\.edu\.in\/programs\/(mba|bba|bca|mca)$/.test(data.landingPage || '');
  if (portal && (!data.name || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(data.email || '') ||
      !/^[6-9]\d{9}$/.test(data.phone || '') || data.extra?.consent !== 'true')) {
    throw new HttpError(400, 'Name, valid email, mobile and consent are required');
  }
  return { portal };
}

const r = Router();
const INSTITUTION = () => process.env.INSTITUTION_NAME || 'Vidyqora';

/* ---------------- website enquiry ---------------- */

r.post('/enquiry', ah(async (req, res) => {
  if (req.body.company_website) return res.json({ ok: true }); // honeypot: bots fill hidden fields
  const data = mapPayload(req.body);
  if (!data.name) throw new HttpError(400, 'Enter your name');
  const { lead } = await captureLead({ source: 'Website', medium: 'organic', landingPage: req.get('referer'), ...data }, programme(data));
  res.status(201).json({ ok: true, id: lead._id });
}));

/* ---------------- Lead API (partners, portals, WhatsApp provider) ---------------- */

r.post('/leads', ah(async (req, res) => {
  const key = String(req.get('x-api-key') || req.query.api_key || '');
  if (!key) throw new HttpError(401, 'Send your API key in the x-api-key header');
  const cfg = await LeadConfig.getMain();
  const k = cfg.apiKeys.find((x) => x.active && x.hash === hashKey(key));
  if (!k) throw new HttpError(401, 'API key is not valid or was revoked');
  k.lastUsedAt = new Date();
  await cfg.save();
  const data = mapPayload(req.body);
  const { lead, duplicate } = await captureLead({ source: k.source || 'API', medium: 'api', ...data }, programme(data));
  const owner = lead.owner ? await User.findById(lead.owner).select('name').lean<AnyDoc>() : null;
  res.status(duplicate ? 200 : 201).json({ id: lead._id, duplicate, owner: owner?.name || null, stage: lead.stage });
}));

/* ---------------- Facebook / Instagram Lead Ads ---------------- */

// Meta calls this once with hub.challenge when the webhook is added in the Meta app dashboard.
r.get('/webhooks/facebook', (req, res) => {
  if (req.query['hub.mode'] === 'subscribe' && process.env.FB_VERIFY_TOKEN && req.query['hub.verify_token'] === process.env.FB_VERIFY_TOKEN) {
    return res.send(String(req.query['hub.challenge'] || ''));
  }
  res.sendStatus(403);
});

async function fetchFacebookLead(change: AnyDoc) {
  const id = String(change.value?.leadgen_id || '');
  if (!/^\d+$/.test(id) || !process.env.FB_PAGE_ACCESS_TOKEN) { console.warn('Facebook lead skipped: leadgen_id or FB_PAGE_ACCESS_TOKEN missing'); return; }
  const url = `https://graph.facebook.com/v19.0/${id}?fields=field_data,campaign_name,ad_name,form_id,platform,created_time&access_token=${encodeURIComponent(process.env.FB_PAGE_ACCESS_TOKEN)}`;
  const r2 = await fetch(url);
  const data = await r2.json() as AnyDoc;
  if (!r2.ok) throw new Error(data?.error?.message || `Graph API ${r2.status}`);
  const flat = Object.fromEntries((data.field_data || []).map((f) => [f.name, (f.values || []).join(', ')]));
  const ig = String(data.platform || '').toLowerCase() === 'ig';
  await captureLead({ ...mapPayload(flat), source: ig ? 'Instagram' : 'Facebook', medium: 'lead ads', campaign: data.campaign_name || data.ad_name || `Form ${data.form_id || change.value?.form_id || ''}`.trim(), formName: data.form_id });
}

r.post('/webhooks/facebook', (req, res) => {
  const secret = process.env.FB_APP_SECRET;
  // Without the secret there is no way to tell Meta from anyone else, so nothing is accepted.
  if (!secret) { console.warn('Facebook lead refused: set FB_APP_SECRET'); return res.sendStatus(503); }
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(req.rawBody || '').digest('hex')}`;
  if (!safeEqual(String(req.get('x-hub-signature-256') || ''), expected)) return res.sendStatus(401);
  res.sendStatus(200); // reply at once; Meta retries slow webhooks
  const changes = (req.body?.entry || []).flatMap((e) => e.changes || []).filter((c) => c.field === 'leadgen');
  (async () => { for (const c of changes) await fetchFacebookLead(c).catch((e) => console.error('Facebook lead:', e.message)); })();
});

/* ---------------- Google Ads lead form extension ---------------- */

r.post('/webhooks/google', ah(async (req, res) => {
  const b = req.body || {};
  if (!process.env.GOOGLE_LEAD_KEY || !safeEqual(String(b.google_key || ''), process.env.GOOGLE_LEAD_KEY)) throw new HttpError(401, 'Invalid key');
  const flat: AnyDoc = {};
  for (const c of b.user_column_data || []) flat[String(c.column_id || c.column_name || '').toLowerCase()] = c.string_value;
  await captureLead({
    ...mapPayload(flat), source: 'Google Ads', medium: 'lead form',
    campaign: b.campaign_name || (b.campaign_id ? `Google Ads campaign ${b.campaign_id}` : undefined), formName: b.form_id ? String(b.form_id) : undefined,
    remark: b.is_test ? 'Test lead from Google Ads' : undefined,
  });
  res.json({});
}));

/* ---------------- Form Desk (student application) ---------------- */

async function formConfig() {
  const cfg = await LeadConfig.getMain();
  return {
    institution: INSTITUTION(), title: cfg.formTitle, intro: cfg.formIntro, open: cfg.formOpen,
    fields: cfg.formFields, requiredDocs: cfg.requiredDocs, defaultFee: cfg.defaultFee, latestBirthDate: latestBirthDate(),
    programs: cfg.programs.filter((p) => p.active !== false).map((p) => ({ level: p.level, course: p.course, fee: p.fee })),
    payment: { gateway: razorpayOn() ? 'razorpay' : testPaymentsAllowed() ? 'test' : 'none', keyId: razorpayOn() ? process.env.RAZORPAY_KEY_ID : undefined },
    maxFiles: MAX_FILES, serverTime: new Date().toISOString(),
  };
}

r.get('/form', ah(async (_req, res) => res.json(await formConfig())));

const mask = (e: string) => e.replace(/^(.{2}).*(@.*)$/, '$1***$2');

// Step 1: name, email, mobile and program. Creates (or finds) the lead and a draft application.
r.post('/apply', ah(async (req, res) => {
  const cfg = await LeadConfig.getMain();
  if (!cfg.formOpen) throw new HttpError(400, 'Applications are closed at the moment');
  const { name, email, phone, level, course } = req.body;
  if (!name?.trim() || !email?.trim() || !phone?.trim()) throw new HttpError(400, 'Enter your name, email and mobile number');
  if (!/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(email.trim())) throw new HttpError(400, 'Enter a valid email address');
  if (!validPhone(phone)) throw new HttpError(400, 'Enter exactly 10 digits for the mobile number.');
  if (!validName(name)) throw new HttpError(400, 'Enter a name without numbers or symbols.');
  if (await Student.exists({ $or: [{ email: email.trim().toLowerCase() }, { phone: phoneKey(phone) }] }))
    throw new HttpError(403, 'Please sign in at /student and verify your email to apply');
  const { lead } = await captureLead({ name, email, phone, level, course, source: req.body.source || 'Website', medium: req.body.medium || 'form desk', campaign: req.body.campaign });

  if (lead.application) {
    // Never hand out someone's existing application to whoever knows their phone number: email the link instead.
    const app = await Application.findById(lead.application).select('+token');
    if (app) {
      const sent = emailEnabled() && await sendEmail(app.email, `Your application link - ${INSTITUTION()}`,
        `Dear ${app.name},\n\nContinue your application here:\n${appUrl()}/apply/${app.token}\n\nRegards,\nAdmissions Team\n${INSTITUTION()}`).catch(() => false);
      return res.json({ existing: true, emailed: !!sent, email: mask(app.email) });
    }
  }
  const token = newToken();
  const app = await Application.create({ token, lead: lead._id, name: name.trim(), email: email.trim(), phone: phone.trim(), level, course, fee: await feeFor(level, course) });
  await Lead.updateOne({ _id: lead._id }, { application: app._id });
  await logActivity(lead, 'application', 'Started an online application', { meta: { application: app._id } });
  if (emailEnabled()) {
    await sendEmail(app.email, `Your application link - ${INSTITUTION()}`,
      `Dear ${app.name},\n\nYour application has been started. Use this personal link to continue at any time:\n${appUrl()}/apply/${token}\n\nRegards,\nAdmissions Team\n${INSTITUTION()}`).catch(() => false);
  }
  res.status(201).json({ token });
}));

const view = async (app: AnyDoc) => {
  const portal = !!await Student.exists({ lead: app.lead });
  const form = await formConfig();
  const { token, lead, reviewedBy, ...application } = app.toObject();
  if (portal) application.progress = applicationProgress(app, form.fields, form.requiredDocs).sections;
  return { portal, application, form };
};
const editable = (app: AnyDoc) => {
  if (app.awaitingPayment || !['draft', 'correction'].includes(app.status)) throw new HttpError(400, 'This application has been submitted and can no longer be changed');
  // Recheck the lock at write time in case another tab submitted during this request.
  app.$where = { status: app.status, awaitingPayment: { $ne: true } };
};

function checkApplication(app: AnyDoc, cfg: AnyDoc, beforeUpload = false) {
  if (!validPhone(app.phone)) throw new HttpError(400, 'Enter exactly 10 digits for the mobile number.');
  if (!validName(app.name || '')) throw new HttpError(400, 'Enter a name without numbers or symbols.');
  const { missing } = applicationProgress(app, cfg.formFields, cfg.requiredDocs, beforeUpload);
  if (missing.length) throw new HttpError(400, `Please complete: ${missing.join(', ')}`);
}

r.use('/apply/:token', ah(async (req, res, next) => {
  const app = await byToken(req.params.token);
  res.locals.application = app;
  const student = await Student.findOne({ lead: app.lead });
  if (student) {
    res.locals.portal = true;
    const lead = await Lead.findById(app.lead);
    if (!lead || !matches(student, lead) || !verified(student) || !await Student.exists({ _id: student._id, ...sessionQuery(req.get('x-student-session')) }))
      throw new HttpError(403, 'Sign in at /student to continue');
    if (req.method === 'PUT' && req.body.phone !== undefined && req.body.phone !== student.phone)
      throw new HttpError(400, 'Use your registered mobile number');
  }
  next();
}));

r.get('/apply/:token', ah(async (req, res) => res.json(await view(await byToken(req.params.token)))));

// Save progress (any step). Fixed fields + custom answers.
r.put('/apply/:token', ah(async (req, res) => {
  const app = await byToken(req.params.token);
  editable(app);
  for (const k of ['name', 'phone', 'level', 'course']) if (req.body[k] !== undefined) app[k] = String(req.body[k]).trim();
  if (req.body.answers && typeof req.body.answers === 'object') {
    app.answers = { ...(app.answers || {}), ...req.body.answers };
    if (JSON.stringify(app.answers).length > 200_000) throw new HttpError(400, 'The answers are too long. Shorten them and try again.');
  }
  // The server owns the declaration date, including when a draft is reopened.
  if (app.answers) delete app.answers.declarationDate;
  if (req.body.level !== undefined || req.body.course !== undefined) app.fee = await feeFor(app.level, app.course);
  app.markModified('answers');
  await app.save();
  res.json(await view(app));
}));

r.post('/apply/:token/documents', ah(async (req, res, next) => {
  const app = res.locals.application;
  editable(app);
  res.locals.config = await LeadConfig.getMain();
  if (res.locals.portal) checkApplication(app, res.locals.config, true);
  next();
}), ...uploadFiles('files'), ah(async (req, res) => {
  const { application: app, config: cfg } = res.locals;
  const files = (req.files as Express.Multer.File[]) || [];
  if (!files.length) throw new HttpError(400, 'Choose a file to upload');
  const labels = ([] as string[]).concat(req.body.labels || []);
  const added = toFiles(files).map((f, i) => ({ ...f, label: labels[i] || req.body.label || 'Document' }));
  // File fields can limit the file types and size (e.g. photo: jpg/png up to 1 MB).
  const problem = added.map((f) => {
    const fld = cfg.formFields.find((x) => x.type === 'file' && x.label === f.label);
    if (!fld) return '';
    const ext = path.extname(f.name).toLowerCase();
    const allowed = String(fld.accept || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (allowed.length && !allowed.includes(ext)) return `${fld.label}: only ${allowed.map((x) => x.replace('.', '')).join(', ')} files are allowed`;
    if (fld.maxMB && f.size > fld.maxMB * 1048576) return `${fld.label}: the file must be under ${fld.maxMB} MB`;
    return '';
  }).find(Boolean)
    || (app.documents.length + added.length > 20 ? 'You can upload up to 20 documents' : '');
  if (problem) {
    await removeUploads(files);
    throw new HttpError(400, problem);
  }
  app.documents.push(...added);
  await app.save();
  res.json(await view(app));
}));

r.get('/apply/:token/documents/:index', ah((req, res) => {
  sendUpload(res, res.locals.application.documents[Number(req.params.index)]);
}));

r.delete('/apply/:token/documents/:index', ah(async (req, res) => {
  const app = await byToken(req.params.token);
  editable(app);
  const i = Number(req.params.index);
  const doc = app.documents[i];
  if (!doc) throw new HttpError(404, 'Document not found');
  app.documents.splice(i, 1);
  await app.save();
  // A correction can remove a file already listed in the lead's folder.
  await DocFile.updateMany({ source: 'applicant', path: doc.path }, { deletedAt: new Date() });
  await fs.unlink(path.join(UPLOAD_DIR, path.basename(doc.path))).catch(() => {});
  res.json(await view(app));
}));

r.post('/apply/:token/submit', ah(async (req, res) => {
  const app = await byToken(req.params.token);
  editable(app);
  const cfg = await LeadConfig.getMain();
  checkApplication(app, cfg);
  if (req.body?.consent !== true) throw new HttpError(400, 'Confirm that you have reviewed the application and understand it will be locked.');
  app.submissionConsentAt = new Date();
  if (cfg.formFields.some(f => f.key === 'declarationDate')) {
    app.answers = { ...app.answers, declarationDate: app.submissionConsentAt.toISOString().slice(0, 10) };
    app.markModified('answers');
  }

  const wasCorrection = app.status === 'correction';
  if (!app.applicationNo) app.applicationNo = await nextApplicationNo();
  app.fee = await feeFor(app.level, app.course);
  app.awaitingPayment = false;
  if (wasCorrection) app.reviewRemarks = undefined;
  app.status = 'submitted';
  app.submittedAt = new Date();
  if (app.payment?.status !== 'paid') app.payment = { ...(app.payment?.toObject?.() || {}), status: app.fee > 0 ? 'pending' : 'none' };
  await app.save();
  await fileApplicantDocs(app);

  const lead = app.lead ? await Lead.findById(app.lead) : null;
  if (lead) {
    const paid = app.payment.status === 'paid';
    Object.assign(lead, { stage: 'Submitted', subStage: paid ? 'Payment Done' : app.fee > 0 ? 'Payment Pending' : 'Payment Done', payment: paid ? 'paid' : app.fee > 0 ? 'pending' : 'none',
      ...(res.locals.portal ? {} : { level: app.level || lead.level, course: app.course || lead.course }) });
    await lead.save();
    await logActivity(lead, 'application', `${wasCorrection ? 'Corrected application resubmitted' : 'Application submitted'}: ${app.applicationNo}`, { meta: { applicationNo: app.applicationNo } });
    if (lead.owner) await notifyUsers([lead.owner], { title: `Application submitted: ${lead.name}`, body: `${app.applicationNo} | ${app.course || ''}`, link: `/leads/${lead._id}` });
  }
  if (cfg.emails?.applied) {
    await sendEmail(app.email, `Application received - ${app.applicationNo}`,
      `Dear ${app.name},\n\nWe have received your application ${app.applicationNo} for ${[app.level, app.course].filter(Boolean).join(' ')}.${app.fee > 0 && app.payment.status !== 'paid' ? `\n\nPlease pay the application fee of Rs. ${app.fee.toLocaleString('en-IN')} using this link:\n${await applicationLink(app, req.params.token)}` : ''}\n\nRegards,\nAdmissions Team\n${INSTITUTION()}`).catch(() => false);
  }
  res.json(await view(app));
}));

/* ---------------- payment ---------------- */

r.post('/apply/:token/pay', ah(async (req, res) => {
  const app = await byToken(req.params.token);
  if (!['submitted', 'approved'].includes(app.status)) throw new HttpError(400, 'Submit the application before paying');
  if (app.payment?.status === 'paid') throw new HttpError(400, 'The fee is already paid');
  if (!(app.fee > 0)) throw new HttpError(400, 'No fee is due for this application');
  if (razorpayOn()) {
    const order = await razorpayOrder(app.fee, app.applicationNo, { application: String(app._id) });
    // Keep earlier orders too: the student may complete a checkout opened before this one.
    const previous = app.payment?.orderId ? [app.payment.orderId] : [];
    await Application.updateOne({ _id: app._id, 'payment.status': { $ne: 'paid' } },
      { $set: { 'payment.status': 'pending', 'payment.orderId': order.id }, $addToSet: { 'payment.orderIds': { $each: [...previous, order.id] } } });
    return res.json({ gateway: 'razorpay', keyId: process.env.RAZORPAY_KEY_ID, orderId: order.id, amount: order.amount, currency: 'INR',
      name: INSTITUTION(), description: `Application fee ${app.applicationNo}`, prefill: { name: app.name, email: app.email, contact: app.phone } });
  }
  if (testPaymentsAllowed()) return res.json({ gateway: 'test', amount: app.fee * 100 });
  throw new HttpError(503, 'Online payment is not set up yet. Please contact the admissions office');
}));

r.post('/apply/:token/pay/verify', ah(async (req, res) => {
  let app: AnyDoc = await byToken(req.params.token);
  if (app.payment?.status === 'paid') return res.json(await view(app));
  if (!['submitted', 'approved'].includes(app.status) || !app.applicationNo || !(app.fee > 0)) throw new HttpError(400, 'Complete the form before paying');
  if (razorpayOn()) {
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body;
    if (typeof orderId !== 'string' || ![app.payment?.orderId, ...(app.payment?.orderIds || [])].includes(orderId) || !verifyCheckout(orderId, paymentId, signature)) throw new HttpError(400, 'Payment could not be verified. If money was deducted, it will be confirmed automatically or refunded');
    app = await markPaid(app, { txnId: paymentId, orderId, mode: 'Razorpay', token: req.params.token });
  } else if (testPaymentsAllowed() && req.body.test) {
    app = await markPaid(app, { txnId: `TEST${crypto.randomBytes(4).toString('hex').toUpperCase()}`, mode: 'Test payment', token: req.params.token });
  } else throw new HttpError(400, 'Payment could not be verified');
  res.json(await view(app));
}));

// Razorpay server-to-server confirmation: covers students who close the browser right after paying.
r.post('/webhooks/razorpay', ah(async (req, res) => {
  if (!req.rawBody || !verifyRazorpayWebhook(req.rawBody, String(req.get('x-razorpay-signature') || ''))) return res.sendStatus(400);
  const p = req.body?.payload?.payment?.entity;
  if (['payment.captured', 'order.paid'].includes(req.body?.event) && p?.order_id) {
    const app = await Application.findOne({ $or: [{ 'payment.orderId': String(p.order_id) }, { 'payment.orderIds': String(p.order_id) }] });
    if (app) await markPaid(app, { txnId: p.id, orderId: p.order_id, mode: `Razorpay ${p.method || ''}`.trim() });
  }
  res.json({ ok: true });
}));

export default r;
