import type { AnyDoc } from '../types.js';
import mongoose, { type Model } from 'mongoose';
import { DEFAULT_SOURCES } from './Lead.js';

export const DEFAULT_STAGES = [
  { name: 'Untouched', color: 'red', subStages: ['NA'] },
  { name: 'Cold', color: 'grey', subStages: ['Switch Off', 'Not Responding', 'Call Back Later', 'Busy'] },
  { name: 'Warm', color: 'amber', subStages: ['Interested', 'Parent Discussion Pending', 'Campus Visit Planned', 'In Conversation', 'Follow-Up', 'Student Decision Pending', 'Course Details Shared'] },
  { name: 'Hot', color: 'sand', subStages: ['Application Link Sent', 'Documents Pending', 'Ready To Apply'] },
  { name: 'Submitted', color: 'blue', subStages: ['Payment Pending', 'Payment Done', 'Student Enrolled'] },
  { name: 'Closed', color: 'grey', subStages: ['Not Interested', 'Wrong Number', 'Fake Enquiry', 'Duplicate Lead', 'Enrolled Elsewhere'] },
];

// Standard Form Desk admission form (4 steps). Reserved keys: firstName / middleName / lastName make up the
// applicant's name, `phone` is the applicant's mobile and `email` their (read-only) email.
const TITLES = ['Mr.', 'Ms.', 'Mrs.', 'Dr.'];
const COUNTRIES = ['India', 'Nepal', 'Bhutan', 'Bangladesh', 'Sri Lanka', 'Other'];
const S1 = 'Basic details', S2 = 'Academic details', S3 = 'Upload details', S4 = 'Declaration details';
const parent = (who: string, key: string, titles: string[], req: boolean) => [
  { key: `${key}Title`, label: `${who}'s Title`, type: 'select', required: req, options: titles, placeholder: 'Select', step: S1, section: `${who}'s Details` },
  { key: `${key}Name`, label: `${who}'s Name`, type: 'text', required: req, placeholder: `Enter ${who}'s Name`, step: S1, section: `${who}'s Details` },
  { key: `${key}Phone`, label: 'Mobile Number', type: 'phone', required: req, placeholder: 'Enter Mobile Number', step: S1, section: `${who}'s Details` },
  { key: `${key}Email`, label: 'Email ID', type: 'email', required: false, placeholder: 'Enter Email ID', step: S1, section: `${who}'s Details` },
  { key: `${key}Address`, label: 'Address', type: 'text', required: false, placeholder: 'Enter Address', step: S1, section: `${who}'s Details` },
];
const address = (prefix: string, section: string, showIf?: { showIfKey: string; showIfValue: string }) => [
  { key: `${prefix}Country`, label: 'Country', type: 'select', required: true, options: COUNTRIES, step: S1, section, ...showIf },
  { key: `${prefix}Address1`, label: 'Address Line 1', type: 'text', required: true, placeholder: 'Address Line 1', newRow: true, step: S1, section, ...showIf },
  { key: `${prefix}Address2`, label: 'Address Line 2', type: 'text', required: false, placeholder: 'Address Line 2', step: S1, section, ...showIf },
  { key: `${prefix}Pincode`, label: 'Pincode', type: 'text', required: true, placeholder: 'Pincode', hint: "In case your country doesn't have pincode/zipcode enter 0", step: S1, section, ...showIf },
];
export const DEFAULT_FORM_FIELDS = [
  { key: 'title', label: 'Title', type: 'select', required: true, options: ['Mr.', 'Ms.', 'Mrs.'], placeholder: 'Select', step: S1, section: 'Personal Details' },
  { key: 'firstName', label: 'First Name', type: 'text', required: true, placeholder: 'Enter First Name', step: S1, section: 'Personal Details' },
  { key: 'middleName', label: 'Middle Name', type: 'text', required: false, placeholder: 'Enter Middle Name', step: S1, section: 'Personal Details' },
  { key: 'lastName', label: 'Last Name', type: 'text', required: true, placeholder: 'Enter Last Name', hint: "Enter dot (.) in case you don't have a Last Name.", step: S1, section: 'Personal Details' },
  { key: 'dob', label: 'Date of Birth', type: 'date', required: true, step: S1, section: 'Personal Details' },
  { key: 'gender', label: 'Gender', type: 'select', required: true, options: ['Male', 'Female', 'Other'], step: S1, section: 'Personal Details' },
  { key: 'category', label: 'Category', type: 'select', required: true, options: ['General', 'OBC', 'SC', 'ST', 'EWS'], step: S1, section: 'Personal Details' },
  { key: 'nationality', label: 'Nationality', type: 'select', required: true, options: ['Indian', 'Nepali', 'Bhutanese', 'Bangladeshi', 'Sri Lankan', 'Other'], step: S1, section: 'Personal Details' },
  { key: 'phone', label: 'Mobile Number', type: 'phone', required: true, placeholder: 'e.g. 90000 90000', step: S1, section: 'Contact Details' },
  { key: 'email', label: 'E-mail Address', type: 'email', required: true, placeholder: 'Enter E-mail Address', step: S1, section: 'Contact Details' },
  { key: 'emergencyPhone', label: 'Emergency Contact No.', type: 'phone', required: true, placeholder: 'Enter Emergency Contact No.', step: S1, section: 'Contact Details' },
  ...parent('Father', 'father', ['Mr.', 'Dr.', 'Late'], true),
  ...parent('Mother', 'mother', ['Mrs.', 'Ms.', 'Dr.', 'Late'], false),
  ...parent('Guardian', 'guardian', TITLES, false),
  ...address('corr', 'Address for Correspondence'),
  { key: 'sameAddress', label: 'Is Permanent Address Same As Address For Correspondence?', type: 'radio', required: true, options: ['Yes', 'No'], step: S1, section: 'Address for Correspondence' },
  ...address('perm', 'Permanent Address', { showIfKey: 'sameAddress', showIfValue: 'No' }),
  { key: 'tenthSchool', label: 'School Name', type: 'text', required: true, width: 'table', step: S2, section: 'Class 10th Details' },
  { key: 'tenthBoard', label: 'Board', type: 'select', required: true, options: ['CBSE', 'ICSE', 'State Board', 'NIOS', 'Other'], placeholder: 'Select', width: 'table', step: S2, section: 'Class 10th Details' },
  { key: 'tenthYear', label: 'Year of Passing', type: 'number', required: true, placeholder: 'YYYY', width: 'table', step: S2, section: 'Class 10th Details' },
  { key: 'tenthScheme', label: 'Marking Scheme', type: 'select', required: true, options: ['Percentage', 'CGPA'], placeholder: 'Select', width: 'table', step: S2, section: 'Class 10th Details' },
  { key: 'tenthScore', label: 'Percentage/CGPA', type: 'text', required: true, width: 'table', step: S2, section: 'Class 10th Details' },
  { key: 'afterTenth', label: 'After 10th Qualification', type: 'select', required: true, options: ['Class 12th / PUC', 'Diploma', 'ITI', 'None'], placeholder: 'Select', step: S2, section: 'Class 10th Details' },
  { key: 'achievements', label: 'Achievements (If Any)', type: 'text', required: false, placeholder: 'Enter Achievements (If Any)', width: 'half', step: S2, section: 'Additional Information' },
  { key: 'languages', label: 'Languages Known', type: 'text', required: false, placeholder: 'Enter Languages Known', width: 'half', step: S2, section: 'Additional Information' },
  { key: 'photo', label: 'Recent Passport-Sized Photograph', type: 'file', required: true, accept: '.jpeg,.jpg,.png', maxMB: 1, width: 'half', step: S3, section: 'Documents to be Attached (self-attested copies)' },
  { key: 'signature', label: 'Signature', type: 'file', required: false, accept: '.jpeg,.jpg,.png', maxMB: 1, width: 'half', step: S3, section: 'Documents to be Attached (self-attested copies)' },
  { key: 'marksheet10', label: '10th Marksheet & Certificate', type: 'file', required: true, accept: '.jpeg,.jpg,.png,.pdf', maxMB: 2, width: 'half', step: S3, section: 'Documents to be Attached (self-attested copies)' },
  { key: 'declareTrue', label: 'I hereby declare that all the information provided above is true and accurate to the best of my knowledge.', type: 'agree', required: true, step: S4, section: 'Declaration' },
  { key: 'declareFalse', label: 'I understand that any false information may result in the cancellation of my admission', type: 'agree', required: true, step: S4, section: 'Declaration' },
  { key: 'applicantName', label: "Applicant's Name", type: 'text', required: true, placeholder: 'Enter Applicant Name', width: 'half', step: S4, section: 'Declaration' },
  { key: 'parentName', label: "Parent's Name", type: 'text', required: true, placeholder: 'Enter Parent Name', width: 'half', step: S4, section: 'Declaration' },
  { key: 'declarationDate', label: 'Date', type: 'date', required: true, width: 'half', newRow: true, step: S4, section: 'Declaration' },
];

export const FIELD_TYPES = ['text', 'textarea', 'number', 'date', 'select', 'radio', 'tel', 'phone', 'email', 'checkbox', 'agree', 'file'];

const fieldSchema = new mongoose.Schema({
  key: { type: String, required: true },
  label: { type: String, required: true },
  type: { type: String, enum: FIELD_TYPES, default: 'text' },
  required: { type: Boolean, default: false },
  options: [String],
  step: String, // accordion step; falls back to `section` for forms made before steps existed
  section: { type: String, default: 'Other details' }, // sub-heading inside the step
  placeholder: String,
  hint: String,
  width: { type: String, enum: ['third', 'half', 'full', 'table', ''] }, // 'table': consecutive table fields render as one table row
  newRow: Boolean,
  showIfKey: String, // show (and require) only when the answer to showIfKey equals showIfValue
  showIfValue: String,
  accept: String, // file: allowed extensions, e.g. ".jpg,.png,.pdf"
  maxMB: Number, // file: size limit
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
  requiredDocs: { type: [String], default: () => [] }, // extra uploads (besides file fields); the standard form uses file fields
  // Programs a student can apply for, each with its application fee.
  programs: [{ level: String, course: String, fee: { type: Number, default: 0 }, active: { type: Boolean, default: true } }],
  defaultFee: { type: Number, default: 500 },
  appSeq: { type: Number, default: 0 }, // last application number issued
}, { timestamps: true });

export interface LeadConfigModel extends Model<AnyDoc> { getMain(): Promise<any> }

// The field keys of the first, short form. A saved form that still has exactly these was never customised,
// so it is moved to the standard 4-step admission form.
const OLD_DEFAULT_KEYS = 'dob,gender,guardianName,guardianPhone,address,pincode,lastQualification,board,passingYear,percentage';

leadConfigSchema.statics.getMain = async function getMain(this: Model<any>) {
  const cfg = (await this.findOne({ key: 'main' })) || await this.create({ key: 'main' });
  // Upgrade the original preset without overwriting customised stage lists.
  const warm = cfg.stages.find(s => s.name === 'Warm');
  if (warm?.subStages.join('|') === 'In Conversation|Course Details Shared|Campus Visit Planned') {
    warm.subStages = DEFAULT_STAGES.find(s => s.name === 'Warm')!.subStages;
    await cfg.save();
  }
  if (cfg.formFields.map((f) => f.key).join(',') === OLD_DEFAULT_KEYS) {
    cfg.formFields = DEFAULT_FORM_FIELDS;
    if (cfg.requiredDocs.join(',') === 'Photo,Signature,Marksheet,ID proof') cfg.requiredDocs = []; // the new form has its own upload fields
    await cfg.save();
  }
  return cfg;
};

export default mongoose.model<AnyDoc, LeadConfigModel>('LeadConfig', leadConfigSchema);
