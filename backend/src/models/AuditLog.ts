import mongoose from 'mongoose';
import type { AnyDoc } from '../types.js';

export const AUDIT_KINDS = ['signin', 'failed', 'view', 'export', 'change', 'refused'] as const;

/** Who did what, from where. Written by middleware/audit.ts; never holds passwords or form contents. Kept for 180 days. */
const schema = new mongoose.Schema({
  kind: { type: String, enum: AUDIT_KINDS, required: true },
  action: { type: String, required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  who: String, // name, or the email typed for a failed sign-in
  role: String,
  target: String, // API path without the query string
  ip: String,
  device: String,
}, { timestamps: { createdAt: true, updatedAt: false } });
schema.index({ createdAt: -1 }, { expireAfterSeconds: 180 * 86400 });
schema.index({ kind: 1, createdAt: -1 });

export default mongoose.model<AnyDoc>('AuditLog', schema);
