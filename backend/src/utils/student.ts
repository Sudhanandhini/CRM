import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import Student from '../models/Student.js';
import Lead, { phoneKey } from '../models/Lead.js';
import type { AnyDoc } from '../types.js';
import { appUrl, logActivity, hashKey } from './leads.js';
import { studentEmailEnabled, sendStudentEmail } from './notify.js';

const institution = () => process.env.STUDENT_INSTITUTION || 'Mithila Institute of Management';
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export const matches = (s: AnyDoc, lead: AnyDoc) => s.email === lead.email && s.phone === phoneKey(lead.phone);
export const sessionQuery = (key?: string) => ({ session: hashKey(key || ''), sessionUntil: { $gt: new Date() } });
export const verified = (s: AnyDoc) => !!s.emailVerified;

async function deliver(lead: AnyDoc, title: string, text: string, html: string, preview: 'login' | 'email') {
  const to = lead.email;
  const configured = studentEmailEnabled();
  let status = 'failed';
  try {
    if (!configured && process.env.NODE_ENV === 'development') {
      // Private local mail sink. Never return secrets in CRM APIs or serve them as uploads.
      const dir = path.join(os.tmpdir(), 'vidyqora-student-preview');
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      const file = path.join(dir, String(lead._id) + '-' + preview + '.html');
      await fs.writeFile(file, html, { mode: 0o600 });
      status = 'preview';
    } else if (configured && await sendStudentEmail(to, title, text, html)) {
      status = 'sent';
    }
  } catch { status = 'failed'; }
  await logActivity(lead, 'email', title, { meta: { portal: true, status, to, auto: true } });
  return status;
}

function verificationMessage(name: string, code: string) {
  const subject = 'Verify your email address';
  const greeting = `Dear ${name},`;
  const instruction = 'Please enter the following verification code in the student portal to verify your email address.';
  const expiry = 'This code expires in 5 minutes. Please do not share it with anyone.';
  const notice = 'If you did not request this code, you can ignore this email.';
  const school = institution();
  const text = [greeting, instruction, code, expiry, notice, 'Admissions Office\n' + school].join('\n\n');
  const html = `<div style="background:#f1f5f9;padding:24px 8px;font-family:Arial,sans-serif;color:#14283e">
    <div style="max-width:560px;margin:auto;background:#ffffff;border-radius:12px;overflow:hidden">
      <div style="padding:20px 24px;background:#062a52;color:#ffffff;border-bottom:4px solid #d9c39b;font-size:18px;font-weight:bold">${escape(school)}</div>
      <div style="padding:24px;font-size:16px;line-height:25px">
        <h1 style="margin:0 0 20px;font-size:22px;line-height:28px;color:#062a52">${subject}</h1>
        <p style="margin:0 0 12px">${escape(greeting)}</p>
        <p style="margin:0">${instruction}</p>
        <div style="margin:20px 0;padding:16px 0;text-align:center;background:#f1f5f9;border:1px solid #d9c39b;border-radius:8px;color:#062a52;font-size:32px;line-height:40px;font-weight:bold;letter-spacing:5px">${code}</div>
        <p style="margin:0 0 12px">${expiry}</p>
        <p style="margin:0 0 20px;color:#526477">${notice}</p>
        <p style="margin:0;color:#062a52"><b>Admissions Office</b><br>${escape(school)}</p>
      </div>
    </div></div>`;
  return { subject, text, html };
}

export function verificationTemplatePreview() {
  const { subject, text, html } = verificationMessage('{name}', '{code}');
  return { name: subject, title: subject, body: text, html };
}

export async function sendVerificationCode(lead: AnyDoc, code: string) {
  const { subject, text, html } = verificationMessage(lead.name, code);
  return deliver(lead, subject, text, html, 'email');
}

export function queryReplyMessage(name: string, category: string) {
  return {
    name: 'Student query reply',
    title: 'Admissions has replied to your query',
    body: `Dear ${name},\n\nThe admissions team has replied to your query about ${category}.\n\nSign in to My Queries to read the reply.\n${appUrl()}/student?tab=My%20Queries\n\nAdmissions Office\n${institution()}`,
  };
}

export function correctionMessage(name: string, applicationNo: string, remarks: string, link: string) {
  const school = process.env.STUDENT_INSTITUTION || process.env.INSTITUTION_NAME || 'Vidyqora';
  return {
    name: 'Correction requested for application',
    title: `Correction requested for application ${applicationNo}`,
    body: `Dear ${name},\n\nPlease correct and resubmit application ${applicationNo}.\n\n${remarks}\n\nOpen your application and resubmit your changes here:\n${link}\n\nAdmissions Team\n${school}`,
  };
}

const characterSets = ['abcdefghijklmnopqrstuvwxyz', '0123456789', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '!@#$%^*+-_?~'];
let lastOrder = '';

export function studentPassword() {
  // Shuffle the categories first so every password has exactly two of each.
  const order = characterSets.flatMap((_, i) => [i, i]);
  let pattern: string;
  do {
    for (let i = order.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    pattern = order.join('');
  } while (pattern === lastOrder);
  lastOrder = pattern;
  const password = order.map(i => {
    const chars = characterSets[i];
    return chars[crypto.randomInt(chars.length)];
  }).join('');
  return password;
}

function loginMessage(name: string, username: string, password: string) {
  const url = appUrl().replace(/\/$/, '') + '/student';
  const subject = 'Account Details with ' + institution();
  const text = ['Dear ' + name + ',', 'Thank you for your enquiry at ' + institution() + '.',
    'Sign in at ' + url, 'Username: ' + username, 'Password: ' + password,
    'Use this password each time you sign in. Verify your email to continue. Keep your password private.'].join('\n\n');
  const html = `<div style="background:#f1f5f9;padding:24px 8px;font:15px/1.6 Arial;color:#14283e">
    <div style="max-width:590px;margin:auto;background:white;border:1px solid #062a52;border-radius:12px;overflow:hidden">
    <div style="padding:24px;background:#062a52;color:white;border-bottom:5px solid #d9c39b;font-size:20px"><b>${escape(institution())}</b><br><small>Student admissions</small></div>
    <div style="padding:28px;overflow-wrap:anywhere"><b>Dear ${escape(name)},</b><p>Thank you for your enquiry. Sign in to complete your profile and start your application.</p>
    <a href="${escape(url)}#credential" style="display:inline-block;background:#062a52;padding:10px 24px;color:white;text-decoration:none;border-radius:5px">Log in to student portal</a>
    <p>Or copy this address into your browser<br><a href="${escape(url)}" style="color:#062a52;word-break:break-all">${escape(url)}</a></p>
    <table cellpadding="10" cellspacing="0" style="border:1px solid #d9c39b"><tr><td bgcolor="#062a52" style="color:white">Username</td><td>${escape(username)}</td></tr>
    <tr><td bgcolor="#062a52" style="color:white">Password</td><td><b>${escape(password)}</b></td></tr></table>
    <p>Use this password each time you sign in. Verify your email to continue. Keep your password private.</p></div>
    <div style="text-align:center;background:#062a52;color:white;padding:20px">Admissions Office<br><b>${escape(institution())}</b><br><a style="color:#d9c39b" href="https://www.mithilaiom.edu.in/">Visit website</a></div></div></div>`;
  return { subject, text, html };
}

export function loginTemplatePreview() {
  const { subject, text, html } = loginMessage('{name}', '{username}', '{password}');
  return { name: 'Student portal username and password', title: subject, body: text, html };
}

export async function credentials(lead: AnyDoc, password: string) {
  const { subject, text, html } = loginMessage(lead.name, lead.email, password);
  return deliver(lead, subject, text, html, 'login');
}

// The lead trash is reversible. Release only unused invitations belonging to removed
// leads. Never transfer a password, session or verified contact to a new applicant.
async function releaseUnusedInvitations(email: string, phone: string) {
  const unused = { profileCompletedAt: null, sessionUntil: null, emailVerified: null, phoneVerified: null };
  const pending = await Student.find({ ...unused, $or: [{ email }, { phone }] });
  for (const invitation of pending) {
    const prior = await Lead.findById(invitation.lead).setOptions({ withDeleted: true });
    if (prior && (!prior.deletedAt || prior.application)) continue;
    const retired = 'retired-' + invitation.id;
    await Student.updateOne({ _id: invitation._id, ...unused, updatedAt: invitation.updatedAt }, {
      $set: { email: retired + '@invalid.local', phone: retired, password: 'disabled' },
      $unset: { session: 1, emailCode: 1, phoneCode: 1 },
    });
  }
}

export async function registerStudent(lead: AnyDoc, input: AnyDoc) {
  const phone = phoneKey(input.phone);
  if (!phone || !lead.email || !matches({ email: input.email, phone }, lead)) {
    await logActivity(lead, 'verification', 'Student invitation withheld. Review the conflicting email or mobile number.');
    return;
  }
  if (lead.application || await Student.exists({ lead: lead._id, email: lead.email, phone })) return;
  await releaseUnusedInvitations(lead.email, phone);
  const password = studentPassword();
  try {
    await Student.create({ lead: lead._id, email: lead.email, phone,
      password: await bcrypt.hash(password, 12),
      qualification: input.extra?.qualification });
  } catch (e) {
    if ((e as AnyDoc).code === 11000) {
      if (!await Student.exists({ lead: lead._id, email: lead.email, phone })) {
        await logActivity(lead, 'verification', 'Student invitation blocked. A portal account already uses these details. Contact admissions to review.');
      }
      return;
    }
    throw e;
  }
  await logActivity(lead, 'account', lead.name + ' successfully created a student account');
  await logActivity(lead, 'created', 'Website registration', { meta: { portal: true, campaign: [input.source, input.medium, input.campaign].filter(Boolean).join('/') } });
  await logActivity(lead, 'account', 'Credential email requested for ' + lead.email, { meta: { request: true } });
  await credentials(lead, password);
}
