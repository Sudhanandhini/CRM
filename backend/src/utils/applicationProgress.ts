import type { AnyDoc } from '../types.js';

function filled(field: AnyDoc, value: unknown) {
  if (field.type === 'agree' || field.type === 'checkbox') return value === true;
  const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  if (!text) return false;
  switch (field.type) {
    case 'select':
    case 'radio': return field.options.includes(value);
    case 'phone': return text.replace(/\D/g, '').length >= 10;
    case 'email': return /^[^\s@]+@[^\s@]+$/.test(text);
    case 'number': return Number.isFinite(Number(text));
    case 'date': return /^\d{4}-\d{2}-\d{2}$/.test(text) && Number.isFinite(Date.parse(text));
    default: return true;
  }
}

// Use the same visible fields for dashboard counts and submission checks.
export function applicationProgress(app: AnyDoc, fields: AnyDoc[], requiredDocs: string[], portal = true, beforeUpload = false) {
  const val = (key: string) => key === 'phone' ? app.phone : key === 'email' ? app.email : app.answers?.[key];
  const stepOf = (f: AnyDoc) => f.step || f.section || 'Other details';
  const fileStep = fields.find(f => f.type === 'file');
  const uploads = new Set(app.documents.map(doc => doc.label));
  const sections = new Map<string, { name: string; filled: number; total: number }>();
  const missing: string[] = [];
  const count = (name: string, label: string, complete: boolean) => {
    const section = sections.get(name) || { name, filled: 0, total: 0 };
    section.total++;
    if (complete) section.filled++;
    else missing.push(label);
    sections.set(name, section);
  };
  count(fields.length ? stepOf(fields[0]) : 'Basic details', 'Program', !!app.course);
  for (const f of fields) {
    if (beforeUpload && fileStep && stepOf(f) === stepOf(fileStep)) break;
    if (!portal && !f.required) continue;
    if (f.showIfKey && String(val(f.showIfKey) ?? '') !== (f.showIfValue ?? '')) continue;
    count(stepOf(f), f.label, f.type === 'file' ? uploads.has(f.label) : filled(f, val(f.key)));
  }
  if (!beforeUpload) {
    for (const label of requiredDocs) count(fileStep ? stepOf(fileStep) : 'Documents', label, uploads.has(label));
  }
  return { sections: [...sections.values()], missing };
}
