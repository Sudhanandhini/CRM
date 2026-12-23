import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Phone, CheckCircle2 } from 'lucide-react';
import api from '../../api';
import { useFetch, PageHeader, Card, Button, Modal, Field, Input, Loading, Empty, Stat, Table, fmtDateTime, toast, errMsg } from '../../components/ui';
import { useIsManager, LeadTabs, StageBadge, useLeadConfig } from './shared';

const ago = (d: string) => {
  const h = Math.round((Date.now() - new Date(d).getTime()) / 3600000);
  return h < 1 ? 'just now' : h < 48 ? `${h}h ago` : `${Math.round(h / 24)} days ago`;
};

/** What needs attention now: untouched leads, follow-ups due today and overdue, idle leads and unpaid applications. Refreshes every minute. */
export default function LeadPending() {
  const manager = useIsManager();
  const { config } = useLeadConfig();
  const { data, loading, error, reload } = useFetch<any>('/leads/pending');
  const [section, setSection] = useState('overdue');
  const [doneOf, setDoneOf] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setInterval(reload, 60000); return () => clearInterval(t); }, [reload]);

  const markDone = async () => {
    setBusy(true);
    try { await api.put(`/leads/followups/${doneOf._id}`, { done: true, outcome: doneOf.outcome }); toast('Follow-up done'); setDoneOf(null); reload(); }
    catch (e) { errMsg(e); } finally { setBusy(false); }
  };

  const leadCell = (l: any) => (l ? (
    <><Link to={`/leads/${l._id}`} target="_blank" rel="noopener" className="font-medium text-primary-500 hover:underline">{l.name}</Link>
      <p className="text-xs text-ink-faint">{[l.leadNo, l.phone, l.course, l.source].filter(Boolean).join(' · ')}</p></>) : <span className="text-ink-faint">Lead removed</span>);
  const call = (l: any) => l?.phone && <a href={`tel:${l.phone}`} className="inline-flex rounded p-1.5 text-primary hover:bg-primary-50" aria-label={`Call ${l.name}`}><Phone size={15} /></a>;
  const owner = (_?: unknown) => (manager ? [{ label: 'Owner', render: (r) => (r.lead || r).owner?.name || 'Not assigned' }] : []);

  const SECTIONS = data ? {
    overdue: { label: 'Overdue follow-ups', n: data.counts.overdue, warn: true, rows: data.overdue, cols: [
      { label: 'Lead', render: (f) => leadCell(f.lead) }, { label: 'Follow-up', render: (f) => <>{f.title}{f.body && <p className="text-xs text-ink-faint">{f.body}</p>}</> },
      { label: 'Was due', render: (f) => <span className="text-red-700">{fmtDateTime(f.dueAt)}</span> }, ...owner(null),
      { label: '', className: 'text-right', render: (f) => <div className="flex justify-end gap-1">{call(f.lead)}<Button size="sm" variant="secondary" onClick={() => setDoneOf({ ...f, outcome: '' })}><CheckCircle2 size={14} />Done</Button></div> }] },
    dueToday: { label: 'Due today', n: data.counts.dueToday, rows: data.dueToday, cols: [
      { label: 'Lead', render: (f) => leadCell(f.lead) }, { label: 'Follow-up', render: (f) => f.title }, { label: 'Time', render: (f) => fmtDateTime(f.dueAt) }, ...owner(null),
      { label: '', className: 'text-right', render: (f) => <div className="flex justify-end gap-1">{call(f.lead)}<Button size="sm" variant="secondary" onClick={() => setDoneOf({ ...f, outcome: '' })}><CheckCircle2 size={14} />Done</Button></div> }] },
    untouched: { label: 'Untouched leads', n: data.counts.untouched, note: data.counts.untouchedLate ? `${data.counts.untouchedLate} waiting over ${data.untouchedHours}h` : undefined, warn: data.counts.untouchedLate > 0,
      rows: data.untouched, cols: [{ label: 'Lead', render: leadCell }, { label: 'Came in', render: (l) => <><p>{fmtDateTime(l.createdAt)}</p><p className="text-xs text-ink-faint">{ago(l.createdAt)}</p></> }, ...owner(null),
        { label: '', className: 'text-right', render: call }] },
    idle: { label: `No activity for ${data.noActivityDays}+ days`, n: data.counts.idle, rows: data.idle, cols: [{ label: 'Lead', render: leadCell }, { label: 'Stage', render: (l) => <><StageBadge stage={l.stage} config={config} /><p className="text-xs text-ink-faint">{l.subStage}</p></> },
      { label: 'Last activity', render: (l) => (l.lastActivityAt ? ago(l.lastActivityAt) : 'Never') }, ...owner(null), { label: '', className: 'text-right', render: call }] },
    paymentPending: { label: 'Applied, fee not paid', n: data.counts.paymentPending, rows: data.paymentPending, cols: [{ label: 'Lead', render: leadCell }, { label: 'Stage', render: (l) => l.subStage }, ...owner(null), { label: '', className: 'text-right', render: call }] },
  } : null;

  return (
    <>
      <LeadTabs />
      <PageHeader title="Pending activity" subtitle={manager ? 'What needs attention across the team right now.' : 'What needs your attention right now.'}
        actions={<Button variant="secondary" size="sm" loading={loading} onClick={reload}>Refresh</Button>} />
      {error ? <Empty title="Could not load pending activity" hint={error} /> : !data ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {Object.entries(SECTIONS!).map(([k, s]: [string, any]) => (
              <button key={k} aria-pressed={section === k} onClick={() => setSection(k)} className={`text-left ${section === k ? 'ring-2 ring-sand-400' : ''} rounded-sm`}>
                <Stat label={s.label} value={s.n} note={s.note} tone={s.warn && s.n ? 'warn' : ''} />
              </button>
            ))}
          </div>
          <div className={`mt-6 grid gap-6 ${manager && data.byOwner.length ? 'xl:grid-cols-[minmax(0,1fr)_300px]' : ''}`}>
            <Card title={SECTIONS![section].label} pad={false}>
              {SECTIONS![section].n > SECTIONS![section].rows.length && <p className="px-4 py-2 text-xs text-ink-soft">Showing the first {SECTIONS![section].rows.length} of {SECTIONS![section].n}</p>}
              {!SECTIONS![section].rows.length ? <Empty title="All clear" hint="Nothing waiting in this list." /> : <Table rows={SECTIONS![section].rows} columns={SECTIONS![section].cols} />}
            </Card>
            {manager && data.byOwner.length > 0 && (
              <Card title="Backlog by owner" pad={false}>
                <Table rows={data.byOwner} columns={[{ label: 'Owner', key: 'name' }, { label: 'Untouched', key: 'untouched' }, { label: 'Overdue', render: (o) => <span className={o.overdue ? 'font-medium text-red-700' : ''}>{o.overdue}</span> }]} />
              </Card>
            )}
          </div>
        </>
      )}
      <Modal open={!!doneOf} onClose={() => setDoneOf(null)} title={doneOf ? `Done: ${doneOf.title}` : ''}
        footer={<><Button variant="secondary" onClick={() => setDoneOf(null)}>Cancel</Button><Button onClick={markDone} loading={busy}>Mark done</Button></>}>
        <Field label="Outcome"><Input value={doneOf?.outcome || ''} onChange={(e) => setDoneOf({ ...doneOf, outcome: e.target.value })} /></Field>
      </Modal>
    </>
  );
}
