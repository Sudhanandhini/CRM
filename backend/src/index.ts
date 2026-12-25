import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { connectDB } from './config/db.js';
import { backfillLeadNumbers } from './models/Lead.js';
import { migrateConfirmedApplications } from './utils/applications.js';
import { protect, grant } from './middleware/auth.js';
import { notFound, errorHandler } from './middleware/error.js';
import { startLeadScheduler } from './utils/leads.js';
import { startBackups } from './utils/backups.js';
import { audit } from './middleware/audit.js';
import security from './routes/security.js';
import backups from './routes/backups.js';

import auth from './routes/auth.js';
import users from './routes/users.js';
import notifications from './routes/notifications.js';
import reports from './routes/reports.js';
import permissions from './routes/permissions.js';
import leads from './routes/leads.js';
import applications from './routes/applications.js';
import documents from './routes/documents.js';
import student from './routes/student.js';
import queries from './routes/queries.js';
import publicRoutes from './routes/public.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

const production = process.env.NODE_ENV === 'production';
if (production && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.startsWith('change_this'))) {
  throw new Error('Set JWT_SECRET to a unique random secret of at least 32 characters before production startup');
}
app.set('trust proxy', process.env.TRUSTED_PROXIES || false);
// Plain text values only: ?status[$ne]=x must never reach a database filter as an object.
app.set('query parser', 'simple');
const razorpay = ['https://checkout.razorpay.com', 'https://api.razorpay.com', 'https://lumberjack.razorpay.com'];
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  // The page may only run our own scripts and Razorpay checkout, and may not be framed by other sites.
  contentSecurityPolicy: { directives: {
    scriptSrc: ["'self'", razorpay[0]],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
    imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
    connectSrc: ["'self'", ...razorpay],
    frameSrc: ["'self'", 'blob:', ...razorpay.slice(0, 2)],
    upgradeInsecureRequests: null, // allow a plain-http office network address
  } },
}));
const origins = process.env.CLIENT_URL?.split(',').map(s => s.trim()).filter(Boolean) ?? [];
const staffOrigins = origins.length ? origins.slice(0, 1) : production ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173'];
app.use(cors<express.Request>((req, callback) => {
  const enquiry = req.path === '/api/public/enquiry' || req.path === '/api/public/enquiry/';
  callback(null, { origin: enquiry && origins.length ? origins : staffOrigins, credentials: !enquiry });
}));
app.use(['/api', '/uploads'], (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
// Webhooks (Facebook, Razorpay) are verified against the exact bytes received, so keep the raw body for those routes only.
app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { if (req.url?.startsWith('/api/public/webhooks')) (req as express.Request).rawBody = Buffer.from(buf); } }));
if (process.env.NODE_ENV !== 'production') app.use(morgan(':method :status :response-time ms'));

app.use('/uploads', notFound);
app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'Vidyqora Lead Manager' }));

app.use('/api', audit);
// A ceiling for any one network, well above normal office use, to slow down scraping and floods.
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 600, message: { message: 'Too many requests. Please wait a minute and try again.' } }));

// Count failed sign-in and password changes without limiting routine session checks.
app.use(['/api/auth/login', '/api/auth/password'], rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, skipSuccessfulRequests: true,
  message: { message: 'Too many failed sign-in attempts. Please wait 15 minutes and try again.' } }));
app.use('/api/auth', auth);
app.use('/api/backups', backups);
app.use('/api/security', security);
// No sign-in: website enquiry form, Lead API, ad-platform webhooks and the student Form Desk.
app.use('/api/public/enquiry', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, message: { message: 'Too many enquiries from this network. Please try again later.' } }));
app.use('/api/public/apply', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300 }));
app.use('/api/public/leads', rateLimit({ windowMs: 60 * 1000, limit: 120 }));
app.use('/api/student', student);
app.use('/api/queries', queries);
app.use('/api/public', publicRoutes);
app.use('/api/users', protect, grant('users'), users);
app.use('/api/notifications', protect, notifications);
app.use('/api/reports', protect, grant('reports'), reports);
app.use('/api/permissions', protect, permissions);
app.use('/api/leads', protect, grant('leads'), leads);
app.use('/api/applications', protect, grant('formdesk'), applications);
app.use('/api/documents', protect, grant('documents'), documents);
app.use('/api', notFound);

// Serve the built frontend (single deployment, e.g. cPanel Node.js app): ../frontend/dist next to this backend folder
const dist = [path.join(__dirname, '..', '..', 'frontend', 'dist'), path.join(__dirname, '..', '..', 'client', 'dist')].find((d) => fs.existsSync(d));
if (dist) {
  app.use(express.static(dist, { maxAge: '1d', index: false }));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use(errorHandler);

const PORT = process.env.PORT || 5000;
connectDB()
  .then(backfillLeadNumbers)
  .then(migrateConfirmedApplications)
  .then(() => {
    // A development server uses demo passwords, so only this computer can reach it. Set HOST to override.
    const host = process.env.HOST || (production ? undefined : '127.0.0.1');
    app.listen({ port: Number(PORT) || PORT, host }, () => console.log(`Vidyqora Lead Manager API on :${PORT}`));
    startLeadScheduler();
    startBackups();
  })
  .catch((e) => { console.error('DB connection failed:', e.message); process.exit(1); });
