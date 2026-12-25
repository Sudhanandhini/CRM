import type { AnyDoc } from '../types.js';

export const validName = (text: string, key = '') =>
  (text === '.' && ['middleName', 'lastName'].includes(key)) ||
  /^[\p{L}][\p{L}\p{M} .’'\u200c\u200d-]*$/u.test(text.trim());
export const validPhone = (value: unknown) => typeof value === 'string' && /^\d{10}$/.test(value);

export function latestBirthDate(now = Date.now()) {
  const cutoff = new Date(now + 330 * 60000);
  const month = cutoff.getUTCMonth();
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 10);
  if (cutoff.getUTCMonth() !== month) cutoff.setUTCDate(0);
  return cutoff.toISOString().slice(0, 10);
}

function filled(field: AnyDoc, value: unknown, scheme?: string) {
  if (field.type === 'agree' || field.type === 'checkbox') return value === true;
  const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  if (!text) return false;
  if (field.key === 'tenthScore') {
    const max = scheme === 'CGPA' ? 10 : 100;
    return /^\d+(\.\d+)?$/.test(text) && Number(text) <= max;
  }
  if (/^(first|middle|last|full|father|mother|guardian|applicant|parent|student|emergencyContact)?name$/i.test(field.key))
    return typeof value === 'string' && validName(text, field.key);
  switch (field.type) {
    case 'select':
    case 'radio': return field.options.includes(value);
    case 'tel':
    case 'phone': return validPhone(value);
    case 'email': return /^[^\s@]+@[^\s@]+$/.test(text);
    case 'number': return Number.isFinite(Number(text));
    case 'date': {
      const date = new Date(text);
      return /^\d{4}-\d{2}-\d{2}$/.test(text) && date.getUTCFullYear() > 0 &&
        date.toISOString().slice(0, 10) === text && (field.key !== 'dob' || text <= latestBirthDate());
    }
    default: return true;
  }
}

// Use the same visible fields for dashboard counts and submission checks.
export function applicationProgress(app: AnyDoc, fields: AnyDoc[], requiredDocs: string[], beforeUpload = false) {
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
    if (f.showIfKey && String(val(f.showIfKey) ?? '') !== (f.showIfValue ?? '')) continue;
    const value = f.key === 'declarationDate' && !app.awaitingPayment && ['draft', 'correction'].includes(app.status)
      ? new Date().toISOString().slice(0, 10) : val(f.key);
    if (!f.required && (f.type === 'file' || value == null || value === false || (typeof value === 'string' && !value.trim()))) continue;
    count(stepOf(f), f.label, f.type === 'file' ? uploads.has(f.label) : filled(f, value, val('tenthScheme')));
  }
  if (!beforeUpload) {
    for (const label of requiredDocs) count(fileStep ? stepOf(fileStep) : 'Documents', label, uploads.has(label));
  }
  return { sections: [...sections.values()], missing };
}
