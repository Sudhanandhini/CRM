import type { Request, Response, NextFunction, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { accessFor } from '../utils/permissions.js';
import type { AuthUser, Role } from '../types.js';

const secret = (): string => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
  return process.env.JWT_SECRET;
};

/** Wraps an async route handler so a rejected promise reaches the error handler. */
export const ah = (fn: (req: Request, res: Response, next: NextFunction) => unknown): RequestHandler =>
  (req, res, next) => { Promise.resolve(fn(req, res, next)).catch(next); };

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export function staffPassword(value: unknown): string {
  if (typeof value !== 'string' || Array.from(value.trim()).length < 15 || Buffer.byteLength(value) > 72)
    throw new HttpError(400, 'Use a password of at least 15 characters and at most 72 UTF-8 bytes.');
  return value;
}

export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/api' };
export const sessionCookie = 'vq_staff';

/** Demo and other short passwords do not open a live site; the person must choose a new one first. */
export const weakPassword = (value: string) => process.env.NODE_ENV === 'production' && Array.from(value.trim()).length < 15;

export const protect = ah(async (req, res, next) => {
  const h = req.headers.authorization || '';
  // Custom header forces a browser preflight before cookie-authenticated cross-origin requests.
  const cookie = req.get('X-CRM-Request') === '1'
    ? req.headers.cookie?.split(/;\s*/).find(c => c.startsWith(sessionCookie + '='))?.slice(sessionCookie.length + 1)
    : undefined;
  const token = h.startsWith('Bearer ') ? h.slice(7) : cookie;
  if (!token) throw new HttpError(401, 'Sign in to continue');
  let payload: { id: string; version: string; weak?: boolean };
  try { payload = jwt.verify(token, secret(), { algorithms: ['HS256'], audience: 'crm-staff' }) as typeof payload; }
  catch { throw new HttpError(401, 'Session expired. Sign in again'); }
  const user = await User.findById(payload.id).select('+sessionVersion').lean<AuthUser>();
  if (!user || !user.active) throw new HttpError(401, 'Account not active');
  if (payload.version !== (user.sessionVersion || '0')) throw new HttpError(401, 'Sign in again');
  delete user.sessionVersion;
  req.user = user;
  if (payload.weak) {
    user.mustChangePassword = true;
    if (!/^\/api\/auth\//i.test(req.originalUrl)) {
      res.locals.passwordChange = true;
      throw new HttpError(403, 'Choose a new password to continue');
    }
  }
  next();
});

export const allow = (...roles: Role[]): RequestHandler => (req, _res, next) =>
  roles.includes(req.user.role) ? next() : next(new HttpError(403, 'You do not have access to this action'));

/**
 * Mounted in front of a section's router: if the admin granted this section to the user's role,
 * the request runs with admin access (`actualRole` keeps the real one) for this section only.
 */
export const grant = (section: string) => ah(async (req, _res, next) => {
  if ((await accessFor(req.user.role)).includes(section)) req.user = { ...req.user, role: 'admin', actualRole: req.user.role };
  next();
});

export const signToken = (id: unknown, version = '0', weak = false) =>
  jwt.sign({ id: String(id), version, ...(weak && { weak }) }, secret(), { algorithm: 'HS256', audience: 'crm-staff', expiresIn: (process.env.JWT_EXPIRES || '8h') as jwt.SignOptions['expiresIn'] });
