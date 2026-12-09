import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Phone, MessageCircle, Mail, MessageSquare, Link2, PhoneCall, CalendarClock, StickyNote, ArrowRightLeft,
  UserPlus, FileText, RefreshCcw, PencilLine, CreditCard, CheckCircle2, Upload, Send, Trash2, FilePlus2,
} from 'lucide-react';
import api, { fileUrl } from '../../api';
import {
  useFetch, PageHeader, Card, Button, Modal, Field, Input, Textarea, Select, Loading, Empty, Badge, Tabs, StatusBadge, FilePicker,
  fmtDate, fmtDateTime, inr, toast, errMsg,
} from '../../components/ui';
import { useLeadConfig, useIsManager, StageBadge, CALL_OUTCOMES, waLink } from './shared';

const ICON = { created: UserPlus, reenquiry: RefreshCcw, assigned: UserPlus, stage: ArrowRightLeft, note: StickyNote, call: PhoneCall, email: Mail, sms: MessageSquare,
  whatsapp: MessageCircle, followup: CalendarClock, edit: PencilLine, application: FileText, payment: CreditCard, document: FileText };
const GROUPS = { all: null, comm: ['email', 'sms', 'whatsapp'], calls: ['call'], followups: ['followup'], notes: ['note'] };
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const inHours = (h: number) => localInput(new Date(Date.now() + h * 3600000));
const mins = (s?: number) => (s ? `${Math.floor(s / 60)}m ${s % 60}s` : '');

function Activity({ a, onDone }: { a: any; onDone: (a: any) => void }) {
  const Icon = ICON[a.type] || StickyNote;
  const open = a.type === 'followup' && !a.doneAt;
  const late = open && new Date(a.dueAt) < new Date();
  return (
    <li className="flex gap-3 py-3">
      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${late ? 'bg-red-50 text-red-700' : 'bg-primary-50 text-primary'}`}><Icon size={15} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-medium text-ink">{a.title}{a.type === 'followup' && <span className={`ml-2 text-sm font-normal ${late ? 'text-red-700' : 'text-ink-soft'}`}>due {fmtDateTime(a.dueAt)}</span>}</p>
          <span className="text-xs text-ink-faint">{fmtDateTime(a.createdAt)}{a.user?.name ? ` · ${a.user.name}` : ''}</span>
        </div>
        {a.body && <p className="mt-0.5 whitespace-pre-wrap text-sm text-ink-soft">{a.body}</p>}
        {a.type === 'call' && a.meta?.duration > 0 && <p className="text-xs text-ink-faint">Duration {mins(a.meta.duration)}</p>}
        {['email', 'sms'].includes(a.type) && a.meta?.status && <p className="text-xs text-ink-faint">To {a.meta.to} · {a.meta.status}{a.meta.error ? `: ${a.meta.error}` : ''}</p>}
        {a.type === 'stage' && a.meta?.from && <p className="text-xs text-ink-faint">From {a.meta.from}</p>}
        {a.type === 'followup' && a.doneAt && <p className="text-xs text-emerald-700">Done {fmtDateTime(a.doneAt)}{a.outcome ? `: ${a.outcome}` : ''}</p>}
        {open && <Button size="sm" variant="secondary" className="mt-1.5" onClick={() => onDone(a)}><CheckCircle2 size={14} />Mark done</Button>}
      </div>
    </li>
  );
}

function LeadDocuments({ lead, onChange }: { lead: any; onChange: () => void }) {
  const { data, loading, reload } = useFetch<any>(`/documents/lead/${lead._id}`);
  const templates = useFetch<any>('/documents/templates');
  const [files, setFiles] = useState<File[]>([]);
  const [tpl, setTpl] = useState('');
  const [busy, setBusy] = useState('');
  const upload = async () => {
    const fd = new FormData(); fd.append('folder', data.folder._id); files.forEach((f) => fd.append('files', f));
    setBusy('up');
    try { await api.post('/documents/files', fd); setFiles([]); toast('Uploaded'); reload(); onChange(); } catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  const generate = async () => {
    setBusy('gen');
    try { const { data: f } = await api.post('/documents/generate', { template: tpl, lead: lead._id }); toast(`${f.name} created`); reload(); onChange(); } catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  const email = async (f) => {
    if (!window.confirm(`Email "${f.name}" to ${lead.email}?`)) return;
    try { const { data: r } = await api.post(`/documents/files/${f._id}/email`, { lead: lead._id }); toast(r.message); onChange(); } catch (e) { errMsg(e); }
  };
  const remove = async (f) => {
    if (!window.confirm(`Delete "${f.name}"?`)) return;
    try { await api.delete(`/documents/files/${f._id}`); reload(); } catch (e) { errMsg(e); }
  };
  if (loading || !data) return <Loading />;
  return (
    <div className="space-y-5">
      {!data.files.length ? <Empty title="No documents yet" hint="Applicant uploads from Form Desk land here automatically." /> : (
        <ul className="divide-y divide-primary-50 rounded-md border border-primary-100">
          {data.files.map((f) => (
            <li key={f._id} className="flex flex-wrap items-center gap-3 px-3 py-2">
              <FileText size={16} className="shrink-0 text-primary-400" />
              <a href={fileUrl(f.path)} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-medium text-primary-500 hover:underline">{f.name}</a>
              <span className="text-xs text-ink-faint">{f.source === 'applicant' ? 'From applicant' : f.source === 'template' ? 'Generated' : f.uploadedBy?.name} · {fmtDate(f.createdAt)}</span>
              {lead.email && <Button size="sm" variant="ghost" onClick={() => email(f)}><Send size={13} />Email</Button>}
              <button className="p-1 text-ink-faint hover:text-red-700" onClick={() => remove(f)} aria-label={`Delete ${f.name}`}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <FilePicker label="Upload to this lead's folder" files={files} onChange={setFiles} />
          {files.length > 0 && <Button size="sm" className="mt-2" onClick={upload} loading={busy === 'up'}><Upload size={14} />Upload {files.length}</Button>}
        </div>
        <div>
          <span className="label">Create a letter (Word)</span>
          <div className="flex gap-2">
            <Select value={tpl} onChange={(e) => setTpl(e.target.value)} placeholder="Choose template" options={(templates.data?.items || []).map((t) => ({ value: t._id, label: t.name }))} />
            <Button variant="secondary" disabled={!tpl} loading={busy === 'gen'} onClick={generate}><FilePlus2 size={14} />Create</Button>
          </div>
          <p className="mt-1 text-xs text-ink-faint">Filled with this lead's name, course, application number and fee. Manage templates under Documents.</p>
        </div>
      </div>
    </div>
  );
}

export default function LeadDetails() {
  const { id } = useParams();
  const manager = useIsManager();
  const { config } = useLeadConfig();
  const { data, loading, error, reload } = useFetch<any>(`/leads/${id}`);
  const [panel, setPanel] = useState('stage');
  const [feed, setFeed] = useState('all');
  const [form, setForm] = useState<any>({});
  const [busy, setBusy] = useState('');
  const [edit, setEdit] = useState<any>(null);
  const [compose, setCompose] = useState<null | 'email' | 'sms' | 'whatsapp'>(null);
  const [msg, setMsg] = useState<any>({ subject: '', body: '' });
  const [doneOf, setDoneOf] = useState<any>(null);

  const lead = data?.lead;
  useEffect(() => {
    if (!lead) return;
    setForm({ stage: lead.stage, subStage: lead.subStage, remark: '', followUpAt: '', followUpTitle: 'Call back', outcome: 'Connected', duration: '', direction: 'outgoing', callBody: '',
      callStage: '', dueAt: inHours(24), fuTitle: 'Call back', fuBody: '', note: '' });
  }, [lead?._id, lead?.stage]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading && !data) return <Loading />;
  if (error || !lead) return <Empty title="Lead not found" hint={error || 'It may have been deleted or assigned to someone else.'} action={<Link to="/leads" className="text-primary-500 underline">Back to leads</Link>} />;

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const run = async (key: string, fn: () => Promise<any>, ok: string) => {
    setBusy(key);
    try { await fn(); toast(ok); reload(); return true; } catch (e) { errMsg(e); return false; } finally { setBusy(''); }
  };
  const stageDef = config.stages.find((s) => s.name === form.stage);
  const acts = (data.activities || []).filter((a) => !GROUPS[feed] || GROUPS[feed].includes(a.type));
  const openFollowUps = (data.activities || []).filter((a) => a.type === 'followup' && !a.doneAt);

  const saveStage = () => run('stage', () => api.put(`/leads/${id}/stage`, { stage: form.stage, subStage: form.subStage, remark: form.remark,
    followUpAt: form.followUpAt ? new Date(form.followUpAt).toISOString() : undefined, followUpTitle: form.followUpTitle }), 'Stage updated');
  const saveCall = async () => {
    const ok = await run('call', () => api.post(`/leads/${id}/activities`, { type: 'call', outcome: form.outcome, direction: form.direction,
      duration: Math.round(Number(form.duration || 0) * 60), body: form.callBody }), 'Call logged');
    if (ok) setForm({ ...form, callBody: '', duration: '' });
  };
  const saveFollowUp = () => run('fu', () => api.post(`/leads/${id}/followups`, { dueAt: new Date(form.dueAt).toISOString(), title: form.fuTitle, body: form.fuBody }), 'Follow-up scheduled');
  const saveNote = async () => { const ok = await run('note', () => api.post(`/leads/${id}/activities`, { type: 'note', body: form.note }), 'Note added'); if (ok) setForm({ ...form, note: '' }); };
  const markDone = () => run('done', () => api.put(`/leads/followups/${doneOf._id}`, { done: true, outcome: doneOf.outcome }), 'Follow-up done').then((ok) => ok && setDoneOf(null));
  const reassign = (owner) => run('owner', () => api.put(`/leads/${id}/owner`, { owner }), 'Lead owner changed');
  const appLink = async () => {
    setBusy('app');
    try {
      const { data: r } = await api.post(`/leads/${id}/application-link`);
      await navigator.clipboard?.writeText(r.link).catch(() => {});
      toast(r.emailed ? 'Application link emailed to the student and copied' : 'Application link copied. Paste it into WhatsApp or SMS');
      reload();
    } catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  const sendMsg = async () => {
    if (compose === 'whatsapp') {
      window.open(waLink(lead.phone, msg.body), '_blank', 'noopener');
      await run('msg', () => api.post(`/leads/${id}/activities`, { type: 'whatsapp', body: msg.body }), 'WhatsApp logged');
      setCompose(null); return;
    }
    const ok = await run('msg', () => api.post(`/leads/${id}/${compose}`, msg), compose === 'email' ? 'Email sent' : 'SMS sent');
    if (ok) setCompose(null);
  };
  const saveEdit = (e) => { e.preventDefault(); run('edit', () => api.put(`/leads/${id}`, edit), 'Details saved').then((ok) => ok && setEdit(null)); };

  const info = (label: string, value: any) => (value ? <div className="grid grid-cols-[110px_1fr] gap-2 py-1.5 text-sm"><dt className="text-ink-soft">{label}</dt><dd className="break-words">{value}</dd></div> : null);

  return (
    <>
      <Link to="/leads" className="mb-3 inline-flex items-center gap-1 text-sm text-primary-500 hover:underline"><ArrowLeft size={14} />Lead Manager</Link>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{lead.name}<StageBadge stage={lead.stage} config={config} /><span className="text-base font-normal text-ink-soft">{lead.subStage}</span></span>}
        subtitle={[lead.phone, lead.email, [lead.level, lead.course].filter(Boolean).join(' / ')].filter(Boolean).join(' · ')}
        actions={<>
          {lead.phone && <a href={`tel:${lead.phone}`} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-[14px] font-medium text-white hover:bg-primary-600"><Phone size={15} />Call</a>}
          {lead.phone && <Button variant="secondary" onClick={() => { setMsg({ body: `Hello ${lead.name}, ` }); setCompose('whatsapp'); }}><MessageCircle size={15} />WhatsApp</Button>}
          {lead.email && <Button variant="secondary" onClick={() => { setMsg({ subject: '', body: `Dear ${lead.name},\n\n` }); setCompose('email'); }}><Mail size={15} />Email</Button>}
          {lead.phone && <Button variant="secondary" onClick={() => { setMsg({ body: '' }); setCompose('sms'); }}><MessageSquare size={15} />SMS</Button>}
          <Button variant="sand" onClick={appLink} loading={busy === 'app'}><Link2 size={15} />{lead.application ? 'Resend apply link' : 'Send apply link'}</Button>
        </>} />

      <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
        <div className="space-y-6">
          <Card title="Profile" actions={<Button size="sm" variant="ghost" onClick={() => setEdit(Object.fromEntries(['name', 'phone', 'email', 'country', 'state', 'city', 'level', 'course', 'source', 'campaign'].map((k) => [k, lead[k] || ''])))}><PencilLine size={14} />Edit</Button>}>
            <dl className="divide-y divide-primary-50">
              {info('Mobile', lead.phone && <a className="text-primary-500 hover:underline" href={`tel:${lead.phone}`}>{lead.phone}</a>)}
              {info('Email', lead.email)}
              {info('Location', [lead.city, lead.state, lead.country].filter(Boolean).join(', '))}
              {info('Program', lead.level)}
              {info('Course', lead.course)}
            </dl>
          </Card>
          <Card title="Lead owner">
            <p className="font-medium">{lead.owner?.name || 'Not assigned'}</p>
            {lead.owner?.email && <p className="text-sm text-ink-soft">{lead.owner.email}</p>}
            {manager && (
              <div className="mt-3 flex gap-2">
                <Select aria-label="Change owner" value="" placeholder="Change owner…" onChange={(e) => e.target.value && reassign(e.target.value)}
                  options={[{ value: 'auto', label: 'Next in rotation' }, ...config.owners.filter((o) => o.user._id !== lead.owner?._id).map((o) => ({ value: o.user._id, label: o.user.name }))]} />
              </div>
            )}
          </Card>
          <Card title="Source">
            <dl className="divide-y divide-primary-50">
              {info('Publisher', lead.source)}
              {info('Channel', lead.medium)}
              {info('Campaign', lead.campaign)}
              {info('Form', lead.formName)}
              {info('Landing page', lead.landingPage)}
              {info('Registered', fmtDateTime(lead.createdAt))}
              {info('Enquiries', lead.enquiries > 1 ? `${lead.enquiries} (last ${fmtDateTime(lead.lastEnquiryAt)})` : '1')}
              {info('First contact', lead.firstContactAt ? fmtDateTime(lead.firstContactAt) : <span className="text-red-700">Not contacted yet</span>)}
              {lead.extra && Object.entries(lead.extra).slice(0, 12).map(([k, v]) => <div key={k}>{info(k, String(v))}</div>)}
            </dl>
          </Card>
          {data.application && (
            <Card title="Application">
              <dl className="divide-y divide-primary-50">
                {info('Number', data.application.applicationNo || 'Not submitted yet')}
                {info('Status', <StatusBadge status={data.application.status} />)}
                {info('Course', [data.application.level, data.application.course].filter(Boolean).join(' / '))}
                {info('Fee', inr(data.application.fee))}
                {info('Payment', <>{data.application.payment?.status === 'paid' ? <Badge tone="green">Paid</Badge> : <Badge tone="amber">{data.application.payment?.status === 'pending' ? 'Pending' : 'Not due yet'}</Badge>}
                  {data.application.payment?.receiptNo && <span className="ml-2 text-xs text-ink-faint">{data.application.payment.receiptNo}</span>}</>)}
                {info('Documents', data.application.documents?.length || 0)}
              </dl>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card pad={false}>
            <div className="px-5 pt-3">
              <Tabs value={panel} onChange={setPanel} tabs={[{ value: 'stage', label: 'Update stage' }, { value: 'call', label: 'Log call' }, { value: 'followup', label: `Follow-up${openFollowUps.length ? ` (${openFollowUps.length})` : ''}` }, { value: 'note', label: 'Note' }]} />
            </div>
            <div className="px-5 pb-5">
              {panel === 'stage' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Stage"><Select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value, subStage: config.stages.find((s) => s.name === e.target.value)?.subStages[0] || '' })} options={config.stages.map((s) => s.name)} /></Field>
                  <Field label="Sub stage"><Select value={form.subStage} onChange={set('subStage')} options={stageDef?.subStages || []} /></Field>
                  <Field label="Remark" className="sm:col-span-2" hint="Required. Shown in the Remark column."><Textarea rows={2} value={form.remark} onChange={set('remark')} /></Field>
                  {form.stage !== 'Closed' && <>
                    <Field label="Next follow-up (optional)"><Input type="datetime-local" value={form.followUpAt} onChange={set('followUpAt')} /></Field>
                    <Field label="Follow-up for"><Input value={form.followUpTitle} onChange={set('followUpTitle')} /></Field>
                  </>}
                  <div className="sm:col-span-2"><Button onClick={saveStage} loading={busy === 'stage'} disabled={!form.remark?.trim()}>Save stage</Button></div>
                </div>
              )}
              {panel === 'call' && (
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Outcome"><Select value={form.outcome} onChange={set('outcome')} options={CALL_OUTCOMES} /></Field>
                  <Field label="Direction"><Select value={form.direction} onChange={set('direction')} options={[{ value: 'outgoing', label: 'Outgoing' }, { value: 'incoming', label: 'Incoming' }]} /></Field>
                  <Field label="Duration (minutes)"><Input type="number" min={0} step="0.5" value={form.duration} onChange={set('duration')} /></Field>
                  <Field label="What was discussed" className="sm:col-span-3"><Textarea rows={2} value={form.callBody} onChange={set('callBody')} /></Field>
                  <div className="sm:col-span-3 flex flex-wrap items-center gap-3">
                    <Button onClick={saveCall} loading={busy === 'call'}>Save call</Button>
                    <span className="text-xs text-ink-faint">Then update the stage or set a follow-up.</span>
                  </div>
                </div>
              )}
              {panel === 'followup' && (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="When"><Input type="datetime-local" value={form.dueAt} onChange={set('dueAt')} /></Field>
                    <Field label="Type"><Select value={form.fuTitle} onChange={set('fuTitle')} options={['Call back', 'Send course details', 'Campus visit', 'Collect documents', 'Payment reminder', 'Meeting']} /></Field>
                    <div className="flex items-end gap-1">{[['2h', 2], ['Tomorrow', 24], ['3 days', 72]].map(([l, h]) => <Button key={l} size="sm" variant="ghost" onClick={() => setForm({ ...form, dueAt: inHours(Number(h)) })}>{l}</Button>)}</div>
                    <Field label="Notes" className="sm:col-span-3"><Input value={form.fuBody} onChange={set('fuBody')} /></Field>
                  </div>
                  <Button onClick={saveFollowUp} loading={busy === 'fu'}>Schedule follow-up</Button>
                  <p className="text-xs text-ink-faint">The owner gets a reminder 15 minutes before it is due.</p>
                </div>
              )}
              {panel === 'note' && (
                <div className="space-y-3">
                  <Textarea rows={3} value={form.note} onChange={set('note')} placeholder="Anything the team should know about this student" />
                  <Button onClick={saveNote} loading={busy === 'note'} disabled={!form.note?.trim()}>Add note</Button>
                </div>
              )}
            </div>
          </Card>

          <Card pad={false}>
            <div className="px-5 pt-3">
              <Tabs value={feed} onChange={setFeed} tabs={[{ value: 'all', label: 'Timeline' }, { value: 'comm', label: 'Communication' }, { value: 'calls', label: 'Call log' },
                { value: 'followups', label: 'Follow-ups' }, { value: 'notes', label: 'Notes' }, { value: 'docs', label: 'Documents' }]} />
            </div>
            <div className="px-5 pb-4">
              {feed === 'docs' ? <LeadDocuments lead={lead} onChange={reload} /> : !acts.length ? <Empty title="Nothing here yet" /> : (
                <ul className="divide-y divide-primary-50">{acts.map((a) => <Activity key={a._id} a={a} onDone={(x) => setDoneOf({ ...x, outcome: '' })} />)}</ul>
              )}
            </div>
          </Card>
        </div>
      </div>

      <Modal open={!!compose} onClose={() => setCompose(null)} title={compose === 'email' ? `Email ${lead.email}` : compose === 'sms' ? `SMS ${lead.phone}` : `WhatsApp ${lead.phone}`}
        footer={<><Button variant="secondary" onClick={() => setCompose(null)}>Cancel</Button><Button onClick={sendMsg} loading={busy === 'msg'} disabled={!msg.body?.trim() || (compose === 'email' && !msg.subject?.trim())}>
          {compose === 'whatsapp' ? 'Open WhatsApp and log' : 'Send'}</Button></>}>
        <div className="space-y-4">
          {compose === 'email' && !config.emailEnabled && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Email is not set up on the server yet (SMTP settings), so this cannot be sent.</p>}
          {compose === 'email' && <Field label="Subject"><Input value={msg.subject} onChange={(e) => setMsg({ ...msg, subject: e.target.value })} /></Field>}
          <Field label="Message" hint={compose === 'whatsapp' ? 'Opens WhatsApp with this text; the message is logged on the timeline.' : compose === 'sms' ? `${msg.body?.length || 0} characters` : undefined}>
            <Textarea rows={compose === 'email' ? 8 : 4} value={msg.body} onChange={(e) => setMsg({ ...msg, body: e.target.value })} />
          </Field>
        </div>
      </Modal>

      <Modal open={!!doneOf} onClose={() => setDoneOf(null)} title={doneOf ? `Done: ${doneOf.title}` : ''}
        footer={<><Button variant="secondary" onClick={() => setDoneOf(null)}>Cancel</Button><Button onClick={markDone} loading={busy === 'done'}>Mark done</Button></>}>
        <Field label="Outcome"><Input value={doneOf?.outcome || ''} onChange={(e) => setDoneOf({ ...doneOf, outcome: e.target.value })} placeholder="e.g. Shared fee structure, will visit Saturday" /></Field>
      </Modal>

      <Modal open={!!edit} onClose={() => setEdit(null)} title="Edit lead"
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button form="edit-lead" type="submit" loading={busy === 'edit'}>Save</Button></>}>
        {edit && (
          <form id="edit-lead" onSubmit={saveEdit} className="grid gap-4 sm:grid-cols-2">
            {[['name', 'Name'], ['phone', 'Mobile'], ['email', 'Email'], ['country', 'Country'], ['state', 'State'], ['city', 'City'], ['level', 'Program'], ['course', 'Course'], ['campaign', 'Campaign']].map(([k, l]) => (
              <Field key={k} label={l}><Input value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} required={k === 'name'} /></Field>
            ))}
            <Field label="Source"><Select value={edit.source} onChange={(e) => setEdit({ ...edit, source: e.target.value })} options={config.sources.includes(edit.source) ? config.sources : [edit.source, ...config.sources]} /></Field>
          </form>
        )}
      </Modal>
    </>
  );
}
