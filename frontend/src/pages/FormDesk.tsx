import { useSectionTab } from '../components/sectionTabs';
import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Download, ExternalLink, Plus, Trash2, ArrowUp, ArrowDown, ChevronDown, ChevronUp } from 'lucide-react';
import api, { download, fileUrl } from '../api';
import { useAuth } from '../context/AuthContext';
import {
  useFetch, PageHeader, Card, Table, Button, Modal, Field, Input, Textarea, Select, Tabs, Loading, Stat, StatusBadge, Badge,
  fmtDate, fmtDateTime, inr, toast, errMsg,
} from '../components/ui';
import { FilterBar, SearchBox, FilterSelect, DeletedItems } from '../components/listTools';
import { useLeadConfig, type LeadConfig, type FormField } from './leads/shared';

const STATUSES = [{ value: 'submitted', label: 'Submitted' }, { value: 'correction', label: 'Correction asked' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: 'draft', label: 'Draft' }, { value: '', label: 'All' }];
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
    rows.push({ key: f.key, label: f.label.length > 60 ? `${f.label.slice(0, 57)}...` : f.label, value: v === true ? 'Yes' : String(v) });
  }
  const rest = Object.entries(answers).filter(([k, v]) => !done.has(k) && v != null && v !== '');
  if (rest.length) rows.push({ heading: 'Other' }, ...rest.map(([k, v]) => ({ key: k, label: k, value: v === true ? 'Yes' : String(v) })));
  return rows;
}

function ApplicationView({ id, onClose, onChanged, fields, canReview, canRecord }) {
  const { data: a, loading, reload } = useFetch<any>(id ? `/applications/${id}` : null);
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState('');
  const [pay, setPay] = useState<any>(null);
  useEffect(() => { setRemarks(a?.reviewRemarks || ''); }, [a?._id]); // eslint-disable-line react-hooks/exhaustive-deps
  const review = async (status) => {
    setBusy(status);
    try { await api.put(`/applications/${id}/review`, { status, remarks }); toast(`Application ${status === 'correction' ? 'returned for correction' : status}`); reload(); onChanged(); }
    catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  const record = async () => {
    setBusy('pay');
    try { await api.post(`/applications/${id}/record-payment`, pay); toast('Payment recorded'); setPay(null); reload(); onChanged(); } catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  return (
    <Modal open={!!id} onClose={onClose} wide title={a ? `${a.applicationNo || 'Draft'}: ${a.name}` : 'Application'}
      footer={canReview && a && a.status !== 'draft' && <>
        <Button variant="danger" onClick={() => review('rejected')} loading={busy === 'rejected'}>Reject</Button>
        <Button variant="secondary" onClick={() => review('correction')} loading={busy === 'correction'}>Ask for correction</Button>
        <Button onClick={() => review('approved')} loading={busy === 'approved'}>Approve</Button>
      </>}>
      {loading || !a ? <Loading /> : (
        <div className="grid gap-6 md:grid-cols-[1.3fr_1fr]">
          <div>
            <dl className="grid grid-cols-[150px_1fr] gap-y-1.5 text-sm">
              <dt className="text-ink-soft">Status</dt><dd><StatusBadge status={a.status} /></dd>
              <dt className="text-ink-soft">Mobile</dt><dd>{a.phone}</dd>
              <dt className="text-ink-soft">Email</dt><dd>{a.email}</dd>
              <dt className="text-ink-soft">Program</dt><dd>{[a.level, a.course].filter(Boolean).join(' / ')}</dd>
              <dt className="text-ink-soft">Submitted</dt><dd>{fmtDateTime(a.submittedAt)}</dd>
              {answerRows(a.answers || {}, fields).map((r) => (r.heading
                ? <dt key={`h-${r.heading}`} className="col-span-2 mt-3 border-b border-primary-50 pb-1 text-xs font-semibold uppercase tracking-wide text-primary">{r.heading}</dt>
                : <Fragment key={r.key}><dt className="text-ink-soft">{r.label}</dt><dd className="break-words">{r.value}</dd></Fragment>))}
            </dl>
            {a.lead && <p className="mt-4 text-sm">Lead: <Link to={`/leads/${a.lead._id}`} className="text-primary-500 underline">{a.lead.name}</Link> · owner {a.lead.owner?.name || 'not assigned'} · {a.lead.source}</p>}
          </div>
          <div className="space-y-5">
            <div>
              <p className="label">Documents</p>
              {!a.documents?.length ? <p className="text-sm text-ink-faint">None uploaded</p> : (
                <ul className="space-y-1">{a.documents.map((d, i) => <li key={i}><a href={fileUrl(d.path)} target="_blank" rel="noreferrer" className="text-sm text-primary-500 hover:underline">{d.label}: {d.name}</a></li>)}</ul>
              )}
            </div>
            <div>
              <p className="label">Application fee</p>
              <p className="text-sm">{inr(a.fee)} · {a.payment?.status === 'paid' ? <Badge tone="green">Paid</Badge> : <Badge tone="amber">{a.payment?.status === 'pending' ? 'Pending' : 'Not due'}</Badge>}</p>
              {a.payment?.status === 'paid' && <p className="mt-1 text-xs text-ink-faint">{a.payment.mode} · {a.payment.receiptNo} · {a.payment.txnId} · {fmtDateTime(a.payment.paidAt)}</p>}
              {canRecord && a.payment?.status !== 'paid' && a.fee > 0 && a.status !== 'draft' && <Button size="sm" variant="secondary" className="mt-2" onClick={() => setPay({ mode: 'Cash', reference: '' })}>Record counter payment</Button>}
            </div>
            {canReview && a.status !== 'draft' && <Field label="Remarks to the student" hint="Required to reject or ask for a correction; emailed to the student."><Textarea rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field>}
            {a.reviewedBy && <p className="text-xs text-ink-faint">Last reviewed by {a.reviewedBy.name} on {fmtDateTime(a.reviewedAt)}</p>}
          </div>
        </div>
      )}
      <Modal open={!!pay} onClose={() => setPay(null)} title="Record payment" footer={<><Button variant="secondary" onClick={() => setPay(null)}>Cancel</Button><Button onClick={record} loading={busy === 'pay'}>Record</Button></>}>
        {pay && <div className="space-y-4">
          <Field label="Mode"><Select value={pay.mode} onChange={(e) => setPay({ ...pay, mode: e.target.value })} options={['Cash', 'Cheque', 'DD', 'Bank transfer', 'UPI']} /></Field>
          <Field label="Reference"><Input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
        </div>}
      </Modal>
    </Modal>
  );
}

function FormSettings() {
  const { config, loading, setData } = useLeadConfig();
  const [c, setC] = useState<LeadConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [doc, setDoc] = useState('');
  const [openRow, setOpenRow] = useState(-1);
  useEffect(() => { if (!loading) setC(config); }, [loading, config]);
  if (!c) return <Loading />;
  const setField = (i: number, patch: Partial<FormField>) => setC({ ...c, formFields: c.formFields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const move = (i, d) => { const f = [...c.formFields]; [f[i], f[i + d]] = [f[i + d], f[i]]; setC({ ...c, formFields: f }); };
  const setProg = (i, patch) => setC({ ...c, programs: c.programs.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const save = async () => {
    setBusy(true);
    try {
      const { formTitle, formIntro, formOpen, formFields, requiredDocs, programs, defaultFee } = c;
      setData((await api.put('/leads/config', { formTitle, formIntro, formOpen, formFields, requiredDocs, programs, defaultFee })).data); toast('Form saved');
    } catch (e) { errMsg(e); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Form">
          <div className="space-y-4">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={c.formOpen} onChange={(e) => setC({ ...c, formOpen: e.target.checked })} />Accepting applications</label>
            <Field label="Title"><Input value={c.formTitle} onChange={(e) => setC({ ...c, formTitle: e.target.value })} /></Field>
            <Field label="Introduction"><Textarea rows={3} value={c.formIntro} onChange={(e) => setC({ ...c, formIntro: e.target.value })} /></Field>
            <div>
              <p className="label">Extra documents the student must upload</p>
              <p className="mb-2 text-xs text-ink-faint">Besides the file upload fields below. Leave empty when the form uses file fields.</p>
              <div className="flex flex-wrap gap-2">
                {c.requiredDocs.map((d) => <span key={d} className="inline-flex items-center gap-1 rounded-md bg-primary-50 px-2 py-1 text-sm text-primary">{d}
                  <button onClick={() => setC({ ...c, requiredDocs: c.requiredDocs.filter((x) => x !== d) })} aria-label={`Remove ${d}`} className="text-primary-300 hover:text-red-700">×</button></span>)}
              </div>
              <div className="mt-2 flex gap-2"><Input value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="e.g. Transfer certificate" />
                <Button variant="secondary" disabled={!doc.trim()} onClick={() => { setC({ ...c, requiredDocs: [...new Set([...c.requiredDocs, doc.trim()])] }); setDoc(''); }}>Add</Button></div>
            </div>
          </div>
        </Card>
        <Card title="Programs and application fees" actions={<Button size="sm" variant="secondary" onClick={() => setC({ ...c, programs: [...c.programs, { level: 'UG', course: '', fee: c.defaultFee, active: true }] })}><Plus size={14} />Add</Button>}>
          <div className="space-y-2">
            {c.programs.map((p, i) => (
              <div key={i} className="grid grid-cols-[80px_1fr_110px_auto_auto] items-center gap-2">
                <Input value={p.level || ''} onChange={(e) => setProg(i, { level: e.target.value })} placeholder="UG" aria-label="Program" />
                <Input value={p.course || ''} onChange={(e) => setProg(i, { course: e.target.value })} placeholder="Course" aria-label="Course" />
                <Input type="number" min={0} value={p.fee} onChange={(e) => setProg(i, { fee: Number(e.target.value) })} aria-label="Fee" />
                <label className="flex items-center gap-1 text-xs"><input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={p.active !== false} onChange={(e) => setProg(i, { active: e.target.checked })} />Open</label>
                <button onClick={() => setC({ ...c, programs: c.programs.filter((_, j) => j !== i) })} className="p-1 text-ink-faint hover:text-red-700" aria-label="Remove program"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
          <Field label="Default fee (programs not listed)" className="mt-4 w-48"><Input type="number" min={0} value={c.defaultFee} onChange={(e) => setC({ ...c, defaultFee: Number(e.target.value) })} /></Field>
        </Card>
      </div>
      <Card title="Form fields" actions={<div className="flex gap-2">
        {c.formTemplate && <Button size="sm" variant="secondary" onClick={() => {
          if (window.confirm('Replace all form fields with the standard 4-step admission form (Basic, Academic, Upload, Declaration)? The extra document list is cleared too. Nothing changes until you press Save form.')) setC({ ...c, formFields: c.formTemplate!.map((f) => ({ ...f })), requiredDocs: [] });
        }}>Use standard admission form</Button>}
        <Button size="sm" variant="secondary" onClick={() => { setC({ ...c, formFields: [...c.formFields, { key: `field${c.formFields.length + 1}`, label: 'New field', type: 'text', required: false, step: c.formFields[c.formFields.length - 1]?.step, section: c.formFields[c.formFields.length - 1]?.section || 'Other details' }] }); setOpenRow(c.formFields.length); }}><Plus size={14} />Add field</Button>
      </div>}>
        <p className="mb-3 text-sm text-ink-soft">
          The course is always asked first. Fields are grouped into steps (the accordion panels), and into sections (sub-headings) inside a step.
          Special keys: <code>firstName</code>, <code>middleName</code>, <code>lastName</code> make up the student's name; <code>phone</code> is their mobile; <code>email</code> shows their email (read-only).
        </p>
        <div className="mb-1 hidden gap-2 px-2 text-xs font-medium text-ink-faint md:grid md:grid-cols-[1.6fr_1fr_1fr_130px_1fr_80px_auto]">
          <span>Label</span><span>Step</span><span>Section</span><span>Type</span><span>Key</span><span>Required</span><span />
        </div>
        <div className="space-y-2">
          {c.formFields.map((f, i) => (
            <div key={i} className="rounded-md border border-primary-100 p-2">
              <div className="grid gap-2 md:grid-cols-[1.6fr_1fr_1fr_130px_1fr_80px_auto] md:items-center">
                <Input value={f.label} onChange={(e) => setField(i, { label: e.target.value })} aria-label="Label" />
                <Input value={f.step || ''} onChange={(e) => setField(i, { step: e.target.value })} placeholder={f.section || 'Step'} aria-label="Step" />
                <Input value={f.section || ''} onChange={(e) => setField(i, { section: e.target.value })} placeholder="Section" aria-label="Section" />
                <Select value={f.type} onChange={(e) => setField(i, { type: e.target.value })} options={FIELD_TYPES} aria-label="Type" />
                <Input value={f.key} onChange={(e) => setField(i, { key: e.target.value.replace(/[^a-zA-Z0-9_]/g, '') })} aria-label="Key" title="Internal key (letters and numbers)" />
                <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={f.required} onChange={(e) => setField(i, { required: e.target.checked })} />Required</label>
                <div className="flex">
                  <button onClick={() => setOpenRow(openRow === i ? -1 : i)} className="p-1 text-ink-soft" aria-label="More options" aria-expanded={openRow === i}>{openRow === i ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</button>
                  <button disabled={i === 0} onClick={() => move(i, -1)} className="p-1 text-ink-faint disabled:opacity-30" aria-label="Move up"><ArrowUp size={14} /></button>
                  <button disabled={i === c.formFields.length - 1} onClick={() => move(i, 1)} className="p-1 text-ink-faint disabled:opacity-30" aria-label="Move down"><ArrowDown size={14} /></button>
                  <button onClick={() => setC({ ...c, formFields: c.formFields.filter((_, j) => j !== i) })} className="p-1 text-ink-faint hover:text-red-700" aria-label="Remove field"><Trash2 size={14} /></button>
                </div>
              </div>
              {openRow === i && (
                <div className="mt-3 grid gap-3 border-t border-primary-50 pt-3 md:grid-cols-3">
                  {['select', 'radio'].includes(f.type) && <Field label="Options (comma separated)" className="md:col-span-3"><Input value={(f.options || []).join(', ')} onChange={(e) => setField(i, { options: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></Field>}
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
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>
      <Button onClick={save} loading={busy}>Save form</Button>
    </div>
  );
}

export default function FormDesk() {
  const { user } = useAuth();
  const { value, select, tabs } = useSectionTab('/formdesk');
  const canEditForm = tabs.some(([key]) => key === 'settings');
  const canReview = ['admin', 'manager'].includes(user.role);
  const tab = value === 'settings' ? 'settings' : 'applications';
  const status = value === 'all' ? '' : value === 'settings' ? 'submitted' : value;
  const [f, setF] = useState({ q: '', payment: '' });
  const { data, loading, reload } = useFetch<any>('/applications', { status, ...(f.payment && { payment: f.payment }), ...(f.q && { q: f.q }) });
  const { config } = useLeadConfig();
  const [open, setOpen] = useState<string | null>(null);
  const applyUrl = `${window.location.origin}/apply`;

  return (
    <>
      <PageHeader title="Form Desk" subtitle="Online admission applications: review, approve and track fee payments."
        actions={<>
          <Button variant="secondary" onClick={() => navigator.clipboard?.writeText(applyUrl).then(() => toast('Apply link copied'))}><Copy size={15} />Copy apply link</Button>
          <a href="/apply" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-md bg-white px-4 py-2 text-[14px] font-medium text-primary ring-1 ring-primary-200 hover:bg-primary-50"><ExternalLink size={15} />Open form</a>
        </>} />
      <Tabs value={tab} onChange={next => { if (next !== tab) select(next === 'settings' ? next : 'submitted'); }} tabs={[{ value: 'applications', label: 'Applications' }, ...(canEditForm ? [{ value: 'settings', label: 'Form and fees' }] : [])]} />
      {tab === 'settings' ? <FormSettings /> : (
        <>
          {data && (
            <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
              <Stat label="Submitted" value={data.counts.submitted || 0} note="Waiting for review" />
              <Stat label="Approved" value={data.counts.approved || 0} />
              <Stat label="Correction asked" value={data.counts.correction || 0} />
              <Stat label="Drafts" value={data.counts.draft || 0} note="Started, not submitted" />
              <Stat label="Fees collected" value={inr(data.collected)} note={`${data.paidCount} payments`} />
            </div>
          )}
          <Tabs value={status} onChange={next => select(next || 'all')} tabs={STATUSES} />
          <Card pad={false}>
            <FilterBar>
              <SearchBox placeholder="Search name, email, mobile or application number" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
              <FilterSelect label="Payment" value={f.payment} onChange={(e) => setF({ ...f, payment: e.target.value })} placeholder="Any payment" options={[{ value: 'paid', label: 'Paid' }, { value: 'pending', label: 'Pending' }, { value: 'none', label: 'Not due' }]} />
              <div className="ml-auto flex gap-2">
                {user.role === 'admin' && <DeletedItems base="/applications" title="Deleted applications" onRestored={reload} label={(a) => <><p className="font-medium">{a.name}</p><p className="text-xs text-ink-faint">{a.applicationNo}</p></>} name={(a) => a.name} />}
                <Button variant="secondary" onClick={() => download('/applications/export', { status }, 'applications').catch(errMsg)}><Download size={15} />Export</Button>
              </div>
            </FilterBar>
            {loading ? <Loading /> : (
              <Table rows={data?.items} empty="No applications here" columns={[
                { label: 'Application', render: (a) => <><p className="font-medium">{a.applicationNo || 'Draft'}</p><p className="text-xs text-ink-faint">{fmtDate(a.submittedAt || a.createdAt)}</p></> },
                { label: 'Student', render: (a) => <><p className="font-medium">{a.name}</p><p className="text-xs text-ink-faint">{a.phone} · {a.email}</p></> },
                { label: 'Program', render: (a) => [a.level, a.course].filter(Boolean).join(' / ') || '-' },
                { label: 'Documents', render: (a) => a.documents?.length || 0 },
                { label: 'Fee', render: (a) => <>{inr(a.fee)}<p className="text-xs">{a.payment?.status === 'paid' ? <span className="text-emerald-700">Paid</span> : a.payment?.status === 'pending' ? <span className="text-amber-700">Pending</span> : <span className="text-ink-faint">Not due</span>}</p></> },
                { label: 'Status', render: (a) => <StatusBadge status={a.status} /> },
                { label: 'Lead owner', render: (a) => a.lead?.owner?.name || '-' },
                { label: '', className: 'text-right', render: (a) => <div className="flex justify-end gap-1">
                  <Button size="sm" onClick={() => setOpen(a._id)}>{canReview ? 'Review' : 'View'}</Button>
                  {user.role === 'admin' && <Button size="sm" variant="danger" onClick={async () => { if (window.confirm(`Delete the application of ${a.name}?`)) { try { await api.delete(`/applications/${a._id}`); reload(); } catch (e) { errMsg(e); } } }}><Trash2 size={13} /></Button>}
                </div> },
              ]} />
            )}
          </Card>
        </>
      )}
      <ApplicationView id={open} onClose={() => setOpen(null)} onChanged={reload} fields={config.formFields} canReview={canReview} canRecord={['admin', 'accounts'].includes(user.role)} />
    </>
  );
}
