import { sendUpload } from '../middleware/upload.js';
import type { AnyDoc } from '../types.js';
import { Router } from 'express';
import Application from '../models/Application.js';
import Lead from '../models/Lead.js';
import User from '../models/User.js';
import { ah, allow, HttpError } from '../middleware/auth.js';
import { trashRoutes } from '../utils/trashRoutes.js';
import { cancelFollowUps, filterRange, logActivity } from '../utils/leads.js';
import { notifyUsers, sendEmail, sendStudentEmail } from '../utils/notify.js';
import { sendExcel, fmtDate } from '../utils/excel.js';
import { applicationLink, markPaid } from '../utils/applications.js';
import { correctionMessage } from '../utils/student.js';

/** Form Desk: Admin and Admission Managers review applications; Accounts view them and record payments. */
const r = Router();
const INSTITUTION = () => process.env.INSTITUTION_NAME || 'Vidyqora';
trashRoutes(r, Application, { roles: ['admin'] });

/** The date shown in the list: when it was submitted, or started if it is still in progress. */
function dateFilter(q): AnyDoc {
  const range = filterRange(q.from, q.to);
  return range ? { $and: [{ $or: [{ submittedAt: range }, { submittedAt: null, createdAt: range }] }] } : {};
}

function filter(q): AnyDoc {
  const f: AnyDoc = dateFilter(q);
  if (q.status) f.status = String(q.status);
  if (q.payment) f['payment.status'] = String(q.payment);
  if (q.course) f.course = String(q.course);
  if (q.q) {
    const rx = new RegExp(String(q.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    f.$or = [{ name: rx }, { email: rx }, { phone: rx }, { applicationNo: rx }];
  }
  return f;
}

r.get('/', allow('admin', 'manager', 'accounts'), ah(async (req, res) => {
  const items = await Application.find(filter(req.query)).populate({ path: 'lead', select: 'owner source', populate: { path: 'owner', select: 'name' } })
    .sort({ submittedAt: -1, createdAt: -1 }).limit(2000).lean();
  const counts = Object.fromEntries((await Application.aggregate([{ $match: dateFilter(req.query) }, { $group: { _id: '$status', n: { $sum: 1 } } }])).map((x) => [x._id, x.n]));
  const [paid] = await Application.aggregate([{ $match: { 'payment.status': 'paid' } }, { $group: { _id: null, amount: { $sum: '$fee' }, n: { $sum: 1 } } }]);
  res.json({ items, counts, collected: paid?.amount || 0, paidCount: paid?.n || 0 });
}));

r.get('/export', allow('admin', 'manager', 'accounts'), ah(async (req, res) => {
  const items = await Application.find(filter(req.query)).populate({ path: 'lead', select: 'owner source', populate: { path: 'owner', select: 'name' } }).sort({ submittedAt: -1 }).lean();
  await sendExcel(res, {
    filename: 'applications', title: 'Form Desk applications', filters: `${items.length} applications`,
    columns: [{ header: 'Application No', key: 'no', width: 16 }, { header: 'Name', key: 'name', width: 22 }, { header: 'Email', key: 'email', width: 26 },
      { header: 'Mobile', key: 'phone', width: 14 }, { header: 'Program', key: 'level', width: 10 }, { header: 'Course', key: 'course', width: 12 },
      { header: 'Status', key: 'status', width: 12 }, { header: 'Submitted', key: 'submitted', width: 12 }, { header: 'Fee (Rs.)', key: 'fee', width: 10 },
      { header: 'Payment', key: 'payment', width: 10 }, { header: 'Receipt', key: 'receipt', width: 16 }, { header: 'Transaction', key: 'txn', width: 22 },
      { header: 'Paid on', key: 'paidAt', width: 12 }, { header: 'Source', key: 'source', width: 14 }, { header: 'Lead owner', key: 'owner', width: 18 }],
    rows: items.map((a) => ({ no: a.applicationNo, name: a.name, email: a.email, phone: a.phone, level: a.level, course: a.course, status: a.status,
      submitted: fmtDate(a.submittedAt), fee: a.fee, payment: a.payment?.status, receipt: a.payment?.receiptNo, txn: a.payment?.txnId, paidAt: fmtDate(a.payment?.paidAt),
      source: (a.lead as AnyDoc)?.source, owner: (a.lead as AnyDoc)?.owner?.name })),
  });
}));

r.get('/:id/documents/:index', allow('admin', 'manager', 'accounts'), ah(async (req, res) => {
  const app = await Application.findById(req.params.id).select('documents');
  sendUpload(res, app?.documents[Number(req.params.index)]);
}));

r.get('/:id', allow('admin', 'manager', 'accounts'), ah(async (req, res) => {
  const a = await Application.findById(req.params.id).populate('reviewedBy', 'name').populate({ path: 'lead', select: 'name owner stage subStage source', populate: { path: 'owner', select: 'name' } }).lean();
  if (!a) throw new HttpError(404, 'Application not found');
  res.json(a);
}));

// approve | reject | correction (sends it back to the student to edit)
r.put('/:id/review', allow('admin', 'manager'), ah(async (req, res) => {
  const a = await Application.findById(req.params.id).select('+token');
  if (!a) throw new HttpError(404, 'Application not found');
  const { status, remarks } = req.body;
  if (!['approved', 'rejected', 'correction'].includes(status)) throw new HttpError(400, 'Choose approve, reject or ask for correction');
  if (a.status === 'draft') throw new HttpError(400, 'The student has not submitted this application yet');
  if (status !== 'approved' && !String(remarks || '').trim()) throw new HttpError(400, 'Tell the student why');
  Object.assign(a, { status, reviewRemarks: remarks, reviewedBy: req.user._id, reviewedAt: new Date() });
  await a.save();
  const label = { approved: 'approved', rejected: 'not approved', correction: 'returned for correction' }[status];
  const correction = status === 'correction';
  const message = correction ? correctionMessage(a.name, a.applicationNo, remarks, await applicationLink(a, a.token)) : null;
  const lead = a.lead ? await Lead.findById(a.lead) : null;
  if (lead) {
    if (status === 'approved' && a.payment?.status === 'paid') { lead.subStage = 'Student Enrolled'; await lead.save(); }
    if (status === 'rejected') { Object.assign(lead, { stage: 'Closed', subStage: 'Application Rejected' }); await lead.save(); await cancelFollowUps(lead._id); }
    await logActivity(lead, 'application', message?.title || `Application ${label}`, {
      user: req.user._id, body: remarks,
      ...(correction && { meta: { event: 'applicationCorrection', application: a._id } }),
    });
    if (lead.owner && !correction) await notifyUsers([lead.owner], { title: `Application ${label}: ${a.name}`, body: remarks, link: `/leads/${lead._id}` });
  }
  let staffNotified = false;
  if (message) {
    try {
      const admins = await User.find({ role: 'admin', active: true }).select('_id').lean();
      const reviewers = new Set([String(req.user._id), ...admins.map(u => String(u._id))]);
      const notice = { title: message.title, body: `${a.name} — ${remarks}` };
      await notifyUsers([...reviewers], { ...notice, link: '/formdesk?tab=correction' });
      if (lead?.owner && !reviewers.has(String(lead.owner))) {
        await notifyUsers([lead.owner], { ...notice, link: `/leads/${lead._id}` });
      }
      staffNotified = true;
    } catch {
      console.error('Could not notify all reviewers for application', a._id);
    }
  }
  const emailSent = message
    ? await sendStudentEmail(a.email, message.title, message.body).catch(() => false)
    : await sendEmail(a.email, `Application ${a.applicationNo} ${label} - ${INSTITUTION()}`,
      `Dear ${a.name},\n\nYour application ${a.applicationNo} has been ${label}.${remarks ? `\n\nRemarks: ${remarks}` : ''}\n\nRegards,\nAdmissions Team\n${INSTITUTION()}`).catch(() => false);
  const { token, ...out } = a.toObject();
  res.json({ ...out, emailSent, ...(correction && { staffNotified }) });
}));

// Payment taken at the counter (cash, DD, bank transfer)
r.post('/:id/record-payment', allow('admin', 'accounts'), ah(async (req, res) => {
  const a = await Application.findById(req.params.id);
  if (!a) throw new HttpError(404, 'Application not found');
  if (a.payment?.status === 'paid') throw new HttpError(400, 'The fee is already paid');
  if (!['submitted', 'approved'].includes(a.status)) throw new HttpError(400, 'Payment is available only for submitted or approved applications');
  res.json(await markPaid(a, { txnId: req.body.reference, mode: req.body.mode || 'Cash' }));
}));

r.delete('/:id', allow('admin'), ah(async (req, res) => {
  const a = await Application.findById(req.params.id);
  if (!a) throw new HttpError(404, 'Application not found');
  await a.softDelete(req.user);
  res.json({ message: 'Application deleted' });
}));

export default r;
