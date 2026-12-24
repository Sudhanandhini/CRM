import 'dotenv/config';
import { unpackBackup } from './utils/unpackBackup.js';

const [, , input, output] = process.argv;
if (!input || !output) throw Error('Usage: node dist/unpack.js <backup.vqbackup> <new-directory>');
await unpackBackup(input, output);
console.log('Verified and unpacked. Keep the extracted database files private.');
