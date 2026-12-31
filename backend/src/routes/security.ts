import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { AnyDoc } from '../types.js';
import AuditLog, { AUDIT_KINDS } from '../models/AuditLog.js';
import Application from '../models/Application.js';
import Lead from '../models/Lead.js';
import Student from '../models/Student.js';
import User from '../models/User.js';
import { ah, allow, grant, protect } from '../middleware/auth.js';
import { filterRange } from '../utils/leads.js';

/** Security log for Super Admins, and for roles given the Security section (Permissions page). */
const r = Router();
r.use(protect, grant('security'), allow('admin'));

r.get('/', ah(async (req, res) => {
  const page = Math.max(1, Math.min(100_000, Math.floor(Number(req.query.page) || 1)));
  const limit = Math.max(1, Math.min(100, Math.floor(Number(req.query.limit) || 10)));
  const filter: AnyDoc = {};
  const kind = String(req.query.kind || '');
  if ((AUDIT_KINDS as readonly string[]).includes(kind)) filter.kind = kind;
  const range = filterRange(req.query.from, req.query.to);
  if (range) filter.createdAt = range;
  const q = String(req.query.q || '').trim().slice(0, 100);
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ who: rx }, { ip: rx }, { action: rx }];
  }
  const day = { $gt: new Date(Date.now() - 86400000) };
  const [items, total, failed, exported, refused] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean<AnyDoc[]>(),
    AuditLog.countDocuments(filter),
    ...['failed', 'export', 'refused'].map((k) => AuditLog.countDocuments({ kind: k, createdAt: day })),
  ]);
  // Show which student or team member an entry is about.
  const ids = (type: string) => items.flatMap((x) => new RegExp(`^/api/${type}/([a-f\\d]{24})`, 'i').exec(x.target || '')?.[1] || []);
  const names = new Map<string, string>();
  await Promise.all(([['leads', Lead], ['applications', Application], ['users', User]] as const).map(async ([type, Model]) => {
    const found = ids(type);
    if (found.length) for (const d of await (Model as any).find({ _id: { $in: found } }).setOptions({ withDeleted: true }).select('name').lean()) names.set(String(d._id), d.name);
  }));
  res.json({ total, summary: { failed, exported, refused }, items: items.map((x) => {
    const id = /^\/api\/(?:leads|applications|users)\/([a-f\d]{24})/i.exec(x.target || '')?.[1];
    return { ...x, about: id ? names.get(id) : /^\/api\/reports\/([\w-]+)/.exec(x.target || '')?.[1] };
  }) });
}));

// Emergency button: ends every other session, staff and student. Passwords stay the same.
r.post('/sign-out', ah(async (req, res) => {
  const staff = await User.updateMany({ _id: { $ne: req.user._id } }, { sessionVersion: randomUUID() });
  const students = await Student.updateMany({ sessionUntil: { $gt: new Date() } }, { sessionUntil: new Date(0) });
  res.json({ staff: staff.modifiedCount, students: students.modifiedCount });
}));

export default r;
