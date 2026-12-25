import { PrivateFile } from '../components/PrivateFile';
import { DocumentPreview, type PreviewFile } from '../components/DocumentPreview';
import { useSectionTab } from '../components/sectionTabs';
import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Copy, Download, ExternalLink, Plus, Trash2, ArrowUp, ArrowDown, ChevronDown, ChevronUp, Settings2, CheckCircle2, Clock, Pencil, XCircle, Files, Search, Save } from 'lucide-react';
import api, { download } from '../api';
import { useAuth } from '../context/AuthContext';
import {
  useFetch, Card, Pagination, usePaged, Empty, Button, Modal, Field, Input, Textarea, Select, Loading, StatusBadge, Badge,
  fmtDate, fmtDateTime, inr, toast, errMsg,
} from '../components/ui';
import { DateFilter } from './leads/filterControls';
import { CountFilter, LeadContact } from './leads/LeadListControls';
import { DeletedItems } from '../components/listTools';
import { useLeadConfig, type LeadConfig, type FormField } from './leads/shared';

const STATUSES = [
   { value: 'all', label: 'All applications', icon: Files },
  { value: 'submitted', label: 'Submitted', icon: Clock },
  { value: 'correction', label: 'Correction asked', icon: Pencil },
  { value: 'approved', label: 'Approved', icon: CheckCircle2 },
  { value: 'rejected', label: 'Rejected', icon: XCircle },
];
const FIELD_TYPES = [
  { value: 'text', label: 'Text' }, { value: 'textarea', label: 'Long text' }, { value: 'number', label: 'Number' }, { value: 'date', label: 'Date' },
  { value: 'select', label: 'Dropdown' }, { value: 'radio', label: 'Choice (radio)' }, { value: 'phone', label: 'Phone (+91)' }, { value: 'tel', label: 'Phone (plain)' },
  { value: 'email', label: 'Email' }, { value: 'checkbox', label: 'Checkbox' }, { value: 'agree', label: 'Declaration (I Agree)' }, { value: 'file', label: 'File upload' },
];
const WIDTHS = [{ value: '', label: 'Auto width' }, { value: 'third', label: 'One third' }, { value: 'half', label: 'Half' }, { value: 'full', label: 'Full row' }, { value: 'table', label: 'Table column' }];

/** Answers in form order, under their section headings; empty answers and uploads are left out. */
function answerRows(answers: Record<string, any>, fields: FormField[]) {
  const rows: { heading?: string; key?: string; label?: string; value?: string }[] = [];
  const done = new Set(['phone', 'email']);
  let sec = '';
  for (const f of fields) {
    done.add(f.key);
    const v = answers[f.key];
    if (f.type === 'file' || v == null || v === '' || v === false) continue;
    const s = f.section || f.step || '';
    if (s !== sec) { sec = s; if (s) rows.push({ heading: s }); }
    rows.push({ key: f.key, label: f.label, value: v === true ? 'Yes' : String(v) });
  }
  const rest = Object.entries(answers).filter(([k, v]) => !done.has(k) && v != null && v !== '');
  if (rest.length) rows.push({ heading: 'Other' }, ...rest.map(([k, v]) => ({ key: k, label: k, value: v === true ? 'Yes' : String(v) })));
  return rows;
}

function ApplicationView({ id, onClose, onChanged, fields, canReview, canRecord }) {
  const { data: a, loading, error, reload } = useFetch<any>(id ? `/applications/${id}` : null);
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState('');
  const [pay, setPay] = useState<any>(null);
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  const [showReview, setShowReview] = useState(false);
  const [missingRemarks, setMissingRemarks] = useState(false);
  useEffect(() => { setRemarks(a?.reviewRemarks || ''); }, [a?._id]); // eslint-disable-line react-hooks/exhaustive-deps
  const review = async (status) => {
    if (status !== 'approved' && !remarks.trim()) {
      setShowReview(true);
      setMissingRemarks(true);
      requestAnimationFrame(() => document.getElementById('review-remarks')?.focus());
      return;
    }
    setBusy(status);
    try {
      const { data } = await api.put(`/applications/${id}/review`, { status, remarks });
      if (status === 'correction') {
        window.dispatchEvent(new Event('notifications:changed'));
        const issues: string[] = [];
        if (!data.emailSent) issues.push('Email failed. Check the student email and mail settings.');
        if (!data.staffNotified) issues.push('Some staff notifications failed.');
        if (issues.length) toast('Correction saved. ' + issues.join(' '), 'error');
        else toast('Correction requested and email sent.');
      } else toast(`Application ${status}`);
      reload();
      onChanged();
    }
    catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  const record = async () => {
    setBusy('pay');
    try { await api.post(`/applications/${id}/record-payment`, pay); toast('Payment recorded'); setPay(null); reload(); onChanged(); } catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  return (
    <Modal open={!!id} onClose={onClose} centered title={a ? `${a.applicationNo || 'In progress'}: ${a.name}` : 'Application'}
      footer={canReview && a && a.status !== 'draft' && <>
        <Button size="sm" disabled={!!busy} variant="danger" onClick={() => review('rejected')} loading={busy === 'rejected'}>Reject</Button>
        <Button size="sm" disabled={!!busy} variant="secondary" onClick={() => review('correction')} loading={busy === 'correction'}>Ask for correction</Button>
        <Button size="sm" disabled={!!busy} onClick={() => review('approved')} loading={busy === 'approved'}>Approve</Button>
      </>}>
      {error ? <Empty title="Could not load application" action={<Button onClick={reload}>Retry</Button>} /> : loading || !a ? <Loading /> : (
        <div className="text-sm [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-primary-100 bg-primary-50 px-4 py-3">
            <StatusBadge status={a.status} />
            <strong>{[a.level, a.course].filter(Boolean).join(' / ')}</strong>
            {a.submittedAt && <span className="text-xs text-ink-soft sm:ml-auto">Submitted {fmtDateTime(a.submittedAt)}</span>}
          </div>
          <div className="sticky top-0 z-10 grid grid-cols-2 gap-1 border-b border-primary-100 bg-white p-2 text-xs md:hidden">
            {['Applicant details', 'Documents & review'].map((label, index) => (
              <button key={label} aria-pressed={showReview === !!index} onClick={e => {
                setShowReview(!!index);
                e.currentTarget.closest('[data-modal-body]')?.scrollTo(0, 0);
              }}
                className={`rounded-md px-1 py-2.5 font-medium ${showReview === !!index ? 'bg-primary text-white' : 'text-primary'}`}>{label}</button>
            ))}
          </div>
          <div className="md:grid md:grid-cols-[1.2fr_1fr]">
            <div className={`min-w-0 p-4 md:block md:max-h-[68dvh] md:overflow-y-auto md:p-5 ${showReview ? 'hidden' : ''}`}>
              <h3 className="mb-3 font-semibold">Applicant details</h3>
              <dl className="grid grid-cols-[minmax(0,40%)_minmax(0,1fr)] gap-x-3 gap-y-2">
                <dt className="text-ink-soft">Mobile</dt><dd>{a.phone}</dd>
                <dt className="text-ink-soft">Email</dt><dd>{a.email}</dd>
                {answerRows(a.answers || {}, fields).map((r, index) => (r.heading
                  ? <dt key={`h-${index}`} className="col-span-2 mt-2 rounded-md bg-primary-50 px-3 py-2 text-[13px] font-semibold text-primary">{r.heading}</dt>
                  : <Fragment key={r.key}><dt className="text-ink-soft">{r.label}</dt><dd className="whitespace-pre-wrap">{r.value}</dd></Fragment>))}
              </dl>
              {a.lead && <p className="mt-4 text-sm">Lead: <Link to={`/leads/${a.lead._id}`} className="text-primary-500 underline">{a.lead.name}</Link> · owner {a.lead.owner?.name || 'not assigned'} · {a.lead.source}</p>}
            </div>
            <div className={`min-w-0 space-y-3 bg-canvas p-3 md:block md:max-h-[68dvh] md:overflow-y-auto md:border-l md:border-primary-100 md:p-4 ${showReview ? '' : 'hidden'}`}>
              <div className="rounded-xl border border-primary-100 bg-white px-4">
                <h3 className="flex items-center justify-between py-3 font-semibold">Documents <Badge>{a.documents?.length || 0}</Badge></h3>
                {!a.documents?.length && <p className="pb-3 text-ink-soft">No documents uploaded</p>}
                {a.documents?.map((d, i) => {
                  const file = { url: `/applications/${id}/documents/${i}`, name: d.name, label: d.label || 'Document ' + (i + 1) };
                  return <div key={i} className="grid items-center gap-1 border-t border-primary-50 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{file.label}</p>
                      <p className="mt-0.5 truncate text-xs text-ink-soft" title={file.name}>{file.name}</p>
                    </div>
                    <div className="flex items-center gap-3 sm:flex-col sm:gap-0">
                      {/\.(pdf|png|jpe?g|webp|gif|txt)$/i.test(file.name) &&
                        <Button size="sm" variant="secondary" aria-label={`View ${file.label}`} onClick={() => setPreview(file)}><Eye size={14}/>View</Button>}
                      <PrivateFile url={file.url} name={file.name} className="py-1.5 text-[13px] text-primary-500 hover:underline">Download</PrivateFile>
                    </div>
                  </div>;
                })}
              </div>
              <div className="rounded-xl border border-primary-100 bg-white p-4">
                <h3 className="mb-2 font-semibold">Application fee</h3>
                <p className="text-sm">{inr(a.fee)} · {a.payment?.status === 'paid' ? <Badge tone="green">Paid</Badge> : <Badge tone="amber">{a.payment?.status === 'pending' ? 'Pending' : 'Not due'}</Badge>}</p>
                {a.payment?.status === 'paid' && <p className="mt-1 text-xs text-ink-faint">{a.payment.mode} · {a.payment.receiptNo} · {a.payment.txnId} · {fmtDateTime(a.payment.paidAt)}</p>}
                {canRecord && a.payment?.status !== 'paid' && a.fee > 0 && ['submitted', 'approved'].includes(a.status) && <Button size="sm" variant="secondary" className="mt-2" onClick={() => setPay({ mode: 'Cash', reference: '' })}>Record counter payment</Button>}
              </div>
              {canReview && a.status !== 'draft' && <Field label="Remarks to the student" hint="Required for rejection or correction. The student receives these remarks by email.">
                <Textarea id="review-remarks" rows={3} aria-invalid={missingRemarks} className={missingRemarks ? '!border-red-500' : ''} value={remarks}
                  onChange={(e) => { setRemarks(e.target.value); setMissingRemarks(false); }} />
                {missingRemarks && <span role="alert" className="text-xs text-red-700">Enter a reason for the student.</span>}
              </Field>}
              {a.reviewedBy && <p className="text-xs text-ink-faint">Last reviewed by {a.reviewedBy.name} on {fmtDateTime(a.reviewedAt)}</p>}
            </div>
          </div>
        </div>
      )}
      {preview && <DocumentPreview file={preview} onClose={() => setPreview(null)}/>}
      <Modal open={!!pay} onClose={() => setPay(null)} title="Record payment" footer={<><Button variant="secondary" onClick={() => setPay(null)}>Cancel</Button><Button onClick={record} loading={busy === 'pay'}>Record</Button></>}>
        {pay && <div className="space-y-4">
          <Field label="Mode"><Select value={pay.mode} onChange={(e) => setPay({ ...pay, mode: e.target.value })} options={['Cash', 'Cheque', 'DD', 'Bank transfer', 'UPI']} /></Field>
          <Field label="Reference"><Input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
        </div>}
      </Modal>
    </Modal>
  );
}

function FormSettings({ settings, draft, setDraft: setC }: {
  settings: ReturnType<typeof useLeadConfig>;
  draft: LeadConfig | null;
  setDraft: (value: LeadConfig | null) => void;
}) {
  const { config, loading, error, reload, setData } = settings;
  const c = draft || config;
  const [busy, setBusy] = useState(false);
  const [doc, setDoc] = useState('');
  const [openRow, setOpenRow] = useState(-1);
  const [search, setSearch] = useState('');
  const [step, setStep] = useState('');
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(config);
  const fields = c.formFields;
  const steps = [...new Set(fields.map(f => f.step).filter(Boolean))] as string[];
  const matches = (f: FormField) => (!step || f.step === step) &&
    [f.key, f.label, f.section, f.type, f.step].some(s => s?.toLowerCase().includes(search.trim().toLowerCase()));
  const resetFilters = () => { setSearch(''); setStep(''); };
  const addField = () => {
    let n = fields.length + 1;
    while (fields.some(f => f.key === 'field' + n)) n++;
    const last = fields[fields.length - 1];
    setC({ ...c, formFields: [...fields, { key: 'field' + n, label: 'New field', type: 'text', required: false, step: step || last?.step, section: step ? '' : last?.section || 'Other details' }] });
    resetFilters();
    setOpenRow(fields.length);
    requestAnimationFrame(() => document.getElementById('field-' + fields.length)?.scrollIntoView({ block: 'center' }));
  };
  if (error) return <Empty title="Could not load the form" action={<Button onClick={reload}>Retry</Button>}/>;
  if (loading || !settings.data) return <Loading />;
  const setField = (i: number, patch: Partial<FormField>) => setC({ ...c, formFields: c.formFields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const move = (i, d) => { const f = [...c.formFields]; [f[i], f[i + d]] = [f[i + d], f[i]]; setC({ ...c, formFields: f }); setOpenRow(i + d); };
  const setProg = (i, patch) => setC({ ...c, programs: c.programs.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const save = async () => {
    if (!c.formTitle.trim()) return toast('Enter a form title', 'error');
    if (c.programs.some(p => !p.course?.trim())) return toast('Enter a course for every program', 'error');
    if (![c.defaultFee, ...c.programs.map(p => p.fee)].every(n => Number.isFinite(n) && n >= 0)) return toast('Enter a valid fee of zero or more', 'error');
    const invalid = fields.findIndex((f, i) => !f.label.trim() || !f.key || fields.some((x, j) => j < i && x.key === f.key));
    if (invalid >= 0) {
      resetFilters();
      setOpenRow(invalid);
      requestAnimationFrame(() => document.getElementById('field-' + invalid)?.scrollIntoView({ block: 'center' }));
      return toast('Each field needs a label and a unique key', 'error');
    }
    setBusy(true);
    try {
      const { formTitle, formIntro, formOpen, formFields, requiredDocs, programs, defaultFee } = c;
      setData((await api.put('/leads/config', { formTitle, formIntro, formOpen, formFields: formFields.map(f => f.options ? { ...f, options: f.options.map(x => x.trim()).filter(Boolean) } : f), requiredDocs, programs, defaultFee })).data); setC(null); toast('Form saved');
    } catch (e) { errMsg(e); } finally { setBusy(false); }
  };
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4 [&_.panel>div:first-child]:flex-wrap [&_.field]:min-w-0">
      <div className="sticky top-14 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary-100 bg-white p-2 shadow-sm">
        <span role="status" className="px-2 text-sm">{dirty ? 'Unsaved changes' : 'Form settings saved'}</span>
        <div className="flex gap-2">
          {dirty && <Button variant="secondary" size="sm" onClick={() => {
            if (window.confirm('Discard all unsaved changes to this form?')) { setC(null); setDoc(''); resetFilters(); setOpenRow(-1); }
          }}>Discard</Button>}
          <Button size="sm" disabled={!dirty} onClick={save} loading={busy}><Save size={15}/>Save form</Button>
        </div>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[1fr_1.2fr]">
        <Card title="Application form" actions={<Badge tone={c.formOpen ? 'green' : 'grey'}>{c.formOpen ? 'Open' : 'Closed'}</Badge>}>
          <div className="space-y-4">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={c.formOpen} onChange={(e) => setC({ ...c, formOpen: e.target.checked })} />Accepting applications</label>
            <Field label="Title"><Input value={c.formTitle} onChange={(e) => setC({ ...c, formTitle: e.target.value })} /></Field>
            <Field label="Introduction"><Textarea rows={3} value={c.formIntro} onChange={(e) => setC({ ...c, formIntro: e.target.value })} /></Field>
            {/* <div>
              <p className="label">Extra documents the student must upload</p>
              <p className="mb-2 text-xs text-ink-faint">Only add documents that have no upload field below.</p>
              <div className="flex flex-wrap gap-2">
                {c.requiredDocs.map((d) => <span key={d} className="inline-flex items-center gap-1 rounded-md bg-primary-50 px-2 py-1 text-sm text-primary">{d}
                  <button onClick={() => setC({ ...c, requiredDocs: c.requiredDocs.filter((x) => x !== d) })} aria-label={`Remove ${d}`} className="-my-1 -mr-2 px-2.5 py-1 text-primary-300 hover:text-red-700">×</button></span>)}
              </div>
              <div className="mt-2 flex gap-2"><Input aria-label="Extra document" value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="e.g. Transfer certificate" />
                <Button variant="secondary" disabled={!doc.trim()} onClick={() => { setC({ ...c, requiredDocs: [...new Set([...c.requiredDocs, doc.trim()])] }); setDoc(''); }}>Add</Button></div>
            </div> */}
          </div>
        </Card>
        <Card title="Programs and fees" actions={<Button size="sm" variant="secondary" onClick={() => setC({ ...c, programs: [...c.programs, { level: 'UG', course: '', fee: c.defaultFee, active: true }] })}><Plus size={14} />Add program</Button>}>
          <div className="space-y-2">
            <div className="hidden grid-cols-[74px_1fr_100px_74px_28px] gap-2 text-xs font-medium text-ink-soft sm:grid">
              <span>Level</span><span>Course</span><span>Fee (₹)</span><span>Intake</span>
            </div>
            {c.programs.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-[74px_1fr_100px_74px_28px] sm:bg-transparent sm:p-0">
                <Input value={p.level || ''} onChange={(e) => setProg(i, { level: e.target.value })} placeholder="UG" aria-label="Program" />
                <Input className="col-span-2 sm:col-span-1" value={p.course || ''} onChange={(e) => setProg(i, { course: e.target.value })} placeholder="Course" aria-label="Course" />
                <label className="min-w-0"><span className="text-xs sm:hidden">Fee (₹)</span><Input type="number" min={0} value={Number.isNaN(p.fee) ? '' : p.fee} onChange={e => setProg(i, { fee: e.target.valueAsNumber })} aria-label="Fee" /></label>
                <label className="flex items-center gap-1 text-xs"><input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={p.active !== false} onChange={(e) => setProg(i, { active: e.target.checked  })} />{p.active !== false ? 'Open' : 'Closed'}</label>
                <button onClick={() => setC({ ...c, programs: c.programs.filter((_, j) => j !== i) })} className="p-2.5 text-ink-faint hover:text-red-700 lg:p-1" aria-label={`Remove ${p.course || "program"}`}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
          {/* <Field label="Default fee (₹) for unlisted programs" className="mt-4 border-t border-primary-100 pt-3"><Input className="max-w-40" type="number" min={0} value={Number.isNaN(c.defaultFee) ? '' : c.defaultFee} onChange={e => setC({ ...c, defaultFee: e.target.valueAsNumber })} /></Field> */}
        </Card>
      </div>
      <Card title={`Form fields (${fields.length})`} actions={<div className="flex flex-wrap gap-2">
        {/* {c.formTemplate && <Button size="sm" variant="secondary" onClick={() => {
          if (window.confirm('Replace all form fields with the standard 4-step admission form (Basic, Academic, Upload, Declaration)? The extra document list is cleared too. Nothing changes until you press Save form.')) { resetFilters(); setOpenRow(-1); setC({ ...c, formFields: c.formTemplate!.map(f => ({ ...f })), requiredDocs: [] }); }
        }}>Use standard admission form</Button>} */}
        <Button size="sm" onClick={addField}><Plus size={14}/>Add field</Button>
      </div>}>
        <div className="mb-3 flex flex-wrap gap-2">
          <Input type="search" className="sm:flex-1" aria-label="Find a field" placeholder="Find a field by label, key or section" value={search} onChange={e => { setSearch(e.target.value); setOpenRow(-1); }}/>
          <Select className="sm:!w-56" aria-label="Filter by step" placeholder="All steps" options={steps} value={step} onChange={e => { setStep(e.target.value); setOpenRow(-1); }}/>
          {(step || search) && <Button variant="ghost" onClick={resetFilters}>Clear</Button>}
        </div>
        <details className="mb-3 text-sm text-ink-soft">
          <summary className="cursor-pointer font-medium">How steps and field keys work</summary>
          <p className="mt-2">Students choose a course first. Steps group the fields, and sections add headings within a step. Keep firstName, middleName and lastName for the student’s name, phone for mobile and email for the read-only email address.</p>
        </details>
        {!fields.some(matches) && openRow < 0 && <p className="py-4 text-sm text-ink-soft">{fields.length ? 'No matching fields. Try a different step or search.' : 'Add your first field to get started.'}</p>}
        <div className="divide-y divide-primary-100">
          {fields.map((f, i) => (openRow === i || matches(f)) && (
            <div key={i} id={`field-${i}`} className="scroll-mt-40">
              <button className="grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-md px-2 py-3 text-left text-sm hover:bg-primary-50 md:grid-cols-[2fr_2fr_1fr_6rem_auto]"
                onClick={() => setOpenRow(openRow === i ? -1 : i)} aria-expanded={openRow === i}>
                <span className="font-medium">{f.label || 'Untitled field'}</span>
                <span className="col-start-1 text-xs text-ink-soft md:col-auto">{[f.step, f.section].filter(Boolean).join(' / ')}</span>
                <span className="text-xs text-ink-soft">{FIELD_TYPES.find(t => t.value === f.type)?.label || f.type}</span>
                <span className={`text-xs ${f.required ? 'font-medium text-teal-800' : 'text-ink-soft'}`}>{f.required ? 'Required' : 'Optional'}</span>
                <span className="col-start-2 row-start-1 md:col-auto md:row-auto">{openRow === i ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}</span>
              </button>
              {openRow === i && (
                <div className="mb-3 grid gap-3 rounded-xl border border-primary-100 bg-slate-50 p-3 md:grid-cols-3">
                  <Field label="Label"><Input value={f.label} onChange={e => setField(i, { label: e.target.value })}/></Field>
                  <Field label="Step"><Input value={f.step || ''} onChange={e => setField(i, { step: e.target.value })}/></Field>
                  <Field label="Section"><Input value={f.section || ''} onChange={e => setField(i, { section: e.target.value })}/></Field>
                  <Field label="Type"><Select value={f.type} options={FIELD_TYPES} onChange={e => setField(i, { type: e.target.value })}/></Field>
                  <Field label="Field key"><Input value={f.key} onChange={e => setField(i, { key: e.target.value.replace(/[^a-zA-Z0-9_]/g, '') })}/></Field>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.required} onChange={e => setField(i, { required: e.target.checked })}/>Required</label>
                  {['select', 'radio'].includes(f.type) && <Field label="Options (one per line)" className="md:col-span-3"><Textarea value={(f.options || []).join('\n')} onChange={e => setField(i, { options: e.target.value.split('\n') })}/></Field>}
                  <Field label="Width"><Select value={f.width || ''} onChange={(e) => setField(i, { width: e.target.value as FormField['width'] })} options={WIDTHS} /></Field>
                  <Field label="Placeholder"><Input value={f.placeholder || ''} onChange={(e) => setField(i, { placeholder: e.target.value })} /></Field>
                  <label className="flex items-center gap-1.5 self-end pb-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={!!f.newRow} onChange={(e) => setField(i, { newRow: e.target.checked })} />Start on a new row</label>
                  <Field label="Help text below the field" className="md:col-span-3"><Input value={f.hint || ''} onChange={(e) => setField(i, { hint: e.target.value })} placeholder={f.type === 'file' ? 'Leave empty to show the size and type limit' : ''} /></Field>
                  <Field label="Show only when field" hint="Hidden fields are not required"><Select value={f.showIfKey || ''} placeholder="Always show" onChange={(e) => setField(i, { showIfKey: e.target.value })}
                    options={c.formFields.filter((x, j) => j !== i && x.key).map((x) => ({ value: x.key, label: x.label.length > 40 ? `${x.label.slice(0, 37)}...` : x.label }))} /></Field>
                  {f.showIfKey && <Field label="has the answer"><Input value={f.showIfValue || ''} onChange={(e) => setField(i, { showIfValue: e.target.value })} placeholder="e.g. No" /></Field>}
                  {f.type === 'file' && <>
                    <Field label="Allowed file types" hint="e.g. .jpg,.png,.pdf (empty: any)"><Input value={f.accept || ''} onChange={(e) => setField(i, { accept: e.target.value.replace(/\s/g, '') })} /></Field>
                    <Field label="Size limit (MB)"><Input type="number" min={0.1} max={10} step={0.1} value={f.maxMB ?? ''} onChange={(e) => setField(i, { maxMB: e.target.value ? Number(e.target.value) : undefined })} /></Field>
                  </>}
                  <div className="flex flex-wrap gap-2 md:col-span-3">
                    <Button variant="secondary" size="sm" disabled={!i || !!search || !!step} onClick={() => move(i, -1)}><ArrowUp size={14}/>Move up</Button>
                    <Button variant="secondary" size="sm" disabled={i === fields.length - 1 || !!search || !!step} onClick={() => move(i, 1)}><ArrowDown size={14}/>Move down</Button>
                    <Button variant="danger" size="sm" onClick={() => {
                      if (!window.confirm(`Remove ${f.label} from the form?`)) return;
                      setC({ ...c, formFields: fields.filter((_, j) => j !== i) });
                      setOpenRow(-1);
                    }}><Trash2 size={14}/>Remove field</Button>
                    {(search || step) && <p className="w-full text-xs text-ink-soft">Clear filters to reorder fields.</p>}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>
    </fieldset>
  );
}

export default function FormDesk() {
  const { user } = useAuth();
  const { value, select, tabs } = useSectionTab('/formdesk');
  const canEditForm = tabs.some(([key]) => key === 'settings');
  const canReview = ['admin', 'manager'].includes(user.role);
  const tab = value === 'settings' ? 'settings' : 'applications';
  const status = value === 'all' ? '' : value === 'settings' ? 'submitted' : value;
  const [f, setF] = useState({ q: '', payment: '', from: '', to: '', range: '' });
  const params = { status, payment: f.payment, q: f.q.trim(), from: f.from, to: f.to };
  const { data, loading, error, reload } = useFetch<any>(tab === 'applications' ? '/applications' : null, params);
  const results = usePaged<any>(data?.items);
  const settings = useLeadConfig();
  const [draft, setDraft] = useState<LeadConfig | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const applyUrl = `${window.location.origin}/apply`;
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(applyUrl); toast('Apply link copied'); }
    catch { toast('Open the form to copy its address', 'error'); }
  };
  const filtered = !!(f.q || f.payment || f.from || f.to);
  const clear = () => setF({ q: '', payment: '', from: '', to: '', range: '' });

  return (
    <div className="space-y-4 [overflow-wrap:anywhere] [&_.panel]:rounded-xl [&_h2]:font-sans">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-sans text-xl font-semibold">Admission Forms</h1>
          <p className="mt-1 text-sm text-ink-soft">{tab === 'settings' ? 'Manage admissions, course fees and the fields students fill in.' : 'Review applications, check documents and track payments.'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={copyLink}><Copy size={15}/>Copy apply link</Button>
          <a href="/apply" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-[13px] font-medium text-white hover:bg-primary-700"><ExternalLink size={15}/>Open form</a>
        </div>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {canEditForm && <nav aria-label="Admission forms" className="inline-flex gap-1 rounded-xl border border-primary-100 bg-white p-1">
          {['applications', 'settings'].map(key => (
            <button key={key} aria-current={tab === key ? 'page' : undefined} onClick={() => { if (tab !== key) select(key === 'settings' ? key : 'submitted'); }}
              className={`flex items-center gap-1.5 rounded-lg px-2 py-2 text-[13px] font-medium sm:px-4 sm:text-sm ${tab === key ? 'bg-primary text-white' : 'hover:bg-primary-50'}`}>
              {key === 'settings' ? <><Settings2 size={15}/>Form and fees</> : <><Files size={15}/>Applications</>}
            </button>
          ))}
        </nav>}
        {tab === 'applications' && data && <p className="text-sm text-ink-soft">Total fees collected <strong className="mx-1 text-base text-emerald-800">{inr(data.collected)}</strong> · {data.paidCount} payments</p>}
      </div>
      {tab === 'settings' ? <FormSettings settings={settings} draft={draft} setDraft={setDraft}/> : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
            {STATUSES.map(s => <CountFilter key={s.value} label={s.label} icon={s.icon} selected={value === s.value}
              onSelect={() => select(s.value)} count={!data ? undefined : s.value === 'all'
                ? Object.values<number>(data.counts).reduce((sum, n) => sum + n, 0) : data.counts[s.value] || 0} />)}
          </div>
          <Card pad={false}>
            <div className="flex flex-wrap items-center gap-2 border-b border-primary-100 p-3">
              <div className="relative min-w-0 basis-full lg:flex-1">
                <Search size={16} className="absolute left-3 top-3 text-ink-soft"/>
                <Input type="search" aria-label="Search applications" className="!pl-9" placeholder="Name, email, phone or application no." value={f.q} onChange={e => setF({ ...f, q: e.target.value })}/>
              </div>
              <Select aria-label="Payment status" className="sm:!w-40" value={f.payment} onChange={e => setF({ ...f, payment: e.target.value })} placeholder="All payments" options={[{ value: 'paid', label: 'Paid' }, { value: 'pending', label: 'Pending' }, { value: 'none', label: 'Not due' }]}/>
              <DateFilter label="Submitted" from={f.from} to={f.to} range={f.range} onChange={dates => setF({ ...f, ...dates })}/>
              {filtered && <Button variant="ghost" size="sm" onClick={clear}>Clear</Button>}
              <div className="flex flex-wrap gap-2">
                {user.role === 'admin' && <DeletedItems base="/applications" title="Deleted applications" onRestored={reload} label={(a) => <><p className="font-medium">{a.name}</p><p className="text-xs text-ink-faint">{a.applicationNo}</p></>} name={(a) => a.name} />}
                <Button variant="secondary" onClick={() => download('/applications/export', params, 'applications').catch(errMsg)}><Download size={15}/>Export</Button>
              </div>
            </div>
            {error ? <Empty title="Could not load applications" action={<Button onClick={reload}>Retry</Button>}/> : loading ? <Loading/> :
              !results.total ? <Empty title={filtered ? 'No matching applications' : 'No applications in this group'} action={filtered && <Button onClick={clear}>Clear filters</Button>}/> :
              <>
                <div className="flex flex-wrap justify-between gap-2 bg-primary-50 px-4 py-2 text-xs text-ink-soft">
                  <span>{results.total === 2000 ? 'First 2,000 results' : `${results.total} application${results.total === 1 ? '' : 's'}`}</span>
                  <span>Newest submissions first</span>
                </div>
                <div className="divide-y divide-primary-100">
                  {results.items.map(a => (
                    <article key={a._id} className="grid items-center gap-3 px-4 py-3 text-sm sm:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1fr_0.85fr_auto]">
                      <div className="min-w-0">
                        <button className="mb-1 text-left font-semibold text-blue-700 hover:underline" onClick={() => setOpen(a._id)}>{a.name}</button>
                        <LeadContact phone={a.phone} email={a.email}/>
                      </div>
                      <div>
                        <p className="font-medium">{a.applicationNo || 'In progress'}</p>
                        <p className="mb-1 text-xs text-ink-soft">{fmtDate(a.submittedAt || a.createdAt)}</p>
                        <StatusBadge status={a.status}/>
                      </div>
                      <div>
                        <p className="font-medium">{[a.level, a.course].filter(Boolean).join(' / ') || 'No course'}</p>
                        <p className="text-xs text-ink-soft">Documents · {a.documents?.length || 0}</p>
                        <p className="text-xs text-ink-soft">Owner · {a.lead?.owner?.name || 'Unassigned'}</p>
                      </div>
                      <div>
                        <p className="mb-1 font-semibold">{inr(a.fee)}</p>
                        <Badge tone={a.payment?.status === 'paid' ? 'green' : a.payment?.status === 'pending' ? 'amber' : 'grey'}>
                          {a.payment?.status === 'paid' ? 'Paid' : a.payment?.status === 'pending' ? 'Payment pending' : 'Not due'}
                        </Badge>
                      </div>
                      <div className="flex gap-2 sm:col-span-2 xl:col-span-1">
                        <Button size="sm" onClick={() => setOpen(a._id)}>{canReview && a.status !== 'draft' ? 'Review' : 'View'}</Button>
                        {user.role === 'admin' && <Button size="sm" variant="secondary" aria-label={`Delete application for ${a.name}`} className="hover:text-red-700" onClick={async () => { if (window.confirm(`Delete the application of ${a.name}?`)) { try { await api.delete(`/applications/${a._id}`); reload(); } catch (e) { errMsg(e); } } }}><Trash2 size={13} /></Button>}
                      </div>
                    </article>
                  ))}
                </div>
                <Pagination paged={results}/>
              </>}
          </Card>
        </>
      )}
      {open && <ApplicationView id={open} onClose={() => setOpen(null)} onChanged={reload} fields={settings.config.formFields} canReview={canReview} canRecord={['admin', 'accounts'].includes(user.role)} />}
    </div>
  );
}
