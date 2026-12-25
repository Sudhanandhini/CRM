import type { AnyDoc } from '../types.js';
import crypto from 'crypto';
import Lead, { LeadActivity, phoneKey } from '../models/Lead.js';
import LeadConfig from '../models/LeadConfig.js';
import User from '../models/User.js';
import { notifyUsers, sendEmail } from './notify.js';

// Activities and payments do not inherit Lead's soft-delete or owner filters.
export function activeLeadLookup(filter: AnyDoc = {}) {
  return [
    { $lookup: { from: Lead.collection.name, localField: 'lead', foreignField: '_id', as: 'matchedLead',
      pipeline: [{ $match: { deletedAt: null, ...filter } }, { $project: { owner: 1 } }] } },
    { $unwind: '$matchedLead' },
  ];
}

const INSTITUTION = () => process.env.INSTITUTION_NAME || 'Vidyqora';
/** Public address of the web app, used in emailed links (apply link, lead link). */
export const appUrl = () => (process.env.APP_URL || process.env.CLIENT_URL?.split(',')[0] || '').replace(/\/$/, '');

/* ---------- field mapping ---------- */

// Incoming field names (website forms, Excel headers, Facebook / Google / portal payloads) -> lead fields.
const ALIASES: Record<string, string[]> = {
  name: ['name', 'full_name', 'fullname', 'full name', 'student_name', 'student name', 'registered name', 'applicant name', 'candidate name'],
  firstName: ['first_name', 'first name', 'firstname'],
  lastName: ['last_name', 'last name', 'lastname'],
  email: ['email', 'email_address', 'email address', 'e-mail', 'registered email', 'mail'],
  phone: ['phone', 'mobile', 'phone_number', 'phone number', 'mobile_number', 'mobile number', 'mobile no', 'contact', 'contact number', 'whatsapp', 'registered mobile'],
  country: ['country', 'registered country'],
  state: ['state', 'province', 'region'],
  city: ['city', 'town', 'district', 'location'],
  level: ['level', 'program', 'programme', 'program level'],
  course: ['course', 'course_name', 'course name', 'interested_course', 'interested course', 'course interested', 'specialization'],
  source: ['source', 'publisher', 'publisher name', 'utm_source', 'lead source'],
  medium: ['medium', 'utm_medium', 'traffic channel', 'channel'],
  campaign: ['campaign', 'utm_campaign', 'campaign_name', 'campaign name', 'primary registration campaign'],
  landingPage: ['landing_page', 'landing page', 'page', 'page_url', 'url'],
  remark: ['remark', 'remarks', 'message', 'comments', 'comment', 'query', 'notes'],
};
const LOOKUP = new Map<string, string>();
Object.entries(ALIASES).forEach(([field, names]) => names.forEach((n) => LOOKUP.set(n, field)));
const norm = (k: string) => k.trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
LOOKUP.forEach((v, k) => LOOKUP.set(norm(k), v));

export const fieldFor = (key: string) => LOOKUP.get(key.trim().toLowerCase()) || LOOKUP.get(norm(key));

/** Turns any flat key/value payload into lead fields; unknown keys are kept in `extra`. */
export function mapPayload(raw: AnyDoc): AnyDoc {
  const out: AnyDoc = {};
  const extra: AnyDoc = {};
  for (const [k, v] of Object.entries(raw || {})) {
    if (v == null || v === '') continue;
    const value = Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v).trim();
    const f = fieldFor(k);
    if (f && !out[f]) out[f] = value; else extra[k] = value;
  }
  if (!out.name && (out.firstName || out.lastName)) out.name = [out.firstName, out.lastName].filter(Boolean).join(' ');
  delete out.firstName; delete out.lastName;
  if (Object.keys(extra).length) out.extra = extra;
  return out;
}

const LEAD_FIELDS = ['name', 'email', 'phone', 'country', 'state', 'city', 'level', 'course', 'source', 'medium', 'campaign', 'landingPage', 'formName', 'remark', 'extra'];
export const pickLead = (b: AnyDoc) => Object.fromEntries(LEAD_FIELDS.filter((k) => b[k] !== undefined && b[k] !== '').map((k) => [k, b[k]]));

/* ---------- activity log ---------- */

export async function logActivity(lead: AnyDoc, type: string, title: string, extra: AnyDoc = {}) {
  const a = await LeadActivity.create({ lead: lead._id, type, title, ...extra });
  const set: AnyDoc = { lastActivityAt: new Date() };
  if (!extra.meta?.portal && !['preview', 'failed', 'draft'].includes(extra.meta?.status) && ['call', 'email', 'sms', 'whatsapp'].includes(type) && !lead.firstContactAt) set.firstContactAt = new Date();
  await Lead.updateOne({ _id: lead._id }, set);
  Object.assign(lead, set);
  return a;
}

/** Closing a lead cancels its open follow-ups. */
export async function cancelFollowUps(lead: unknown) {
  await LeadActivity.updateMany({ lead, type: 'followup', doneAt: null }, { doneAt: new Date(), outcome: 'Cancelled (lead closed)' });
  await Lead.updateOne({ _id: lead }, { nextFollowUp: null });
}

/* ---------- round-robin assignment ---------- */

/**
 * Next owner in rotation. A lead matching a rule (e.g. country = Nepal) rotates among that rule's owners;
 * otherwise among all active owners. The cursor is incremented atomically, so two leads arriving together
 * never land on the same person by accident. Inactive users and owners on leave are skipped.
 */
export async function nextOwner(lead: AnyDoc): Promise<any> {
  const cfg = await LeadConfig.getMain();
  const ids = [...cfg.owners.map((o) => o.user), ...cfg.rules.flatMap((r) => r.owners)].filter(Boolean);
  const live = new Set((await User.find({ _id: { $in: ids }, active: true }).select('_id').lean()).map((u) => String(u._id)));
  const onDuty = new Set(cfg.owners.filter((o) => o.active).map((o) => String(o.user)));

  const rule = cfg.rules.find((r) => r.value?.trim() && String(lead[r.field] || '').trim().toLowerCase() === r.value.trim().toLowerCase()
    && r.owners.some((o) => live.has(String(o)) && onDuty.has(String(o))));
  if (rule) {
    const pool = rule.owners.filter((o) => live.has(String(o)) && onDuty.has(String(o)));
    const k = `ruleCursors.${rule._id}`;
    const before = await LeadConfig.findOneAndUpdate({ key: 'main' }, { $inc: { [k]: 1 } }, { returnDocument: 'before' }).lean<AnyDoc>();
    const cur = before?.ruleCursors?.[String(rule._id)] || 0;
    return pool[cur % pool.length];
  }
  const pool = cfg.owners.filter((o) => o.active && live.has(String(o.user))).map((o) => o.user);
  if (!pool.length) return null;
  const before = await LeadConfig.findOneAndUpdate({ key: 'main' }, { $inc: { cursor: 1 } }, { returnDocument: 'before' }).lean<AnyDoc>();
  return pool[(before?.cursor || 0) % pool.length];
}

/** Sets the owner, logs it and tells the owner (in-app + email). */
export async function assignLead(lead: AnyDoc, ownerId: any, { by, auto = false, notify = true }: { by?: any; auto?: boolean; notify?: boolean } = {}) {
  if (!ownerId) return lead;
  const owner = await User.findById(ownerId).select('name email').lean<AnyDoc>();
  if (!owner) return lead;
  lead.owner = owner._id;
  await Lead.updateOne({ _id: lead._id }, { owner: owner._id });
  await logActivity(lead, 'assigned', `${auto ? 'Auto-assigned' : 'Assigned'} to ${owner.name}`, { user: by });
  if (notify) await tellOwner(owner, [lead]);
  return lead;
}

export async function tellOwner(owner: AnyDoc, leads: AnyDoc[]) {
  if (!leads.length) return;
  const one = leads[0];
  const title = leads.length === 1 ? `New lead: ${one.name}` : `${leads.length} new leads assigned to you`;
  const body = leads.length === 1 ? [one.phone, one.course, one.source].filter(Boolean).join(' | ') : leads.slice(0, 5).map((l) => l.name).join(', ');
  await notifyUsers([owner._id], { title, body, link: leads.length === 1 ? `/leads/${one._id}` : '/leads' });
  const cfg = await LeadConfig.getMain();
  if (cfg.emails?.assigned) {
    const lines = leads.slice(0, 20).map((l) => `- ${l.name}  ${l.phone || ''}  ${l.email || ''}  ${[l.level, l.course].filter(Boolean).join(' / ')}  (${l.source})`);
    await sendEmail(owner.email, title, `Hello ${owner.name},\n\n${leads.length === 1 ? 'A new lead has' : `${leads.length} new leads have`} been assigned to you:\n\n${lines.join('\n')}\n\nOpen: ${appUrl()}${leads.length === 1 ? `/leads/${one._id}` : '/leads'}\n\n${INSTITUTION()}`).catch(() => false);
  }
}

/* ---------- capture (all sources go through here) ---------- */

export interface CaptureOptions { by?: any; owner?: any; notify?: boolean; welcome?: boolean; portal?: boolean }

/**
 * Creates a lead, or updates the existing one when the phone or email is already known.
 * A duplicate keeps its owner, counts as a re-enquiry on its timeline and the owner is told.
 * New leads are assigned automatically unless `owner` is given.
 */
export async function captureLead(input: AnyDoc, { by, owner, notify = true, welcome = true, portal = false }: CaptureOptions = {}) {
  const data = pickLead(input);
  if (data.email) data.email = String(data.email).trim().toLowerCase();
  const key = phoneKey(data.phone);
  if (!key && !data.email) throw Object.assign(new Error('A mobile number or email is required'), { status: 400 });

  const or: AnyDoc[] = [];
  if (key) or.push({ phoneKey: key });
  if (data.email) or.push({ email: data.email });
  const existing = await Lead.findOne({ $or: or }).sort({ createdAt: 1 });
  if (existing) {
    // Compare before blanks are filled below.
    const matched = [...(key && existing.phoneKey === key ? ['mobile'] : []), ...(data.email && existing.email === data.email ? ['email'] : [])];
    existing.repeatMatches = [...new Set([...(existing.repeatMatches || []), ...matched])];
    // Fill blanks only; never overwrite what the counsellor already has.
    for (const [k, v] of Object.entries(data)) if (!existing[k] || existing[k] === 'Applicant') existing[k] = v;
    existing.enquiries = (existing.enquiries || 1) + 1;
    existing.lastEnquiryAt = new Date();
    await existing.save();
    await logActivity(existing, 'reenquiry', `Enquired again via ${data.source || 'Direct'}`, { user: by, body: [data.campaign, data.course, data.remark].filter(Boolean).join(' | ') || undefined, meta: { matched } });
    if (existing.owner && notify) await notifyUsers([existing.owner], { title: `Re-enquiry: ${existing.name}`, body: `Came again via ${data.source || 'Direct'}`, link: `/leads/${existing._id}` });
    if (portal) await (await import('./student.js')).registerStudent(existing, data);
    return { lead: existing, duplicate: true };
  }

  const lead = await Lead.create({ ...data, createdBy: by });
  if (portal) await (await import('./student.js')).registerStudent(lead, data);
  else await logActivity(lead, 'created', `Lead created from ${lead.source}`, { user: by, body: [lead.campaign, lead.remark].filter(Boolean).join(' | ') || undefined });
  const ownerId = owner || (await nextOwner(lead));
  if (ownerId) await assignLead(lead, ownerId, { by, auto: !owner, notify });

  const cfg = await LeadConfig.getMain();
  if (!portal && welcome && cfg.emails?.welcome && lead.email) {
    const ok = await sendEmail(lead.email, `Thank you for your enquiry - ${INSTITUTION()}`,
      `Dear ${lead.name},\n\nThank you for your interest${lead.course ? ` in ${lead.course}` : ''} at ${INSTITUTION()}. Our admission counsellor will contact you shortly.\n\nRegards,\nAdmissions Team\n${INSTITUTION()}`).catch(() => false);
    if (ok) await logActivity(lead, 'email', 'Welcome email sent', { meta: { to: lead.email, status: 'sent', auto: true } });
  }
  return { lead, duplicate: false };
}

/* ---------- API keys ---------- */

export const hashKey = (k: string) => crypto.createHash('sha256').update(k).digest('hex');
export const newApiKey = () => `vq_live_${crypto.randomBytes(24).toString('hex')}`;

/* ---------- dates (India time) ---------- */

const IST = 330 * 60000;
/** Start and end of the India-time day containing `d`, as UTC dates. */
export function istDay(d = new Date()) {
  const local = new Date(d.getTime() + IST);
  local.setUTCHours(0, 0, 0, 0);
  const start = new Date(local.getTime() - IST);
  return { start, end: new Date(start.getTime() + 864e5 - 1) };
}

/** The India-time day of a date sent in a filter. */
export function filterDay(value: unknown) {
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) throw Object.assign(new Error('Enter a valid date.'), { status: 400 });
  return istDay(date);
}

/** Mongo range for whole India days between two filter dates; null when neither is set. */
export function filterRange(from: unknown, to: unknown): AnyDoc | null {
  if (!from && !to) return null;
  return { ...(from ? { $gte: filterDay(from).start } : {}), ...(to ? { $lte: filterDay(to).end } : {}) };
}

/* ---------- scheduler: follow-up reminders and untouched-lead escalation ---------- */

async function remindFollowUps() {
  const cfg = await LeadConfig.getMain();
  const soon = new Date(Date.now() + 15 * 60000);
  const due = await LeadActivity.find({ type: 'followup', doneAt: null, remindedAt: null, dueAt: { $lte: soon } }).limit(200).populate('lead', 'name phone owner').lean();
  for (const f of due) {
    const lead = f.lead as AnyDoc;
    await LeadActivity.updateOne({ _id: f._id }, { remindedAt: new Date() });
    if (!lead?.owner) continue;
    const title = `Follow-up due: ${lead.name}`;
    const body = `${f.title} at ${new Date(f.dueAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}${lead.phone ? ` | ${lead.phone}` : ''}`;
    await notifyUsers([lead.owner], { title, body, link: `/leads/${lead._id}` });
    if (cfg.emails?.reminder) {
      const o = await User.findById(lead.owner).select('email name').lean<AnyDoc>();
      await sendEmail(o?.email, title, `Hello ${o?.name},\n\n${body}\n\nOpen: ${appUrl()}/leads/${lead._id}`).catch(() => false);
    }
  }
}

async function escalateUntouched() {
  const cfg = await LeadConfig.getMain();
  const before = new Date(Date.now() - (cfg.untouchedHours || 2) * 3600000);
  const leads = await Lead.find({ stage: 'Untouched', firstContactAt: null, escalatedAt: null, createdAt: { $lte: before } })
    .populate('owner', 'name').select('name phone source owner createdAt').limit(200).lean();
  if (!leads.length) return;
  await Lead.updateMany({ _id: { $in: leads.map((l) => l._id) } }, { escalatedAt: new Date() });
  const admins = await User.find({ role: { $in: ['admin', 'manager'] }, active: true }).select('_id email name').lean();
  const title = `${leads.length} lead${leads.length > 1 ? 's' : ''} not contacted for over ${cfg.untouchedHours} hours`;
  const lines = leads.slice(0, 30).map((l) => `- ${l.name} (${l.phone || ''}, ${l.source}) owner: ${(l.owner as AnyDoc)?.name || 'not assigned'}`);
  await notifyUsers(admins.map((a) => a._id), { title, body: lines.slice(0, 5).join('\n'), link: '/leads/pending' });
  if (cfg.emails?.escalation) for (const a of admins) await sendEmail(a.email, title, `${lines.join('\n')}\n\nOpen: ${appUrl()}/leads/pending`).catch(() => false);
}

/** Runs every 5 minutes alongside the message scheduler. */
export function startLeadScheduler() {
  const tick = async () => {
    try { await remindFollowUps(); await escalateUntouched(); } catch (e) { console.error('Lead scheduler:', e.message); }
  };
  setTimeout(tick, 30_000).unref();
  setInterval(tick, 5 * 60_000).unref();
}
