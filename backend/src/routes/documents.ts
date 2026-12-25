import { sendUpload } from '../middleware/upload.js';
import type { AnyDoc } from '../types.js';
import { Router } from 'express';
import path from 'path';
import crypto from 'crypto';
import fs from 'fs/promises';
import { Document, Packer, Paragraph, TextRun, AlignmentType, HeadingLevel } from 'docx';
import { Folder, DocFile, DocTemplate, PLACEHOLDERS } from '../models/Document.js';
import Lead from '../models/Lead.js';
import Application from '../models/Application.js';
import { ah, allow, HttpError } from '../middleware/auth.js';
import { upload, toFiles, UPLOAD_DIR, MAX_FILES } from '../middleware/upload.js';
import { trashRoutes } from '../utils/trashRoutes.js';
import { leadFolder } from '../utils/applications.js';
import { correctionMessage, loginTemplatePreview, queryReplyMessage, verificationTemplatePreview } from '../utils/student.js';
import { logActivity } from '../utils/leads.js';
import { sendEmail, emailEnabled } from '../utils/notify.js';
import { MANAGERS } from '../utils/permissions.js';

/**
 * Need folders: shared folders for brochures, fee structures and templates, plus one folder per lead.
 * Admins see everything; staff and faculty see shared folders and the folders of their own leads.
 */
const r = Router();
const isAdmin = (req) => MANAGERS.includes(req.user.role); // admins and admission managers see every folder
const INSTITUTION = () => process.env.INSTITUTION_NAME || 'Vidyqora';
trashRoutes(r, DocFile, { base: '/files', roles: ['admin', 'manager'], populate: [['folder', 'name']] });

async function canSee(req, folder: AnyDoc | null) {
  if (!folder || isAdmin(req) || !folder.lead) return;
  const ok = await Lead.exists({ _id: folder.lead, owner: req.user._id });
  if (!ok) throw new HttpError(403, 'This folder belongs to a lead assigned to someone else');
}
async function folderFor(req, id) {
  const f = await Folder.findById(id);
  if (!f) throw new HttpError(404, 'Folder not found');
  await canSee(req, f);
  return f;
}
async function breadcrumb(folder: AnyDoc | null) {
  const out: AnyDoc[] = [];
  let cur = folder;
  while (cur && out.length < 20) { out.unshift({ _id: cur._id, name: cur.name }); cur = cur.parent ? await Folder.findById(cur.parent).lean() : null; }
  return out;
}

r.get('/folders', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const parent = req.query.parent ? await folderFor(req, req.query.parent) : null;
  const visible = isAdmin(req) ? {} : { lead: { $in: [null, ...await Lead.distinct('_id', { owner: req.user._id, deletedAt: null })] } };
  const folders = await Folder.find({ parent: parent?._id || null, ...visible }).populate('createdBy', 'name').sort({ name: 1 }).lean<AnyDoc[]>();
  const students = await Lead.find({ _id: { $in: folders.map(f => f.lead).filter(Boolean) } }).select('name phone leadNo').lean();
  const profiles = new Map(students.map(s => [String(s._id), s]));

  // Roll each accessible descendant up to its displayed folder, one query per level.
  const totals = folders.map(() => ({ files: 0, subfolders: 0 }));
  const branches = new Map(folders.map((f, i) => [String(f._id), totals[i]]));
  const ids = folders.map(f => f._id);
  let level = [...ids];
  for (let depth = 0; level.length; depth++) {
    const children = await Folder.find({ parent: { $in: level }, ...visible }).select('parent').lean();
    level = [];
    for (const child of children) {
      const branch = branches.get(String(child.parent));
      if (!branch || branches.has(String(child._id))) continue;
      if (depth === 0) branch.subfolders++;
      branches.set(String(child._id), branch);
      ids.push(child._id);
      level.push(child._id);
    }
  }
  const counts = await DocFile.aggregate([{ $match: { folder: { $in: ids } } }, { $group: { _id: '$folder', n: { $sum: 1 } } }]);
  for (const count of counts) branches.get(String(count._id))!.files += count.n;
  const files = parent ? await DocFile.find({ folder: parent._id }).populate('uploadedBy', 'name').sort({ createdAt: -1 }).lean() : [];
  res.json({
    folder: parent, path: await breadcrumb(parent), files,
    folders: folders.map((f, i) => ({ ...f, ...totals[i], student: profiles.get(String(f.lead)) })),
    lead: parent?.lead ? await Lead.findById(parent.lead).select('name email phone leadNo').lean() : null,
  });
}));

r.post('/folders', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const parent = req.body.parent ? await folderFor(req, req.body.parent) : null;
  if (!parent && !isAdmin(req)) throw new HttpError(403, 'Only admins can create top-level folders');
  const name = String(req.body.name || '').trim();
  if (!name) throw new HttpError(400, 'Folder name is required');
  if (await Folder.exists({ parent: parent?._id || null, name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') })) throw new HttpError(409, `${name} already exists here`);
  res.status(201).json(await Folder.create({ name, parent: parent?._id || null, lead: parent?.lead, createdBy: req.user._id }));
}));

r.put('/folders/:id', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const f = await folderFor(req, req.params.id);
  if (!isAdmin(req) && String(f.createdBy) !== String(req.user._id)) throw new HttpError(403, 'You can rename only folders you created');
  f.name = String(req.body.name || '').trim() || f.name;
  await f.save();
  res.json(f);
}));

r.delete('/folders/:id', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const f = await folderFor(req, req.params.id);
  if (!isAdmin(req) && String(f.createdBy) !== String(req.user._id)) throw new HttpError(403, 'You can delete only folders you created');
  if (await Folder.exists({ parent: f._id }) || await DocFile.exists({ folder: f._id })) throw new HttpError(400, 'Empty the folder first');
  await f.softDelete(req.user);
  res.json({ message: 'Folder deleted' });
}));

// The lead's folder (created on first use), for the Documents tab on the lead page.
r.get('/lead/:leadId', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const lead = await Lead.findOne({ _id: req.params.leadId, ...(isAdmin(req) ? {} : { owner: req.user._id }) }).lean();
  if (!lead) throw new HttpError(404, 'Lead not found or not assigned to you');
  const folder = await leadFolder(lead);
  res.json({ folder, files: await DocFile.find({ folder: folder._id }).populate('uploadedBy', 'name').sort({ createdAt: -1 }).lean() });
}));

r.get('/files/:id/download', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const file = await DocFile.findById(req.params.id);
  if (!file) throw new HttpError(404, 'File not found');
  await folderFor(req, file.folder);
  sendUpload(res, { path: file.path, name: file.name });
}));

r.post('/files', allow('admin', 'manager', 'counsellor'), upload.array('files', MAX_FILES), ah(async (req, res) => {
  const files = (req.files as Express.Multer.File[]) || [];
  if (!files.length) throw new HttpError(400, 'Choose files to upload');
  const folder = await folderFor(req, req.body.folder);
  const docs = await DocFile.insertMany(toFiles(files).map((f) => ({ ...f, folder: folder._id, uploadedBy: req.user._id })));
  if (folder.lead) {
    const lead = await Lead.findById(folder.lead);
    if (lead) await logActivity(lead, 'document', `${docs.length} document${docs.length > 1 ? 's' : ''} uploaded`, { user: req.user._id, body: docs.map((d) => d.name).join(', ') });
  }
  res.status(201).json(docs);
}));

r.delete('/files/:id', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const f = await DocFile.findById(req.params.id);
  if (!f) throw new HttpError(404, 'File not found');
  await folderFor(req, f.folder);
  if (!isAdmin(req) && String(f.uploadedBy) !== String(req.user._id)) throw new HttpError(403, 'You can delete only files you uploaded');
  await f.softDelete(req.user);
  res.json({ message: 'File deleted' });
}));

// Email a file (brochure, fee structure, offer letter) to a lead as an attachment.
r.post('/files/:id/email', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const f = await DocFile.findById(req.params.id);
  if (!f) throw new HttpError(404, 'File not found');
  await folderFor(req, f.folder);
  const lead = await Lead.findOne({ _id: req.body.lead, ...(isAdmin(req) ? {} : { owner: req.user._id }) });
  if (!lead) throw new HttpError(404, 'Lead not found or not assigned to you');
  if (!lead.email) throw new HttpError(400, 'This lead has no email address');
  if (!emailEnabled()) throw new HttpError(400, 'Email is not set up on the server (SMTP settings in .env)');
  const subject = req.body.subject || `${f.name} - ${INSTITUTION()}`;
  const body = req.body.body || `Dear ${lead.name},\n\nPlease find the attached document.\n\nRegards,\nAdmissions Team\n${INSTITUTION()}`;
  await sendEmail(lead.email, subject, body, [{ filename: f.name.endsWith(path.extname(f.path)) ? f.name : f.name + path.extname(f.path), path: path.join(UPLOAD_DIR, path.basename(f.path)) }]);
  await logActivity(lead, 'email', `Email: ${subject}`, { user: req.user._id, body: `Attachment: ${f.name}`, meta: { to: lead.email, status: 'sent', attachment: f.name } });
  res.json({ message: `Sent to ${lead.email}` });
}));

/* ---------------- templates and Word letters ---------------- */

r.get('/templates', allow('admin', 'manager', 'counsellor'), ah(async (_req, res) => res.json({
  items: await DocTemplate.find().sort({ name: 1 }).lean(),
  placeholders: PLACEHOLDERS,
  loginEmail: loginTemplatePreview(),
  verificationEmail: verificationTemplatePreview(),
  correctionEmail: correctionMessage('{name}', '{applicationNo}', '{remarks}', '{applicationLink}'),
  queryReplyEmail: queryReplyMessage('{name}', '{category}'),
})));
const tpl = (b) => ({ name: b.name, title: b.title, body: b.body });
r.post('/templates', allow('admin', 'manager'), ah(async (req, res) => res.status(201).json(await DocTemplate.create(tpl(req.body)))));
r.put('/templates/:id', allow('admin', 'manager'), ah(async (req, res) => {
  const t = await DocTemplate.findByIdAndUpdate(req.params.id, tpl(req.body), { new: true, runValidators: true });
  if (!t) throw new HttpError(404, 'Template not found');
  res.json(t);
}));
r.delete('/templates/:id', allow('admin', 'manager'), ah(async (req, res) => {
  const t = await DocTemplate.findById(req.params.id);
  if (!t) throw new HttpError(404, 'Template not found');
  await t.softDelete(req.user);
  res.json({ message: 'Template deleted' });
}));

const fill = (text: string, v: AnyDoc) => String(text || '').replace(/\{(\w+)\}/g, (m, k) => (v[k] != null && v[k] !== '' ? String(v[k]) : m));

/** Fills a template with the lead's (and their application's) details and saves it as a Word file in the lead's folder. */
r.post('/generate', allow('admin', 'manager', 'counsellor'), ah(async (req, res) => {
  const t = await DocTemplate.findById(req.body.template);
  if (!t) throw new HttpError(404, 'Choose a template');
  const lead = await Lead.findOne({ _id: req.body.lead, ...(isAdmin(req) ? {} : { owner: req.user._id }) }).populate('owner', 'name');
  if (!lead) throw new HttpError(404, 'Lead not found or not assigned to you');
  const app = lead.application ? await Application.findById(lead.application).lean<AnyDoc>() : null;
  const values = {
    name: app?.name || lead.name, email: app?.email || lead.email, phone: app?.phone || lead.phone, level: app?.level || lead.level, course: app?.course || lead.course,
    applicationNo: app?.applicationNo, fee: app?.fee != null ? `Rs. ${Number(app.fee).toLocaleString('en-IN')}` : undefined,
    date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }),
    institution: INSTITUTION(), owner: (lead.owner as AnyDoc)?.name,
  };
  const doc = new Document({
    creator: INSTITUTION(),
    styles: { default: { document: { run: { font: 'Arial', size: 22 } } } },
    sections: [{ children: [
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun({ text: INSTITUTION(), bold: true, size: 32, color: '062A52' })] }),
      new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 360 }, children: [new TextRun({ text: values.date })] }),
      ...(t.title ? [new Paragraph({ heading: HeadingLevel.HEADING_2, alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [new TextRun({ text: fill(t.title, values), bold: true, size: 26 })] })] : []),
      ...fill(t.body, values).split(/\r?\n/).map((line) => new Paragraph({ spacing: { after: 160, line: 300 }, children: [new TextRun({ text: line })] })),
    ] }],
  });
  const buf = await Packer.toBuffer(doc);
  const filename = `${crypto.randomBytes(12).toString('hex')}.docx`;
  await fs.writeFile(path.join(UPLOAD_DIR, filename), buf);
  const folder = req.body.folder ? await folderFor(req, req.body.folder) : await leadFolder(lead);
  const file = await DocFile.create({ folder: folder._id, name: `${t.name} - ${values.name}.docx`, path: `/uploads/${filename}`, size: buf.length, source: 'template', uploadedBy: req.user._id });
  await logActivity(lead, 'document', `${t.name} created`, { user: req.user._id, meta: { file: file._id } });
  res.status(201).json(file);
}));

export default r;
