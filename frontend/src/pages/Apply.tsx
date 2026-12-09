import { Fragment, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Upload, Trash2, Printer, Loader2 } from 'lucide-react';
import api, { fileUrl } from '../api';
import { Button, Field, Input, Textarea, Select, Loading, inr, fmtDateTime, toast, errMsg } from '../components/ui';
import { Wordmark } from '../components/Layout';

declare global { interface Window { Razorpay?: any } }

function Shell({ institution, children }: { institution?: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b-[3px] border-sand bg-primary">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <span className="font-serif text-lg font-semibold text-white">{institution || 'Admissions'}</span>
          <span className="text-xs text-primary-200">Powered by <Wordmark light /></span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">{children}</main>
    </div>
  );
}

const progLabel = (p) => `${[p.level, p.course].filter(Boolean).join(' - ')}${p.fee ? ` (fee ${inr(p.fee)})` : ''}`;

/** Step 1: name, email, mobile, course. Creates the application and opens it with its private link. */
export function ApplyStart() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [form, setForm] = useState<any>(null);
  const [f, setF] = useState({ name: '', email: '', phone: '', program: '' });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<any>(null);
  useEffect(() => { api.get('/public/form').then((r) => setForm(r.data)).catch(errMsg); }, []);
  if (!form) return <Shell><Loading /></Shell>;
  const start = async (e) => {
    e.preventDefault(); setBusy(true);
    const p = form.programs[Number(f.program)] || {};
    try {
      const { data } = await api.post('/public/apply', { name: f.name, email: f.email, phone: f.phone, level: p.level, course: p.course,
        source: sp.get('utm_source') || undefined, medium: sp.get('utm_medium') || undefined, campaign: sp.get('utm_campaign') || undefined });
      if (data.token) nav(`/apply/${data.token}`, { replace: true }); else setSent(data);
    } catch (err) { errMsg(err); } finally { setBusy(false); }
  };
  return (
    <Shell institution={form.institution}>
      <h1 className="text-[28px] font-semibold">{form.title}</h1>
      <p className="mt-2 text-ink-soft">{form.intro}</p>
      {!form.open ? <p className="mt-6 rounded-md bg-amber-50 px-4 py-3 text-amber-800">Applications are closed at the moment. Please check back later.</p>
        : sent ? (
          <div className="panel mt-6 p-6">
            <h2 className="text-lg font-semibold">You have already started an application</h2>
            <p className="mt-2 text-ink-soft">{sent.emailed ? `We have emailed your personal application link to ${sent.email}. Open it to continue.` : 'Please contact the admissions office to get your application link.'}</p>
          </div>
        ) : (
          <form onSubmit={start} className="panel mt-6 grid gap-4 p-6 sm:grid-cols-2">
            <Field label="Full name" className="sm:col-span-2"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></Field>
            <Field label="Email"><Input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></Field>
            <Field label="Mobile number"><Input required inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" /></Field>
            <Field label="Course you are applying for" className="sm:col-span-2">
              <Select required value={f.program} onChange={(e) => setF({ ...f, program: e.target.value })} placeholder="Choose a course" options={form.programs.map((p, i) => ({ value: String(i), label: progLabel(p) }))} />
            </Field>
            <div className="sm:col-span-2"><Button type="submit" loading={busy} className="w-full py-2.5 sm:w-auto">Start application</Button></div>
            <p className="text-xs text-ink-faint sm:col-span-2">We will email you a private link so you can save and continue later.</p>
          </form>
        )}
    </Shell>
  );
}

function loadRazorpay() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = Object.assign(document.createElement('script'), { src: 'https://checkout.razorpay.com/v1/checkout.js', onload: () => resolve(), onerror: () => reject(new Error('Could not load the payment page. Check your internet connection')) });
    document.body.appendChild(s);
  });
}

/** The application itself, opened with its private link: details, documents, submit, pay. */
export default function Apply() {
  const { token } = useParams();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<any>({});
  const [base, setBase] = useState<any>({});
  const [busy, setBusy] = useState('');
  const url = `/public/apply/${token}`;
  const load = (d) => { setData(d); setAnswers(d.application.answers || {}); setBase({ name: d.application.name, phone: d.application.phone, level: d.application.level, course: d.application.course }); };
  useEffect(() => { api.get(url).then((r) => load(r.data)).catch((e) => setError(e.message)); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  const sections = useMemo(() => {
    const out: string[] = [];
    (data?.form.fields || []).forEach((f) => { const s = f.section || 'Other details'; if (!out.includes(s)) out.push(s); });
    return out;
  }, [data]);

  if (error) return <Shell><div className="panel p-6"><h1 className="text-xl font-semibold">Link not valid</h1><p className="mt-2 text-ink-soft">{error}</p><a href="/apply" className="mt-4 inline-block text-primary-500 underline">Start a new application</a></div></Shell>;
  if (!data) return <Shell><Loading /></Shell>;
  const { application: app, form } = data;
  const editable = ['draft', 'correction'].includes(app.status);
  const steps = ['Basic details', ...sections, 'Documents', 'Review and submit'];

  const save = async (next?: number) => {
    setBusy('save');
    try { const { data: d } = await api.put(url, { ...base, answers }); load(d); if (next !== undefined) { setStep(next); window.scrollTo(0, 0); } return true; }
    catch (e) { errMsg(e); return false; } finally { setBusy(''); }
  };
  const uploadDoc = async (label: string, file?: File | null) => {
    if (!file) return;
    if (file.size > 10 * 1048576) return toast('Files must be under 10 MB', 'error');
    const fd = new FormData(); fd.append('files', file); fd.append('labels', label);
    setBusy(`doc-${label}`);
    try { load((await api.post(`${url}/documents`, fd)).data); } catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  const removeDoc = async (i: number) => { try { load((await api.delete(`${url}/documents/${i}`)).data); } catch (e) { errMsg(e); } };
  const submit = async () => {
    if (!(await save())) return;
    setBusy('submit');
    try { load((await api.post(`${url}/submit`)).data); toast('Application submitted'); window.scrollTo(0, 0); } catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  const pay = async () => {
    setBusy('pay');
    try {
      const { data: o } = await api.post(`${url}/pay`);
      if (o.gateway === 'test') {
        if (window.confirm(`Test mode: record a payment of ${inr(o.amount / 100)} without charging? (The live site uses the payment gateway.)`)) {
          load((await api.post(`${url}/pay/verify`, { test: true })).data); toast('Payment received');
        }
        return;
      }
      await loadRazorpay();
      await new Promise<void>((resolve) => {
        const rz = new window.Razorpay({
          key: o.keyId, order_id: o.orderId, amount: o.amount, currency: o.currency, name: o.name, description: o.description, prefill: o.prefill, theme: { color: '#062a52' },
          handler: async (resp) => {
            try { load((await api.post(`${url}/pay/verify`, resp)).data); toast('Payment received'); } catch (e) { errMsg(e); }
            resolve();
          },
          modal: { ondismiss: () => resolve() },
        });
        rz.on('payment.failed', (r) => { toast(r.error?.description || 'Payment failed. You can try again', 'error'); });
        rz.open();
      });
    } catch (e) { errMsg(e); } finally { setBusy(''); }
  };

  /* ---------- after submission ---------- */
  if (!editable) {
    const paid = app.payment?.status === 'paid';
    return (
      <Shell institution={form.institution}>
        <div className="panel p-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-1 shrink-0 text-emerald-600" />
            <div>
              <h1 className="text-[24px] font-semibold">Application {app.applicationNo}</h1>
              <p className="text-ink-soft">{app.name} · {[app.level, app.course].filter(Boolean).join(' ')} · submitted {fmtDateTime(app.submittedAt)}</p>
            </div>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-primary-100 p-4">
              <p className="text-sm text-ink-soft">Application status</p>
              <p className="mt-1 text-lg font-semibold text-primary">{{ submitted: 'Under review', approved: 'Approved', rejected: 'Not approved' }[app.status] || app.status}</p>
              {app.reviewRemarks && <p className="mt-1 text-sm text-ink-soft">{app.reviewRemarks}</p>}
            </div>
            <div className="rounded-md border border-primary-100 p-4">
              <p className="text-sm text-ink-soft">Application fee</p>
              <p className="mt-1 text-lg font-semibold text-primary">{app.fee > 0 ? inr(app.fee) : 'No fee'}{paid && <span className="ml-2 text-sm font-medium text-emerald-700">Paid</span>}</p>
              {app.fee > 0 && !paid && form.payment.gateway !== 'none' && <Button className="mt-3" onClick={pay} loading={busy === 'pay'}>Pay {inr(app.fee)} online</Button>}
              {app.fee > 0 && !paid && form.payment.gateway === 'none' && <p className="mt-2 text-sm text-ink-soft">Online payment is not available yet. Please pay at the admissions office.</p>}
            </div>
          </div>
          {paid && (
            <div className="mt-6 rounded-md bg-sand-50 p-4 ring-1 ring-sand-200">
              <div className="flex items-center justify-between"><h2 className="text-base font-semibold">Payment receipt</h2>
                <Button size="sm" variant="secondary" onClick={() => window.print()}><Printer size={14} />Print</Button></div>
              <dl className="mt-2 grid grid-cols-[140px_1fr] gap-y-1 text-sm">
                <dt className="text-ink-soft">Receipt</dt><dd>{app.payment.receiptNo}</dd>
                <dt className="text-ink-soft">Amount</dt><dd>{inr(app.fee)}</dd>
                <dt className="text-ink-soft">Paid on</dt><dd>{fmtDateTime(app.payment.paidAt)}</dd>
                <dt className="text-ink-soft">Mode</dt><dd>{app.payment.mode}</dd>
                <dt className="text-ink-soft">Transaction</dt><dd className="break-all">{app.payment.txnId}</dd>
              </dl>
            </div>
          )}
          <p className="mt-6 text-sm text-ink-faint">Keep this link to check your status. We will also email you updates.</p>
        </div>
      </Shell>
    );
  }

  /* ---------- filling in ---------- */
  const fieldsIn = (s: string) => form.fields.filter((f) => (f.section || 'Other details') === s);
  const input = (f) => {
    const v = answers[f.key] ?? '';
    const set = (val) => setAnswers({ ...answers, [f.key]: val });
    if (f.type === 'textarea') return <Textarea rows={3} value={v} required={f.required} onChange={(e) => set(e.target.value)} />;
    if (f.type === 'select') return <Select value={v} required={f.required} placeholder="Choose" onChange={(e) => set(e.target.value)} options={f.options || []} />;
    if (f.type === 'checkbox') return <input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={!!v} onChange={(e) => set(e.target.checked)} />;
    return <Input type={f.type === 'tel' ? 'tel' : f.type} value={v} required={f.required} onChange={(e) => set(e.target.value)} />;
  };
  const sectionName = steps[step];
  const docsOf = (label) => app.documents.map((d, i) => ({ ...d, i })).filter((d) => d.label === label);

  return (
    <Shell institution={form.institution}>
      <h1 className="text-[26px] font-semibold">{form.title}</h1>
      {app.status === 'correction' && <p className="mt-3 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-800"><b>Please correct your application:</b> {app.reviewRemarks}</p>}
      <ol className="mt-5 flex flex-wrap gap-2 text-[13px]">
        {steps.map((s, i) => (
          <li key={s}><button type="button" onClick={() => save(i)} className={`rounded-full px-3 py-1 ${i === step ? 'bg-primary text-white' : i < step ? 'bg-sand-100 text-primary' : 'bg-white text-ink-soft ring-1 ring-primary-100'}`}>{i + 1}. {s}</button></li>
        ))}
      </ol>
      <form className="panel mt-4 p-6" onSubmit={(e) => { e.preventDefault(); if (step < steps.length - 1) save(step + 1); }}>
        <h2 className="mb-4 text-lg font-semibold">{sectionName}</h2>
        {step === 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name"><Input required value={base.name} onChange={(e) => setBase({ ...base, name: e.target.value })} /></Field>
            <Field label="Mobile number"><Input required value={base.phone} onChange={(e) => setBase({ ...base, phone: e.target.value })} /></Field>
            <Field label="Email" hint="Contact the office to change it"><Input value={app.email} disabled /></Field>
            <Field label="Course">
              <Select required value={form.programs.findIndex((p) => p.course === base.course && (p.level || '') === (base.level || '')) >= 0 ? String(form.programs.findIndex((p) => p.course === base.course && (p.level || '') === (base.level || ''))) : ''}
                placeholder="Choose a course" onChange={(e) => { const p = form.programs[Number(e.target.value)]; setBase({ ...base, level: p?.level, course: p?.course }); }}
                options={form.programs.map((p, i) => ({ value: String(i), label: progLabel(p) }))} />
            </Field>
          </div>
        )}
        {step > 0 && step <= sections.length && (
          <div className="grid gap-4 sm:grid-cols-2">
            {fieldsIn(sectionName).map((f) => (
              <Field key={f.key} label={<>{f.label}{f.required && <span className="text-red-700"> *</span>}</>} className={f.type === 'textarea' ? 'sm:col-span-2' : ''}>{input(f)}</Field>
            ))}
          </div>
        )}
        {sectionName === 'Documents' && (
          <div className="space-y-3">
            <p className="text-sm text-ink-soft">PDF or photo, up to 10 MB each.</p>
            {[...form.requiredDocs, 'Other'].map((label) => (
              <div key={label} className="flex flex-wrap items-center gap-3 rounded-md border border-primary-100 p-3">
                <span className="w-40 font-medium">{label}{label !== 'Other' && <span className="text-red-700"> *</span>}</span>
                <div className="min-w-0 flex-1 space-y-1">
                  {docsOf(label).map((d) => (
                    <div key={d.i} className="flex items-center gap-2 text-sm">
                      <a href={fileUrl(d.path)} target="_blank" rel="noreferrer" className="truncate text-primary-500 underline">{d.name}</a>
                      <button type="button" onClick={() => removeDoc(d.i)} className="text-ink-faint hover:text-red-700" aria-label={`Remove ${d.name}`}><Trash2 size={14} /></button>
                    </div>
                  ))}
                  {!docsOf(label).length && <span className="text-sm text-ink-faint">Not uploaded</span>}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-[13px] font-medium text-primary ring-1 ring-primary-200 hover:bg-primary-50">
                  {busy === `doc-${label}` ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}{docsOf(label).length ? 'Replace / add' : 'Upload'}
                  <input type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx" onChange={(e) => { uploadDoc(label, e.target.files?.[0]); e.target.value = ''; }} />
                </label>
              </div>
            ))}
          </div>
        )}
        {sectionName === 'Review and submit' && (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-[180px_1fr] gap-y-1.5">
              <dt className="text-ink-soft">Name</dt><dd>{base.name}</dd>
              <dt className="text-ink-soft">Mobile</dt><dd>{base.phone}</dd>
              <dt className="text-ink-soft">Email</dt><dd>{app.email}</dd>
              <dt className="text-ink-soft">Course</dt><dd>{[base.level, base.course].filter(Boolean).join(' ') || <span className="text-red-700">Not chosen</span>}</dd>
              {form.fields.map((f) => <Fragment key={f.key}><dt className="text-ink-soft">{f.label}</dt><dd>{answers[f.key] === true ? 'Yes' : answers[f.key] || <span className={f.required ? 'text-red-700' : 'text-ink-faint'}>{f.required ? 'Missing' : '-'}</span>}</dd></Fragment>)}
              <dt className="text-ink-soft">Documents</dt><dd>{app.documents.length} uploaded</dd>
              <dt className="text-ink-soft">Application fee</dt><dd>{app.fee > 0 ? `${inr(app.fee)} (pay after submitting)` : 'None'}</dd>
            </dl>
            <p className="text-ink-soft">By submitting you confirm the information is correct. You cannot change it afterwards unless the office asks for a correction.</p>
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-primary-50 pt-4">
          <Button type="button" variant="secondary" disabled={step === 0} onClick={() => save(step - 1)}>Back</Button>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={() => save().then((ok) => ok && toast('Saved. You can continue later from the same link'))} loading={busy === 'save'}>Save</Button>
            {step < steps.length - 1 ? <Button type="submit" loading={busy === 'save'}>Save and continue</Button>
              : <Button type="button" onClick={submit} loading={busy === 'submit'}>Submit application</Button>}
          </div>
        </div>
      </form>
    </Shell>
  );
}
