import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import User from './models/User.js';
import Settings from './models/Settings.js';
import { Notification } from './models/Messaging.js';
import Lead, { LeadActivity, LeadView } from './models/Lead.js';
import LeadConfig from './models/LeadConfig.js';
import Application from './models/Application.js';
import { Folder, DocFile, DocTemplate } from './models/Document.js';
import { captureLead, logActivity } from './utils/leads.js';

// Demo data for the Lead Manager. WARNING: wipes these collections first - run only on a test database.
const day = (offset: number) => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() + offset); return d; };

if (process.env.NODE_ENV === 'production') throw new Error('Demo seeding is disabled in production');
await connectDB();
await Promise.all([User, Settings, Notification, Lead, LeadActivity, LeadView, LeadConfig, Application, Folder, DocFile, DocTemplate].map((m) => (m as any).collection.deleteMany({})));

const mk = (d: Record<string, unknown>) => new User(d).save();
const admin = await mk({ name: 'Admin Office', email: 'admin@vidyqora.edu', password: 'Admin@123', role: 'admin', employeeId: 'EMP001' });
const manager = await mk({ name: 'Kavitha Murthy', email: 'manager@vidyqora.edu', password: 'Manager@123', role: 'manager', employeeId: 'EMP010', department: 'Admissions', designation: 'Admission Manager' });
await mk({ name: 'Ravi Shankar', email: 'accounts@vidyqora.edu', password: 'Accounts@123', role: 'accounts', employeeId: 'EMP020', department: 'Accounts' });
const counsellors: any[] = [];
for (const [i, name] of ['Shalini Rao', 'Nikhil Jha', 'Shobha Kumari', 'Pradeep Kushwaha', 'Yasmin Khan'].entries()) {
  counsellors.push(await mk({ name, email: `${name.split(' ')[0].toLowerCase()}@vidyqora.edu`, password: 'Counsellor@123', role: 'counsellor',
    employeeId: `EMP2${String(i + 1).padStart(2, '0')}`, department: 'Admissions', designation: 'Admission Counsellor', phone: `98200000${String(i + 10)}` }));
}
await Settings.create({ key: 'main', institutionName: process.env.INSTITUTION_NAME || 'Vidyqora Institute' });

// Five lead owners in rotation (lead 1 -> owner 1 ... lead 6 -> owner 1). Nepal leads rotate between two of them.
await LeadConfig.create({
  key: 'main',
  owners: counsellors.map((c) => ({ user: c._id, active: true })),
  rules: [{ field: 'country', value: 'Nepal', owners: [counsellors[2]._id, counsellors[3]._id] }],
  programs: [{ level: 'UG', course: 'BCA', fee: 750 }, { level: 'UG', course: 'BBA', fee: 750 }, { level: 'UG', course: 'B.Com', fee: 500 },
    { level: 'PG', course: 'MCA', fee: 1000 }, { level: 'PG', course: 'MBA', fee: 1200 }],
});

const leadData = [
  ['Roushan Kumar', 'roushan@example.com', '9731527089', 'India', 'Bihar', 'Darbhanga', 'PG', 'MCA', 'Website', 'website/organic/homepage'],
  ['Priya Sharma', 'priya.s@example.com', '9686152214', 'India', 'Karnataka', 'Bengaluru', 'UG', 'BBA', 'Google Ads', 'Search - BBA Bengaluru'],
  ['Devraju N', 'devraju@example.com', '9876543219', 'India', 'Karnataka', 'Mysuru', 'UG', 'BBA', 'Website', 'website/organic/enquire-modal'],
  ['Rahul Singh', 'rahul.singh@example.com', '6209015124', 'India', 'Bihar', 'Muzaffarpur', 'PG', 'MCA', 'Facebook', 'AC Lead Form - MCA'],
  ['Manish Yadav', 'manish.y@example.com', '8146727764', 'India', 'Bihar', 'Madhepura', 'UG', 'BCA', 'Direct', ''],
  ['Applicant', '', '6358921498', 'India', '', '', '', '', 'WhatsApp', 'whatsapp/api/reply'],
  ['Rahul Dey', 'rahul.dey@example.com', '6290812213', 'India', 'Assam', 'Bajali', 'PG', 'MBA', 'Organic', 'organic/google'],
  ['Faisal Shaikh', 'faisal@example.com', '9870582060', 'India', 'Maharashtra', 'Pune', 'UG', 'BCA', 'Website', 'website/organic/enquire-modal'],
  ['Akhilesh Jha', '', '9999578655', 'India', '', '', '', '', 'WhatsApp', 'whatsapp/api/reply'],
  ['Janaki Giri', 'janaki@example.com', '9708383120', 'Nepal', 'Lumbini', 'Ghorahi', 'UG', 'BCA', 'Website', 'website/organic/landing-page'],
  ['Ravi Shankar Pal', 'ravi.pal@example.com', '7739650996', 'India', 'Uttar Pradesh', 'Lucknow', 'PG', 'MBA', 'Facebook', 'AC Lead Form - MBA'],
  ['Ganesh Ahiran', 'ganesh@example.com', '9003277560', 'India', 'Bihar', 'Barhat', 'UG', 'BCA', 'Facebook', 'AC Lead Form - BCA'],
  ['Kausha Bista', 'kausha@example.com', '9747874518', 'Nepal', '', 'Kathmandu', 'UG', 'BBA', 'Facebook', 'Nepal Lead Form'],
  ['Khagendra Parajuli', 'khagen@example.com', '9841581041', 'Nepal', '', 'Kathmandu', 'PG', 'MCA', 'Facebook', 'Nepal Lead Form'],
  ['Kamal Nyaupane', 'kamal@example.com', '9867404377', 'Nepal', '', 'Butwal', 'PG', 'MCA', 'Google Ads', 'Search - MCA Nepal'],
  ['Pramod Jha', 'pramod@example.com', '9031519506', 'India', 'Bihar', 'Patna', 'UG', 'BCA', 'Education portal', 'Shiksha'],
  ['Sneha Kulkarni', 'sneha.k@example.com', '9845011223', 'India', 'Karnataka', 'Hubballi', 'UG', 'B.Com', 'Google Ads', 'Search - BCom'],
  ['Arjun Menon', 'arjun.m@example.com', '9447012345', 'India', 'Kerala', 'Kochi', 'PG', 'MBA', 'Instagram', 'Reels - MBA'],
];
const leads: any[] = [];
for (const [i, d] of leadData.entries()) {
  const [name, email, phone, country, state, city, level, course, source, campaign] = d;
  const { lead } = await captureLead({ name, email, phone, country, state, city, level, course, source, campaign, medium: source === 'Website' ? 'organic' : 'paid' }, { notify: false, welcome: false });
  const at = new Date(Date.now() - (leadData.length - i) * 1.6 * 864e5);
  await Lead.updateOne({ _id: lead._id }, { createdAt: at, lastEnquiryAt: at });
  await LeadActivity.updateMany({ lead: lead._id }, { createdAt: at });
  leads.push(lead);
}
// Move some leads along the pipeline with realistic history
const work = async (lead, owner, steps) => {
  for (const [type, title, extra] of steps) await logActivity(lead, type, title, { user: owner, ...extra });
};
const stage = (lead, st, sub, remark) => Lead.updateOne({ _id: lead._id }, { stage: st, subStage: sub, remark });
for (const [i, lead] of leads.entries()) {
  const owner = lead.owner;
  if ([0, 1, 9, 12, 13].includes(i)) continue; // stay Untouched
  if (i % 5 === 2) { await work(lead, owner, [['call', 'Outgoing call: Wrong number', { meta: { outcome: 'Wrong number', direction: 'outgoing', duration: 0 } }]]); await stage(lead, 'Closed', 'Wrong Number', 'Contact number not connected'); continue; }
  if (i % 5 === 3) {
    await work(lead, owner, [['call', 'Outgoing call: Connected', { body: 'Interested, asked for fee details', meta: { outcome: 'Connected', direction: 'outgoing', duration: 240 } }],
      ['stage', 'Stage changed to Warm / Course Details Shared', { body: 'Sent course details on WhatsApp', meta: { from: 'Untouched / NA', to: 'Warm / Course Details Shared' } }]]);
    await stage(lead, 'Warm', 'Course Details Shared', 'Sent course details on WhatsApp');
    await LeadActivity.create({ lead: lead._id, type: 'followup', title: 'Call back about fees', dueAt: new Date(Date.now() + (i % 2 ? 3 : -20) * 3600000), user: owner });
    await Lead.updateOne({ _id: lead._id }, { nextFollowUp: new Date(Date.now() + (i % 2 ? 3 : -20) * 3600000) });
    continue;
  }
  if (i % 5 === 4) { await work(lead, owner, [['call', 'Outgoing call: Switched off', { meta: { outcome: 'Switched off', direction: 'outgoing', duration: 0 } }]]); await stage(lead, 'Cold', 'Switch Off', 'Switch off'); continue; }
  await work(lead, owner, [['call', 'Outgoing call: Not answered', { meta: { outcome: 'Not answered', direction: 'outgoing', duration: 0 } }]]);
  await stage(lead, 'Cold', 'Not Responding', 'D.N.P');
}
// Two applications: one paid, one awaiting payment
for (const [j, lead] of [leads[4], leads[15]].entries()) {
  const app = await Application.create({ token: `seed-token-${j}-${Date.now()}-abcdefghijkl`, lead: lead._id, name: lead.name, email: lead.email || 'student@example.com', phone: lead.phone,
    level: 'UG', course: 'BCA', fee: 750, status: 'submitted', submittedAt: day(-2), applicationNo: `VQ-${new Date().getFullYear()}-0000${j + 1}`,
    answers: { dob: '2007-05-14', gender: 'Male', guardianName: 'Parent', address: 'Patna, Bihar', pincode: '800001', lastQualification: '12th / PUC', board: 'BSEB', passingYear: 2025, percentage: '78' },
    payment: j === 0 ? { status: 'paid', mode: 'Razorpay UPI', txnId: 'pay_SEED0001', receiptNo: 'RCPT-SEED01', paidAt: day(-1) } : { status: 'pending' } });
  await Lead.updateOne({ _id: lead._id }, { application: app._id, stage: 'Submitted', subStage: j === 0 ? 'Payment Done' : 'Payment Pending', payment: j === 0 ? 'paid' : 'pending' });
  await logActivity(lead, 'application', `Application submitted: ${app.applicationNo}`, {});
  if (j === 0) await logActivity(lead, 'payment', 'Application fee paid: Rs. 750', { body: 'Receipt RCPT-SEED01' });
}
await LeadConfig.updateOne({ key: 'main' }, { appSeq: 2 });
// Need folders and letter templates
const shared = await Folder.insertMany(['Brochures', 'Fee structures', 'Admission forms'].map((name) => ({ name, parent: null, createdBy: admin._id })));
await DocTemplate.insertMany([
  { name: 'Provisional admission letter', title: 'Provisional Admission Letter', body: 'Dear {name},\n\nWe are pleased to offer you provisional admission to the {level} {course} programme at {institution} for the academic year 2026-27 (Application No. {applicationNo}).\n\nPlease report to the admissions office with your original documents within 7 days of this letter.\n\nRegards,\nAdmissions Office\n{institution}' },
  { name: 'Fee payment acknowledgement', title: 'Fee Acknowledgement', body: 'Dear {name},\n\nWe acknowledge receipt of {fee} towards your application {applicationNo} for {course}.\n\nRegards,\nAccounts Office\n{institution}' },
]);
await LeadView.create({ name: 'Untouched leads', user: admin._id, shared: true, filters: { stage: 'Untouched' } });
void shared;

await Notification.insertMany([
  { user: admin._id, title: 'Welcome to Vidyqora Lead Manager', body: 'Set your lead owners under Leads > Settings.', link: '/leads/settings' },
  { user: manager._id, title: 'Welcome to Vidyqora Lead Manager', body: 'Check Pending activity every morning.', link: '/leads/pending' },
]);

console.log(`Seeded.
  Super Admin        admin@vidyqora.edu    / Admin@123
  Admission Manager  manager@vidyqora.edu  / Manager@123
  Counsellors        shalini@ nikhil@ shobha@ pradeep@ yasmin@vidyqora.edu / Counsellor@123
  Accounts           accounts@vidyqora.edu / Accounts@123`);
await mongoose.disconnect();
