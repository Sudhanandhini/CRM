import { PrivateFile } from '../../components/PrivateFile';
import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  LogIn, Mail, MessageSquare, MessageCircle, PhoneCall, UserPlus, UserCheck, RefreshCcw, ArrowRightLeft, StickyNote,
  CalendarClock, PencilLine, FileText, CreditCard, FolderUp, CheckCircle2,
} from 'lucide-react';
import { Button, Pagination, usePaged } from '../../components/ui';


/* ---------- what each activity means on the timeline ---------- */

const ICON = {
  account: UserPlus, verification: CheckCircle2, created: UserPlus, reenquiry: RefreshCcw, assigned: UserCheck, stage: ArrowRightLeft, note: StickyNote, call: PhoneCall, email: Mail,
  sms: MessageSquare, whatsapp: MessageCircle, followup: CalendarClock, edit: PencilLine, application: FileText, payment: CreditCard, document: FolderUp,
};

/** "Select Action" groups on the timeline. */
export const ACTION_GROUPS: { value: string; label: string; types: string[] }[] = [
  { value: 'registration', label: 'Registration', types: ['created', 'reenquiry', 'account', 'verification'] },
  { value: 'communicate', label: 'Communicate', types: ['email', 'sms', 'whatsapp'] },
  { value: 'calls', label: 'Calls', types: ['call'] },
  { value: 'reallocate', label: 'Reallocate', types: ['assigned'] },
  { value: 'stage', label: 'Stage change', types: ['stage'] },
  { value: 'notes', label: 'Notes', types: ['note'] },
  { value: 'remarks', label: 'Remarks', types: ['remark'] },
  { value: 'followups', label: 'Follow-ups', types: ['followup'] },
  { value: 'application', label: 'Application & payment', types: ['application', 'payment', 'document'] },
  { value: 'profile', label: 'Profile updates', types: ['edit'] },
];
export const COMM_TYPES = ['email', 'sms', 'whatsapp'];

const B = ({ children }: { children: ReactNode }) => <span className="text-blue-600">{children}</span>;
const G = ({ children }: { children: ReactNode }) => <span className="text-ink-soft">{children}</span>;
const dt = (d?: string, timeZone?: string) => (d ? new Date(d).toLocaleString('en-IN', { timeZone, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const mins = (s?: number) => (s ? `${Math.floor(s / 60)}m ${s % 60}s` : '');

/** One readable sentence per activity, like "Naim Khan received email on … with subject line: Credential Email". */
function sentence(a: any, lead: any): ReactNode {
  const who = a.user?.name;
  const name = lead.name;
  const m = a.meta || {};
  if (m.event === 'studentQuery') return <>{name} submitted a {m.category ? <><B>{m.group} · {m.category}</B> </> : null}query from the student portal{m.form && <> for <B>{m.form}</B></>}. <G>{a.body}</G>
    {m.attachment && <> Attachment: <PrivateFile className="text-blue-600 underline" url={"/leads/" + lead._id + "/queries/" + a._id + "/attachment"} name={m.attachment.name}>{m.attachment.name}</PrivateFile></>}</>;
  if (m.event === 'login') return <>{name} signed in to the student portal at <B>{dt(a.createdAt)}</B>{m.sourceIp && <> from IP address <B>{String(m.sourceIp).replace(/^::ffff:/, '')}</B></>}.</>;
  if (m.event === 'credentialLink') return <>{name} used the login link in the credential email sent to <B>{m.to}</B>.</>;
  if (m.event === 'studentProfile') return <ProfileUpdate name={name} meta={m}/>;
  if (m.portal && a.type === 'created') return <>{name} registered via API through <B>{lead.source}</B> with campaign <B>{m.campaign}</B>.</>;
  if (m.portal) return <><B>{a.title}</B> {m.status === 'preview' ? 'saved as a local preview for' : m.status === 'failed' ? 'could not be sent to' : 'sent to'} <B>{m.to}</B>.</>;
  switch (a.type) {
    case 'created':
      return <>{name} registered via lead origin: <B>{lead.medium || 'direct'}</B>, through Channel/Publisher: <B>{lead.source}</B>{lead.campaign && <> with Campaign Name: <B>{lead.campaign}</B></>}{who && <> (added by {who})</>}.</>;
    case 'reenquiry':
      return <>{name} enquired again {a.title.replace(/^Enquired again /, '')}{a.body && <> — <G>{a.body}</G></>}.</>;
    case 'assigned': {
      const to = a.title.replace(/^(Auto-assigned|Assigned) to /, '');
      return who ? <>{who} re-assigned the lead to <B>{to}</B>.</> : <>Lead assigned to <B>{to}</B> via <B>System Automation</B> (round-robin).</>;
    }
    case 'stage': {
      const to = m.to || a.title.replace(/^Stage changed to /, '');
      return <>{who || 'System'} changed lead stage{m.from && <> from <G>{m.from}</G></>} to Stage: <B>{to}</B>{a.body && <>. Remark: <G>{a.body}</G></>}.</>;
    }
    case 'remark': return <>{who || 'Staff'} added a remark. <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{a.body}</span></>;
    case 'note': return <>{who || 'Someone'} added Note: <G>{a.body}</G></>;
    case 'call':
      return <>{who || 'Counsellor'} logged an {m.direction === 'incoming' ? 'incoming' : 'outgoing'} call on <B>{lead.phone}</B>: <B>{m.outcome || a.title}</B>{m.duration > 0 && <> ({mins(m.duration)})</>}{a.body && <>. <G>{a.body}</G></>}</>;
    case 'email': {
      const subject = a.title.replace(/^Email: /, '');
      if (m.status === 'failed') return <>Email to <B>{m.to || lead.email}</B> with subject line: <B>{subject}</B> <span className="text-red-700">could not be sent{m.error ? `: ${m.error}` : ''}</span>.</>;
      return <>Email sent to <B>{m.to || lead.email}</B> with subject line: <B>{subject}</B>{who ? <> sent by {who}</> : m.auto ? <> (automatic)</> : null}{m.attachment && <>, attachment <G>{m.attachment}</G></>}.</>;
    }
    case 'sms':
      if (m.status === 'preview') return <>SMS preview for <B>{m.to || lead.phone}</B>. No SMS gateway was configured.</>;
      if (m.status === 'failed') return <>SMS to <B>{m.to || lead.phone}</B> <span className="text-red-700">could not be sent{m.error ? `: ${m.error}` : ''}</span>.</>;
      return <>SMS {m.status === 'delivered' || m.deliveredAt ? 'delivered' : 'sent'} to <B>{m.to || lead.phone}</B>{who && <> sent by {who}</>}.</>;
    case 'whatsapp': return <>{who || 'Counsellor'} {m.status === 'draft' || !m.status ? 'opened a WhatsApp draft for' : 'logged a WhatsApp message for'} {name} on <B>{m.to || lead.phone}</B>.</>;
    case 'followup':
      return <>{who || 'Counsellor'} scheduled <B>{a.title}</B> for <B>{dt(a.dueAt, m.timeZone)}{m.endAt && ` – ${dt(m.endAt, m.timeZone)}`}{m.timeZone && ` (${m.timeZone})`}</B>{a.body && <>: <G>{a.body}</G></>}
        {a.doneAt && <span className="text-emerald-700"> — done {dt(a.doneAt)}{a.outcome ? `: ${a.outcome}` : ''}</span>}</>;
    case 'edit': return <>{who || name} updated Lead Profile field: <B>{a.title.replace(/^Details updated: /, '')}</B>.</>;
    case 'application': return <>{who ? <>{who}: </> : <>{name} </>}<B>{a.title}</B>{a.body && <> — <G>{a.body}</G></>}.</>;
    case 'payment': return <>{name} paid the application fee: <B>{a.title.replace(/^Application fee paid: /, '')}</B>{a.body && <> (<G>{a.body}</G>)</>}.</>;
    case 'document': return <>{who || name} — <B>{a.title}</B>{a.body && <>: <G>{a.body}</G></>}.</>;
    default: return <>{a.title}{a.body && <>: {a.body}</>}</>;
  }
}

const fieldNames = { name: 'Full name', state: 'State', city: 'City', level: 'Program', course: 'Course',
  qualification: 'Academic qualification', alternate: 'Alternate mobile', programFB: 'Program FB',
  countryFB: 'Country FB', qualificationFB: 'Qualification FB', cityFB: 'City FB' };

function ProfileUpdate({ name, meta }: { name: string; meta: any }) {
  const [expanded, setExpanded] = useState(false);
  return <>
    {name} updated the lead profile.{' '}
    <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
      className="font-medium text-blue-600 hover:underline">{expanded ? 'Hide Activity' : 'View Activity'}</button>
    {expanded && <div className="mt-3 rounded-md bg-canvas p-3 text-sm">
      <p className="font-medium text-primary">{[meta.level, meta.course, meta.city, meta.state].filter(Boolean).join(' / ')}</p>
      {meta.changes.length ? <dl className="mt-2 space-y-2">{meta.changes.map(({ key, from, to }) =>
        <div key={key} className="flex flex-wrap gap-x-3"><dt className="font-medium">{fieldNames[key] || key}</dt>
          <dd className="break-words"><G>{String(from || 'Not set')}</G> → {String(to || 'Cleared')}</dd></div>)}</dl>
        : <p>The student confirmed the existing details.</p>}
    </div>}
  </>;
}

/** The body of an email / SMS / WhatsApp can be long: shown on demand. */
function MessageBody({ body }: { body?: string }) {
  const [open, setOpen] = useState(false);
  if (!body) return null;
  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(!open); }} className="ml-1 text-blue-600 hover:underline">{open ? 'Hide message' : 'View message'}</button>
      {open && <p className="mt-2 whitespace-pre-wrap rounded bg-canvas p-2 text-[13px] text-ink-soft">{body}</p>}
    </>
  );
}

export function TimelineList({ acts, lead, onDone, compact = false, empty = 'Nothing here yet' }: { compact?: boolean; acts: any[]; lead: any; onDone?: (a: any) => void; empty?: string }) {
  const paged = usePaged(acts);
  if (!acts.length) return <p className="py-10 text-center text-sm text-ink-faint">{empty}</p>;
  return (
    <>
    <ol className="relative">
      {paged.items.map((a, i) => {
        const Icon = a.meta?.event === 'login' ? LogIn : ICON[a.type] || StickyNote;
        const d = new Date(a.createdAt);
        const startsDay = i === 0 || d.toDateString() !== new Date(paged.items[i - 1].createdAt).toDateString();
        const tone = COMM_TYPES.includes(a.type) ? 'bg-violet-50 text-violet-700'
          : a.type === 'call' || a.type === 'payment' ? 'bg-teal-50 text-teal-700'
          : a.type === 'note' || a.type === 'followup' ? 'bg-amber-50 text-amber-700'
          : 'bg-blue-50 text-blue-700';
        const open = a.type === 'followup' && !a.doneAt;
        const late = open && new Date(a.dueAt) < new Date();
        return (
          <li key={a._id}>
            {startsDay && <div className="mb-1 mt-4 flex items-center gap-3 text-xs font-semibold text-primary-500">
              {d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
              <span className="h-px flex-1 bg-slate-100" aria-hidden />
            </div>}
            <div className="flex items-start gap-3 py-3">
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${late ? 'bg-red-50 text-red-600' : tone}`}><Icon size={17} /></span>
              <div className={`flex min-w-0 flex-1 flex-col gap-1 ${compact ? '' : 'sm:flex-row sm:items-baseline sm:gap-4 sm:pt-1.5'}`}>
                <time className="shrink-0 text-xs tabular-nums text-ink-soft">{d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</time>
                <div className="min-w-0 flex-1 text-sm leading-relaxed text-ink [overflow-wrap:anywhere]">
                  {sentence(a, lead)}
                  {COMM_TYPES.includes(a.type) && <MessageBody body={a.body} />}
                  {open && onDone && <div className="mt-2"><Button size="sm" variant="secondary" onClick={() => onDone(a)}><CheckCircle2 size={14} />Mark done</Button></div>}
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
    <Pagination paged={paged}/>
    </>
  );
}

/** Filters a list by "Select Action" groups and a date range (YYYY-MM-DD, local days). */
export function filterActs(acts: any[], groups: string, from: string, to: string) {
  const types = groups ? ACTION_GROUPS.filter((g) => groups.split(',').includes(g.value)).flatMap((g) => g.types) : null;
  const start = from ? new Date(`${from}T00:00:00`) : null;
  const end = to ? new Date(`${to}T23:59:59.999`) : null;
  return acts.filter((a) => {
    if (types && !types.includes(a.type)) return false;
    const t = new Date(a.createdAt);
    return (!start || t >= start) && (!end || t <= end);
  });
}
