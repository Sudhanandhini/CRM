import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Phone, MessageCircle, Mail, MessageSquare, Link2, CalendarClock, CalendarPlus, StickyNote, Shuffle, PencilLine, Upload, Send, Trash2, FilePlus2,
  FileText, ChevronLeft, ChevronRight, ChevronUp, ChevronDown, User, History, PhoneCall, FolderOpen, MoreHorizontal, Gauge, Copy, SlidersHorizontal, ArrowRightLeft, Info,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import api, { fileUrl } from '../../api';
import {
  useFetch, Button, Modal, Field, Input, Textarea, Select, Loading, Empty, Badge, StatusBadge, FilePicker,
  fmtDate, fmtDateTime, inr, toast, errMsg,
} from '../../components/ui';
import { useLeadConfig, useIsManager, CALL_OUTCOMES, waLink } from './shared';
import { MultiFilter, DateFilter, Menu, MenuItem } from './filterControls';
import { TimelineList, ACTION_GROUPS, COMM_TYPES, filterActs, leadScore, ScorePanel } from './leadTimeline';
import { PrefsModal, loadPrefs, savePrefs, ACTION_LABELS, TAB_LABELS, type Prefs } from './leadPrefs';

const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const inHours = (h: number) => localInput(new Date(Date.now() + h * 3600000));
const ageDays = (d?: string) => (d ? Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 864e5)) : 0);
/** Lead ids of the last Lead Manager page, for the previous / next arrows. */
export const NAV_KEY = 'vq_lead_nav';

/** Collapsible box of the left column ("Assignment Details", "Important Dates"…). */
function Side({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-lg bg-white shadow-panel">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-4 py-3 text-left" aria-expanded={open}>
        <span className="text-[15px] font-medium text-ink">{title}</span>{open ? <ChevronUp size={16} className="text-ink-soft" /> : <ChevronDown size={16} className="text-ink-soft" />}
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  );
}
const Item = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="mb-2.5 last:mb-0"><p className="text-[12px] text-ink-soft">{label}</p><div className="text-[14px] text-ink">{children}</div></div>
);
function StatGroup({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <div className="relative mt-4 rounded-md border border-primary-100 px-3 pb-2 pt-4">
      <span className="absolute -top-2.5 left-3 rounded-full bg-primary-50 px-2 text-[12px] text-ink-soft">{title}</span>
      {rows.map(([k, v]) => <div key={k} className="flex justify-between py-1 text-[13px]"><span className="text-ink-soft">{k}</span><span className="font-medium">{v}</span></div>)}
    </div>
  );
}
function SummaryCard({ value, label, color }: { value: ReactNode; label: string; color: string }) {
  return (
    <div className={`rounded-md border border-b-[3px] border-primary-100 bg-white px-4 py-4 text-center ${color}`}>
      <p className="text-[20px] font-medium text-ink">{value}</p><p className="mt-0.5 text-[13px] text-ink">{label}</p>
    </div>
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
  const nav = useNavigate();
  const manager = useIsManager();
  const { config } = useLeadConfig();
  const { data, loading, error, reload } = useFetch<any>(`/leads/${id}`);
  const [tab, setTab] = useState('timeline');
  useEffect(() => {
    const refresh = () => { if (!document.hidden && tab === 'timeline') reload(); };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [tab, reload]);
  const [actFilter, setActFilter] = useState('');
  const [range, setRange] = useState({ from: '', to: '', range: '' });
  const [commRange, setCommRange] = useState({ from: '', to: '', range: '' });
  const [form, setForm] = useState<any>({});
  const [busy, setBusy] = useState('');
  const [edit, setEdit] = useState<any>(null);
  const [stageOpen, setStageOpen] = useState(false);
  const [compose, setCompose] = useState<null | 'email' | 'sms' | 'whatsapp'>(null);
  const [msg, setMsg] = useState<any>({ subject: '', body: '' });
  const [doneOf, setDoneOf] = useState<any>(null);
  const { user } = useAuth();
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs(user._id));
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(false);

  const lead = data?.lead;
  useEffect(() => {
    if (!lead) return;
    setForm({ stage: lead.stage, subStage: lead.subStage, remark: '', followUpAt: '', followUpTitle: 'Call back', outcome: 'Connected', duration: '', direction: 'outgoing', callBody: '',
      dueAt: inHours(24), fuTitle: 'Call back', fuBody: '', note: '' });
  }, [lead?._id, lead?.stage]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading && !data) return <Loading />;
  if (error || !lead) return <Empty title="Lead not found" hint={error || 'It may have been deleted or assigned to someone else.'} action={<Link to="/leads" className="text-primary-500 underline">Back to leads</Link>} />;

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const run = async (key: string, fn: () => Promise<any>, ok: string) => {
    setBusy(key);
    try { await fn(); toast(ok); reload(); return true; } catch (e) { errMsg(e); return false; } finally { setBusy(''); }
  };
  const all: any[] = data.activities || [];
  const app = data.application;
  const stageDef = config.stages.find((s) => s.name === form.stage);
  const openFollowUps = all.filter((a) => a.type === 'followup' && !a.doneAt).sort((a, b) => +new Date(a.dueAt) - +new Date(b.dueAt));
  const count = (type: string, pred: (a: any) => boolean = () => true) => all.filter((a) => a.type === type && pred(a)).length;
  const sent = (a) => a.meta?.status !== 'failed';
  const score = leadScore(all);

  // Previous / next lead from the last Lead Manager list
  let ids: string[] = [];
  try { ids = JSON.parse(sessionStorage.getItem(NAV_KEY) || '[]'); } catch { /* */ }
  const pos = ids.indexOf(String(id));
  const go = (d: number) => { const t = ids[pos + d]; if (t) nav(`/leads/${t}`); };

  // Where the student is in the admission journey
  const appStatus = app?.status;
  const portal = data.portal;
  const verified = !!portal?.emailVerified;
  const check = (value: unknown) => portal && <span className={value ? 'text-emerald-600' : 'text-red-600'} title={value ? 'Verified' : 'Unverified'}>{value ? '\u2713' : '\u00d7'}</span>;
  const steps: [string, boolean][] = portal ? [
    ['Unverified', !verified], ['Verified', verified], ['Application Started', !!app],
    ['Payment Approved', app?.payment?.status === 'paid' || lead.payment === 'paid'],
    ['Application Submitted', !!app?.submittedAt],
  ] : [
    ['Registered', true],
    ['Contacted', !!lead.firstContactAt],
    ['Application Started', !!app],
    ['Application Submitted', !!app && appStatus !== 'draft'],
    ['Payment Approved', app?.payment?.status === 'paid' || lead.payment === 'paid'],
  ];

  const saveStage = () => run('stage', () => api.put(`/leads/${id}/stage`, { stage: form.stage, subStage: form.subStage, remark: form.remark,
    followUpAt: form.followUpAt ? new Date(form.followUpAt).toISOString() : undefined, followUpTitle: form.followUpTitle }), 'Stage updated').then((ok) => ok && setStageOpen(false));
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
  const openEdit = () => setEdit(Object.fromEntries(['name', 'phone', 'email', 'country', 'state', 'city', 'level', 'course', 'source', 'campaign'].map((k) => [k, lead[k] || ''])));

  const actBtn = 'inline-flex h-9 w-10 items-center justify-center rounded-md bg-blue-50 text-blue-700 hover:bg-blue-100';
  const TAB_ICONS = { details: User, timeline: History, calendar: CalendarClock, notes: StickyNote, comm: Mail, docs: FolderOpen, calls: PhoneCall };
  const TABS: [string, string, any][] = prefs.tabs.map((k) => [k, k === 'calendar' && openFollowUps.length ? `${TAB_LABELS[k]} (${openFollowUps.length})` : TAB_LABELS[k], TAB_ICONS[k]]);
  // Every action of the page, in one place: the side panel and the top bar show them in the user's order.
  const ACTIONS: Record<string, { icon: any; run: () => void; show: boolean }> = {
    stage: { icon: ArrowRightLeft, run: () => setStageOpen(true), show: true },
    event: { icon: CalendarPlus, run: () => setTab('calendar'), show: true },
    note: { icon: PencilLine, run: () => setTab('notes'), show: true },
    email: { icon: Mail, run: () => { setMsg({ subject: '', body: `Dear ${lead.name},\n\n` }); setCompose('email'); }, show: !!lead.email },
    call: { icon: Phone, run: () => { window.location.href = `tel:${lead.phone}`; }, show: !!lead.phone },
    whatsapp: { icon: MessageCircle, run: () => { setMsg({ body: `Hello ${lead.name}, ` }); setCompose('whatsapp'); }, show: !!lead.phone },
    sms: { icon: MessageSquare, run: () => { setMsg({ body: '' }); setCompose('sms'); }, show: !!lead.phone },
    logcall: { icon: PhoneCall, run: () => setTab('calls'), show: true },
    reassign: { icon: Shuffle, run: () => setReassignOpen(true), show: manager },
    applink: { icon: Link2, run: () => appLink(), show: true },
    edit: { icon: FileText, run: () => openEdit(), show: true },
  };
  const label = (k: string) => (k === 'applink' ? (lead.application ? 'Resend apply link' : 'Send apply link') : ACTION_LABELS[k]);
  const sideActs = prefs.side.filter((k) => ACTIONS[k]?.show);
  const headActs = prefs.head.filter((k) => ACTIONS[k]?.show);
  const timeline = filterActs(all, actFilter, range.from, range.to);
  const comm = filterActs(all.filter((a) => COMM_TYPES.includes(a.type)), '', commRange.from, commRange.to);
  const emails = all.filter((a) => a.type === 'email');
  const sms = all.filter((a) => a.type === 'sms');
  const info = (label: string, value: any) => (value ? <div className="py-1.5"><p className="text-[12px] text-ink-soft">{label}</p><div className="break-words text-[14px]">{value}</div></div> : null);
  const h2 = 'font-sans text-[18px] font-medium text-ink';

  return (
    <>
      {/* Title bar */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="font-sans text-[22px] font-medium text-ink">Lead Details</h1>
        <div className="flex gap-1">
          <button type="button" disabled={pos <= 0} onClick={() => go(-1)} className="rounded-md border border-primary-100 bg-white p-1.5 disabled:opacity-40" aria-label="Previous lead" title="Previous lead"><ChevronLeft size={16} /></button>
          <button type="button" disabled={pos < 0 || pos >= ids.length - 1} onClick={() => go(1)} className="rounded-md border border-primary-100 bg-white p-1.5 disabled:opacity-40" aria-label="Next lead" title="Next lead"><ChevronRight size={16} /></button>
        </div>
        <button type="button" onClick={() => setPrefsOpen(true)} className="relative rounded-md bg-blue-50 p-2 text-blue-600 ring-1 ring-blue-200 hover:bg-blue-100" aria-label="Customize preference" title="Customize tabs, actions and cards">
          <SlidersHorizontal size={16} /><span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-blue-600 ring-2 ring-white" />
        </button>
        <Link to="/leads" className="text-sm text-blue-600 hover:underline">Back to Lead Manager</Link>
        <div className="ml-auto flex gap-2">
          {headActs.map((k) => { const A = ACTIONS[k]; return <Button key={k} variant="secondary" onClick={A.run} loading={k === 'applink' && busy === 'app'}><A.icon size={15} />{label(k)}</Button>; })}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[340px_1fr]">
        {/* ---------- left column ---------- */}
        <aside className="space-y-3">
          {prefs.cards.map((k) => <div key={k}>{({
            profile: (
          <section className="rounded-lg bg-white p-4 shadow-panel">
            <div className="flex gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[16px] font-semibold text-blue-700">{lead.name.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase()}</span>
              <div className="min-w-0 text-[13px] leading-snug">
                <p className="truncate text-[16px] font-semibold uppercase text-ink">{lead.name}</p>
                <p className="text-ink-soft">Lead Stage: <button type="button" onClick={() => setStageOpen(true)} className="text-blue-600 hover:underline">{lead.stage} <PencilLine size={12} className="inline" /></button></p>
                {lead.subStage && lead.subStage !== 'NA' && <p className="text-ink-soft">Lead Sub Stage: <span className="text-ink">{lead.subStage}</span></p>}
                <p className="text-ink-soft">Application Stage: <span className="text-blue-600">{app ? ({ draft: 'Started', submitted: 'Submitted', correction: 'Correction asked', approved: 'Approved', rejected: 'Rejected' }[appStatus] || appStatus) : 'Not started'}</span></p>
              </div>
            </div>
            <div className="mt-3 space-y-1 text-[14px]">
              {lead.email && <p className="flex items-center gap-2 break-all"><Mail size={14} className="shrink-0 text-ink-soft" />{lead.email}{check(portal?.emailVerified)}</p>}
              {lead.phone && <p className="flex items-center gap-2"><MessageCircle size={14} className="shrink-0 text-emerald-600" /><a href={`tel:${lead.phone}`} className="hover:underline">{lead.phone}</a>
                <button type="button" onClick={() => navigator.clipboard?.writeText(lead.phone).then(() => toast('Mobile number copied'))} className="text-ink-faint hover:text-ink" aria-label="Copy mobile"><Copy size={13} /></button></p>}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {sideActs.slice(0, 5).map((k) => { const A = ACTIONS[k]; return <button key={k} type="button" className={actBtn} onClick={A.run} title={label(k)} aria-label={label(k)}><A.icon size={16} /></button>; })}
              {sideActs.length > 5 && (
                <Menu button={(t) => <button type="button" onClick={t} className={`${actBtn} !bg-white ring-1 ring-primary-100`} title="More" aria-label="More actions"><MoreHorizontal size={16} /></button>}>
                  {(close) => sideActs.slice(5).map((k) => { const A = ACTIONS[k]; return <MenuItem key={k} onClick={() => { close(); A.run(); }}><A.icon size={14} />{label(k)}</MenuItem>; })}
                </Menu>
              )}
            </div>
          </section>
            ),
            score: (
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-white p-3 text-center shadow-panel">
              <Gauge size={20} className="mx-auto text-blue-600" />
              <p className="mt-1 text-[12px] text-ink-soft">Lead Strength</p>
              <p className="text-[13px] font-medium">{score >= 30 ? 'Strong' : score >= 12 ? 'Medium' : 'Weak'}</p>
            </div>
            <div className="relative">
              <button type="button" onClick={() => setScoreOpen(!scoreOpen)} aria-expanded={scoreOpen} title="See how the score is made up"
                className="relative h-full w-full overflow-hidden rounded-lg bg-white p-3 text-center shadow-panel hover:ring-1 hover:ring-blue-200">
                <p className="text-[24px] font-medium leading-tight text-ink">{score}</p>
                <p className="flex items-center justify-center gap-1 text-[12px] text-ink-soft"><Info size={12} />Lead Score</p>
                <span className="absolute bottom-0 right-0 h-7 w-7 bg-blue-200 [clip-path:polygon(100%_0,100%_100%,0_100%)]" aria-hidden />
                <ChevronRight size={12} className="absolute bottom-0.5 right-0.5 text-white" aria-hidden />
              </button>
              {scoreOpen && <>
                <div className="fixed inset-0 z-40" onClick={() => setScoreOpen(false)} aria-hidden />
                <div className="absolute left-0 top-full z-50 mt-2 xl:-left-[50%]"><ScorePanel acts={all} /></div>
              </>}
            </div>
          </div>
            ),
            assignment: (
          <Side title="Assignment Details" defaultOpen={!prefs.collapsed.includes('assignment')}>
            <Item label="Assigned Owner">{lead.owner?.name || <span className="text-ink-faint">Not assigned</span>}</Item>
            <Item label="Lead Source">{lead.source}</Item>
            {lead.campaign && <Item label="Campaign"><span className="break-all">{lead.campaign}</span></Item>}
          </Side>
            ),
            dates: (
          <Side title="Important Dates" defaultOpen={!prefs.collapsed.includes('dates')}>
            <Item label="Upcoming Followup">{openFollowUps[0] ? <span className={new Date(openFollowUps[0].dueAt) < new Date() ? 'text-red-700' : ''}>{fmtDateTime(openFollowUps[0].dueAt)}</span> : 'NA'}</Item>
            <Item label="Last Active">{lead.lastActivityAt ? fmtDateTime(lead.lastActivityAt) : 'NA'}</Item>
            <Item label="First Contact">{lead.firstContactAt ? fmtDateTime(lead.firstContactAt) : <span className="text-red-700">Not contacted yet</span>}</Item>
            <Item label="Lead Added On">{fmtDateTime(lead.createdAt)} <span className="ml-1 rounded bg-blue-100 px-1.5 text-[11px] text-blue-700">{ageDays(lead.createdAt)}d</span></Item>
          </Side>
            ),
            engagement: (
          <Side title="Engagement Stats" defaultOpen={!prefs.collapsed.includes('engagement')}>
            <StatGroup title="Communication Status" rows={[['Email Sent', count('email', sent)], ['SMS Sent', count('sms', sent)], ['Whatsapp Sent', count('whatsapp')]]} />
            <StatGroup title="Telephony Status" rows={[['Inbound Call', count('call', (a) => a.meta?.direction === 'incoming')], ['Outbound Call', count('call', (a) => a.meta?.direction !== 'incoming')], ['Connected', count('call', (a) => a.meta?.outcome === 'Connected')]]} />
          </Side>
            ),
          } as Record<string, ReactNode>)[k]}</div>)}
        </aside>

        {/* ---------- right column ---------- */}
        <div className="min-w-0 space-y-3">
          <div className="flex gap-1 overflow-x-auto rounded-lg bg-white p-2 shadow-panel">
            {steps.map(([label, done], i) => (
              <div key={label} className={`flex min-w-[150px] flex-1 items-center justify-center px-4 py-2 text-[14px] ${done ? 'bg-emerald-50 text-emerald-700' : 'bg-canvas text-ink-soft'} ${i === 0 ? 'rounded-l-full' : ''} ${i === steps.length - 1 ? 'rounded-r-full' : ''}`}
                style={i < steps.length - 1 ? { clipPath: 'polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%)' } : undefined}>
                {label}
              </div>
            ))}
          </div>

          <div className="rounded-lg bg-white shadow-panel">
            <nav className="flex overflow-x-auto border-b border-primary-50 px-3" role="tablist">
              {TABS.map(([v, label, Icon]) => (
                <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)}
                  className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-3 text-[14.5px] ${tab === v ? 'border-blue-600 font-medium text-blue-700' : 'border-transparent text-ink-soft hover:text-ink'}`}>
                  <Icon size={15} />{label}
                </button>
              ))}
            </nav>

            <div className="p-5">
              {tab === 'timeline' && <>
                <div className="mb-5 flex flex-wrap items-center gap-3">
                  <h2 className={h2}>Timeline</h2>
                  <div className="ml-auto flex flex-wrap gap-3 pt-2">
                    <MultiFilter label="Select Action" value={actFilter} options={ACTION_GROUPS.map((g) => ({ value: g.value, label: g.label }))} onChange={setActFilter} />
                    <DateFilter label="Select Date" from={range.from} to={range.to} range={range.range} onChange={setRange} />
                  </div>
                </div>
                <TimelineList acts={timeline} lead={lead} onDone={(x) => setDoneOf({ ...x, outcome: '' })} empty={actFilter || range.from || range.to ? 'Nothing matches these filters' : 'Nothing here yet'} />
              </>}

              {tab === 'comm' && <>
                <h2 className={`${h2} mb-4`}>Communication Log</h2>
                <p className="mb-2 text-[14px] font-medium text-ink-soft">Email Summary</p>
                <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
                  <SummaryCard value={emails.filter(sent).length} label="Email Sent" color="border-b-emerald-500" />
                  <SummaryCard value={emails.filter((a) => a.meta?.status === 'failed').length} label="Email Failed" color="border-b-red-500" />
                  <SummaryCard value={emails.filter((a) => !a.user).length} label="Automatic" color="border-b-purple-500" />
                  <SummaryCard value={emails.filter((a) => a.user).length} label="Sent by Team" color="border-b-amber-500" />
                </div>
                <p className="mb-2 text-[14px] font-medium text-ink-soft">SMS Summary</p>
                <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
                  <SummaryCard value={sms.filter(sent).length} label="SMS Sent" color="border-b-emerald-500" />
                  <SummaryCard value={sms.filter((a) => a.meta?.status === 'failed').length} label="SMS Failed" color="border-b-red-500" />
                </div>
                <p className="mb-2 text-[14px] font-medium text-ink-soft">Whatsapp Summary</p>
                <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
                  <SummaryCard value={count('whatsapp')} label="Whatsapp Sent" color="border-b-emerald-500" />
                </div>
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <p className="text-[15px] font-medium text-ink">Communication Log</p>
                  <div className="ml-auto pt-2"><DateFilter label="Select Date" from={commRange.from} to={commRange.to} range={commRange.range} onChange={setCommRange} /></div>
                </div>
                <TimelineList acts={comm} lead={lead} empty="No emails, SMS or WhatsApp messages yet" />
              </>}

              {tab === 'calls' && <>
                <h2 className={`${h2} mb-4`}>Call Logs</h2>
                <div className="mb-5 grid gap-4 rounded-md border border-primary-100 p-4 sm:grid-cols-3">
                  <Field label="Outcome"><Select value={form.outcome} onChange={set('outcome')} options={CALL_OUTCOMES} /></Field>
                  <Field label="Direction"><Select value={form.direction} onChange={set('direction')} options={[{ value: 'outgoing', label: 'Outgoing' }, { value: 'incoming', label: 'Incoming' }]} /></Field>
                  <Field label="Duration (minutes)"><Input type="number" min={0} step="0.5" value={form.duration} onChange={set('duration')} /></Field>
                  <Field label="What was discussed" className="sm:col-span-3"><Textarea rows={2} value={form.callBody} onChange={set('callBody')} /></Field>
                  <div className="flex flex-wrap items-center gap-3 sm:col-span-3"><Button onClick={saveCall} loading={busy === 'call'}>Save call</Button><span className="text-xs text-ink-faint">Then update the stage or set a follow-up.</span></div>
                </div>
                <TimelineList acts={all.filter((a) => a.type === 'call')} lead={lead} empty="No calls logged yet" />
              </>}

              {tab === 'calendar' && <>
                <h2 className={`${h2} mb-4`}>Follow-ups</h2>
                <div className="mb-5 space-y-4 rounded-md border border-primary-100 p-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="When"><Input type="datetime-local" value={form.dueAt} onChange={set('dueAt')} /></Field>
                    <Field label="Type"><Select value={form.fuTitle} onChange={set('fuTitle')} options={['Call back', 'Send course details', 'Campus visit', 'Collect documents', 'Payment reminder', 'Meeting']} /></Field>
                    <div className="flex items-end gap-1">{[['2h', 2], ['Tomorrow', 24], ['3 days', 72]].map(([l, h]) => <Button key={l} size="sm" variant="ghost" onClick={() => setForm({ ...form, dueAt: inHours(Number(h)) })}>{l}</Button>)}</div>
                    <Field label="Notes" className="sm:col-span-3"><Input value={form.fuBody} onChange={set('fuBody')} /></Field>
                  </div>
                  <Button onClick={saveFollowUp} loading={busy === 'fu'}>Schedule follow-up</Button>
                  <p className="text-xs text-ink-faint">The owner gets a reminder 15 minutes before it is due.</p>
                </div>
                <TimelineList acts={all.filter((a) => a.type === 'followup')} lead={lead} onDone={(x) => setDoneOf({ ...x, outcome: '' })} empty="No follow-ups scheduled" />
              </>}

              {tab === 'notes' && <>
                <h2 className={`${h2} mb-4`}>Notes</h2>
                <div className="mb-5 space-y-3">
                  <Textarea rows={3} value={form.note} onChange={set('note')} placeholder="Anything the team should know about this student" />
                  <Button onClick={saveNote} loading={busy === 'note'} disabled={!form.note?.trim()}>Add note</Button>
                </div>
                <TimelineList acts={all.filter((a) => a.type === 'note')} lead={lead} empty="No notes yet" />
              </>}

              {tab === 'docs' && <LeadDocuments lead={lead} onChange={reload} />}

              {tab === 'details' && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <h2 className={h2}>Lead Details</h2>
                    <div className="flex gap-2"><Button variant="secondary" size="sm" onClick={() => setStageOpen(true)}>Change stage</Button><Button variant="secondary" size="sm" onClick={openEdit}><PencilLine size={14} />Edit</Button></div>
                  </div>
                  <div className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
                    {info('Registered Name', lead.name)}{info('Registered Mobile', lead.phone)}{info('Registered Email', lead.email)}
                    {info('Country', lead.country)}{info('State', lead.state)}{info('City', lead.city)}
                    {info('Program', lead.level)}{info('Course', lead.course)}{info('Lead Stage', `${lead.stage} / ${lead.subStage || 'NA'}`)}
                    {info('Publisher', lead.source)}{info('Traffic Channel', lead.medium)}{info('Campaign', lead.campaign)}
                    {info('Form', lead.formName)}{info('Landing Page', lead.landingPage)}{info('Remark', lead.remark)}
                    {info('Registered On', fmtDateTime(lead.createdAt))}{info('Enquiries', lead.enquiries > 1 ? `${lead.enquiries} (last ${fmtDateTime(lead.lastEnquiryAt)})` : '1')}
                    {lead.extra && Object.entries(lead.extra).slice(0, 15).map(([k, v]) => <div key={k}>{info(k, String(v))}</div>)}
                  </div>
                  {app && (
                    <div>
                      <p className="mb-2 text-[15px] font-medium text-ink">Application</p>
                      <div className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
                        {info('Number', app.applicationNo || 'Not submitted yet')}{info('Status', <StatusBadge status={app.status} />)}
                        {info('Course', [app.level, app.course].filter(Boolean).join(' / '))}{info('Fee', inr(app.fee))}
                        {info('Payment', <>{app.payment?.status === 'paid' ? <Badge tone="green">Paid</Badge> : <Badge tone="amber">{app.payment?.status === 'pending' ? 'Pending' : 'Not due yet'}</Badge>}
                          {app.payment?.receiptNo && <span className="ml-2 text-xs text-ink-faint">{app.payment.receiptNo}</span>}</>)}
                        {info('Documents', String(app.documents?.length || 0))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <PrefsModal open={prefsOpen} prefs={prefs} canReassign={manager} onClose={() => setPrefsOpen(false)}
        onSave={(p) => { setPrefs(p); savePrefs(user._id, p); if (!p.tabs.includes(tab)) setTab(p.tabs[0]); setPrefsOpen(false); toast('Preferences saved'); }} />

      <Modal open={reassignOpen} onClose={() => setReassignOpen(false)} title="Re-assign lead"
        footer={<Button variant="secondary" onClick={() => setReassignOpen(false)}>Close</Button>}>
        <p className="mb-3 text-sm text-ink-soft">Now with <b className="text-ink">{lead.owner?.name || 'nobody'}</b>. Choose the new owner:</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="secondary" loading={busy === 'owner'} onClick={() => reassign('auto').then((ok) => ok && setReassignOpen(false))}><Shuffle size={14} />Next in rotation</Button>
          {config.owners.filter((o) => o.user._id !== lead.owner?._id).map((o) => (
            <Button key={o.user._id} variant="secondary" disabled={busy === 'owner'} onClick={() => reassign(o.user._id).then((ok) => ok && setReassignOpen(false))}>{o.user.name}{!o.active && ' (on leave)'}</Button>
          ))}
        </div>
      </Modal>

      <Modal open={stageOpen} onClose={() => setStageOpen(false)} title="Change lead stage"
        footer={<><Button variant="secondary" onClick={() => setStageOpen(false)}>Cancel</Button><Button onClick={saveStage} loading={busy === 'stage'} disabled={!form.remark?.trim()}>Save stage</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Stage"><Select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value, subStage: config.stages.find((s) => s.name === e.target.value)?.subStages[0] || '' })} options={config.stages.map((s) => s.name)} /></Field>
          <Field label="Sub stage"><Select value={form.subStage} onChange={set('subStage')} options={stageDef?.subStages || []} /></Field>
          <Field label="Remark" className="sm:col-span-2" hint="Required. Shown in the Lead Remark column."><Textarea rows={2} value={form.remark} onChange={set('remark')} /></Field>
          {form.stage !== 'Closed' && <>
            <Field label="Next follow-up (optional)"><Input type="datetime-local" value={form.followUpAt} onChange={set('followUpAt')} /></Field>
            <Field label="Follow-up for"><Input value={form.followUpTitle} onChange={set('followUpTitle')} /></Field>
          </>}
        </div>
      </Modal>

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
