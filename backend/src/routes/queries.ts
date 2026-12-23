import { Router } from 'express';
import { ah, allow, protect } from '../middleware/auth.js';
import Lead, { LeadActivity } from '../models/Lead.js';

const router = Router();
const pageSize = 20;

// Student submissions are already stored as notes on the lead timeline.
router.get('/', protect, allow('admin'), ah(async (req, res) => {
  const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(req.query.page) || 1)));
  const term = String(req.query.q || '').trim().slice(0, 150);
  const pattern = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const searchFields = ['body', 'meta.category', 'meta.group', 'meta.form', 'student.name',
    'student.leadNo', 'student.phone', 'student.email', 'student.course'];
  const [result] = await LeadActivity.aggregate([
    { $match: { type: 'note', 'meta.event': 'studentQuery' } },
    { $sort: { createdAt: -1, _id: -1 } },
    { $lookup: { from: Lead.collection.name, localField: 'lead', foreignField: '_id', as: 'student' } },
    { $unwind: '$student' },
    { $match: { 'student.deletedAt': null, ...(term && { $or: searchFields.map(key => ({ [key]: pattern })) }) } },
    { $project: {
      body: 1, createdAt: 1, 'meta.category': 1, 'meta.group': 1, 'meta.form': 1, 'meta.attachment': 1,
      'student._id': 1, 'student.leadNo': 1, 'student.name': 1, 'student.phone': 1, 'student.email': 1,
      'student.course': 1, 'student.city': 1, 'student.state': 1, 'student.country': 1,
    } },
    { $facet: { items: [{ $skip: (page - 1) * pageSize }, { $limit: pageSize }], count: [{ $count: 'total' }] } },
  ]);
  res.json({ items: result.items, total: result.count[0]?.total || 0, page, pageSize });
}));

export default router;
