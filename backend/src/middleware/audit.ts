import type { Request, Response, NextFunction } from 'express';
import AuditLog from '../models/AuditLog.js';
import User from '../models/User.js';
import { notifyUsers } from '../utils/notify.js';

type Kind = 'signin' | 'failed' | 'view' | 'export' | 'change' | 'refused';
const ID = '[a-f\\d]{24}';
const rule = (method: string, path: string, kind: Kind, action: string) => ({ method, path: new RegExp(`^/api/${path}/?$`, 'i'), kind, action });

/** Successful staff requests worth keeping. The first match wins. */
const RULES = [
  rule('GET', 'leads/export', 'export', 'Exported leads to Excel'),
  rule('GET', 'applications/export', 'export', 'Exported applications to Excel'),
  rule('GET', 'reports/[\\w-]+', 'export', 'Downloaded a report'),
  rule('GET', 'backups/[\\w-]+', 'export', 'Downloaded a database backup'),
  rule('GET', `(documents/files/${ID}/download|applications/${ID}/documents/\\d+|queries/${ID}/attachment|leads/${ID}/queries/${ID}/attachment)`, 'view', 'Opened a document'),
  rule('GET', `leads/${ID}`, 'view', 'Opened a lead'),
  rule('GET', `applications/${ID}`, 'view', 'Opened an application'),
  rule('PUT', 'auth/password', 'change', 'Changed own password'),
  rule('POST', 'users', 'change', 'Created a user'),
  rule('PUT', `users/${ID}`, 'change', 'Changed a user'),
  rule('PUT', 'permissions', 'change', 'Changed role permissions'),
  rule('POST', 'leads/config/api-keys', 'change', 'Created an API key'),
  rule('DELETE', 'leads/config/api-keys/.+', 'change', 'Revoked an API key'),
  rule('PUT', 'leads/config', 'change', 'Changed lead or form settings'),
  rule('POST', 'leads/import', 'change', 'Imported leads'),
  rule('POST', 'leads/bulk', 'change', 'Changed leads in bulk'),
  rule('PUT', `applications/${ID}/review`, 'change', 'Reviewed an application'),
  rule('POST', `applications/${ID}/record-payment`, 'change', 'Recorded a payment'),
  rule('POST', 'security/sign-out', 'change', 'Signed everyone else out'),
  rule('POST', `.+/${ID}/restore`, 'change', 'Restored a deleted item'),
  rule('DELETE', '.+/permanent', 'change', 'Deleted an item permanently'),
  rule('DELETE', '.+', 'change', 'Deleted an item'),
];

export async function alertAdmins(title: string, body: string) {
  const admins = await User.find({ role: 'admin', active: true }).select('_id').lean();
  await notifyUsers(admins.map((a) => a._id), { title, body, link: '/security' });
}

// The same person reopening the same record within ten minutes is one visit.
const seen = new Map<string, number>();
function repeated(key: string) {
  const now = Date.now();
  if (now - (seen.get(key) || 0) < 600_000) return true;
  if (seen.size > 5000) seen.clear();
  seen.set(key, now);
  return false;
}

async function write(req: Request, res: Response) {
  const path = req.originalUrl.split('?')[0].slice(0, 200);
  const base = { target: path, ip: req.ip, device: String(req.get('user-agent') || '').slice(0, 200) };
  const student = /^\/api\/student\/login\/?$/i.test(path);
  if (req.method === 'POST' && (student || /^\/api\/auth\/login\/?$/i.test(path))) {
    // People sometimes type a password into the email box, so keep only text that looks like an email.
    const typed = String(req.body?.email || '').trim().toLowerCase().slice(0, 100);
    const who = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed) ? typed : 'Unknown';
    const type = student ? 'student' : 'staff';
    if (res.statusCode === 200) {
      const user = res.locals.signedIn;
      await AuditLog.create({ ...base, kind: 'signin', action: `Signed in (${type})`, who: user?.name || who, user: user?._id, role: user?.role || 'student' });
    } else if (res.statusCode === 429) {
      // Record the moment a limit is reached, not every attempt after it, so an attack cannot flood the log.
      const limit = (req as any).rateLimit;
      if (limit && limit.used !== limit.limit + 1) return;
      await AuditLog.create({ ...base, kind: 'failed', action: `Blocked for 15 minutes after repeated wrong passwords (${type})`, who });
      await alertAdmins('Repeated wrong passwords', `Sign-in for ${who} (${type}) was blocked for 15 minutes. Address: ${req.ip}`);
    } else if ([401, 403].includes(res.statusCode)) {
      await AuditLog.create({ ...base, kind: 'failed', action: `Wrong email or password (${type})`, who });
    }
    return;
  }
  const user = req.user;
  if (!user) return;
  const by = { ...base, user: user._id, who: user.name, role: user.actualRole || user.role };
  if (res.statusCode === 403 && !res.locals.passwordChange) {
    if (!repeated(`403 ${user._id} ${req.method} ${path}`)) await AuditLog.create({ ...by, kind: 'refused', action: 'Tried something this account is not allowed to do' });
    return;
  }
  if (res.statusCode >= 400) return;
  const match = RULES.find((r) => r.method === req.method && r.path.test(path));
  if (!match || (match.kind === 'view' && repeated(`${user._id} ${path}`))) return;
  await AuditLog.create({ ...by, kind: match.kind, action: match.action });
  if (res.locals.newAdmin) await alertAdmins('New Super Admin account', `${user.name} gave Super Admin access to ${res.locals.newAdmin}. If this was not expected, deactivate the account.`);
}

/** Adds an entry to the security log once a request has been answered. A logging problem never affects the request. */
export function audit(req: Request, res: Response, next: NextFunction) {
  res.once('close', () => { if (res.headersSent) write(req, res).catch((e) => console.error('Security log:', e.message)); });
  next();
}
