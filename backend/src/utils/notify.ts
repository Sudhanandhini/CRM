import nodemailer, { type Transporter } from 'nodemailer';
import { Notification } from '../models/Messaging.js';

let transporter: Transporter | null = null;
function mailer() {
  if (!process.env.SMTP_HOST) return null;
  transporter ||= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transporter;
}

/** `attachments`: [{ filename, path }] (e.g. a document from a lead's need folder). Returns false when email is not set up. */
export async function sendEmail(to: string | undefined, subject: string, text: string, attachments?: { filename: string; path: string }[], html?: string) {
  const t = mailer();
  if (!t || !to) return false;
  await t.sendMail({ from: process.env.SMTP_FROM, to, subject, text, html, ...(attachments?.length && { attachments }) });
  return true;
}

export const emailEnabled = () => !!process.env.SMTP_HOST;

// Keep the student sender separate from staff notifications and bulk CRM emails.
export const studentEmailEnabled = () => !!process.env.STUDENT_GMAIL_USER || emailEnabled();
export async function sendStudentEmail(to: string, subject: string, text: string, html?: string) {
  const user = process.env.STUDENT_GMAIL_USER;
  if (!user) return sendEmail(to, subject, text, undefined, html);
  const pass = process.env.STUDENT_GMAIL_PASS;
  if (!pass || !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(to)) return false;
  const gmail = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
  });
  const result = await gmail.sendMail({
    from: { name: process.env.STUDENT_INSTITUTION || 'Mithila Institute of Management', address: user },
    to: { name: '', address: to }, subject, text, html,
  });
  return result.accepted.length === 1;
}

export async function sendSms(to: string | undefined, message: string) {
  if (!to) return false;
  if (!process.env.SMS_API_URL) { console.log(`[SMS] ${to}: ${message}`); return true; }
  const r = await fetch(process.env.SMS_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SMS_API_KEY}` },
    body: JSON.stringify({ to, message }),
  });
  return r.ok;
}

/** In-app notifications for a list of user ids. */
export async function notifyUsers(userIds, { title, body, link }) {
  if (!userIds?.length) return 0;
  const docs = userIds.map((user) => ({ user, title, body, link }));
  await Notification.insertMany(docs, { ordered: false });
  return docs.length;
}

