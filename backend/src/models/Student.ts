import mongoose from 'mongoose';
import type { AnyDoc } from '../types.js';

const challenge = new mongoose.Schema({
  digest: String, expires: Date, retryAt: Date, attempts: Number,
}, { _id: false });

const schema = new mongoose.Schema({
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true, unique: true },
  email: { type: String, required: true, unique: true },
  phone: { type: String, required: true, unique: true },
  password: { type: String, required: true, select: false },
  passwordOrderTag: { type: String, select: false },
  temporaryUntil: Date, session: { type: String, select: false, index: true }, sessionUntil: Date,
  emailVerified: Date, phoneVerified: Date,
  emailCode: challenge, phoneCode: challenge,
  alternate: String, qualification: String, starting: Date, lastReset: Date,
}, { timestamps: true });
export default mongoose.model<AnyDoc>('Student', schema);
