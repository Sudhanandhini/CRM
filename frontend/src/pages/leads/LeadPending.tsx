import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Phone, CheckCircle2 } from 'lucide-react';
import api from '../../api';
import { useFetch, PageHeader, Card, Button, Modal, Field, Input, Loading, Empty, Stat, Pagination, usePaged, fmtDateTime, toast, errMsg } from '../../components/ui';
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
  const [selected, setSection] = useState<string | null>(null);
  const [doneOf, setDoneOf] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setInterval(reload, 60000); return () => clearInterval(t); }, [reload]);

  const markDone = async () => {
    setBusy(true);
    try { await api.put(`/leads/followups/${doneOf._id}`, { done: true, outcome: doneOf.outcome }); toast('Follow-up done'); setDoneOf(null); reload(); }
    catch (e) { errMsg(e); } finally { setBusy(false); }
  };

  const sections = [
    { key: 'overdue', label: 'Overdue follow-ups', warn: true },
    { key: 'dueToday', label: 'Due today' },
    { key: 'upcoming', label: 'Upcoming follow-ups', note: 'After today' },
    { key: 'untouched', label: 'Untouched leads', warn: !!data?.counts.untouchedLate,
      note: data?.counts.untouchedLate ? `${data.counts.untouchedLate} waiting over ${data.untouchedHours}h` : undefined },
    { key: 'idle', label: `No activity for ${data?.noActivityDays}+ days` },
    { key: 'paymentPending', label: 'Applied, fee not paid' },
  ];
  const section = selected ?? ['overdue', 'dueToday', 'untouched', 'upcoming', 'idle', 'paymentPending']
    .find(key => data?.counts[key]) ?? 'overdue';
  const rows = data?.[section] || [];
  const paged = usePaged<any>(rows, row => section + row._id);
  const backlog = usePaged<any>(data?.byOwner);

  return (
    <>
      <LeadTabs />
      <PageHeader title="Pending activity" subtitle={manager ? 'What needs attention across the team right now.' : 'What needs your attention right now.'}
        actions={<Button variant="secondary" size="sm" loading={loading} onClick={reload}>Refresh</Button>} />
      {error ? <Empty title="Could not load pending activity" hint={error} /> : !data ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {sections.map(s => (
              <button key={s.key} aria-pressed={section === s.key} onClick={() => setSection(s.key)}
                className={`min-w-0 rounded-lg text-left [overflow-wrap:anywhere] [&>div]:h-full [&>div]:rounded-lg ${section === s.key ? 'ring-2 ring-sand-400' : ''}`}>
                <Stat label={s.label} value={data.counts[s.key] || 0} note={s.note} tone={s.warn && data.counts[s.key] ? 'warn' : ''} />
              </button>
            ))}
          </div>
          <div className={`mt-5 grid items-start gap-4 [overflow-wrap:anywhere] ${manager && data.byOwner.length ? 'xl:grid-cols-[minmax(0,1fr)_300px]' : ''}`}>
            <Card title={sections.find(s => s.key === section)?.label} pad={false}>
              {data.counts[section] > rows.length && <p className="px-4 py-2 text-xs text-ink-soft">Showing the first {rows.length} of {data.counts[section]}</p>}
              {!rows.length && <Empty title="All clear" hint="Nothing waiting in this list." />}
              <div className="divide-y divide-primary-100">
                {paged.items.map(row => {
                  const lead = row.lead || row;
                  const task = row.lead ? row : lead.nextTask;
                  const late = task && new Date(task.dueAt).getTime() < Date.now();
                  const waiting = section === 'untouched' && Date.now() - new Date(lead.createdAt).getTime() > data.untouchedHours * 3600000;
                  return <article key={row._id} className="grid gap-3 p-4 text-sm sm:grid-cols-2">
                    <div className="space-y-1">
                      <Link to={`/leads/${lead._id}`} target="_blank" rel="noopener" className="font-semibold text-blue-600 hover:underline">{lead.name}</Link>
                      <p className="text-xs text-ink-soft">{[lead.leadNo, lead.course, lead.source].filter(Boolean).join(' · ')}</p>
                      {lead.phone && <a href={`tel:${lead.phone}`} className="inline-flex items-center gap-1.5 hover:underline"><Phone size={13}/>{lead.phone}</a>}
                      {lead.email && <p className="text-ink-soft">{lead.email}</p>}
                      {manager && <p className="text-xs text-ink-soft">Owner · {lead.owner?.name || 'Not assigned'}</p>}
                      {section === 'untouched' && <p className={`text-xs ${waiting ? 'font-medium text-red-700' : 'text-ink-soft'}`}>Received {fmtDateTime(lead.createdAt)} · {ago(lead.createdAt)}</p>}
                      {section === 'idle' && <p className="text-xs">Last activity · {lead.lastActivityAt ? ago(lead.lastActivityAt) : 'Never'}</p>}
                    </div>
                    <div className="space-y-1.5 sm:border-l sm:border-primary-100 sm:pl-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <StageBadge stage={lead.stage} config={config}/>
                        {lead.subStage && lead.subStage !== 'NA' && <span className="text-xs text-ink-soft">{lead.subStage}</span>}
                      </div>
                      {task ? <>
                        <p className="font-medium">{task.title}</p>
                        <p className={late ? 'text-red-700' : 'text-primary'}>{late ? 'Overdue' : 'Due'} · {fmtDateTime(task.dueAt)}
                          {task.meta?.endAt && <> – {fmtDateTime(task.meta.endAt)}</>}
                        </p>
                        {task.body && <p className="whitespace-pre-wrap text-ink-soft">{task.body}</p>}
                      </> : <p className="text-ink-soft">{lead.nextFollowUp ? `Next follow-up · ${fmtDateTime(lead.nextFollowUp)}` : 'No follow-up scheduled'}</p>}
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <Link to={`/leads/${lead._id}?tab=followups`} target="_blank" rel="noopener" className="font-medium text-blue-600 hover:underline">
                          {task || lead.nextFollowUp ? 'View follow-ups' : 'Schedule follow-up'}{lead.openTasks > 1 && ` (${lead.openTasks})`}
                        </Link>
                        {task && <Button size="sm" variant="secondary" onClick={() => setDoneOf({ ...task, outcome: '' })}><CheckCircle2 size={14}/>Done</Button>}
                      </div>
                    </div>
                  </article>;
                })}
              </div>
              <Pagination paged={paged}/>
            </Card>
            {manager && data.byOwner.length > 0 && (
              <Card title="Backlog by owner" pad={false}>
                <table className="w-full table-fixed text-left text-xs">
                  <thead className="bg-primary-50"><tr>
                    <th className="p-2">Owner</th><th className="w-20 py-2 text-center">Untouched</th><th className="w-16 py-2 text-center">Overdue</th>
                  </tr></thead>
                  <tbody>{backlog.items.map(o => <tr key={o._id || 'unassigned'} className="border-t border-primary-50">
                    <td className="p-2">{o.name}</td><td className="text-center">{o.untouched}</td>
                    <td className={`text-center ${o.overdue ? 'font-semibold text-red-700' : ''}`}>{o.overdue}</td>
                  </tr>)}</tbody>
                </table>
                <Pagination paged={backlog}/>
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
