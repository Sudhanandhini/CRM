import type { AnyDoc } from '../types.js';
import mongoose from 'mongoose';
import softDelete from '../utils/softDelete.js';

// Where a lead came from ("Publisher" in the lead list). Admins can add more under Lead settings.
export const DEFAULT_SOURCES = ['Website', 'Facebook', 'Google Ads', 'WhatsApp', 'Instagram', 'Education portal', 'Organic', 'Direct', 'Walk-in', 'Phone call', 'Referral', 'Event', 'Excel import', 'API'];

/** Last 10 digits of a phone number; used to find duplicates across "+91 98xxx", "098xxx" and "98xxx". */
export const phoneKey = (p?: string) => {
  const d = String(p || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : d || undefined;
};

const LeadSequence = mongoose.model('LeadSequence', new mongoose.Schema({
  _id: String, value: Number,
}, { versionKey: false }));

async function reserveLeadNumbers(count: number) {
  const counter = await LeadSequence.findByIdAndUpdate('leads', { $inc: { value: count } }, { upsert: true, new: true });
  return counter.value! - count + 1;
}
const formatLeadNo = (n: number) => `LD-${String(n).padStart(6, '0')}`;

const leadSchema = new mongoose.Schema({
  leadNo: { type: String, immutable: true, unique: true, sparse: true },
  name: { type: String, trim: true, default: 'Applicant' },
  email: { type: String, trim: true, lowercase: true },
  phone: { type: String, trim: true },
  phoneKey: { type: String, index: true },
  country: { type: String, trim: true, default: 'India' },
  state: { type: String, trim: true },
  city: { type: String, trim: true },
  level: { type: String, trim: true }, // UG / PG ("Program" column)
  course: { type: String, trim: true }, // BCA / MBA ...
  // Source tracking
  source: { type: String, trim: true, default: 'Direct', index: true },
  medium: { type: String, trim: true }, // organic / cpc / api / form
  campaign: { type: String, trim: true, index: true },
  landingPage: String,
  formName: String,
  // Pipeline
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  stage: { type: String, default: 'Untouched', index: true },
  subStage: { type: String, default: 'NA' },
  remark: String,
  nextFollowUp: { type: Date, index: true },
  firstContactAt: Date,
  lastActivityAt: Date,
  enquiries: { type: Number, default: 1 },
  lastEnquiryAt: { type: Date, default: Date.now },
  repeatMatches: { type: [String], enum: ['mobile', 'email'], default: undefined }, // contacts that repeat enquiries matched on
  // Set when the lead applies through Form Desk
  application: { type: mongoose.Schema.Types.ObjectId, ref: 'Application' },
  payment: { type: String, enum: ['none', 'pending', 'paid'], default: 'none', index: true },
  extra: { type: mongoose.Schema.Types.Mixed }, // unmapped fields from forms and third-party APIs
  escalatedAt: Date,
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

leadSchema.index({ createdAt: -1 });
leadSchema.index({ email: 1 });
leadSchema.index({ owner: 1, stage: 1 });
leadSchema.pre('save', function key(this: AnyDoc, next) { this.phoneKey = phoneKey(this.phone); next(); });
leadSchema.plugin(softDelete);
leadSchema.pre('save', async function (this: AnyDoc) {
  if (this.isNew) this.leadNo = formatLeadNo(await reserveLeadNumbers(1));
});

const Lead = mongoose.model<AnyDoc>('Lead', leadSchema);
export default Lead;

/** Include archived leads and preserve their timestamps. Concurrent starts may skip numbers. */
export async function backfillLeadNumbers() {
  await Lead.init();
  const missing = { leadNo: { $exists: false } };
  const cursor = Lead.collection.find(missing, { projection: { _id: 1 } }).sort({ _id: 1 });
  const assign = async (ids: mongoose.Types.ObjectId[]) => {
    const first = await reserveLeadNumbers(ids.length);
    await Lead.collection.bulkWrite(ids.map((_id, i) => ({
      updateOne: { filter: { _id, ...missing }, update: { $set: { leadNo: formatLeadNo(first + i) } } },
    })));
  };
  const batch: mongoose.Types.ObjectId[] = [];
  for await (const row of cursor) {
    batch.push(row._id);
    if (batch.length === 500) await assign(batch.splice(0));
  }
  if (batch.length) await assign(batch);
}

/**
 * Everything that happens to a lead, in one collection: the timeline, communication log (email/sms/whatsapp),
 * call log, follow-ups (type "followup" with dueAt; doneAt once completed) and notes.
 */
export const ACTIVITY_TYPES = ['account', 'verification', 'created', 'reenquiry', 'assigned', 'stage', 'note', 'remark', 'call', 'email', 'sms', 'whatsapp', 'followup', 'edit', 'application', 'payment', 'document'];

const activitySchema = new mongoose.Schema({
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true },
  type: { type: String, enum: ACTIVITY_TYPES, required: true },
  title: { type: String, required: true },
  body: String,
  // call: { outcome, duration (seconds), direction }; email/sms: { to, status, error }; stage: { from, to, subStage }
  meta: { type: mongoose.Schema.Types.Mixed },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // Follow-ups only
  dueAt: Date,
  doneAt: Date,
  outcome: String,
  remindedAt: Date,
}, { timestamps: true });

activitySchema.index({ lead: 1, createdAt: -1 });
activitySchema.index({ createdAt: -1, _id: -1 }, { partialFilterExpression: { type: 'note', 'meta.event': 'studentQuery' } });
activitySchema.index({ type: 1, doneAt: 1, dueAt: 1 });
activitySchema.index({ user: 1, type: 1, createdAt: -1 });

export const LeadActivity = mongoose.model<AnyDoc>('LeadActivity', activitySchema);

/** A saved set of filters and columns in the Lead Manager ("General New", "Today's follow-ups"). */
const viewSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  shared: { type: Boolean, default: false },
  filters: { type: mongoose.Schema.Types.Mixed, default: {} },
  columns: { type: [String], default: [] },
}, { timestamps: true });

export const LeadView = mongoose.model<AnyDoc>('LeadView', viewSchema);
