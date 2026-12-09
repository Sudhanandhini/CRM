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
export async function sendEmail(to: string | undefined, subject: string, text: string, attachments?: { filename: string; path: string }[]) {
  const t = mailer();
  if (!t || !to) return false;
  await t.sendMail({ from: process.env.SMTP_FROM, to, subject, text, ...(attachments?.length && { attachments }) });
  return true;
}

export const emailEnabled = () => !!process.env.SMTP_HOST;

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

