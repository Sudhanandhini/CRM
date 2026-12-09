import type { AnyDoc } from '../types.js';
import mongoose from 'mongoose';

/** In-app notifications (bell icon). */
const notificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true },
  body: String,
  link: String,
  read: { type: Boolean, default: false },
}, { timestamps: true });

notificationSchema.index({ user: 1, read: 1, createdAt: -1 });

export const Notification = mongoose.model<AnyDoc>('Notification', notificationSchema);
