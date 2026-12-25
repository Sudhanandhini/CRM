import type { Request, Response } from 'express';
import { ah, HttpError } from './auth.js';
import multer from 'multer';
import path from 'path';
import crypto from 'crypto';
import fs from 'fs';
import { fileURLToPath } from 'url';

export const UPLOAD_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Keep in step with MAX_FILES / FILE_ACCEPT in frontend/src/components/ui.tsx
export const MAX_FILES = 10;
const ALLOWED = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.txt', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.zip'];

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (_req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + path.extname(file.originalname).toLowerCase()),
});

const receive = (types = ALLOWED) => multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: MAX_FILES },
  fileFilter: (_req, file, cb) =>
    types.includes(path.extname(file.originalname).toLowerCase())
      ? cb(null, true)
      : cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'File type not allowed')),
});

// What each kind of file must start with. The name alone is not trusted: a web page or program renamed to .pdf is refused.
const starts = (b: Buffer, ...hex: string[]) => hex.some((h) => b.subarray(0, h.length / 2).equals(Buffer.from(h, 'hex')));
const image = (b: Buffer) => starts(b, '89504e470d0a1a0a', 'ffd8ff', '47494638')
  || (starts(b, '52494646') && b.subarray(8, 12).toString('latin1') === 'WEBP');
const zip = (b: Buffer) => starts(b, '504b0304', '504b0506');
const office = (b: Buffer) => starts(b, 'd0cf11e0a1b11ae1', '7b5c727466') || zip(b); // old Office, RTF, or a new file saved under the old name
const text = (b: Buffer) => starts(b, 'fffe', 'feff') || !b.includes(0);
const CONTENT: Record<string, (b: Buffer) => boolean> = {
  '.pdf': (b) => b.includes('%PDF-'),
  '.png': image, '.jpg': image, '.jpeg': image, '.gif': image, '.webp': image,
  '.docx': zip, '.pptx': zip, '.xlsx': zip, '.zip': zip,
  '.doc': office, '.ppt': office, '.xls': office,
  '.txt': text, '.csv': text,
};

/** Refuses the whole upload, and deletes it, when a file's contents do not match its type. */
export const checkUploads = ah(async (req: Request, _res, next) => {
  const files = [...((req.files as Express.Multer.File[]) || []), ...(req.file ? [req.file] : [])];
  const valid = await Promise.all(files.map(async (f) => {
    const handle = await fs.promises.open(f.path);
    try {
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(1024), 0, 1024, 0);
      return !!CONTENT[path.extname(f.filename)]?.(buffer.subarray(0, bytesRead));
    } finally { await handle.close(); }
  }));
  const bad = files[valid.indexOf(false)];
  if (bad) {
    await removeUploads(files);
    throw new HttpError(400, `${path.basename(bad.originalname)} is damaged or is not really a ${path.extname(bad.filename).slice(1).toUpperCase()} file`);
  }
  next();
});
export const removeUploads = (files: Express.Multer.File[]) => Promise.all(files.map((f) => fs.promises.unlink(f.path).catch(() => {})));

/** Receives up to `max` files in one form field and checks them. */
export const uploadFiles = (field: string, max = MAX_FILES) => [receive().array(field, max), checkUploads];

/** One spreadsheet for the lead import. */
export const uploadSheet = (field: string) => [receive(['.xlsx', '.csv']).single(field), checkUploads];

export const toFiles = (files: Express.Multer.File[] = []) => files.map((f) => ({ name: f.originalname, path: `/uploads/${f.filename}`, size: f.size }));

// Call only after authorising the owning record. Never serve a client-supplied path.
export function sendUpload(res: Response, file?: { path: string; name: string }) {
  const match = /^\/uploads\/([a-f0-9]{24}\.[a-z0-9]+)$/.exec(file?.path || '');
  if (!file || !match || !ALLOWED.includes(path.extname(match[1]))) throw new HttpError(404, 'File not found');
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'same-origin' });
  res.download(match[1], path.basename(file.name), { root: UPLOAD_DIR, cacheControl: false }, err => {
    if (err && !res.headersSent) res.status(404).json({ message: 'File not found' });
  });
}
