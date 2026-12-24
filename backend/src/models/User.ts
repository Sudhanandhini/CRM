import type { AnyDoc } from '../types.js';
import mongoose, { type Model } from 'mongoose';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import softDelete from '../utils/softDelete.js';

// Letters, spaces and dots (for initials like "S. Mangai"); no digits or other symbols.
const NAME_RX = /^[A-Za-z][A-Za-z. ]*$/;
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;
const PHONE_RX = /^\d{10}$/;

const userSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Name is required'], trim: true, match: [NAME_RX, 'Name can contain only letters, spaces and dots'] },
  email: { type: String, required: [true, 'Email is required'], unique: true, lowercase: true, trim: true, match: [EMAIL_RX, 'Enter a valid email address'] },
  sessionVersion: { type: String, select: false },
  password: { type: String, required: true, minlength: 6, select: false },
  role: { type: String, enum: ['admin', 'manager', 'counsellor', 'accounts'], required: true, index: true },
  phone: { type: String, trim: true, validate: { validator: (v: string) => !v || PHONE_RX.test(v), message: 'Phone number must be exactly 10 digits' } },
  department: { type: String, trim: true },
  designation: { type: String, trim: true },
  employeeId: { type: String, trim: true, uppercase: true },
  active: { type: Boolean, default: true },
}, { timestamps: true });

userSchema.plugin(softDelete);

// Email, phone and employee ID must each belong to one user only (deleted users included,
// so restoring one can never create a duplicate).
const UNIQUE: Record<string, string> = { email: 'Email', phone: 'Phone number', employeeId: 'Employee ID' };
userSchema.pre('validate', async function unique(this: any, next) {
  const taken: string[] = [];
  await Promise.all(Object.entries(UNIQUE).map(async ([k, label]) => {
    if (!this[k] || (!this.isNew && !this.isModified(k))) return;
    const other = await (this.constructor as Model<any>).findOne({ [k]: this[k], _id: { $ne: this._id } })
      .setOptions({ withDeleted: true }).select('name deletedAt').lean<AnyDoc>();
    if (other) taken.push(`${label} ${this[k]} is already used by ${other.name}${other.deletedAt ? ' (deleted user)' : ''}`);
  }));
  if (taken.length) return next(Object.assign(new Error(taken.join('. ')), { status: 409 }));
  next();
});

userSchema.pre('save', async function hash(next) {
  if (!this.isNew && ['password', 'role', 'active', 'deletedAt', 'email'].some(k => this.isModified(k))) {
    this.sessionVersion = randomUUID();
  }
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

userSchema.methods.matchPassword = function match(pw: string) { return bcrypt.compare(pw, this.password); };

export default mongoose.model<AnyDoc>('User', userSchema);
