import type { AnyDoc } from '../types.js';
import mongoose, { type Model } from 'mongoose';

const settingsSchema = new mongoose.Schema({
  key: { type: String, default: 'main', unique: true },
  institutionName: String,
  // Sections the admin has opened up to a role with full admin access (Permissions page)
  permissions: {
    manager: { type: [String], default: [] },
    counsellor: { type: [String], default: [] },
    accounts: { type: [String], default: [] },
  },
}, { timestamps: true });

export interface SettingsModel extends Model<AnyDoc> {
  /** The single settings document, created on first use. */
  getMain(): Promise<any>;
}

settingsSchema.statics.getMain = async function getMain(this: Model<any>) {
  return (await this.findOne({ key: 'main' })) || this.create({ key: 'main' });
};

export default mongoose.model<AnyDoc, SettingsModel>('Settings', settingsSchema);
