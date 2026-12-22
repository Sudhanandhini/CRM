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

const leadSchema = new mongoose.Schema({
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

export default mongoose.model<AnyDoc>('Lead', leadSchema);

/**
 * Everything that happens to a lead, in one collection: the timeline, communication log (email/sms/whatsapp),
 * call log, follow-ups (type "followup" with dueAt; doneAt once completed) and notes.
 */
export const ACTIVITY_TYPES = ['account', 'verification', 'created', 'reenquiry', 'assigned', 'stage', 'note', 'call', 'email', 'sms', 'whatsapp', 'followup', 'edit', 'application', 'payment', 'document'];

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
