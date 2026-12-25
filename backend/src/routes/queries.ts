import { sendUpload } from '../middleware/upload.js';
import { Router } from 'express';
import { ah, allow, protect, HttpError } from '../middleware/auth.js';
import Lead, { LeadActivity } from '../models/Lead.js';
import User from '../models/User.js';
import Student from '../models/Student.js';
import { matches, queryReplyMessage, verified } from '../utils/student.js';
import { sendStudentEmail } from '../utils/notify.js';
import { filterRange } from '../utils/leads.js';

const router = Router();

// Student submissions are already stored as notes on the lead timeline.
const inbox = ah(async (req, res) => {
  const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(req.query.page) || 1)));
  const pageSize = Math.max(1, Math.min(100, Math.floor(Number(req.query.limit) || 10)));
  const term = String(req.query.q || '').trim().slice(0, 150);
  const pattern = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const searchFields = ['body', 'meta.category', 'meta.group', 'meta.form', 'student.name', 'assignee.name',
    'student.leadNo', 'student.phone', 'student.email', 'student.course'];
  const status = String(req.query.status || '');
  const filter = status === 'pending' ? { 'meta.replies.0': { $exists: false } }
    : status === 'replied' ? { 'meta.replies.0': { $exists: true } }
    : status === 'unassigned' ? { assignee: null } : {};
  // Whole days in India time, matching the lead filters.
  const submitted = filterRange(req.query.from, req.query.to);
  const [result] = await LeadActivity.aggregate([
    { $match: { type: 'note', 'meta.event': 'studentQuery', ...(req.query.group && { 'meta.group': String(req.query.group) }),
      ...(submitted && { createdAt: submitted }) } },
    { $sort: { createdAt: -1, _id: -1 } },
    { $lookup: { from: Lead.collection.name, localField: 'lead', foreignField: '_id', as: 'student' } },
    { $unwind: '$student' },
    // Follow the lead's current assignment, including older questions and later transfers.
    { $match: { 'student.deletedAt': null, ...(req.user.role !== 'admin' && { 'student.owner': req.user._id }) } },
    { $lookup: { from: User.collection.name, localField: 'student.owner', foreignField: '_id', as: 'owners',
      pipeline: [{ $match: { active: true, deletedAt: null } }, { $project: { name: 1 } }] } },
    { $set: { assignee: { $first: '$owners' } } },
    { $match: { ...filter, ...(term && { $or: searchFields.map(key => ({ [key]: pattern })) }) } },
    { $project: {
      body: 1, createdAt: 1, assignee: 1, 'meta.replies': 1, 'meta.category': 1, 'meta.group': 1, 'meta.form': 1, 'meta.attachment': 1,
      'student._id': 1, 'student.leadNo': 1, 'student.name': 1, 'student.phone': 1, 'student.email': 1,
      'student.course': 1, 'student.city': 1, 'student.state': 1, 'student.country': 1,
    } },
    { $facet: { items: [{ $skip: (page - 1) * pageSize }, { $limit: pageSize }], count: [{ $count: 'total' }] } },
  ]);
  res.json({ items: result.items, total: result.count[0]?.total || 0, page, pageSize });
});

router.get('/', protect, allow('admin'), inbox);
router.get('/assigned', protect, allow('counsellor', 'manager'), inbox);

router.get('/:id/attachment', protect, allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const query = await LeadActivity.findOne({ _id: req.params.id, type: 'note', 'meta.event': 'studentQuery' });
  if (!query || !await Lead.exists({ _id: query.lead, ...(req.user.role !== 'admin' && { owner: req.user._id }) }))
    throw new HttpError(404, 'Query not found');
  sendUpload(res, query.meta?.attachment);
}));

router.post('/:id/replies', protect, allow('admin'), ah(async (req, res) => {
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  if (!body || body.length > 2000) throw new HttpError(400, 'Enter a reply of up to 2,000 characters.');
  if (!/^[a-f\d]{24}$/i.test(req.params.id)) throw new HttpError(404, 'Query not found');
  const filter = { _id: req.params.id, type: 'note', 'meta.event': 'studentQuery' };
  const query = await LeadActivity.findOne(filter).select('lead meta.category');
  const lead = query && await Lead.findById(query.lead).select('name email phone');
  if (!query || !lead) throw new HttpError(404, 'Query not found');
  const reply = { body, author: req.user.name, user: req.user._id, createdAt: new Date() };
  const saved = await LeadActivity.updateOne({ ...filter, lead: query.lead }, {
    $push: { 'meta.replies': reply }, $set: { 'meta.lastReplyAt': reply.createdAt },
  });
  if (!saved.matchedCount) throw new HttpError(404, 'Query not found');
  // A failed notification must not prompt a second copy of the saved reply.
  let emailSent = false;
  try {
    const student = await Student.findOne({ lead: lead._id }).select('email phone emailVerified');
    if (student && verified(student) && matches(student, lead)) {
      const mail = queryReplyMessage(lead.name, query.meta?.category || 'admissions');
      emailSent = await sendStudentEmail(student.email, mail.title, mail.body);
    }
  } catch {
    console.error('Could not send reply notification for query', query._id);
  }
  res.status(201).json({ ok: true, emailSent });
}));

export default router;
