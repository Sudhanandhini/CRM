import { sendUpload } from '../middleware/upload.js';
import type { AnyDoc } from '../types.js';
import { Router } from 'express';
import fs from 'fs/promises';
import ExcelJS from 'exceljs';
import Lead, { LeadActivity, LeadView } from '../models/Lead.js';
import { followUpTime } from '../utils/followUpTime.js';
import LeadConfig, { DEFAULT_FORM_FIELDS } from '../models/LeadConfig.js';
import Application from '../models/Application.js';
import User from '../models/User.js';
import { ah, allow, HttpError } from '../middleware/auth.js';
import { uploadSheet } from '../middleware/upload.js';
import { trashRoutes } from '../utils/trashRoutes.js';
import { sendEmail, sendSms, emailEnabled } from '../utils/notify.js';
import { sendExcel, fmtDate } from '../utils/excel.js';
import { activeLeadLookup, captureLead, assignLead, nextOwner, tellOwner, logActivity, pickLead, mapPayload, fieldFor, istDay, filterDay, filterRange, cancelFollowUps, newApiKey, hashKey, appUrl } from '../utils/leads.js';
import Student from '../models/Student.js';
import { matches } from '../utils/student.js';
import { openApplicationFor } from '../utils/applications.js';
import { MANAGERS } from '../utils/permissions.js';

const r = Router();
const INSTITUTION = () => process.env.INSTITUTION_NAME || 'Vidyqora';

// Admins (and roles granted "leads" on the Permissions page) manage every lead and the settings.
// Other staff and faculty work only on the leads they own.
const isManager = (req) => MANAGERS.includes(req.user.role);
const scope = (req): AnyDoc => (isManager(req) ? {} : { owner: req.user._id });
const OWNER_SEL = 'name email phone';

async function leadFor(req, id) {
  const lead = await Lead.findOne({ _id: id, ...scope(req) });
  if (!lead) throw new HttpError(404, 'Lead not found or not assigned to you');
  return lead;
}

/** Keeps lead.nextFollowUp = the earliest open follow-up, so lists can filter "due today / overdue". */
async function refreshNextFollowUp(leadId) {
  const next = await LeadActivity.findOne({ lead: leadId, type: 'followup', doneAt: null }).sort({ dueAt: 1 }).select('dueAt').lean<AnyDoc>();
  await Lead.updateOne({ _id: leadId }, { nextFollowUp: next?.dueAt || null });
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const list = (v) => String(v).split(',').map((x) => x.trim()).filter(Boolean);

/** Lead list filters from the query string (quick filters, advanced filter and saved views all use these). */
function filterFrom(req): AnyDoc {
  const q = req.query;
  const f: AnyDoc = { ...scope(req) };
  if (q.q) {
    const rx = new RegExp(esc(String(q.q).trim()), 'i');
    f.$or = [{ leadNo: rx }, { name: rx }, { email: rx }, { phone: rx }, { city: rx }, { remark: rx }];
  }
  for (const k of ['stage', 'subStage', 'source', 'medium', 'campaign', 'level', 'course', 'country', 'state', 'city', 'payment']) {
    if (q[k]) { const v = list(q[k]); f[k] = v.length > 1 ? { $in: v } : v[0]; }
  }
  if (q.owner && isManager(req)) f.owner = { $in: list(q.owner).map((o) => (o === 'none' ? null : o)) }; // 'none' = not assigned
  const created: AnyDoc = {};
  if (q.from) created.$gte = istDay(new Date(String(q.from))).start;
  if (q.to) created.$lte = istDay(new Date(String(q.to))).end;
  if (Object.keys(created).length) f.createdAt = created;
  const today = istDay();
  if (q.followUp === 'today') f.nextFollowUp = { $gte: today.start, $lte: today.end };
  else if (q.followUp === 'overdue') f.nextFollowUp = { $lt: new Date() };
  else if (q.followUp === 'none') f.nextFollowUp = null;
  if (q.applied === 'true') f.application = { $ne: null };
  if (q.reenquiry === 'true') f.enquiries = { $gt: 1 };
  if (q.untouched === 'true') Object.assign(f, { stage: 'Untouched', firstContactAt: null });
  return f;
}

const SORTS = ['createdAt', 'leadNo', 'name', 'email', 'source', 'stage', 'subStage', 'country', 'state', 'city', 'level', 'course', 'campaign', 'nextFollowUp', 'lastActivityAt', 'updatedAt'];

/* ---------------- settings ---------------- */

const publicConfig = (cfg: AnyDoc) => {
  const o = cfg.toObject ? cfg.toObject() : cfg;
  return { ...o, owners: o.owners.filter(owner => owner.user), apiKeys: (o.apiKeys || []).map(({ hash, ...k }) => k), emailEnabled: emailEnabled(), appUrl: appUrl(), formTemplate: DEFAULT_FORM_FIELDS };
};

r.get('/config', allow('admin', 'manager', 'counsellor', 'accounts'), ah(async (req, res) => {
  const cfg = await (await LeadConfig.getMain()).populate([{ path: 'owners.user', select: OWNER_SEL }, { path: 'rules.owners', select: 'name' }]);
  const config = publicConfig(cfg);
  // Integration keys and assignment rules are only for the people who manage them.
  res.json(isManager(req) ? config : { ...config, apiKeys: [], rules: [] });
}));

const CONFIG_KEYS = ['owners', 'rules', 'stages', 'sources', 'untouchedHours', 'noActivityDays', 'emails', 'formTitle', 'formIntro', 'formOpen', 'formFields', 'requiredDocs', 'programs', 'defaultFee'];
r.put('/config', allow('admin', 'manager'), ah(async (req, res) => {
  const cfg = await LeadConfig.getMain();
  for (const key of ['untouchedHours', 'noActivityDays']) {
    const value = req.body[key];
    if (value !== undefined && (!Number.isInteger(value) || value < 1)) throw new HttpError(400, 'Enter a positive whole number for each activity threshold');
  }
  for (const k of CONFIG_KEYS) if (req.body[k] !== undefined) cfg[k] = req.body[k];
  if (req.body.owners) cfg.owners = req.body.owners.map((o) => ({ user: o.user?._id || o.user, active: o.active !== false })).filter((o) => o.user);
  if (req.body.rules) {
    const ownerIds = new Set(cfg.owners.map(o => String(o.user)));
    cfg.rules = req.body.rules.map((rule, index) => {
      const value = typeof rule.value === 'string' ? rule.value.trim() : '';
      if (!value || !['country', 'source', 'level', 'course', 'campaign'].includes(rule.field)) {
        throw new HttpError(400, `Choose a field and value for rule ${index + 1}`);
      }
      const owners = [...new Set((rule.owners || []).map(o => String(o?._id || o)).filter(id => ownerIds.has(id)))];
      if (!owners.length) throw new HttpError(400, `Select at least one lead owner for rule ${index + 1}`);
      return { _id: rule._id, field: rule.field, value, owners };
    });
  }
  if (req.body.stages) {
    const names = cfg.stages.map(s => (s.name || '').trim());
    if (names.includes('') || new Set(names.map(n => n.toLowerCase())).size !== names.length) {
      throw new HttpError(400, 'Give every stage a distinct name');
    }
    cfg.stages.forEach((stage, i) => {
      stage.name = names[i];
      stage.subStages = [...new Set(stage.subStages.map(x => x.trim()).filter(Boolean))];
    });
    for (const must of ['Untouched', 'Submitted', 'Closed']) if (!names.includes(must)) throw new HttpError(400, `The ${must} stage is needed by the system and cannot be removed`);
  }
  if (req.body.formFields) {
    const keys = new Set();
    for (const fld of cfg.formFields) {
      if (!fld.key || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(fld.key)) throw new HttpError(400, `Field "${fld.label}" needs a key made of letters and numbers`);
      if (keys.has(fld.key)) throw new HttpError(400, `Two fields use the key ${fld.key}`);
      keys.add(fld.key);
    }
    for (const fld of cfg.formFields) {
      if (fld.showIfKey && !keys.has(fld.showIfKey)) throw new HttpError(400, `Field "${fld.label}" depends on a field key that does not exist: ${fld.showIfKey}`);
      if (['select', 'radio'].includes(fld.type) && !fld.options?.length) throw new HttpError(400, `Field "${fld.label}" needs options`);
    }
  }
  await cfg.save();
  await cfg.populate('owners.user', OWNER_SEL);
  await cfg.populate('rules.owners', 'name');
  res.json(publicConfig(cfg));
}));

// Users who can be made lead owners (counsellors): active staff, faculty and admins.
r.get('/owner-options', allow('admin', 'manager'), ah(async (_req, res) => {
  res.json(await User.find({ role: { $in: ['counsellor', 'manager', 'admin'] }, active: true }).select('name email role department').sort({ name: 1 }).lean());
}));

// Lead API keys: the full key is shown once, only its hash is stored.
r.post('/config/api-keys', allow('admin'), ah(async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) throw new HttpError(400, 'Give the key a name, e.g. the portal or partner using it');
  const key = newApiKey();
  const cfg = await LeadConfig.getMain();
  cfg.apiKeys.push({ name, source: req.body.source || name, prefix: key.slice(0, 14), hash: hashKey(key) });
  await cfg.save();
  res.status(201).json({ key, config: publicConfig(cfg) });
}));

r.delete('/config/api-keys/:id', allow('admin'), ah(async (req, res) => {
  const cfg = await LeadConfig.getMain();
  cfg.apiKeys = cfg.apiKeys.filter((k) => String(k._id) !== req.params.id);
  await cfg.save();
  res.json(publicConfig(cfg));
}));

/* ---------------- saved views ---------------- */

// Values to choose from in the list filters (only those that occur in the leads this user can see).
r.get('/filter-options', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const s = scope(req);
  const keys = ['source', 'medium', 'campaign', 'level', 'course', 'country', 'state', 'city', 'subStage'];
  const vals = await Promise.all(keys.map((k) => Lead.distinct(k, s)));
  res.json(Object.fromEntries(keys.map((k, i) => [k, vals[i].filter((v) => v != null && String(v).trim() !== '').map(String).sort((a, b) => a.localeCompare(b)).slice(0, 500)])));
}));

r.get('/views', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  res.json(await LeadView.find({ $or: [{ user: req.user._id }, { shared: true }] }).populate('user', 'name').sort({ name: 1 }).lean());
}));
r.post('/views', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const { name, filters, columns, shared } = req.body;
  res.status(201).json(await LeadView.create({ name, filters, columns, shared: isManager(req) && !!shared, user: req.user._id }));
}));
r.delete('/views/:id', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const v = await LeadView.findById(req.params.id);
  if (!v) throw new HttpError(404, 'View not found');
  if (String(v.user) !== String(req.user._id) && !isManager(req)) throw new HttpError(403, 'You can delete only your own views');
  await v.deleteOne();
  res.json({ message: 'View deleted' });
}));

/* ---------------- deleted leads ---------------- */

trashRoutes(r, Lead, { roles: ['admin', 'manager'], populate: [['owner', 'name']] });

/* ---------------- list, export ---------------- */

r.get('/', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const f = filterFrom(req);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 200);
  const page = Math.max(Number(req.query.page) || 1, 1);
  const sortKey = SORTS.includes(String(req.query.sort)) ? String(req.query.sort) : 'createdAt';
  const dir = req.query.dir === 'asc' ? 1 : -1;
  const [items, total] = await Promise.all([
    Lead.find(f).sort({ [sortKey]: dir, _id: dir }).skip((page - 1) * limit).limit(limit).populate('owner', OWNER_SEL).select('-extra').lean(),
    Lead.countDocuments(f),
  ]);
  res.json({ items, total, page, limit, syncedAt: new Date() });
}));

r.get('/duplicates', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const access = scope(req);
  const page = Math.max(1, Math.min(1000000, Math.floor(Number(req.query.page) || 1)));
  const limit = Math.max(1, Math.min(100, Math.floor(Number(req.query.limit) || 10)));
  const kind = String(req.query.kind || '');
  const q = String(req.query.q || '').trim().slice(0, 120);
  const search = new RegExp(esc(q), 'i');
  // Merged repeat enquiries leave one lead, so its mobile / email group is kept when that contact matched.
  const matchedOn = (contact: string) => ({ $in: [contact, { $ifNull: ['$repeatMatches', []] }] });
  const latest = { $ifNull: ['$lastEnquiryAt', '$createdAt'] };
  const inDates = [
    ...(req.query.from ? [{ $gte: [latest, filterDay(req.query.from).start] }] : []),
    ...(req.query.to ? [{ $lte: [latest, filterDay(req.query.to).end] }] : []),
  ];
  // Scope before grouping. A search or date hit keeps the entire visible group for comparison.
  // "All groups" shows a repeat lead once, not again under its mobile and email.
  const distinct = { $or: [{ 'ids.1': { $exists: true } }, { '_id.kind': 'repeat' }] };
  const [result] = await Lead.aggregate([
    { $match: access },
    { $project: {
      keys: [
        { kind: 'mobile', value: '$phoneKey', matched: matchedOn('mobile') },
        { kind: 'email', value: '$email', matched: matchedOn('email') },
        { kind: 'repeat', value: { $cond: [{ $gt: ['$enquiries', 1] }, '$leadNo', null] }, matched: { $literal: true } },
      ],
      latest, dated: { $and: inDates },
      hit: q ? { $or: ['name', 'leadNo', 'phone', 'phoneKey', 'email'].map(field =>
        ({ $regexMatch: { input: { $ifNull: ['$' + field, ''] }, regex: search } })) } : { $literal: true },
    } },
    { $unwind: '$keys' },
    { $match: { 'keys.value': { $gt: '' } } },
    { $group: { _id: { kind: '$keys.kind', value: '$keys.value' }, ids: { $push: '$_id' }, matched: { $max: '$keys.matched' },
      latest: { $max: '$latest' }, hit: { $max: '$hit' }, dated: { $max: '$dated' } } },
    { $match: { hit: true, dated: true, $or: [{ 'ids.1': { $exists: true } }, { matched: true }] } },
    { $facet: {
      counts: [{ $group: { _id: '$_id.kind', total: { $sum: 1 } } }],
      all: [{ $match: distinct }, { $count: 'total' }],
      groups: [
        { $match: ['mobile', 'email', 'repeat'].includes(kind) ? { '_id.kind': kind } : distinct },
        { $sort: { latest: -1, _id: 1 } }, { $skip: (page - 1) * limit }, { $limit: limit },
      ],
    } },
  ]).allowDiskUse(true);
  const rows = await Lead.find({ ...access, _id: { $in: result.groups.flatMap(g => g.ids) } })
    .select('leadNo name phone email source course stage owner enquiries lastEnquiryAt createdAt')
    .populate('owner', 'name').lean<AnyDoc[]>();
  const byId = new Map(rows.map(row => [String(row._id), row]));
  const groups = await Promise.all(result.groups.map(async ({ _id, ids }) => {
    const leads = ids.map(id => byId.get(String(id))).filter(Boolean);
    const history = leads.length === 1
      ? await LeadActivity.find({ lead: leads[0]._id, type: 'reenquiry', ...(_id.kind !== 'repeat' && { 'meta.matched': _id.kind }) })
        .select('title body createdAt').sort({ createdAt: -1 }).limit(3).lean()
      : [];
    return { ..._id, leads, history };
  }));
  res.json({ counts: Object.fromEntries(result.counts.map(c => [c._id, c.total])), all: result.all[0]?.total || 0, groups, limit });
}));

const EXPORT_COLUMNS = [
  { header: 'Lead Number', key: 'leadNo', width: 16 },
  { header: 'Registered Name', key: 'name', width: 24 }, { header: 'Email', key: 'email', width: 28 }, { header: 'Mobile', key: 'phone', width: 16 },
  { header: 'Registration Date', key: 'created', width: 20 }, { header: 'Publisher', key: 'source', width: 14 }, { header: 'Lead Owner', key: 'owner', width: 20 },
  { header: 'Country', key: 'country', width: 12 }, { header: 'State', key: 'state', width: 14 }, { header: 'City', key: 'city', width: 14 },
  { header: 'Program', key: 'level', width: 10 }, { header: 'Course', key: 'course', width: 12 }, { header: 'Lead Stage', key: 'stage', width: 12 },
  { header: 'Sub Stage', key: 'subStage', width: 18 }, { header: 'Remark', key: 'remark', width: 30 }, { header: 'Campaign', key: 'campaign', width: 30 },
  { header: 'Medium', key: 'medium', width: 12 }, { header: 'Next Follow-up', key: 'next', width: 18 }, { header: 'Enquiries', key: 'enquiries', width: 10 },
  { header: 'Payment', key: 'payment', width: 10 },
];
const exportRow = (l: AnyDoc) => ({ ...l, owner: l.owner?.name || '', created: new Date(l.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
  next: l.nextFollowUp ? new Date(l.nextFollowUp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '' });

r.get('/export', allow('admin', 'manager'), ah(async (req, res) => {
  const items = await Lead.find(filterFrom(req)).sort({ createdAt: -1 }).limit(20000).populate('owner', 'name').lean();
  await sendExcel(res, { filename: 'leads', title: 'Lead Manager', filters: `${items.length} leads`, columns: EXPORT_COLUMNS, rows: items.map(exportRow) });
}));

/* ---------------- pending activity board ---------------- */

r.get('/pending', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const cfg = await LeadConfig.getMain();
  const s = scope(req);
  const now = new Date();
  const today = istDay();
  const untouchedBefore = new Date(now.getTime() - (cfg.untouchedHours || 2) * 3600000);
  const idleBefore = new Date(now.getTime() - (cfg.noActivityDays || 5) * 864e5);
  const leadSel = 'leadNo name phone email source course stage subStage owner createdAt lastActivityAt nextFollowUp payment';
  // Each list is filtered by the date it shows: due, received, last activity or application submitted.
  const range = filterRange(req.query.from, req.query.to);
  // A contacted lead still at "Untouched" is no longer in the untouched list, so it can go idle too.
  const idleFilter = { ...s, stage: { $nin: ['Closed', 'Submitted'] }, $nor: [{ stage: 'Untouched', firstContactAt: null }],
    $or: [{ lastActivityAt: { $lt: idleBefore } }, { lastActivityAt: null, createdAt: { $lt: idleBefore } }],
    ...(range && { $and: [{ $or: [{ lastActivityAt: range }, { lastActivityAt: null, createdAt: range }] }] }) };
  const untouchedFilter = { stage: 'Untouched', firstContactAt: null, ...(range && { $and: [{ createdAt: range }] }) };
  // Only submitted or approved applications can be paid; rejected ones and those sent back for correction cannot.
  const payable = await Application.distinct('_id', { status: { $in: ['submitted', 'approved'] }, 'payment.status': 'pending', deletedAt: null, ...(range && { submittedAt: range }) });
  const pendingFilter = { ...s, payment: 'pending', application: { $in: payable } };
  const followUps = async (dueAt: AnyDoc) => {
    const [result] = await LeadActivity.aggregate([
      { $match: { type: 'followup', doneAt: null, dueAt, ...(range && { $and: [{ dueAt: range }] }) } },
      ...activeLeadLookup(s),
      { $facet: {
        rows: [{ $sort: { dueAt: 1, _id: 1 } }, { $limit: 100 }, { $project: { matchedLead: 0 } }],
        owners: [{ $group: { _id: '$matchedLead.owner', n: { $sum: 1 } } }],
      } },
    ]);
    await LeadActivity.populate(result.rows, { path: 'lead', select: leadSel, match: s, populate: { path: 'owner', select: 'name' } });
    return { rows: result.rows.filter(row => row.lead), owners: result.owners, total: result.owners.reduce((sum, row) => sum + row.n, 0) };
  };

  const [untouched, dueToday, overdue, upcoming, idle, paymentPending] = await Promise.all([
    Lead.find({ ...s, ...untouchedFilter }).sort({ createdAt: 1 }).limit(100).populate('owner', 'name').select(leadSel).lean(),
    followUps({ $gte: now, $lte: today.end }), // earlier today is already overdue
    followUps({ $lt: now }),
    followUps({ $gt: today.end }),
    Lead.find(idleFilter)
      .sort({ lastActivityAt: 1 }).limit(100).populate('owner', 'name').select(leadSel).lean(),
    Lead.find(pendingFilter).sort({ updatedAt: -1 }).limit(100).populate('owner', 'name').populate('application', 'submittedAt').select(leadSel + ' application').lean(),
  ]);
  // The next open task may be outside the first 100 results of a follow-up list.
  const nextTasks = await LeadActivity.aggregate([
    { $match: { type: 'followup', doneAt: null, lead: { $in: untouched.map(l => l._id) } } },
    { $sort: { dueAt: 1, _id: 1 } },
    { $group: { _id: '$lead', open: { $sum: 1 }, next: { $first: {
      _id: '$_id', title: '$title', body: '$body', dueAt: '$dueAt', meta: { endAt: '$meta.endAt' },
    } } } },
  ]);
  const tasksByLead = new Map(nextTasks.map(t => [String(t._id), t]));
  const count = (f) => Lead.countDocuments(f);
  const counts = {
    untouched: await count({ ...s, ...untouchedFilter }),
    untouchedLate: await count({ ...s, ...untouchedFilter, createdAt: { $lt: untouchedBefore } }),
    dueToday: dueToday.total,
    overdue: overdue.total,
    upcoming: upcoming.total,
    idle: await count(idleFilter),
    paymentPending: await count(pendingFilter),
  };

  // Backlog per owner, for managers
  let byOwner: AnyDoc[] = [];
  if (isManager(req)) {
    const u = await Lead.aggregate([{ $match: untouchedFilter }, { $group: { _id: '$owner', n: { $sum: 1 } } }]);
    // Overdue follow-ups per owner of the lead (the owner may have changed since it was scheduled)
    const o = overdue.owners;
    const ids = [...new Set([...u, ...o].map((x) => String(x._id)).filter((x) => x !== 'null'))];
    const users = await User.find({ _id: { $in: ids } }).select('name').lean<AnyDoc[]>();
    if (u.some(x => !x._id) || o.some(x => !x._id)) users.push({ _id: null, name: 'Not assigned' });
    byOwner = users.map((x) => ({ _id: x._id, name: x.name, untouched: u.find((y) => String(y._id) === String(x._id))?.n || 0, overdue: o.find((y) => String(y._id) === String(x._id))?.n || 0 }))
      .sort((a, b) => b.untouched + b.overdue - (a.untouched + a.overdue));
  }
  res.json({
    counts, untouched: untouched.map(l => {
      const tasks = tasksByLead.get(String(l._id));
      return { ...l, nextTask: tasks?.next || null, openTasks: tasks?.open || 0 };
    }),
    dueToday: dueToday.rows, overdue: overdue.rows, upcoming: upcoming.rows,
    idle, paymentPending, byOwner, untouchedHours: cfg.untouchedHours, noActivityDays: cfg.noActivityDays,
  });
}));

/* ---------------- analytics (dashboard) ---------------- */

r.get('/analytics', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const to = req.query.to ? istDay(new Date(String(req.query.to))).end : new Date();
  const from = req.query.from ? istDay(new Date(String(req.query.from))).start : istDay(new Date(Date.now() - 29 * 864e5)).start;
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to) throw new HttpError(400, 'Choose a valid date range');
  const leadFilter = { ...scope(req), ...(req.query.source && { source: String(req.query.source) }) };
  const m: AnyDoc = { ...leadFilter, createdAt: { $gte: from, $lte: to } };

  const applied = { $cond: [{ $ifNull: ['$application', false] }, 1, 0] };
  const paid = { $cond: [{ $eq: ['$payment', 'paid'] }, 1, 0] };
  const contacted = { $cond: [{ $ifNull: ['$firstContactAt', false] }, 1, 0] };

  const [bySource, byCampaign, daily, byStage, funnel, lost, owners] = await Promise.all([
    Lead.aggregate([{ $match: m }, { $group: { _id: '$source', leads: { $sum: 1 }, contacted: { $sum: contacted }, applied: { $sum: applied }, paid: { $sum: paid } } }, { $sort: { leads: -1 } }]),
    Lead.aggregate([{ $match: m }, { $group: { _id: { source: '$source', campaign: { $ifNull: ['$campaign', '(no campaign)'] } }, leads: { $sum: 1 }, applied: { $sum: applied }, paid: { $sum: paid } } }, { $sort: { leads: -1 } }, { $limit: 25 }]),
    Lead.aggregate([{ $match: m }, { $group: { _id: { day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } }, source: '$source' }, n: { $sum: 1 } } }, { $sort: { '_id.day': 1 } }]),
    Lead.aggregate([{ $match: m }, { $group: { _id: '$stage', n: { $sum: 1 } } }]),
    Lead.aggregate([{ $match: m }, { $group: { _id: null, total: { $sum: 1 }, contacted: { $sum: contacted },
      interested: { $sum: { $cond: [{ $or: [{ $in: ['$stage', ['Warm', 'Hot', 'Submitted']] }, { $ifNull: ['$application', false] }] }, 1, 0] } },
      applied: { $sum: applied }, paid: { $sum: paid }, enrolled: { $sum: { $cond: [{ $eq: ['$subStage', 'Student Enrolled'] }, 1, 0] } } } }]),
    Lead.aggregate([{ $match: { ...m, stage: 'Closed' } }, { $group: { _id: '$subStage', n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
    isManager(req) ? Lead.aggregate([{ $match: m }, { $group: { _id: '$owner', assigned: { $sum: 1 }, contacted: { $sum: contacted }, applied: { $sum: applied }, paid: { $sum: paid },
      avgResponse: { $avg: { $cond: [{ $ifNull: ['$firstContactAt', false] }, { $subtract: ['$firstContactAt', '$createdAt'] }, null] } } } }]) : Promise.resolve([]),
  ]);

  let ownerRows: AnyDoc[] = [];
  if (owners.length) {
    const users = await User.find({ _id: { $in: owners.map((o) => o._id).filter(Boolean) } }).select('name').lean();
    const acts = await LeadActivity.aggregate([{ $match: { createdAt: { $gte: from, $lte: to }, type: { $in: ['call', 'followup'] } } },
      ...activeLeadLookup(leadFilter),
      { $group: { _id: { user: '$user', type: '$type', done: { $cond: [{ $ifNull: ['$doneAt', false] }, 1, 0] } }, n: { $sum: 1 } } }]);
    const act = (u, type, done?) => acts.filter((a) => String(a._id.user) === String(u) && a._id.type === type && (done === undefined || a._id.done === done)).reduce((s, a) => s + a.n, 0);
    ownerRows = owners.map((o) => ({
      _id: o._id, name: users.find((u) => String(u._id) === String(o._id))?.name || 'Not assigned',
      assigned: o.assigned, contacted: o.contacted, applied: o.applied, paid: o.paid,
      avgResponseMins: o.avgResponse != null ? Math.round(o.avgResponse / 60000) : null,
      calls: o._id ? act(o._id, 'call') : 0, followUpsDone: o._id ? act(o._id, 'followup', 1) : 0,
      conversion: o.assigned ? Math.round((o.applied / o.assigned) * 100) : 0,
    })).sort((a, b) => b.assigned - a.assigned);
  }

  const appMatch: AnyDoc = { 'payment.status': 'paid', 'payment.paidAt': { $gte: from, $lte: to } };
  const [rev] = await Application.aggregate([{ $match: appMatch }, ...activeLeadLookup(leadFilter), { $group: { _id: null, amount: { $sum: '$fee' }, n: { $sum: 1 } } }]);

  res.json({
    from, to,
    total: funnel[0]?.total || 0,
    funnel: funnel[0] || { total: 0, contacted: 0, interested: 0, applied: 0, paid: 0, enrolled: 0 },
    bySource: bySource.map((x) => ({ source: x._id || 'Unknown', leads: x.leads, contacted: x.contacted, applied: x.applied, paid: x.paid, conversion: x.leads ? Math.round((x.applied / x.leads) * 100) : 0 })),
    byCampaign: byCampaign.map((x) => ({ source: x._id.source, campaign: x._id.campaign, leads: x.leads, applied: x.applied, paid: x.paid })),
    daily: daily.map((x) => ({ day: x._id.day, source: x._id.source || 'Unknown', n: x.n })),
    byStage: byStage.map((x) => ({ stage: x._id, n: x.n })),
    lost: lost.map((x) => ({ reason: x._id || 'Not given', n: x.n })),
    owners: ownerRows,
    revenue: { amount: rev?.amount || 0, payments: rev?.n || 0 },
  });
}));

/* ---------------- import ---------------- */

const IMPORT_HEADERS = ['Name', 'Email', 'Mobile', 'Country', 'State', 'City', 'Program', 'Course', 'Source', 'Campaign', 'Remark'];

r.get('/import-template', allow('admin', 'manager'), ah(async (_req, res) => {
  await sendExcel(res, { filename: 'lead-import-template', title: 'Lead import template (fill from row 5, keep the header row)',
    columns: IMPORT_HEADERS.map((h) => ({ header: h, key: h, width: 18 })),
    rows: [{ Name: 'Priya Sharma', Email: 'priya@example.com', Mobile: '9876543210', Country: 'India', State: 'Karnataka', City: 'Bengaluru', Program: 'UG', Course: 'BCA', Source: 'Education portal', Campaign: 'Shiksha Nov', Remark: 'Wants hostel' }] });
}));

/** Reads an uploaded .xlsx or .csv into objects keyed by header. Finds the header row (the first row with a Name/Mobile/Email column). */
async function readSheet(file: Express.Multer.File): Promise<AnyDoc[]> {
  const wb = new ExcelJS.Workbook();
  if (/\.csv$/i.test(file.originalname)) await wb.csv.readFile(file.path); else await wb.xlsx.readFile(file.path);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const text = (c) => { const v = c?.value; if (v == null) return ''; if (typeof v === 'object') return String((v as AnyDoc).text ?? (v as AnyDoc).result ?? (v as AnyDoc).hyperlink ?? ''); return String(v).trim(); };
  let headRow = 0; let headers: string[] = [];
  for (let i = 1; i <= Math.min(ws.rowCount, 10); i++) {
    const vals = (ws.getRow(i).values as any[]).slice(1).map((v) => text({ value: v }));
    if (vals.some((v) => ['name', 'phone', 'email'].includes(fieldFor(v) || ''))) { headRow = i; headers = vals; break; }
  }
  if (!headRow) throw new HttpError(400, 'Could not find a header row with Name, Mobile or Email columns');
  const rows: AnyDoc[] = [];
  for (let i = headRow + 1; i <= ws.rowCount && rows.length < 5000; i++) {
    const row = ws.getRow(i);
    const o: AnyDoc = {};
    headers.forEach((h, j) => { if (h) { const v = text(row.getCell(j + 1)); if (v) o[h] = v; } });
    if (Object.keys(o).length) rows.push(o);
  }
  return rows;
}

r.post('/import', allow('admin', 'manager'), uploadSheet('file'), ah(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Choose an Excel or CSV file');
  if (!/\.(xlsx|csv)$/i.test(req.file.originalname)) { await fs.unlink(req.file.path).catch(() => {}); throw new HttpError(400, 'Upload an .xlsx or .csv file'); }
  let rows: AnyDoc[];
  try { rows = await readSheet(req.file); } finally { await fs.unlink(req.file.path).catch(() => {}); }
  const batch = { source: req.body.source || 'Excel import', campaign: req.body.campaign || undefined };
  // Non-managers import into their own name; managers can rotate (default) or pick an owner.
  const owner = !isManager(req) ? req.user._id : req.body.owner && req.body.owner !== 'auto' ? req.body.owner : undefined;
  const result = { created: 0, duplicates: 0, errors: [] as { row: number; message: string }[] };
  const byOwner = new Map<string, AnyDoc[]>();
  for (const [i, raw] of rows.entries()) {
    const mapped = pickLead({ ...batch, ...mapPayload(raw) }); // a Source / Campaign column in the sheet wins over the batch choice
    try {
      const { lead, duplicate } = await captureLead(mapped, { by: req.user._id, owner, notify: false, welcome: req.body.welcome === 'true' });
      if (duplicate) result.duplicates++;
      else {
        result.created++;
        if (lead.owner) { const k = String(lead.owner); byOwner.set(k, [...(byOwner.get(k) || []), lead]); }
      }
    } catch (e) { result.errors.push({ row: i + 1, message: e.message }); }
  }
  // One summary notification per owner instead of one per lead
  for (const [id, leads] of byOwner) { const o = await User.findById(id).select('name email').lean(); if (o) await tellOwner(o, leads); }
  res.json({ ...result, total: rows.length });
}));

/* ---------------- create, bulk ---------------- */

r.post('/', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const { owner: ownerChoice } = req.body;
  // "auto" = round-robin; "me" = keep it; an id (managers only) = that person
  const owner = ownerChoice === 'me' || !isManager(req) ? req.user._id : ownerChoice && ownerChoice !== 'auto' ? ownerChoice : undefined;
  if (!req.body.name?.trim()) throw new HttpError(400, 'Name is required');
  const { lead, duplicate } = await captureLead({ ...req.body, source: req.body.source || 'Direct' }, { by: req.user._id, owner });
  if (duplicate && !isManager(req) && String(lead.owner) !== String(req.user._id)) {
    return res.status(409).json({ message: `This student is already a lead (owner: ${(await User.findById(lead.owner).select('name').lean<AnyDoc>())?.name || 'not assigned'}). The enquiry was added to that lead.` });
  }
  res.status(duplicate ? 200 : 201).json({ lead, duplicate });
}));

r.post('/bulk', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const { ids = [], action } = req.body;
  if (!Array.isArray(ids) || !ids.length) throw new HttpError(400, 'Select at least one lead');
  if (ids.length > 1000) throw new HttpError(400, 'Select up to 1000 leads at a time');
  const leads = await Lead.find({ _id: { $in: ids }, ...scope(req) });
  if (action === 'assign') {
    if (!isManager(req)) throw new HttpError(403, 'Only managers can re-assign leads');
    const byOwner = new Map<string, AnyDoc[]>();
    for (const l of leads) {
      const o = req.body.owner === 'auto' ? await nextOwner(l) : req.body.owner;
      if (!o || String(l.owner) === String(o)) continue;
      await assignLead(l, o, { by: req.user._id, auto: req.body.owner === 'auto', notify: false });
      byOwner.set(String(o), [...(byOwner.get(String(o)) || []), l]);
    }
    for (const [id, ls] of byOwner) { const o = await User.findById(id).select('name email').lean(); if (o) await tellOwner(o, ls); }
    return res.json({ updated: [...byOwner.values()].reduce((s, x) => s + x.length, 0) });
  }
  if (action === 'stage') {
    const { stage, subStage, remark } = req.body;
    if (!stage) throw new HttpError(400, 'Choose a stage');
    for (const l of leads) {
      const from = `${l.stage} / ${l.subStage}`;
      Object.assign(l, { stage, subStage: subStage || 'NA', ...(remark && { remark }) });
      await l.save();
      await logActivity(l, 'stage', `Stage changed to ${stage} / ${subStage || 'NA'}`, { user: req.user._id, body: remark, meta: { from, to: `${stage} / ${subStage || 'NA'}` } });
      if (stage === 'Closed') await cancelFollowUps(l._id);
    }
    return res.json({ updated: leads.length });
  }
  if (action === 'delete') {
    if (!isManager(req)) throw new HttpError(403, 'Only managers can delete leads');
    for (const l of leads) await l.softDelete(req.user);
    return res.json({ updated: leads.length });
  }
  throw new HttpError(400, 'Unknown action');
}));

/* ---------------- one lead ---------------- */

r.get('/:id/queries/:queryId/attachment', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const lead = await leadFor(req, req.params.id);
  const query = await LeadActivity.findOne({ _id: req.params.queryId, lead: lead._id, type: 'note', 'meta.event': 'studentQuery' });
  sendUpload(res, query?.meta?.attachment);
}));

r.get('/:id', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const lead = await Lead.findOne({ _id: req.params.id, ...scope(req) }).populate('owner', OWNER_SEL).populate('createdBy', 'name').lean<AnyDoc>();
  if (!lead) throw new HttpError(404, 'Lead not found or not assigned to you');
  const [activities, application] = await Promise.all([
    LeadActivity.find({ lead: lead._id }).sort({ createdAt: -1 }).limit(500).populate('user', 'name').lean(),
    lead.application ? Application.findById(lead.application).select('applicationNo status awaitingPayment fee payment submittedAt course level documents createdAt').lean() : null,
  ]);
  const student = await Student.findOne({ lead: lead._id });
  const portal = student && matches(student, lead) ? {
    emailVerified: student.emailVerified, alternate: student.alternate, qualification: student.qualification,
    profileCompletedAt: student.profileCompletedAt,
  } : null;
  // Preserve the full communication history when other timeline events fill the 500-row window.
  const communications = activities.length === 500
    ? await LeadActivity.find({ lead: lead._id, type: { $in: ['email', 'sms', 'whatsapp'] } })
        .sort({ createdAt: -1, _id: -1 }).populate('user', 'name').lean()
    : undefined;
  const history = activities.length === 500
    ? await LeadActivity.find({ lead: lead._id, type: { $in: ['stage', 'note', 'remark'] } }).sort({ createdAt: -1, _id: -1 }).populate('user', 'name').lean()
    : undefined;
  res.json({ lead, activities, application, portal, communications, history });
}));

const EDITABLE = ['name', 'email', 'phone', 'country', 'state', 'city', 'level', 'course', 'source', 'medium', 'campaign', 'remark'];
r.put('/:id', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const lead = await leadFor(req, req.params.id);
  const changed: string[] = [];
  for (const k of EDITABLE) if (req.body[k] !== undefined && (req.body[k] || '') !== (lead[k] || '')) { changed.push(k); lead[k] = req.body[k]; }
  if (changed.length) {
    await lead.save();
    await logActivity(lead, 'edit', `Details updated: ${changed.join(', ')}`, { user: req.user._id });
  }
  res.json(lead);
}));

r.put('/:id/stage', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const lead = await leadFor(req, req.params.id);
  const { stage, subStage, followUpAt, followUpEndAt, followUpTitle, timeZone = 'Asia/Kolkata', owner } = req.body;
  const remark = typeof req.body.remark === 'string' ? req.body.remark.trim() : '';
  const cfg = await LeadConfig.getMain();
  const def = cfg.stages.find((s) => s.name === stage);
  if (!def) throw new HttpError(400, 'Choose a valid stage');
  if (!remark || remark.length > 1024) throw new HttpError(400, 'Enter a remark of up to 1024 characters');
  if (subStage && !def.subStages.includes(subStage) && !(subStage === 'NA' && !def.subStages.length)) throw new HttpError(400, 'Choose a sub stage for this stage');
  if (followUpEndAt && !followUpAt) throw new HttpError(400, 'Choose a follow-up start date');
  if (stage === 'Closed' && followUpAt) throw new HttpError(400, 'Closed leads cannot have a new follow-up');
  const dueAt = followUpAt ? followUpTime(followUpAt, timeZone) : null;
  const endAt = followUpEndAt ? followUpTime(followUpEndAt, timeZone) : null;
  if (dueAt && endAt && endAt <= dueAt) throw new HttpError(400, 'Follow-up end must be after the start');
  const reassign = owner !== undefined && owner !== String(lead.owner || '');
  if (reassign) {
    if (!isManager(req)) throw new HttpError(403, 'You cannot reassign this lead');
    if (!cfg.owners.some(o => String(o.user) === owner) || !await User.exists({ _id: owner, active: true })) throw new HttpError(400, 'Choose an active lead owner');
  }
  const from = `${lead.stage} / ${lead.subStage}`;
  Object.assign(lead, { stage, subStage: subStage || def.subStages[0] || 'NA', remark });
  await lead.save();
  await logActivity(lead, 'stage', `Stage changed to ${lead.stage} / ${lead.subStage}`, { user: req.user._id, body: remark, meta: { from, to: `${lead.stage} / ${lead.subStage}` } });
  if (reassign) await assignLead(lead, owner, { by: req.user._id });
  if (stage === 'Closed') await cancelFollowUps(lead._id);
  if (dueAt) await LeadActivity.create({ lead: lead._id, type: 'followup', title: followUpTitle || 'Call back', dueAt, meta: { endAt, timeZone }, user: req.user._id });
  await refreshNextFollowUp(lead._id);
  res.json(await Lead.findById(lead._id).populate('owner', OWNER_SEL));
}));

r.put('/:id/owner', allow('admin', 'manager'), ah(async (req, res) => {
  const lead = await leadFor(req, req.params.id);
  const owner = req.body.owner === 'auto' ? await nextOwner(lead) : req.body.owner;
  if (!owner) throw new HttpError(400, 'No lead owners are set up. Add them under Lead settings');
  await assignLead(lead, owner, { by: req.user._id, auto: req.body.owner === 'auto' });
  res.json(await Lead.findById(lead._id).populate('owner', OWNER_SEL));
}));

// Notes, call logs and WhatsApp logs
const CALL_OUTCOMES = ['Connected', 'Not answered', 'Busy', 'Switched off', 'Wrong number', 'Call back requested'];
r.post('/:id/activities', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const lead = await leadFor(req, req.params.id);
  const { type, body } = req.body;
  let a;
  if (type === 'remark') {
    const remark = typeof body === 'string' ? body.trim() : '';
    if (!remark || remark.length > 1024) throw new HttpError(400, 'Enter a remark of up to 1024 characters');
    a = await logActivity(lead, 'remark', 'Remark added', { user: req.user._id, body: remark });
  } else if (type === 'note') {
    if (!String(body || '').trim()) throw new HttpError(400, 'Write a note');
    a = await logActivity(lead, 'note', 'Note added', { user: req.user._id, body });
  } else if (type === 'call') {
    const { outcome, duration, direction = 'outgoing' } = req.body;
    if (!CALL_OUTCOMES.includes(outcome)) throw new HttpError(400, 'Choose the call outcome');
    a = await logActivity(lead, 'call', `${direction === 'incoming' ? 'Incoming' : 'Outgoing'} call: ${outcome}`, {
      user: req.user._id, body, meta: { outcome, direction, duration: Number(duration) || 0 } });
  } else if (type === 'whatsapp') {
    a = await logActivity(lead, 'whatsapp', 'WhatsApp draft opened', { user: req.user._id, body, meta: { to: lead.phone, status: 'draft' } });
  } else throw new HttpError(400, 'Unknown activity type');
  res.status(201).json(a);
}));

r.post('/:id/followups', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const lead = await leadFor(req, req.params.id);
  const { dueAt, title, body } = req.body;
  if (!dueAt || Number.isNaN(new Date(dueAt).getTime())) throw new HttpError(400, 'Choose the follow-up date and time');
  const a = await LeadActivity.create({ lead: lead._id, type: 'followup', title: title || 'Call back', body, dueAt: new Date(dueAt), user: req.user._id });
  await refreshNextFollowUp(lead._id);
  res.status(201).json(a);
}));

r.put('/followups/:aid', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const a = await LeadActivity.findOne({ _id: req.params.aid, type: 'followup' });
  if (!a) throw new HttpError(404, 'Follow-up not found');
  const lead = await leadFor(req, a.lead);
  if (req.body.done) {
    const outcome = typeof req.body.outcome === 'string' ? req.body.outcome.trim() : '';
    if ((req.user.actualRole ?? req.user.role) === 'admin' && !outcome) {
      throw new HttpError(400, 'Enter an outcome before completing the follow-up');
    }
    a.doneAt = new Date();
    a.outcome = outcome || 'Done';
  }
  if (req.body.dueAt) { a.dueAt = new Date(req.body.dueAt); a.remindedAt = undefined; a.doneAt = undefined; }
  await a.save();
  if (req.body.done) await Lead.updateOne({ _id: lead._id }, { lastActivityAt: new Date() });
  await refreshNextFollowUp(lead._id);
  res.json(a);
}));

r.post('/:id/email', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const lead = await leadFor(req, req.params.id);
  const { subject, body } = req.body;
  if (!lead.email) throw new HttpError(400, 'This lead has no email address');
  if (!subject || !body) throw new HttpError(400, 'Write a subject and message');
  if (!emailEnabled()) throw new HttpError(400, 'Email is not set up on the server (SMTP settings in .env)');
  let status = 'sent'; let error;
  try { await sendEmail(lead.email, subject, body); } catch (e) { status = 'failed'; error = e.message; }
  const a = await logActivity(lead, 'email', `Email: ${subject}`, { user: req.user._id, body, meta: { to: lead.email, status, error } });
  if (status === 'failed') throw new HttpError(502, `Email could not be sent: ${error}`);
  res.status(201).json(a);
}));

r.post('/:id/sms', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const lead = await leadFor(req, req.params.id);
  if (!lead.phone) throw new HttpError(400, 'This lead has no mobile number');
  if (!String(req.body.body || '').trim()) throw new HttpError(400, 'Write the message');
  let status = process.env.SMS_API_URL ? 'sent' : 'preview'; let error;
  try { if (!(await sendSms(lead.phone, req.body.body))) status = 'failed'; } catch (e) { status = 'failed'; error = e.message; }
  const a = await logActivity(lead, 'sms', status === 'preview' ? 'SMS preview' : status === 'failed' ? 'SMS failed' : 'SMS sent', { user: req.user._id, body: req.body.body, meta: { to: lead.phone, status, error } });
  if (status === 'failed') throw new HttpError(502, 'SMS could not be sent');
  res.status(201).json(a);
}));

// Form Desk link: creates (or reuses) the lead's application and emails the link.
r.post('/:id/application-link', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const lead = await leadFor(req, req.params.id);
  if (await Student.exists({ lead: lead._id })) {
    const link = appUrl() + '/student';
    const emailed = await sendEmail(lead.email, 'Continue your application', 'Sign in to your student portal: ' + link).catch(() => false);
    await logActivity(lead, 'application', emailed ? 'Student portal link emailed' : 'Student portal link copied', { user: req.user._id });
    return res.json({ link, emailed });
  }
  const { application, token, created } = await openApplicationFor(lead);
  const link = `${appUrl()}/apply/${token}`;
  let emailed = false;
  if (lead.email && emailEnabled()) {
    emailed = await sendEmail(lead.email, `Complete your application - ${INSTITUTION()}`,
      `Dear ${lead.name},\n\nApply online using your personal link below. You can save and continue later.\n\n${link}\n\nRegards,\nAdmissions Team\n${INSTITUTION()}`).catch(() => false);
  }
  await logActivity(lead, 'application', created ? 'Application link created' : 'Application link sent again', { user: req.user._id, body: emailed ? `Emailed to ${lead.email}` : 'Copied link (not emailed)', meta: { applicationNo: application.applicationNo } });
  if (['Untouched', 'Cold', 'Warm'].includes(lead.stage)) {
    Object.assign(lead, { stage: 'Hot', subStage: 'Application Link Sent' });
    await lead.save();
  }
  res.json({ link, emailed });
}));

r.delete('/:id', allow('admin', 'manager'), ah(async (req, res) => {
  const lead = await leadFor(req, req.params.id);
  await lead.softDelete(req.user);
  res.json({ message: 'Lead deleted' });
}));

export { CALL_OUTCOMES };
export default r;
