import { createCipheriv, randomBytes, randomUUID, createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { appendFile, mkdir, readFile, readdir, link, stat, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import mongoose from 'mongoose';

const root = fileURLToPath(new URL('../../', import.meta.url));
const archive = /^(\d{4}-\d{2}-\d{2})\.vqbackup$/;
const dayMs = 86400000;
export const backupDay = (now = Date.now()) => new Date(now + 330 * 60000).toISOString().slice(0, 10);
export const storage = () => join(resolve(process.env.BACKUP_DIR || join(root, 'backups')),
  createHash('sha256').update(mongoose.connection.name).digest('hex').slice(0, 20));

export async function backupKey(create = false) {
  const path = join(root, '.backup-key');
  if (create && !process.env.BACKUP_KEY) {
    try { await writeFile(path, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 }); }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  const hex = process.env.BACKUP_KEY || (await readFile(path, 'utf8')).trim();
  if (!/^[a-f0-9]{64}$/i.test(hex)) throw Error('Invalid backup key');
  return Buffer.from(hex, 'hex');
}

// Preserve the original BSON, including dates, binary values and numeric types.
async function* records() {
  const db = mongoose.connection.db!;
  const collections = await db.listCollections({}, { nameOnly: false }).toArray();
  for (const c of collections) {
    if (c.name.startsWith('system.')) continue;
    if (c.type !== 'collection' || !/^[\w.-]+$/.test(c.name)) throw Error('Unsupported collection');
    const collection = db.collection(c.name);
    const metadata = { collectionName: c.name, options: c.options, indexes: await collection.indexes() };
    yield JSON.stringify(metadata) + '\n';
    for await (const doc of collection.find({}, { raw: true, batchSize: 100 })) {
      if (!Buffer.isBuffer(doc)) throw Error('Expected raw BSON');
      yield doc.toString('base64') + '\n';
    }
  }
}

export async function history() {
  const dir = storage();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const files = (await readdir(dir, { withFileTypes: true })).filter(f => f.isFile() && archive.test(f.name));
  return Promise.all(files.map(f => f.name).sort().reverse().map(async name => {
    const info = await stat(join(dir, name));
    return { day: name.slice(0, 10), bytes: info.size, completed: info.mtime };
  }));
}

async function daily(now: number) {
  const day = backupDay(now);
  const dir = storage();
  const files = await history();
  const destination = join(dir, day + '.vqbackup');
  const key = await backupKey(!files.length);
  const marker = join(dir, '.key-id');
  const id = createHash('sha256').update(key).digest('hex');
  try { await writeFile(marker, id, { flag: 'wx', mode: 0o600 }); }
  catch (e) { if (e.code !== 'EEXIST') throw e; }
  if (await readFile(marker, 'utf8') !== id) throw Error('Backup key changed');
  // An interrupted process can leave an unpublished encrypted file behind.
  for (const name of await readdir(dir)) {
    if (!/^\d{4}-\d{2}-\d{2}\.vqbackup\.[a-f0-9-]{36}\.part$/.test(name)) continue;
    const path = join(dir, name);
    try {
      if ((await stat(path)).mtimeMs < Date.now() - dayMs) await unlink(path);
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  if (!files.some(f => f.day === day)) {
    const temp = destination + '.' + randomUUID() + '.part';
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    await writeFile(temp, Buffer.concat([Buffer.from('VQB1'), iv]), { flag: 'wx', mode: 0o600 });
    try {
      await pipeline(records(), createGzip(), cipher, createWriteStream(temp, { flags: 'a' }));
      await appendFile(temp, cipher.getAuthTag());
      // Publish only completed files. A second worker cannot replace today's backup.
      try { await link(temp, destination); }
      catch (e) { if (e.code !== 'EEXIST') throw e; }
    } finally { await unlink(temp); }
  }
  const cutoff = backupDay(now - 6 * dayMs);
  for (const f of files) {
    if (f.day < cutoff) {
      try { await unlink(join(dir, f.day + '.vqbackup')); }
      catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
  }
}

let running: Promise<void> | undefined;
let failed = false;
export const backupState = () => ({ running: !!running, failed, today: backupDay() });
export function ensureDailyBackup(now = Date.now()) {
  return running ??= daily(now).then(() => { failed = false; }, e => {
    failed = true;
    throw e;
  }).finally(() => { running = undefined; });
}

export function startBackups() {
  let completed = '';
  let retryAt = 0;
  const tick = async () => {
    const day = backupDay();
    if (running || completed === day || Date.now() < retryAt) return;
    try { await ensureDailyBackup(); completed = day; }
    catch (e) {
      retryAt = Date.now() + 15 * 60000;
      console.error('Daily database backup failed. Retrying in 15 minutes.', e.code || e.name);
    }
  };
  void tick();
  setInterval(tick, 60000).unref();
}
