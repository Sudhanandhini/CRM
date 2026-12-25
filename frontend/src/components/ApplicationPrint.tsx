import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import api from '../api';
import { fmtDate, inr } from './ui';
import type { FormField } from '../pages/leads/shared';

export interface PrintSection { title: string; rows: { field: FormField; value: unknown }[] }
export interface PrintStep { name: string; sections: PrintSection[] }

const STATUS: Record<string, string> = { draft: 'Draft - not submitted', correction: 'Correction requested', submitted: 'Submitted - under review', approved: 'Approved', rejected: 'Not approved' };
const dateTime = (d?: string) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');

function answer({ type }: FormField, value: unknown) {
  if (type === 'agree') return value ? 'Yes, I agree' : 'Not agreed yet';
  if (type === 'checkbox') return value ? 'Yes' : 'No';
  const text = String(value ?? '').trim();
  if (!text) return '-';
  if (type === 'date') return fmtDate(text);
  return type === 'phone' ? `+91 ${text}` : text;
}

/** The passport photo and signature, fetched with the student's own access. */
function PrivateImage({ url, alt, className }: { url: string; alt: string; className: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let active = true; let href = '';
    api.get(url, { responseType: 'blob' }).then(({ data }) => { if (active) setSrc(href = URL.createObjectURL(data)); }).catch(() => {});
    return () => { active = false; if (href) URL.revokeObjectURL(href); };
  }, [url]);
  return src ? <img src={src} alt={alt} className={className} /> : null;
}

/**
 * The paper version of an application: every step, whichever one is open on screen.
 * It is hidden on screen and replaces the whole page when printing (see index.css), including with Ctrl+P.
 */
export default function ApplicationPrint({ app, institution, title, name, steps, docs, url }: {
  app: any; institution: string; title: string; name: string; steps: PrintStep[]; docs: { label: string; required: boolean }[]; url: string;
}) {
  // Suggested file name when saving as PDF.
  useEffect(() => {
    let previous = '';
    const before = () => { previous = document.title; document.title = ['Application', app.applicationNo, name].filter(Boolean).join(' - '); };
    const after = () => { document.title = previous || document.title; };
    window.addEventListener('beforeprint', before); window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, [app.applicationNo, name]);

  const files = (app.documents || []).map((d, i) => ({ ...d, i }));
  const picture = (key: RegExp) => {
    const label = steps.flatMap((s) => s.sections).flatMap((s) => s.rows).find((r) => r.field.type === 'file' && key.test(r.field.key))?.field.label;
    const file = files.filter((f) => f.label === label && /\.(jpe?g|png|webp)$/i.test(f.name)).pop();
    return file && { url: `${url}/documents/${file.i}`, id: file.path };
  };
  const photo = picture(/photo/i); const signature = picture(/signature/i);
  const labels = [...new Set([...docs.map((d) => d.label), ...files.map((f) => f.label)])];
  const paid = app.payment?.status === 'paid';
  const facts: [string, string][] = [
    ['Application No.', app.applicationNo || 'Given after submission'],
    ['Program', [app.level, app.course].filter(Boolean).join(' - ') || '-'],
    ['Applicant', name || '-'],
    ['Status', STATUS[app.status] || app.status],
    ['Submitted on', dateTime(app.submittedAt)],
    ['Application fee', app.fee > 0 ? `${inr(app.fee)}${paid ? ' (Paid)' : ' (Not paid)'}` : 'No fee'],
  ];
  const wide = (f: FormField) => ['textarea', 'agree'].includes(f.type) || f.label.length > 45;
  const heading = (text: string) => <h2 className="ap-step">{text}</h2>;

  return createPortal(
    <div className="application-print">
      <header>
        <div>
          <p className="ap-institution">{institution}</p>
          <h1>{title || 'Application Form'}</h1>
          <dl className="ap-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        </div>
        {photo ? <PrivateImage key={photo.id} url={photo.url} alt="Applicant photo" className="ap-photo" /> : <div className="ap-photo ap-empty">Photo</div>}
      </header>
      {app.reviewRemarks && <p className="ap-note"><b>Remarks from the admissions office:</b> {app.reviewRemarks}</p>}

      {steps.map((step) => {
        const sections = step.sections.map((s) => ({ ...s, rows: s.rows.filter((r) => r.field.type !== 'file') })).filter((s) => s.rows.length);
        return sections.length > 0 && (
          <section key={step.name}>
            {heading(step.name)}
            {sections.map((s) => (
              <div key={s.title} className="ap-section">
                {s.title && s.title !== step.name && <h3>{s.title}</h3>}
                <dl className="ap-grid">
                  {s.rows.map(({ field, value }) => <div key={field.key} className={wide(field) ? 'ap-wide' : ''}><dt>{field.label}</dt><dd>{answer(field, value)}</dd></div>)}
                </dl>
              </div>
            ))}
          </section>
        );
      })}

      {labels.length > 0 && <section>
        {heading('Documents')}
        <table>
          <thead><tr><th>Document</th><th>File uploaded</th></tr></thead>
          <tbody>{labels.map((label) => {
            const own = files.filter((f) => f.label === label);
            return <tr key={label}><td>{label}</td><td>{own.length ? own.map((f) => f.name).join(', ') : docs.find((d) => d.label === label)?.required ? 'Not uploaded yet' : 'Not uploaded'}</td></tr>;
          })}</tbody>
        </table>
      </section>}

      {paid && <section>
        {heading('Payment receipt')}
        <dl className="ap-grid">
          {([['Receipt', app.payment.receiptNo], ['Amount', inr(app.fee)], ['Paid on', dateTime(app.payment.paidAt)], ['Mode', app.payment.mode], ['Transaction', app.payment.txnId]] as [string, string][])
            .map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '-'}</dd></div>)}
        </dl>
      </section>}

      <div className="ap-sign">
        <div>{signature && <PrivateImage key={signature.id} url={signature.url} alt="Applicant signature" className="ap-signature" />}<span>Applicant's signature</span></div>
        <div><span>Parent's / guardian's signature</span></div>
      </div>
      <p className="ap-foot">Printed on {dateTime(new Date().toISOString())}</p>
    </div>, document.body);
}
