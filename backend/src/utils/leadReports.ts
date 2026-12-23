import type { AnyDoc } from '../types.js';
import Lead, { LeadActivity } from '../models/Lead.js';
import Application from '../models/Application.js';
import User from '../models/User.js';
import { fmtDate } from './excel.js';
import { activeLeadLookup, istDay } from './leads.js';
import { MANAGERS } from './permissions.js';

/** Lead and admission reports added to the Reports page. Staff and faculty get their own leads only. */
export const LEAD_REPORT_ACCESS: Record<string, string[]> = {
  'lead-list': ['admin', 'manager', 'counsellor'],
  'lead-sources': ['admin', 'manager'],
  'lead-campaigns': ['admin', 'manager'],
  'lead-owners': ['admin', 'manager'],
  'lead-stages': ['admin', 'manager', 'counsellor'],
  'lead-followups': ['admin', 'manager', 'counsellor'],
  'lead-calls': ['admin', 'manager', 'counsellor'],
  'lead-lost': ['admin', 'manager'],
  'applications': ['admin', 'manager', 'accounts'],
  'application-payments': ['admin', 'manager', 'accounts'],
};

const own = (req): AnyDoc => (MANAGERS.includes(req.user.role) ? {} : { owner: req.user._id });
const created = (q) => {
  const f: AnyDoc = {};
  if (q.from) f.$gte = istDay(new Date(q.from)).start;
  if (q.to) f.$lte = istDay(new Date(q.to)).end;
  return Object.keys(f).length ? f : null;
};
const period = (q) => (q.from || q.to ? `Period: ${q.from ? fmtDate(q.from) : 'start'} to ${q.to ? fmtDate(q.to) : 'today'}` : 'All dates');
const ist = (d) => (d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '');
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

async function leadsIn(req, extra: AnyDoc = {}) {
  const f: AnyDoc = { ...own(req), ...extra };
  if (req.query.source) f.source = String(req.query.source);
  const c = created(req.query); if (c) f.createdAt = c;
  return f;
}

async function scopedLeadIds(req) {
  return MANAGERS.includes(req.user.role) ? null : Lead.find(own(req)).distinct('_id');
}

const funnel = (group: AnyDoc) => ({
  leads: { $sum: 1 },
  contacted: { $sum: { $cond: [{ $ifNull: ['$firstContactAt', false] }, 1, 0] } },
  applied: { $sum: { $cond: [{ $ifNull: ['$application', false] }, 1, 0] } },
  paid: { $sum: { $cond: [{ $eq: ['$payment', 'paid'] }, 1, 0] } },
  ...group,
});

export const leadHandlers = {
  async 'lead-list'(req) {
    const items = await Lead.find(await leadsIn(req)).sort({ createdAt: -1 }).limit(20000).populate('owner', 'name').lean();
    return { filename: 'lead-list', title: 'Lead List', filters: period(req.query),
      columns: [{ header: 'Name', key: 'name', width: 22 }, { header: 'Email', key: 'email', width: 26 }, { header: 'Mobile', key: 'phone', width: 14 },
        { header: 'Created', key: 'created', width: 20 }, { header: 'Source', key: 'source', width: 14 }, { header: 'Campaign', key: 'campaign', width: 28 },
        { header: 'Owner', key: 'owner', width: 18 }, { header: 'City', key: 'city', width: 14 }, { header: 'State', key: 'state', width: 14 },
        { header: 'Program', key: 'level', width: 9 }, { header: 'Course', key: 'course', width: 10 }, { header: 'Stage', key: 'stage', width: 12 },
        { header: 'Sub stage', key: 'subStage', width: 18 }, { header: 'Remark', key: 'remark', width: 30 }, { header: 'Payment', key: 'payment', width: 9 }],
      rows: items.map((l) => ({ ...l, owner: (l.owner as AnyDoc)?.name, created: ist(l.createdAt) })) };
  },

  async 'lead-sources'(req) {
    const rows = await Lead.aggregate([{ $match: await leadsIn(req) }, { $group: funnel({ _id: '$source' }) }, { $sort: { leads: -1 } }]);
    return { filename: 'lead-sources', title: 'Source-wise Lead Report', filters: period(req.query),
      columns: [{ header: 'Source', key: 'source', width: 20 }, { header: 'Leads', key: 'leads', width: 10 }, { header: 'Contacted', key: 'contacted', width: 11 },
        { header: 'Applied', key: 'applied', width: 10 }, { header: 'Paid', key: 'paid', width: 9 }, { header: 'Applied %', key: 'conv', width: 11 }, { header: 'Paid %', key: 'paidPct', width: 9 }],
      rows: rows.map((x) => ({ source: x._id || 'Unknown', ...x, conv: pct(x.applied, x.leads), paidPct: pct(x.paid, x.leads) })) };
  },

  async 'lead-campaigns'(req) {
    const rows = await Lead.aggregate([{ $match: await leadsIn(req) }, { $group: funnel({ _id: { s: '$source', c: '$campaign' } }) }, { $sort: { leads: -1 } }]);
    return { filename: 'lead-campaigns', title: 'Campaign Performance', filters: period(req.query),
      columns: [{ header: 'Source', key: 'source', width: 16 }, { header: 'Campaign', key: 'campaign', width: 40 }, { header: 'Leads', key: 'leads', width: 9 },
        { header: 'Contacted', key: 'contacted', width: 11 }, { header: 'Applied', key: 'applied', width: 10 }, { header: 'Paid', key: 'paid', width: 9 }, { header: 'Applied %', key: 'conv', width: 11 }],
      rows: rows.map((x) => ({ source: x._id.s || 'Unknown', campaign: x._id.c || '(no campaign)', ...x, conv: pct(x.applied, x.leads) })) };
  },

  async 'lead-owners'(req) {
    const rows = await Lead.aggregate([{ $match: await leadsIn(req) }, { $group: funnel({ _id: '$owner',
      avg: { $avg: { $cond: [{ $ifNull: ['$firstContactAt', false] }, { $subtract: ['$firstContactAt', '$createdAt'] }, null] } },
      untouched: { $sum: { $cond: [{ $eq: ['$stage', 'Untouched'] }, 1, 0] } } }) }, { $sort: { leads: -1 } }]);
    const users = await User.find({ _id: { $in: rows.map((x) => x._id).filter(Boolean) } }).select('name').lean();
    const c = created(req.query);
    const acts = await LeadActivity.aggregate([{ $match: { type: { $in: ['call', 'followup'] }, ...(c && { createdAt: c }) } },
      ...activeLeadLookup(req.query.source ? { source: String(req.query.source) } : {}),
      { $group: { _id: { u: '$user', t: '$type' }, n: { $sum: 1 }, done: { $sum: { $cond: [{ $ifNull: ['$doneAt', false] }, 1, 0] } } } }]);
    const a = (u, t) => acts.find((x) => String(x._id.u) === String(u) && x._id.t === t);
    return { filename: 'lead-owners', title: 'Counsellor Performance', filters: period(req.query),
      columns: [{ header: 'Lead owner', key: 'name', width: 22 }, { header: 'Assigned', key: 'leads', width: 10 }, { header: 'Untouched', key: 'untouched', width: 10 },
        { header: 'Contacted', key: 'contacted', width: 10 }, { header: 'Avg first response (mins)', key: 'avg', width: 14 }, { header: 'Calls', key: 'calls', width: 8 },
        { header: 'Follow-ups done', key: 'fu', width: 12 }, { header: 'Applied', key: 'applied', width: 9 }, { header: 'Paid', key: 'paid', width: 8 }, { header: 'Applied %', key: 'conv', width: 10 }],
      rows: rows.map((x) => ({ ...x, name: users.find((u) => String(u._id) === String(x._id))?.name || 'Not assigned', avg: x.avg != null ? Math.round(x.avg / 60000) : '',
        calls: a(x._id, 'call')?.n || 0, fu: a(x._id, 'followup')?.done || 0, conv: pct(x.applied, x.leads) })) };
  },

  async 'lead-stages'(req) {
    const rows = await Lead.aggregate([{ $match: await leadsIn(req) }, { $group: { _id: { s: '$stage', ss: '$subStage' }, n: { $sum: 1 } } }, { $sort: { '_id.s': 1, n: -1 } }]);
    return { filename: 'lead-stages', title: 'Lead Stage Report', filters: period(req.query),
      columns: [{ header: 'Stage', key: 'stage', width: 14 }, { header: 'Sub stage', key: 'sub', width: 24 }, { header: 'Leads', key: 'n', width: 10 }],
      rows: rows.map((x) => ({ stage: x._id.s, sub: x._id.ss, n: x.n })) };
  },

  async 'lead-followups'(req) {
    const ids = await scopedLeadIds(req);
    const f: AnyDoc = { type: 'followup', ...(ids && { lead: { $in: ids } }) };
    const c = created(req.query); if (c) f.dueAt = c;
    const items = await LeadActivity.find(f).sort({ dueAt: -1 }).limit(20000).populate({ path: 'lead', select: 'name phone owner', populate: { path: 'owner', select: 'name' } }).populate('user', 'name').lean();
    const now = Date.now();
    return { filename: 'lead-followups', title: 'Follow-up Report', filters: period(req.query),
      columns: [{ header: 'Due', key: 'due', width: 20 }, { header: 'Lead', key: 'lead', width: 22 }, { header: 'Mobile', key: 'phone', width: 14 }, { header: 'Owner', key: 'owner', width: 18 },
        { header: 'Follow-up', key: 'title', width: 22 }, { header: 'Status', key: 'status', width: 10 }, { header: 'Done on', key: 'done', width: 20 }, { header: 'Outcome', key: 'outcome', width: 26 }],
      rows: items.map((x) => { const l = x.lead as AnyDoc; return { due: ist(x.dueAt), lead: l?.name, phone: l?.phone, owner: l?.owner?.name, title: x.title,
        status: x.doneAt ? 'Done' : new Date(x.dueAt).getTime() < now ? 'Overdue' : 'Open', done: ist(x.doneAt), outcome: x.outcome }; }) };
  },

  async 'lead-calls'(req) {
    const ids = await scopedLeadIds(req);
    const f: AnyDoc = { type: 'call', ...(ids && { lead: { $in: ids } }) };
    const c = created(req.query); if (c) f.createdAt = c;
    const items = await LeadActivity.find(f).sort({ createdAt: -1 }).limit(20000).populate('lead', 'name phone').populate('user', 'name').lean();
    return { filename: 'lead-calls', title: 'Call Log', filters: period(req.query),
      columns: [{ header: 'Date', key: 'date', width: 20 }, { header: 'Lead', key: 'lead', width: 22 }, { header: 'Mobile', key: 'phone', width: 14 }, { header: 'Called by', key: 'by', width: 18 },
        { header: 'Direction', key: 'dir', width: 10 }, { header: 'Outcome', key: 'outcome', width: 18 }, { header: 'Duration (mins)', key: 'mins', width: 12 }, { header: 'Notes', key: 'body', width: 34 }],
      rows: items.map((x) => ({ date: ist(x.createdAt), lead: (x.lead as AnyDoc)?.name, phone: (x.lead as AnyDoc)?.phone, by: (x.user as AnyDoc)?.name,
        dir: x.meta?.direction, outcome: x.meta?.outcome, mins: x.meta?.duration ? +(x.meta.duration / 60).toFixed(1) : '', body: x.body })) };
  },

  async 'lead-lost'(req) {
    const rows = await Lead.aggregate([{ $match: await leadsIn(req, { stage: 'Closed' }) }, { $group: { _id: { r: '$subStage', s: '$source' }, n: { $sum: 1 } } }, { $sort: { n: -1 } }]);
    return { filename: 'lead-lost', title: 'Lost Lead Analysis', filters: period(req.query),
      columns: [{ header: 'Reason', key: 'reason', width: 24 }, { header: 'Source', key: 'source', width: 16 }, { header: 'Leads', key: 'n', width: 10 }],
      rows: rows.map((x) => ({ reason: x._id.r || 'Not given', source: x._id.s || 'Unknown', n: x.n })) };
  },

  async applications(req) {
    const f: AnyDoc = {}; const c = created(req.query); if (c) f.createdAt = c;
    const items = await Application.find(f).sort({ createdAt: -1 }).limit(20000).lean();
    return { filename: 'applications', title: 'Application Report', filters: period(req.query),
      columns: [{ header: 'Application No', key: 'applicationNo', width: 16 }, { header: 'Name', key: 'name', width: 22 }, { header: 'Mobile', key: 'phone', width: 14 },
        { header: 'Email', key: 'email', width: 26 }, { header: 'Program', key: 'level', width: 9 }, { header: 'Course', key: 'course', width: 10 },
        { header: 'Status', key: 'status', width: 12 }, { header: 'Started', key: 'started', width: 12 }, { header: 'Submitted', key: 'submitted', width: 12 },
        { header: 'Documents', key: 'docs', width: 10 }, { header: 'Fee', key: 'fee', width: 9 }, { header: 'Payment', key: 'pay', width: 10 }],
      rows: items.map((a) => ({ ...a, started: fmtDate(a.createdAt), submitted: fmtDate(a.submittedAt), docs: a.documents?.length || 0, pay: a.payment?.status })) };
  },

  async 'application-payments'(req) {
    const f: AnyDoc = { 'payment.status': 'paid' }; const c = created(req.query); if (c) f['payment.paidAt'] = c;
    const items = await Application.find(f).sort({ 'payment.paidAt': -1 }).limit(20000).lean();
    const rows: AnyDoc[] = items.map((a) => ({ paidAt: ist(a.payment?.paidAt), applicationNo: a.applicationNo, name: a.name, course: [a.level, a.course].filter(Boolean).join(' / '),
      mode: a.payment?.mode, receipt: a.payment?.receiptNo, txn: a.payment?.txnId, fee: a.fee }));
    rows.push({ name: 'Total', fee: items.reduce((s, a) => s + (a.fee || 0), 0) });
    return { filename: 'application-payments', title: 'Application Fee Payments', filters: period(req.query),
      columns: [{ header: 'Paid on', key: 'paidAt', width: 20 }, { header: 'Application No', key: 'applicationNo', width: 16 }, { header: 'Name', key: 'name', width: 22 },
        { header: 'Course', key: 'course', width: 14 }, { header: 'Mode', key: 'mode', width: 14 }, { header: 'Receipt', key: 'receipt', width: 16 },
        { header: 'Transaction', key: 'txn', width: 22 }, { header: 'Amount (Rs.)', key: 'fee', width: 12 }], rows };
  },
};
