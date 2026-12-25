import type { AnyDoc } from '../types.js';
import mongoose from 'mongoose';
import softDelete from '../utils/softDelete.js';

const fileSchema = new mongoose.Schema({ name: String, path: String, size: Number, label: String }, { _id: false });

/**
 * A Form Desk admission application. The student opens it with a secret `token` (emailed link),
 * so no student account is needed to apply. Linked to the lead it came from.
 */
const applicationSchema = new mongoose.Schema({
  applicationNo: { type: String, unique: true, sparse: true },
  token: { type: String, required: true, unique: true, select: false },
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', index: true },
  name: { type: String, required: [true, 'Name is required'], trim: true },
  email: { type: String, required: [true, 'Email is required'], trim: true, lowercase: true },
  phone: { type: String, required: [true, 'Mobile number is required'], trim: true },
  level: String,
  course: String,
  answers: { type: mongoose.Schema.Types.Mixed, default: {} }, // custom Form Desk fields
  documents: [fileSchema],
  status: { type: String, enum: ['draft', 'submitted', 'correction', 'approved', 'rejected'], default: 'draft', index: true },
  submittedAt: Date,
  submissionConsentAt: Date,
  awaitingPayment: Boolean,
  reviewRemarks: String,
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  fee: { type: Number, default: 0 },
  payment: {
    status: { type: String, enum: ['none', 'pending', 'paid', 'failed'], default: 'none' },
    orderId: String,
    orderIds: { type: [String], default: undefined }, // every checkout opened; any of them can be the one that is paid
    txnId: String,
    receiptNo: String,
    mode: String,
    paidAt: Date,
  },
}, { timestamps: true });

applicationSchema.index({ createdAt: -1 });
applicationSchema.plugin(softDelete);

export default mongoose.model<AnyDoc>('Application', applicationSchema);
