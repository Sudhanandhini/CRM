import { PrivateFile } from '../components/PrivateFile';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Upload, Trash2, Printer, Loader2, ChevronDown, ChevronUp, LockKeyhole } from 'lucide-react';
import api from '../api';
import { Button, Field, Input, Textarea, Select, Loading, inr, fmtDateTime, toast, errMsg } from '../components/ui';
import DeveloperCredit from '../components/DeveloperCredit';
import { Wordmark } from '../components/Layout';
import type { FormField } from './leads/shared';

declare global { interface Window { Razorpay?: any } }

function PublicShell({ institution, wide, children }: { institution?: string; wide?: boolean; children: ReactNode }) {
  const w = wide ? 'max-w-5xl' : 'max-w-3xl';
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="border-b-[3px] border-sand bg-primary">
        <div className={`mx-auto flex ${w} items-center justify-between px-4 py-4`}>
          <span className="font-serif text-lg font-semibold text-white">{institution || 'Admissions'}</span>
          {sessionStorage.getItem('studentSession') && <a className="text-sm text-white underline" href="/student">My profile</a>}
          <span className="text-xs text-primary-200">Powered by <Wordmark light /></span>
        </div>
      </header>
      <main className={`mx-auto w-full flex-1 ${w} px-4 py-8`}>{children}</main>
      <DeveloperCredit />
    </div>
  );
}

const progLabel = (p) => `${[p.level, p.course].filter(Boolean).join(' - ')}${p.fee ? ` (fee ${inr(p.fee)})` : ''}`;

function loadRazorpay() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = Object.assign(document.createElement('script'), { src: 'https://checkout.razorpay.com/v1/checkout.js', onload: () => resolve(), onerror: () => reject(new Error('Could not load the payment page. Check your internet connection')) });
    document.body.appendChild(s);
  });
}

interface PortalForm {
  profile: { name: string; email: string; phone: string; course: string; country: string; state: string; city: string; qualification: string; app?: unknown };
  open: () => Promise<string>;
  onChange: (application: any) => void;
}

function InlineShell({ children }: { children: ReactNode }) {
  return <div className="min-w-0">{children}</div>;
}

export default function Apply({ portal }: { portal?: PortalForm }) {
  const Shell = portal ? InlineShell : PublicShell;
  const { token: linkToken } = useParams();
  const [portalToken, setPortalToken] = useState('');
  const token = linkToken || portalToken;
  const opening = useRef<Promise<string> | null>(null);
  // Reuse one request across concurrent actions and development-mode effect replays.
  const openDraft = async () => {
    if (!portal) throw new Error('Sign in to the student portal');
    try {
      const key = await (opening.current ??= portal.open());
      setPortalToken(key);
      return key;
    } catch (e) {
      opening.current = null;
      throw e;
    }
  };
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [data, setData] = useState<any>(null);
  const [sent, setSent] = useState<any>(null); // the email already has an application: its link was emailed
  const [error, setError] = useState('');
  const [requestedStep, setStep] = useState(Number(sp.get('step')) || 0);
  const [consent, setConsent] = useState(false);
  const [answers, setAnswers] = useState<any>({});
  const [base, setBase] = useState<any>({});
  const [busy, setBusy] = useState('');
  const url = `/public/apply/${token}`;
  const draftUrl = async () => token ? url : `/public/apply/${await openDraft()}`;
  // keep: refresh the application (e.g. after an upload) without discarding what is typed but not saved yet
  const load = (d, keep = false) => {
    setData(d);
    if (d.application._id) portal?.onChange(d.application);
    if (keep) return;
    const a = { ...(d.application.answers || {}) };
    // Split the name given on the start page into first / last name the first time the form is opened.
    if (d.form.fields.some((f) => f.key === 'firstName') && a.firstName == null && d.application.name) {
      const [first, ...rest] = String(d.application.name).trim().split(/\s+/);
      a.firstName = first; a.lastName = rest.join(' ');
    }
    setAnswers(a);
    setBase({ name: d.application.name, email: d.application.email, phone: d.application.phone, level: d.application.level, course: d.application.course });
  };
  useEffect(() => {
    let active = true;
    const init = async () => {
      const p = portal?.profile;
      const key = linkToken || (p?.app ? await openDraft() : '');
      if (key) return (await api.get(`/public/apply/${key}`)).data;
      // Viewing a blank form must not create a draft or lock the student's profile.
      const { data: form } = await api.get('/public/form');
      const program = p && form.programs.find(item => item.course === p.course);
      return { form, portal: !!p, application: {
        status: 'draft', documents: [], name: p?.name || '', email: p?.email || '', phone: p?.phone || '',
        course: p?.course, level: program?.level, fee: program?.fee ?? 0,
        answers: p ? { country: p.country, corrCountry: p.country, state: p.state, city: p.city, qualification: p.qualification } : {},
      }};
    };
    init().then(d => {
      if (!active) return;
      if (d.portal) setStep(0);
      setConsent(false);
      load(d);
    }).catch(e => { if (active) setError(e.response?.data?.message || e.message); });
    return () => { active = false; };
  }, [linkToken]); // eslint-disable-line react-hooks/exhaustive-deps

  const fields: FormField[] = useMemo(() => {
    const configured: FormField[] = data?.form.fields || [];
    return data?.portal ? configured.map(f => ({ ...f, required: true })) : configured;
  }, [data]);
  const stepOf = (f: FormField) => f.step || f.section || 'Other details';
  const steps = useMemo(() => {
    const out: string[] = [];
    fields.forEach((f) => { const s = stepOf(f); if (!out.includes(s)) out.push(s); });
    if (!out.length) out.push('Basic details');
    if (!fields.some((f) => f.type === 'file')) out.push('Documents'); // forms without file fields use the document list
    return out;
  }, [fields]);

  if (error) return <Shell><div className="panel p-6"><h1 className="text-xl font-semibold">Could not load the application</h1><p className="mt-2 text-ink-soft">{error}</p><a href="/student" className="mt-4 inline-block text-primary-500 underline">Return to the student portal</a></div></Shell>;
  if (!data) return <Shell><Loading /></Shell>;
  const { application: app, form } = data;
  if (!token && !form.open) return <Shell institution={form.institution}><h1 className="text-[26px] font-semibold">{form.title}</h1><p className="mt-6 rounded-md bg-amber-50 px-4 py-3 text-amber-800">Applications are closed at the moment. Please check back later.</p></Shell>;
  if (sent) return (
    <Shell institution={form.institution}>
      <div className="panel p-6">
        <h1 className="text-xl font-semibold">You have already started an application</h1>
        <p className="mt-2 text-ink-soft">{sent.emailed ? `We have emailed your personal application link to ${sent.email}. Open it to continue.` : 'Please contact the admissions office to get your application link.'}</p>
      </div>
    </Shell>
  );
  const editable = !app.awaitingPayment && ['draft', 'correction'].includes(app.status);
  const paymentFirst = data.portal && app.status === 'draft' && app.fee > 0 && app.payment?.status !== 'paid';
  const has = (k: string) => fields.some((f) => f.key === k);

  // Reserved keys: phone is the applicant's mobile, email is fixed, first / middle / last name make up the name.
  const getV = (k: string) => (k === 'phone' ? base.phone : k === 'email' ? (token ? app.email : base.email) : answers[k]);
  const setV = (k: string, v) => (k === 'phone' ? setBase({ ...base, phone: v }) : k === 'email' ? (!token && setBase({ ...base, email: v })) : setAnswers({ ...answers, [k]: v }));
  const shown = (f: FormField) => !f.showIfKey || String(getV(f.showIfKey) ?? '') === (f.showIfValue ?? '');
  const fullName = () => {
    if (!has('firstName')) return base.name;
    return ['firstName', 'middleName', 'lastName'].map((k) => String(answers[k] || '').trim()).filter((x) => x && x !== '.').join(' ') || base.name;
  };

  const save = async (next?: number) => {
    if (!token && !portal) {
      // Nothing to save yet: create the application once name, email, mobile and program are filled in.
      if (!fullName()?.trim() || !base.email?.trim() || !base.phone?.trim() || !base.course) {
        if (next !== undefined && next !== 0 && next !== -1) { toast('Fill in the Basic details first: name, email, mobile number and program', 'error'); return false; }
        if (next !== undefined) setStep(next);
        return next !== undefined;
      }
      setBusy('save');
      try {
        const { data: r } = await api.post('/public/apply', { name: fullName(), email: base.email, phone: base.phone, level: base.level, course: base.course,
          source: sp.get('utm_source') || undefined, medium: sp.get('utm_medium') || undefined, campaign: sp.get('utm_campaign') || undefined });
        if (!r.token) { setSent(r); return false; }
        await api.put(`/public/apply/${r.token}`, { ...base, name: fullName(), answers });
        toast('Application started. We have emailed you a private link to continue later');
        nav(`/apply/${r.token}${next !== undefined && next >= 0 ? `?step=${next}` : ''}`, { replace: true });
        return true;
      } catch (e) { errMsg(e); return false; } finally { setBusy(''); }
    }
    setBusy('save');
    try {
      const target = await draftUrl();
      const { data: d } = await api.put(target, { ...base, name: fullName(), answers });
      load(d);
      if (next !== undefined) {
        setStep(next);
        if (next >= 0) setTimeout(() => document.getElementById(`step-${next}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
      }
      return true;
    } catch (e) { errMsg(e); return false; } finally { setBusy(''); }
  };
  const uploadDoc = async (label: string, list?: FileList | null, f?: FormField) => {
    if (!token && !portal) return toast('Save the Basic details first, then upload your documents', 'error');
    const files = Array.from(list || []);
    if (!files.length) return;
    const maxMB = f?.maxMB || 10;
    const allowed = (f?.accept || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    for (const file of files) {
      const ext = `.${file.name.split('.').pop()?.toLowerCase()}`;
      if (allowed.length && !allowed.includes(ext)) return toast(`${label}: only ${allowed.map((x) => x.slice(1)).join(', ')} files are allowed`, 'error');
      if (file.size > maxMB * 1048576) return toast(`${label}: each file must be under ${maxMB} MB`, 'error');
    }
    const fd = new FormData();
    files.forEach((file) => { fd.append('files', file); fd.append('labels', label); });
    setBusy(`doc-${label}`);
    try {
      const target = await draftUrl();
      load((await api.post(`${target}/documents`, fd)).data, true);
    } catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  const removeDoc = async (i: number) => {
    setBusy('remove');
    try { load((await api.delete(`${url}/documents/${i}`)).data, true); }
    catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  const submit = async () => {
    if (!(await save())) return;
    setBusy('submit');
    try {
      const target = await draftUrl();
      const result = (await api.post(`${target}/submit`, { consent })).data;
      load(result);
      toast(result.application.awaitingPayment ? 'Complete payment to submit your application' : 'Application submitted');
      window.scrollTo(0, 0);
    } catch (e) { errMsg(e); } finally { setBusy(''); }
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
  const summary = () => {
    const paid = app.payment?.status === 'paid';
    return (
        <div className="panel p-6">
          <div className="flex items-start gap-3 [overflow-wrap:anywhere]">
            <CheckCircle2 className="mt-1 shrink-0 text-emerald-600" />
            <div>
              <h1 className="text-[24px] font-semibold">Application {app.applicationNo}</h1>
              <p className="text-ink-soft">{app.name} · {[app.level, app.course].filter(Boolean).join(' ')} · {app.awaitingPayment ? 'Payment required to submit' : 'submitted ' + fmtDateTime(app.submittedAt)}</p>
            </div>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-primary-100 p-4">
              <p className="text-sm text-ink-soft">Application status</p>
              <p className="mt-1 text-lg font-semibold text-primary">{app.awaitingPayment ? 'Awaiting payment' : { submitted: 'Under review', approved: 'Approved', rejected: 'Not approved' }[app.status] || app.status}</p>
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
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-semibold">Payment receipt</h2>
                <Button size="sm" variant="secondary" onClick={() => window.print()}><Printer size={14} />Print</Button></div>
              <dl className="mt-2 grid gap-y-1 text-sm [overflow-wrap:anywhere] sm:grid-cols-[140px_1fr]">
                <dt className="text-ink-soft">Receipt</dt><dd>{app.payment.receiptNo}</dd>
                <dt className="text-ink-soft">Amount</dt><dd>{inr(app.fee)}</dd>
                <dt className="text-ink-soft">Paid on</dt><dd>{fmtDateTime(app.payment.paidAt)}</dd>
                <dt className="text-ink-soft">Mode</dt><dd>{app.payment.mode}</dd>
                <dt className="text-ink-soft">Transaction</dt><dd className="break-all">{app.payment.txnId}</dd>
              </dl>
            </div>
          )}
          {!portal && <p className="mt-6 text-sm text-ink-faint">Keep this link to check your status. We will also email you updates.</p>}
        </div>
    );
  };
  if (!editable && !portal) return <Shell institution={form.institution}>{summary()}</Shell>;

  /* ---------- filling in ---------- */
  const docsOf = (label: string) => app.documents.map((d, i) => ({ ...d, i })).filter((d) => d.label === label);
  const req = (f: { required?: boolean }) => f.required && <span className="text-red-600"> *</span>;
  const progIndex = form.programs.findIndex((p) => p.course === base.course && (p.level || '') === (base.level || ''));
  const fileHint = (f: FormField) => f.hint || `Max Limit ${f.maxMB || 10}MB${f.accept ? ` (only ${f.accept.split(',').map((x) => x.trim().replace('.', '')).join(', ')} allowed)` : ''}`;

  const uploader = (label: string, f?: FormField) => (
    <div>
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary-100 bg-white px-2 py-1.5">
        {editable && <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-primary-200 bg-canvas px-2.5 py-1 text-[13px] text-ink hover:bg-primary-50">
          {busy === `doc-${label}` ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}Choose files
          <input type="file" multiple className="sr-only" aria-label={label} accept={f?.accept || '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx'}
            onChange={(e) => { uploadDoc(label, e.target.files, f); e.target.value = ''; }} />
        </label>}
        {!docsOf(label).length && <span className="text-sm text-ink-faint">No file chosen</span>}
        {docsOf(label).map((d) => (
          <span key={d.i} className="inline-flex max-w-full items-center gap-1 rounded bg-primary-50 px-2 py-0.5 text-sm">
            <PrivateFile url={url + "/documents/" + d.i} name={d.name} className="truncate text-primary-500 underline">{d.name}</PrivateFile>
            {editable && <button type="button" onClick={() => removeDoc(d.i)} className="text-ink-faint hover:text-red-700" aria-label={`Remove ${d.name}`}><Trash2 size={13} /></button>}
          </span>
        ))}
      </div>
    </div>
  );

  const control = (f: FormField) => {
    const v = getV(f.key) ?? '';
    const set = (x) => setV(f.key, x);
    const locked = (f.key === 'email' && !!(token || portal)) || (f.key === 'phone' && data.portal);
    const common = { required: f.required, placeholder: f.placeholder, 'aria-label': f.label, disabled: locked, title: locked ? 'Contact the office to change verified details' : undefined };
    switch (f.type) {
      case 'textarea': return <Textarea rows={3} {...common} value={v} onChange={(e) => set(e.target.value)} />;
      case 'select': return <Select {...common} value={v} placeholder={f.placeholder || 'Select an option'} onChange={(e) => set(e.target.value)} options={f.options || []} />;
      case 'radio': return (
        <div className="flex flex-wrap gap-x-5 gap-y-1 pt-1">
          {(f.options || []).map((o) => (
            <label key={o} className="inline-flex items-center gap-1.5 text-[14px]"><input type="radio" name={f.key} value={o} required={f.required} checked={v === o} onChange={() => set(o)} className="h-4 w-4 accent-[#062a52]" />{o}</label>
          ))}
        </div>
      );
      case 'checkbox': return <input type="checkbox" required={f.required} className="h-4 w-4 accent-[#062a52]" aria-label={f.label} checked={!!v} onChange={(e) => set(e.target.checked)} />;
      case 'agree': return <label className="inline-flex items-center gap-1.5 text-[14px]"><input type="checkbox" required={f.required} checked={!!v} onChange={(e) => set(e.target.checked)} className="h-4 w-4 accent-[#062a52]" />I Agree</label>;
      case 'file': return uploader(f.label, f);
      case 'phone': return (
        <div className="flex">
          <span className="inline-flex items-center rounded-l-md border border-r-0 border-primary-100 bg-canvas px-3 text-[14px] text-ink-soft">+91</span>
          <Input {...common} type="tel" inputMode="tel" minLength={10} value={v} onChange={(e) => set(e.target.value)} className="rounded-l-none" />
        </div>
      );
      default: return <Input {...common} type={f.type === 'tel' ? 'tel' : f.type} value={v} onChange={(e) => set(e.target.value)} />;
    }
  };

  const WIDTH = { full: 'md:col-span-6', half: 'md:col-span-3', third: 'md:col-span-2' };
  const widthOf = (f: FormField) => WIDTH[f.width || ''] || (['textarea', 'radio', 'agree'].includes(f.type) ? WIDTH.full : WIDTH.third);
  const item = (f: FormField) => {
    const Tag = ['radio', 'agree', 'file', 'checkbox'].includes(f.type) ? 'div' : 'label';
    return (
      <Tag key={f.key} className={`block ${widthOf(f)} ${f.newRow ? 'md:col-start-1' : ''}`}>
        <span className={`mb-1 block text-[14px] text-ink ${f.type === 'agree' ? 'mb-2' : ''}`}>{f.label}{req(f)}</span>
        {control(f)}
        {(f.type === 'file' || f.hint) && <span className="mt-1 block text-xs text-ink-soft">{f.type === 'file' ? fileHint(f) : f.hint}</span>}
      </Tag>
    );
  };
  const table = (fs: FormField[]) => (
    <div key={`t-${fs[0].key}`} className="overflow-x-auto md:col-span-6">
      <table className="w-full min-w-[640px] border-collapse text-[14px]">
        <thead><tr>{fs.map((f) => <th key={f.key} className="border border-primary-100 px-2 py-2 text-left font-normal text-ink">{f.label}{req(f)}</th>)}</tr></thead>
        <tbody><tr>{fs.map((f) => <td key={f.key} className="border border-primary-100 p-2">{control(f)}</td>)}</tr></tbody>
      </table>
    </div>
  );
  // A section: its visible fields, with consecutive "table" fields drawn as one table.
  const sectionBody = (fs: FormField[]) => {
    const out: ReactNode[] = [];
    for (let i = 0; i < fs.length; i++) {
      if (fs[i].width === 'table') {
        const run: FormField[] = [];
        while (i < fs.length && fs[i].width === 'table') run.push(fs[i++]);
        i--;
        out.push(table(run));
      } else out.push(item(fs[i]));
    }
    return out;
  };

  const documentStep = steps.find(s => fields.some(f => f.type === 'file' && stepOf(f) === s)) || 'Documents';
  const stepBody = (name: string, idx: number) => {
    const inStep = fields.filter((f) => stepOf(f) === name);
    const sections: string[] = [];
    inStep.forEach((f) => { const s = f.section || ''; if (!sections.includes(s)) sections.push(s); });
    return (
      <div className="space-y-6">
        {idx === 0 && (
          <section>
            <h3 className="mb-3 text-[19px] font-semibold text-ink">Program Applied For</h3>
            <div className="grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-6">
              <label className="block md:col-span-3">
                <span className="mb-1 block text-[14px] text-ink">Program Applied For<span className="text-red-600"> *</span></span>
                <Select required value={progIndex >= 0 ? String(progIndex) : ''} placeholder="Select an option"
                  onChange={(e) => { const p = form.programs[Number(e.target.value)]; setBase({ ...base, level: p?.level, course: p?.course }); }}
                  options={form.programs.map((p, i) => ({ value: String(i), label: progLabel(p) }))} />
              </label>
              {/* Forms without the name / mobile / email fields still ask for them here */}
              {!has('firstName') && <label className="block md:col-span-3"><span className="mb-1 block text-[14px] text-ink">Full name<span className="text-red-600"> *</span></span><Input required value={base.name} onChange={(e) => setBase({ ...base, name: e.target.value })} /></label>}
              {!has('phone') && <label className="block md:col-span-3"><span className="mb-1 block text-[14px] text-ink">Mobile number<span className="text-red-600"> *</span></span><Input required disabled={data.portal} value={base.phone} onChange={(e) => setBase({ ...base, phone: e.target.value })} /></label>}
              {!has('email') && <label className="block md:col-span-3"><span className="mb-1 block text-[14px] text-ink">Email</span><Input type="email" required={!token} disabled={!!token || !!portal} value={getV('email') || ''} onChange={(e) => setV('email', e.target.value)} /></label>}
            </div>
          </section>
        )}
        {sections.map((sec) => {
          const fs = inStep.filter((f) => (f.section || '') === sec && shown(f));
          if (!fs.length) return null;
          return (
            <section key={sec || '-'}>
              {sec && <h3 className="mb-3 text-[19px] font-semibold text-ink">{sec}</h3>}
              <div className="grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-6">{sectionBody(fs)}</div>
            </section>
          );
        })}
        {name === documentStep && (form.requiredDocs.length > 0 || name === 'Documents') && (
          <section>
            <h3 className="mb-3 text-[19px] font-semibold text-ink">{name === 'Documents' ? 'Documents' : 'Other documents'}</h3>
            <div className="grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2">
              {[...form.requiredDocs, ...(name === 'Documents' ? ['Other'] : [])].map((label) => (
                <div key={label}><span className="mb-1 block text-[14px] text-ink">{label}{label !== 'Other' && <span className="text-red-600"> *</span>}</span>{uploader(label)}
                  <span className="mt-1 block text-xs text-ink-soft">PDF or photo, up to 10 MB each</span></div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  };

  const COLORS = ['border-l-amber-400', 'border-l-blue-600', 'border-l-green-500', 'border-l-cyan-400', 'border-l-purple-500', 'border-l-rose-400'];
  const last = steps.length - 1;
  const validField = (f: FormField) => {
    if (!shown(f)) return true;
    if (f.type === 'file') return !f.required || docsOf(f.label).length > 0;
    const value = getV(f.key);
    if (f.type === 'agree' || f.type === 'checkbox') return !f.required || value === true;
    const text = String(value ?? '').trim();
    if (!text) return !f.required;
    if (f.type === 'select' || f.type === 'radio') return f.options?.includes(value);
    if (f.type === 'phone') return text.replace(/\D/g, '').length >= 10;
    if (f.type === 'email') return /^[^\s@]+@[^\s@]+$/.test(text);
    if (f.type === 'number') return Number.isFinite(Number(text));
    if (f.type === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(text) && Number.isFinite(Date.parse(text));
    return true;
  };
  const problems = steps.map((name, i) => {
    if (i === 0) {
      if (progIndex < 0) return 'Choose the program you are applying for.';
      if (!base.email?.trim() || !base.phone?.trim() || !fullName()?.trim()) return 'Enter your name, email and mobile number.';
    }
    const field = fields.find(f => stepOf(f) === name && !validField(f));
    if (field) return field.type === 'file' ? `Upload ${field.label}.` : `Check ${field.section ? field.section + ' – ' : ''}${field.label}.`;
    const missing = name === documentStep && form.requiredDocs.find(label => !docsOf(label).length);
    return missing ? `Upload ${missing}.` : '';
  });
  const incomplete = problems.findIndex(Boolean);
  const unlocked = editable && incomplete >= 0 ? incomplete : last;
  const step = Number.isInteger(requestedStep) && requestedStep >= -1 ? Math.min(requestedStep, unlocked) : 0;
  const onStepSubmit = (e, i: number) => {
    e.preventDefault();
    if (busy || !editable || i > unlocked) return;
    if (problems[i]) return toast(problems[i], 'error');
    if (i === last && !consent) return toast('Confirm that you have reviewed your application.', 'error');
    if (i < last) save(i + 1); else submit();
  };

  return (
    <Shell institution={form.institution} wide>
      {!editable && summary()}
      <h2 className={portal ? 'mt-4 text-xl font-semibold' : 'text-[26px] font-semibold text-ink-soft'}>{form.title}</h2>
      {editable && data.portal && <p className="mt-2 text-sm text-ink-soft">Complete every visible field to unlock the next step. You can save a draft and return later.</p>}
      {app.status === 'correction' && <p className="mt-3 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-800"><b>Please correct your application:</b> {app.reviewRemarks}</p>}
      <div className="mt-4 space-y-3">
        {steps.map((name, i) => (
          <div key={name} id={`step-${i}`} className={`scroll-mt-4 overflow-hidden rounded-md border border-l-4 border-primary-100 bg-white ${COLORS[i % COLORS.length]}`}>
            <button type="button" disabled={!!busy || i > unlocked} onClick={() => {
              setConsent(false);
              const next = step === i ? -1 : i;
              if (!editable || (portal && !token && next <= 0)) setStep(next);
              else if (next <= step || step < 0 || document.querySelector<HTMLFormElement>(`#step-${step} form`)?.reportValidity()) void save(next);
            }} aria-expanded={step === i}
              className="flex w-full items-center justify-between gap-3 bg-[#f6f7fb] px-5 py-3.5 text-left disabled:cursor-not-allowed disabled:opacity-70">
              <span className="text-[15px] text-ink">{name}</span>
              <span className="flex items-center gap-3">
                <span className="whitespace-nowrap rounded-sm bg-gray-400 px-1.5 py-0.5 text-[11px] font-semibold text-white">Step {i + 1} of {steps.length}</span>
                {i > unlocked ? <LockKeyhole size={16} aria-label="Locked" /> : step === i ? <ChevronUp size={18} className="text-ink-soft" /> : <ChevronDown size={18} className="text-ink-soft" />}
              </span>
            </button>
            {step === i && (
              <form className="border-t border-primary-100 px-5 py-6 md:px-9" onSubmit={(e) => onStepSubmit(e, i)}>
                <fieldset className="min-w-0" disabled={!editable || !!busy} onChange={() => setConsent(false)}>{stepBody(name, i)}</fieldset>
                {editable && <>
                  {i === last && problems[i] && <p className="mt-4 text-sm text-ink-soft" role="status">{problems[i]}</p>}
                  {i === last && <label className="mt-6 flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                    <input type="checkbox" required checked={consent} disabled={!!busy} onChange={e => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-primary" />
                    <span>I have reviewed my application and confirm that all details are correct. <strong>I understand that I cannot edit my answers or documents after submission.</strong></span>
                  </label>}
                  {i === last && app.fee > 0 && <p className="mt-6 text-sm text-ink-soft">Application fee: <b>{inr(app.fee)}</b>, {paymentFirst ? 'payable before final submission. Your form will be locked when you continue.' : 'payable after you submit.'}</p>}
                  <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-primary-50 pt-4">
                    <Button type="button" variant="ghost" disabled={!!busy} onClick={() => save().then((ok) => ok && toast(portal ? 'Saved. Resume from All Application Forms.' : 'Saved. You can continue later from the same link'))} loading={busy === 'save'}>Save</Button>
                    {i < last ? <Button type="submit" disabled={!!busy} loading={busy === 'save'}>Save and continue</Button>
                      : <Button type="submit" disabled={!!busy || !consent || incomplete >= 0} loading={busy === 'submit'}>{paymentFirst ? 'Submit and continue to payment' : 'Submit application'}</Button>}
                  </div>
                </>}
              </form>
            )}
          </div>
        ))}
      </div>
    </Shell>
  );
}
