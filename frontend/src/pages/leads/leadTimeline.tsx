import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  Mail, MessageSquare, MessageCircle, PhoneCall, UserPlus, UserCheck, RefreshCcw, ArrowRightLeft, StickyNote,
  CalendarClock, PencilLine, FileText, CreditCard, FolderUp, CheckCircle2,
} from 'lucide-react';
import { Button } from '../../components/ui';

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
  { value: 'followups', label: 'Follow-ups', types: ['followup'] },
  { value: 'application', label: 'Application & payment', types: ['application', 'payment', 'document'] },
  { value: 'profile', label: 'Profile updates', types: ['edit'] },
];
export const COMM_TYPES = ['email', 'sms', 'whatsapp'];

/**
 * Lead score points per activity (shown on the right of each timeline row; the lead score is their sum).
 * Engagement adds points, closing the lead takes them away.
 */
export function points(a: any): number {
  switch (a.type) {
    case 'account': return a.meta?.request ? 0 : 5;
    case 'created': return a.meta?.portal ? 1 : 5;
    case 'reenquiry': return 3;
    case 'call': return a.meta?.outcome === 'Connected' ? 2 : 0;
    case 'email': case 'sms': case 'whatsapp': return ['failed', 'preview'].includes(a.meta?.status) ? 0 : 1;
    case 'application':
      if (/submitted/i.test(a.title)) return 10;
      if (/started/i.test(a.title)) return 10;
      if (/approved/i.test(a.title)) return 5;
      if (/rejected/i.test(a.title)) return -5;
      return 0;
    case 'payment': return 15;
    case 'stage': {
      const to = String(a.meta?.to || a.title || '');
      if (/^(Stage changed to )?Closed/i.test(to)) return -10;
      if (/^(Stage changed to )?Hot/i.test(to)) return 3;
      if (/^(Stage changed to )?Warm/i.test(to)) return 2;
      return 0;
    }
    default: return 0;
  }
}
export const leadScore = (acts: any[]) => Math.max(0, acts.reduce((s, a) => s + points(a), 0));

const B = ({ children }: { children: ReactNode }) => <span className="text-blue-600">{children}</span>;
const G = ({ children }: { children: ReactNode }) => <span className="text-ink-soft">{children}</span>;
const dt = (d?: string) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const mins = (s?: number) => (s ? `${Math.floor(s / 60)}m ${s % 60}s` : '');

/** One readable sentence per activity, like "Naim Khan received email on … with subject line: Credential Email". */
function sentence(a: any, lead: any): ReactNode {
  const who = a.user?.name;
  const name = lead.name;
  const m = a.meta || {};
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
    case 'note': return <>{who || 'Someone'} added Note: <G>{a.body}</G></>;
    case 'call':
      return <>{who || 'Counsellor'} logged an {m.direction === 'incoming' ? 'incoming' : 'outgoing'} call on <B>{lead.phone}</B>: <B>{m.outcome || a.title}</B>{m.duration > 0 && <> ({mins(m.duration)})</>}{a.body && <>. <G>{a.body}</G></>}</>;
    case 'email': {
      const subject = a.title.replace(/^Email: /, '');
      if (m.status === 'failed') return <>Email to <B>{m.to || lead.email}</B> with subject line: <B>{subject}</B> <span className="text-red-700">could not be sent{m.error ? `: ${m.error}` : ''}</span>.</>;
      return <>{name} received email on <B>{m.to || lead.email}</B> with subject line: <B>{subject}</B>{who ? <> sent by {who}</> : m.auto ? <> (automatic)</> : null}{m.attachment && <>, attachment <G>{m.attachment}</G></>}.</>;
    }
    case 'sms':
      if (m.status === 'failed') return <>SMS to <B>{m.to || lead.phone}</B> <span className="text-red-700">could not be sent{m.error ? `: ${m.error}` : ''}</span>.</>;
      return <>{name} received sms on <B>{m.to || lead.phone}</B>{who && <> sent by {who}</>}.</>;
    case 'whatsapp': return <>{who || 'Counsellor'} sent a WhatsApp message to {name} on <B>{m.to || lead.phone}</B>.</>;
    case 'followup':
      return <>{who || 'Counsellor'} scheduled <B>{a.title}</B> for <B>{dt(a.dueAt)}</B>{a.body && <>: <G>{a.body}</G></>}
        {a.doneAt && <span className="text-emerald-700"> — done {dt(a.doneAt)}{a.outcome ? `: ${a.outcome}` : ''}</span>}</>;
    case 'edit': return <>{who || name} updated Lead Profile field: <B>{a.title.replace(/^Details updated: /, '')}</B>.</>;
    case 'application': return <>{who ? <>{who}: </> : <>{name} </>}<B>{a.title}</B>{a.body && <> — <G>{a.body}</G></>}.</>;
    case 'payment': return <>{name} paid the application fee: <B>{a.title.replace(/^Application fee paid: /, '')}</B>{a.body && <> (<G>{a.body}</G>)</>}.</>;
    case 'document': return <>{who || name} — <B>{a.title}</B>{a.body && <>: <G>{a.body}</G></>}.</>;
    default: return <>{a.title}{a.body && <>: {a.body}</>}</>;
  }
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

export function TimelineList({ acts, lead, onDone, empty = 'Nothing here yet' }: { acts: any[]; lead: any; onDone?: (a: any) => void; empty?: string }) {
  if (!acts.length) return <p className="py-10 text-center text-sm text-ink-faint">{empty}</p>;
  return (
    <ol className="relative">
      {acts.map((a, i) => {
        const Icon = ICON[a.type] || StickyNote;
        const p = points(a);
        const d = new Date(a.createdAt);
        const open = a.type === 'followup' && !a.doneAt;
        const late = open && new Date(a.dueAt) < new Date();
        return (
          <li key={a._id} className="grid grid-cols-[92px_36px_1fr] gap-x-3">
            <div className="pt-2.5 text-right leading-tight">
              <p className="text-[13px] text-ink">{d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</p>
              <p className="mt-1 text-[12px] text-ink-soft">{d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</p>
            </div>
            <div className="relative flex justify-center">
              {i < acts.length - 1 && <span className="absolute bottom-0 top-0 w-px bg-primary-100" aria-hidden />}
              <span className={`relative z-[1] mt-1.5 flex h-8 w-8 items-center justify-center rounded-full ring-4 ring-white ${late ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'}`}><Icon size={15} /></span>
            </div>
            <div className="pb-2.5">
              <div className="flex items-start justify-between gap-4 rounded-md border border-primary-100 bg-white px-4 py-2.5 text-[14px] text-ink">
                <div className="min-w-0">
                  {sentence(a, lead)}
                  {COMM_TYPES.includes(a.type) && <MessageBody body={a.body} />}
                  {open && onDone && <div className="mt-2"><Button size="sm" variant="secondary" onClick={() => onDone(a)}><CheckCircle2 size={14} />Mark done</Button></div>}
                </div>
                <span className={`shrink-0 text-[13px] font-medium ${p > 0 ? 'text-emerald-600' : p < 0 ? 'text-red-600' : 'text-ink'}`} title="Lead score points">{p > 0 ? `+${p}` : p}</span>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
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

/* ---------- lead score breakdown ---------- */

type Part = { net: number; neg: number; pos: number };
const part = (acts: any[]): Part => {
  const pts = acts.map(points);
  const pos = pts.filter((x) => x > 0).reduce((a, b) => a + b, 0);
  const neg = pts.filter((x) => x < 0).reduce((a, b) => a + b, 0);
  return { net: pos + neg, neg, pos };
};

/** Where the score comes from: automatic (system / the student) vs counsellor actions, and the top positive groups. */
export function scoreBreakdown(acts: any[]) {
  const scored = acts.filter((a) => points(a) !== 0);
  const last = scored.reduce((m, a) => Math.max(m, +new Date(a.createdAt)), 0);
  const factors = ACTION_GROUPS.map((g) => ({ label: g.label, pts: acts.filter((a) => g.types.includes(a.type)).map(points).filter((x) => x > 0).reduce((s, x) => s + x, 0) }))
    .filter((f) => f.pts > 0).sort((a, b) => b.pts - a.pts).slice(0, 3);
  return {
    score: leadScore(acts),
    system: part(acts.filter((a) => !a.user)),
    counsellor: part(acts.filter((a) => a.user)),
    factors,
    unchangedDays: last ? Math.floor((Date.now() - last) / 864e5) : null,
  };
}

function PartBox({ title, icon, p }: { title: string; icon: ReactNode; p: Part }) {
  const cell = 'inline-flex min-w-[44px] justify-center rounded bg-white px-2 py-1 text-[13px] font-medium text-ink ring-1 ring-primary-50';
  return (
    <div className="rounded-lg bg-canvas p-3">
      <div className="mb-2 flex items-center justify-between"><span className="flex items-center gap-1.5 text-[14px] font-medium text-ink">{icon}{title}</span><span className={cell}>{p.net}</span></div>
      <div className="flex items-center justify-between py-1 text-[13px] text-ink-soft"><span>Negative Score</span><span className={cell}>{p.neg}</span></div>
      <div className="flex items-center justify-between py-1 text-[13px] text-ink-soft"><span>Positive Score</span><span className={cell}>{p.pos}</span></div>
    </div>
  );
}

export function ScorePanel({ acts }: { acts: any[] }) {
  const b = scoreBreakdown(acts);
  const head = b.unchangedDays === null ? 'No score activity yet'
    : b.unchangedDays === 0 ? 'Lead score changed today'
      : `Lead score has not changed in ${b.unchangedDays} day${b.unchangedDays === 1 ? '' : 's'}`;
  return (
    <div className="w-[min(520px,92vw)] overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-primary-100">
      <p className="bg-gradient-to-r from-blue-700 to-violet-600 px-5 py-3 text-[12px] font-semibold uppercase tracking-wide text-white">{head}</p>
      <div className="space-y-4 p-5">
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-lg ring-4 ring-violet-100">
            <span className="text-[10px] font-semibold uppercase text-ink-soft">Score</span><span className="text-[24px] font-medium text-ink">{b.score}</span>
          </div>
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-soft">Top positive factors behind the lead score</p>
            {b.factors.length ? b.factors.map((f) => <p key={f.label} className="flex items-center gap-1.5 text-[14px] text-ink"><span className="text-emerald-600">↗</span>{f.label} <span className="text-[12px] text-emerald-700">+{f.pts}</span></p>)
              : <p className="text-[13px] text-ink-faint">Nothing yet</p>}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <PartBox title="System Activity" icon={<span className="text-amber-500">⚡</span>} p={b.system} />
          <PartBox title="Counsellor Activity" icon={<span className="text-blue-600">●</span>} p={b.counsellor} />
        </div>
        <p className="text-[12px] text-ink-faint">System activity: registration, automatic emails and what the student does (application, payment). Counsellor activity: calls, messages and stage changes by your team.</p>
      </div>
    </div>
  );
}
