import { createDecipheriv } from 'node:crypto';
import { mkdir, open, writeFile, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';
import { createGunzip } from 'node:zlib';
import { backupKey } from './backups.js';

// Verify authentication before creating any plaintext files.
export async function unpackBackup(input: string, output: string) {
  const key = await backupKey();
  const file = await open(input, 'r');
  let collection: FileHandle | undefined;
  try {
    const { size } = await file.stat();
    const header = Buffer.alloc(16);
    const tag = Buffer.alloc(16);
    if (size <= 32) throw Error('Incomplete backup');
    await file.read(header, 0, 16, 0);
    await file.read(tag, 0, 16, size - 16);
    if (header.toString('ascii', 0, 4) !== 'VQB1') throw Error('Unknown backup format');
    const source = () => file.createReadStream({ start: 16, end: size - 17, autoClose: false });
    const decrypt = () => createDecipheriv('aes-256-gcm', key, header.subarray(4)).setAuthTag(tag);
    await pipeline(source(), decrypt(), new Writable({ write(_chunk, _encoding, done) { done(); } }));
    await mkdir(output, { mode: 0o700 });
    await pipeline(source(), decrypt(), createGunzip(), async (chunks) => {
      let pending = '';
      const decoder = new StringDecoder('utf8');
      for await (const chunk of chunks) {
        const lines = (pending + decoder.write(chunk)).split('\n');
        pending = lines.pop()!;
        for (const line of lines) {
          if (line.startsWith('{')) {
            const { collectionName } = JSON.parse(line);
            if (!/^[\w.-]+$/.test(collectionName)) throw Error('Invalid collection name');
            await collection?.close();
            await writeFile(join(output, collectionName + '.metadata.json'), line, { flag: 'wx', mode: 0o600 });
            collection = await open(join(output, collectionName + '.bson'), 'wx', 0o600);
          } else {
            if (!collection) throw Error('Invalid backup');
            await collection.writeFile(Buffer.from(line, 'base64'));
          }
        }
      }
      if (pending || decoder.end()) throw Error('Incomplete backup');
    });
  } finally {
    await collection?.close();
    await file.close();
  }
}
