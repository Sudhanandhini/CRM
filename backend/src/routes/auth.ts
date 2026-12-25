import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { ah, protect, signToken, staffPassword, sessionCookie, cookieOptions, weakPassword, HttpError } from '../middleware/auth.js';
import { accountLimit } from '../middleware/accountLimit.js';
import { accessFor } from '../utils/permissions.js';

const r = Router();
// `access`: sections the admin granted to this user's role, so the app can show those pages
const pub = async (u) => { const o = u.toObject ? u.toObject() : { ...u }; delete o.password; delete o.sessionVersion; return { ...o, access: await accessFor(o.role) }; };

// Compared when the email is unknown, so the response time does not reveal which emails exist.
const dummyHash = bcrypt.hashSync(randomUUID(), 12);

r.post('/login', accountLimit(), ah(async (req, res) => {
  const { email, password } = req.body;
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) throw new HttpError(400, 'Enter email and password');
  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select('+password +sessionVersion');
  const valid = await (user ? user.matchPassword(password) : bcrypt.compare(password, dummyHash));
  if (!user || !valid) throw new HttpError(401, 'Email or password is incorrect');
  if (!user.active) throw new HttpError(403, 'Your account is deactivated. Contact the admin office');
  const weak = weakPassword(password);
  const token = signToken(user._id, user.sessionVersion, weak);
  res.locals.signedIn = user;
  const profile = { ...await pub(user), ...(weak && { mustChangePassword: true }) };
  if (req.get('X-CRM-Request') === '1') {
    res.cookie(sessionCookie, token, cookieOptions);
    return res.json({ user: profile });
  }
  res.json({ token, user: profile });
}));

r.post('/logout', protect, ah(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { sessionVersion: randomUUID() });
  res.clearCookie(sessionCookie, cookieOptions);
  res.sendStatus(204);
}));

r.get('/me', protect, ah(async (req, res) => res.json(await pub(req.user))));

r.put('/profile', protect, ah(async (req, res) => {
  const { phone, name } = req.body;
  const user = await User.findById(req.user._id);
  if (!user) throw new HttpError(404, 'Account not found');
  if (phone !== undefined) user.phone = phone;
  if (name) user.name = name;
  await user.save(); // same format and uniqueness checks as admin edits
  res.json(await pub(user));
}));

r.put('/password', protect, ah(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  staffPassword(newPassword);
  if (typeof currentPassword !== 'string' || newPassword === currentPassword)
    throw new HttpError(400, 'Enter your current password and choose a different new password');
  const user = await User.findById(req.user._id).select('+password');
  if (!user) throw new HttpError(404, 'Account not found');
  if (!(await user.matchPassword(currentPassword || ''))) throw new HttpError(400, 'Current password is incorrect');
  user.password = newPassword;
  await user.save();
  if (req.get('X-CRM-Request') === '1') res.cookie(sessionCookie, signToken(user._id, user.sessionVersion), cookieOptions);
  res.json({ message: 'Password changed' });
}));

export default r;
