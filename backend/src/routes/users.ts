import type { AnyDoc } from '../types.js';
import { Router } from 'express';
import User from '../models/User.js';
import LeadConfig from '../models/LeadConfig.js';
import { ah, allow, HttpError, staffPassword } from '../middleware/auth.js';
import { trashRoutes } from '../utils/trashRoutes.js';

/** Team accounts: Super Admin, Admission Managers, Counsellors (lead owners) and Accounts. */
const r = Router();
const FIELDS = ['name', 'email', 'role', 'phone', 'department', 'designation', 'employeeId', 'active'];
const pick = (b) => Object.fromEntries(FIELDS.filter((k) => b[k] !== undefined).map((k) => [k, b[k]]));

// A role given the Users section (Permissions page) manages everyone except admins.
r.use(ah(async (req, _res, next) => {
  if (!req.user.actualRole || req.method === 'GET') return next();
  if (req.body?.role === 'admin') throw new HttpError(403, 'Only an admin can create or promote admins');
  const id = req.path.split('/')[1];
  if (/^[0-9a-f]{24}$/i.test(id || '')) {
    const target = await User.findById(id).setOptions({ withDeleted: true }).select('role').lean<AnyDoc>();
    if (target?.role === 'admin') throw new HttpError(403, 'Only an admin can change admin accounts');
  }
  next();
}));

// A permanently removed user also leaves the round-robin list and assignment rules.
trashRoutes(r, User, {
  roles: ['admin'],
  scope: (req) => (req.query.role ? { role: String(req.query.role) } : {}),
  onPurge: (u) => LeadConfig.updateOne({ key: 'main' }, { $pull: { owners: { user: u._id }, 'rules.$[].owners': u._id } }),
});

r.get('/', allow('admin', 'manager'), ah(async (req, res) => {
  const { role, q, active } = req.query;
  const f: AnyDoc = {};
  if (role) f.role = String(role);
  if (active !== undefined && active !== '') f.active = active === 'true';
  if (q) {
    const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    f.$or = [{ name: rx }, { email: rx }, { phone: rx }, { employeeId: rx }];
  }
  res.json(await User.find(f).sort({ role: 1, name: 1 }).limit(500).lean());
}));

r.post('/', allow('admin'), ah(async (req, res) => {
  const data = pick(req.body);
  data.password = staffPassword(req.body.password);
  const user = await User.create(data);
  if (user.role === 'admin') res.locals.newAdmin = user.name;
  const o = user.toObject(); delete o.password;
  res.status(201).json(o);
}));

r.put('/:id', allow('admin'), ah(async (req, res) => {
  const user = await User.findById(req.params.id).select('+password');
  if (!user) throw new HttpError(404, 'User not found');
  if (req.body.active === false && String(user._id) === String(req.user._id)) throw new HttpError(400, 'You cannot deactivate your own account');
  if (req.body.role && req.body.role !== 'admin' && String(user._id) === String(req.user._id)) throw new HttpError(400, 'You cannot remove your own admin role');
  const wasAdmin = user.role === 'admin';
  Object.assign(user, pick(req.body));
  if (req.body.password !== undefined) user.password = staffPassword(req.body.password);
  await user.save();
  if (user.role === 'admin' && !wasAdmin) res.locals.newAdmin = user.name;
  const o = user.toObject(); delete o.password; delete o.sessionVersion;
  res.json(o);
}));

// Deleted users disappear from lists and cannot sign in until restored. Their leads keep the owner until re-assigned.
r.delete('/:id', allow('admin'), ah(async (req, res) => {
  if (String(req.params.id) === String(req.user._id)) throw new HttpError(400, 'You cannot delete your own account');
  const user = await User.findById(req.params.id);
  if (!user) throw new HttpError(404, 'User not found');
  await user.softDelete(req.user);
  res.json({ message: 'User deleted' });
}));

export default r;
