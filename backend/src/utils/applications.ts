import type { AnyDoc } from '../types.js';
import crypto from 'crypto';
import Application from '../models/Application.js';
import Lead from '../models/Lead.js';
import LeadConfig from '../models/LeadConfig.js';
import { Folder, DocFile } from '../models/Document.js';
import Student from '../models/Student.js';
import User from '../models/User.js';
import { HttpError } from '../middleware/auth.js';
import { logActivity, appUrl } from './leads.js';
import { notifyUsers, sendEmail } from './notify.js';

export const newToken = () => crypto.randomBytes(24).toString('base64url');

/** VQ-2026-00001, from an atomic counter so two submissions never share a number. */
export async function nextApplicationNo() {
  const cfg = await LeadConfig.findOneAndUpdate({ key: 'main' }, { $inc: { appSeq: 1 } }, { returnDocument: 'after', upsert: true });
  return `VQ-${new Date().getFullYear()}-${String(cfg.appSeq).padStart(5, '0')}`;
}

/** Application fee for a level / course (Form Desk programs), falling back to the default fee. */
export async function feeFor(level?: string, course?: string) {
  const cfg = await LeadConfig.getMain();
  const p = cfg.programs.find((x) => x.active !== false && (x.course || '') === (course || '') && (!x.level || x.level === level));
  return p ? p.fee : cfg.defaultFee || 0;
}

/** The lead's open application, or a new draft. Returns the secret token for the apply link. */
export async function openApplicationFor(lead: AnyDoc) {
  if (lead.application) {
    const existing = await Application.findById(lead.application).select('+token');
    if (existing) return { application: existing, token: existing.token, created: false };
  }
  const token = newToken();
  const application = await Application.create({
    token, lead: lead._id, name: lead.name, email: lead.email || 'not-given@example.com', phone: lead.phone || '-',
    level: lead.level, course: lead.course, fee: await feeFor(lead.level, lead.course),
  });
  await Lead.updateOne({ _id: lead._id }, { application: application._id });
  lead.application = application._id;
  return { application, token, created: true };
}

/** Finds an application by its apply-link token (the only way an applicant reaches it). */
export async function byToken(token: string) {
  if (!token || token.length < 20) throw new HttpError(404, 'This application link is not valid');
  const app = await Application.findOne({ token });
  if (!app) throw new HttpError(404, 'This application link is not valid or the application was removed');
  return app;
}

/* ---------- need folders ---------- */

/** Root "Leads" folder that holds one folder per lead. */
async function leadsRoot() {
  return (await Folder.findOne({ name: 'Leads', parent: null, lead: null })) || Folder.create({ name: 'Leads', parent: null });
}

/** The lead's own folder ("Priya Sharma - 98xxxx3210") under Leads, created on first use. */
export async function leadFolder(lead: AnyDoc) {
  const root = await leadsRoot();
  return (await Folder.findOne({ lead: lead._id, parent: root._id }))
    || Folder.create({ name: `${lead.name}${lead.phone ? ` - ${lead.phone}` : ''}`, parent: root._id, lead: lead._id });
}

/** Files the applicant uploaded go into the lead's folder too, so counsellors find them in one place. */
export async function fileApplicantDocs(app: AnyDoc) {
  if (!app.lead || !app.documents?.length) return;
  const lead = await Lead.findById(app.lead).lean<AnyDoc>();
  if (!lead) return;
  const folder = await leadFolder(lead);
  const have = new Set((await DocFile.find({ folder: folder._id }).select('path').lean()).map((f) => f.path));
  const docs = app.documents.filter((d) => !have.has(d.path)).map((d) => ({ folder: folder._id, name: d.label ? `${d.label} - ${d.name}` : d.name, path: d.path, size: d.size, source: 'applicant' }));
  if (docs.length) await DocFile.insertMany(docs);
}

export async function applicationLink(app: AnyDoc, token?: string) {
  if (app.lead && await Student.exists({ lead: app.lead })) {
    return appUrl() + '/student?tab=All%20Application%20Forms';
  }
  return token ? appUrl() + '/apply/' + token : appUrl();
}

/** Older portal versions locked confirmed forms as drafts until the fee was paid. */
export async function migrateConfirmedApplications() {
  const legacy = { status: 'draft', awaitingPayment: true };
  for await (const app of Application.find(legacy).cursor()) {
    await fileApplicantDocs(app);
    const paid = app.payment?.status === 'paid';
    await Lead.updateOne({ _id: app.lead, application: app._id }, {
      stage: 'Submitted', subStage: paid ? 'Payment Done' : 'Payment Pending',
      payment: paid ? 'paid' : 'pending',
    });
    await Application.updateOne({ _id: app._id, ...legacy }, {
      status: 'submitted', awaitingPayment: false,
      submittedAt: app.submissionConsentAt || app.updatedAt || app.createdAt,
    });
  }
}

/* ---------- payment gateway (Razorpay) ---------- */

export const razorpayOn = () => !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
/** Without gateway keys, payments are recorded directly for testing, except in production. */
export const testPaymentsAllowed = () => !razorpayOn() && process.env.NODE_ENV !== 'production';

export async function razorpayOrder(amountRupees: number, receipt: string, notes: AnyDoc) {
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const r = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
    body: JSON.stringify({ amount: Math.round(amountRupees * 100), currency: 'INR', receipt, notes }),
  });
  const data = await r.json() as AnyDoc;
  if (!r.ok) throw new HttpError(502, `Payment gateway error: ${data?.error?.description || r.statusText}`);
  return data;
}

export const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a); const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** Checkout signature = HMAC-SHA256(order_id|payment_id, key secret). */
export const verifyCheckout = (orderId: string, paymentId: string, signature: string) =>
  safeEqual(crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '').update(`${orderId}|${paymentId}`).digest('hex'), String(signature || ''));

/** Webhook signature = HMAC-SHA256(raw body, webhook secret). */
export const verifyRazorpayWebhook = (raw: Buffer, signature: string) =>
  !!process.env.RAZORPAY_WEBHOOK_SECRET && safeEqual(crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(raw).digest('hex'), String(signature || ''));

/** Records a successful payment on the application and moves the lead to Submitted / Payment Done. */
export async function markPaid(app: AnyDoc, { txnId, mode, orderId, token }: { txnId?: string; mode?: string; orderId?: string; token?: string }) {
  if (app.payment?.status === 'paid') return app;
  app.payment = { ...(app.payment?.toObject?.() || app.payment || {}), status: 'paid', txnId, mode: mode || 'Online', orderId: orderId || app.payment?.orderId,
    paidAt: new Date(), receiptNo: `RCPT-${Date.now().toString().slice(-8)}` };
  const paid = await Application.findOneAndUpdate({ _id: app._id, 'payment.status': { $ne: 'paid' } },
    { $set: { payment: app.payment.toObject() } }, { returnDocument: 'after' });
  if (!paid) return Application.findById(app._id).orFail();
  app = paid;
  const lead = app.lead ? await Lead.findById(app.lead) : null;
  if (lead) {
    lead.payment = 'paid';
    if (app.status !== 'rejected') {
      lead.stage = 'Submitted';
      lead.subStage = app.status === 'approved' ? 'Student Enrolled' : 'Payment Done';
    }
    await lead.save();
    await logActivity(lead, 'payment', `Application fee paid: Rs. ${Number(app.fee).toLocaleString('en-IN')}`, { body: `Receipt ${app.payment.receiptNo}, transaction ${txnId || '-'}`, meta: { amount: app.fee, txnId, receiptNo: app.payment.receiptNo } });
    if (lead.owner) await notifyUsers([lead.owner], { title: `Fee paid: ${lead.name}`, body: `${app.applicationNo} | Rs. ${Number(app.fee).toLocaleString('en-IN')}`, link: `/leads/${lead._id}` });
  }
  const cfg = await LeadConfig.getMain();
  if (cfg.emails?.paid) {
    const inst = process.env.INSTITUTION_NAME || 'Vidyqora';
    await sendEmail(app.email, `Payment received - ${app.applicationNo}`,
      `Dear ${app.name},\n\nWe have received your application fee.\n\nApplication: ${app.applicationNo}\nAmount: Rs. ${Number(app.fee).toLocaleString('en-IN')}\nReceipt: ${app.payment.receiptNo}\nTransaction: ${txnId || '-'}\n\nView your application: ${await applicationLink(app, token)}\n\nRegards,\nAdmissions Team\n${inst}`).catch(() => false);
    const accounts = await User.find({ role: { $in: ['admin', 'accounts'] }, active: true }).select('_id').lean();
    await notifyUsers(accounts.map((a) => a._id), { title: `Application fee received: ${app.name}`, body: `${app.applicationNo} | Rs. ${Number(app.fee).toLocaleString('en-IN')}`, link: '/formdesk' });
  }
  return app;
}
