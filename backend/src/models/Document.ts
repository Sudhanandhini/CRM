import type { AnyDoc } from '../types.js';
import mongoose from 'mongoose';
import softDelete from '../utils/softDelete.js';

/**
 * Need folders: shared folders (Brochures, Fee structures, Templates) and one folder per lead,
 * created on first use. `parent` makes sub-folders.
 */
const folderSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Folder name is required'], trim: true },
  parent: { type: mongoose.Schema.Types.ObjectId, ref: 'Folder', default: null, index: true },
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });
folderSchema.plugin(softDelete);

const docFileSchema = new mongoose.Schema({
  folder: { type: mongoose.Schema.Types.ObjectId, ref: 'Folder', required: true, index: true },
  name: { type: String, required: true },
  path: { type: String, required: true },
  size: Number,
  source: { type: String, enum: ['upload', 'template', 'applicant'], default: 'upload' },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });
docFileSchema.plugin(softDelete);

/** Letter templates (offer letter, admission letter...) filled with lead / application details to make a Word file. */
const docTemplateSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Template name is required'], trim: true },
  title: { type: String, trim: true },
  body: { type: String, required: [true, 'Template text is required'] },
}, { timestamps: true });
docTemplateSchema.plugin(softDelete);

export const Folder = mongoose.model<AnyDoc>('Folder', folderSchema);
export const DocFile = mongoose.model<AnyDoc>('DocFile', docFileSchema);
export const DocTemplate = mongoose.model<AnyDoc>('DocTemplate', docTemplateSchema);

export const PLACEHOLDERS = ['name', 'email', 'phone', 'level', 'course', 'applicationNo', 'fee', 'date', 'institution', 'owner'];
