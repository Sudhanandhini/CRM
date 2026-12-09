import type { AnyDoc } from '../types.js';
import mongoose, { type Model } from 'mongoose';
import { DEFAULT_SOURCES } from './Lead.js';

export const DEFAULT_STAGES = [
  { name: 'Untouched', color: 'red', subStages: ['NA'] },
  { name: 'Cold', color: 'grey', subStages: ['Switch Off', 'Not Responding', 'Call Back Later', 'Busy'] },
  { name: 'Warm', color: 'amber', subStages: ['In Conversation', 'Course Details Shared', 'Campus Visit Planned'] },
  { name: 'Hot', color: 'sand', subStages: ['Application Link Sent', 'Documents Pending', 'Ready To Apply'] },
  { name: 'Submitted', color: 'blue', subStages: ['Payment Pending', 'Payment Done', 'Student Enrolled'] },
  { name: 'Closed', color: 'grey', subStages: ['Not Interested', 'Wrong Number', 'Fake Enquiry', 'Duplicate Lead', 'Enrolled Elsewhere'] },
];

// Custom Form Desk fields shown after the fixed name / email / phone / program fields.
export const DEFAULT_FORM_FIELDS = [
  { key: 'dob', label: 'Date of birth', type: 'date', required: true, section: 'Personal details' },
  { key: 'gender', label: 'Gender', type: 'select', required: true, options: ['Female', 'Male', 'Other'], section: 'Personal details' },
  { key: 'guardianName', label: "Parent / guardian's name", type: 'text', required: true, section: 'Personal details' },
  { key: 'guardianPhone', label: "Parent / guardian's phone", type: 'tel', required: false, section: 'Personal details' },
  { key: 'address', label: 'Address', type: 'textarea', required: true, section: 'Contact and address' },
  { key: 'pincode', label: 'PIN code', type: 'text', required: true, section: 'Contact and address' },
  { key: 'lastQualification', label: 'Last qualification', type: 'select', required: true, options: ['10th', '12th / PUC', 'Diploma', 'Graduation', 'Post graduation'], section: 'Academic details' },
  { key: 'board', label: 'Board / University', type: 'text', required: true, section: 'Academic details' },
  { key: 'passingYear', label: 'Year of passing', type: 'number', required: true, section: 'Academic details' },
  { key: 'percentage', label: 'Percentage / CGPA', type: 'text', required: true, section: 'Academic details' },
];

const fieldSchema = new mongoose.Schema({
  key: { type: String, required: true },
  label: { type: String, required: true },
  type: { type: String, enum: ['text', 'textarea', 'number', 'date', 'select', 'tel', 'email', 'checkbox'], default: 'text' },
  required: { type: Boolean, default: false },
  options: [String],
  section: { type: String, default: 'Other details' },
}, { _id: false });

const leadConfigSchema = new mongoose.Schema({
  key: { type: String, default: 'main', unique: true },
  // Round-robin: each new lead goes to the next active owner; `cursor` counts assignments.
  owners: [{ _id: false, user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, active: { type: Boolean, default: true } }],
  cursor: { type: Number, default: 0 },
  // Optional: leads matching a rule rotate among that rule's owners instead (e.g. Nepal leads to one team).
  rules: [{
    field: { type: String, enum: ['source', 'country', 'level', 'course', 'campaign'] },
    value: String,
    owners: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  }],
  ruleCursors: { type: mongoose.Schema.Types.Mixed, default: {} }, // rule id -> assignments made by that rule
  stages: { type: [{ _id: false, name: String, color: String, subStages: [String] }], default: () => DEFAULT_STAGES },
  sources: { type: [String], default: () => DEFAULT_SOURCES },
  untouchedHours: { type: Number, default: 2 }, // escalate to admins when a new lead is not contacted within this time
  noActivityDays: { type: Number, default: 5 },
  // Automatic emails (each can be switched off)
  emails: {
    welcome: { type: Boolean, default: true },
    assigned: { type: Boolean, default: true },
    reminder: { type: Boolean, default: true },
    escalation: { type: Boolean, default: true },
    applied: { type: Boolean, default: true },
    paid: { type: Boolean, default: true },
  },
  // Keys for the Lead API (partners, portals, WhatsApp provider). Only a hash is stored.
  apiKeys: [{ name: String, prefix: String, hash: String, source: String, active: { type: Boolean, default: true }, lastUsedAt: Date, createdAt: { type: Date, default: Date.now } }],
  // Form Desk
  formTitle: { type: String, default: 'Online admission form' },
  formIntro: { type: String, default: 'Fill in your details, upload documents and pay the application fee to complete your application.' },
  formOpen: { type: Boolean, default: true },
  formFields: { type: [fieldSchema], default: () => DEFAULT_FORM_FIELDS },
  requiredDocs: { type: [String], default: () => ['Photo', 'Signature', 'Marksheet', 'ID proof'] },
  // Programs a student can apply for, each with its application fee.
  programs: [{ level: String, course: String, fee: { type: Number, default: 0 }, active: { type: Boolean, default: true } }],
  defaultFee: { type: Number, default: 500 },
  appSeq: { type: Number, default: 0 }, // last application number issued
}, { timestamps: true });

export interface LeadConfigModel extends Model<AnyDoc> { getMain(): Promise<any> }

leadConfigSchema.statics.getMain = async function getMain(this: Model<any>) {
  return (await this.findOne({ key: 'main' })) || this.create({ key: 'main' });
};

export default mongoose.model<AnyDoc, LeadConfigModel>('LeadConfig', leadConfigSchema);
