import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CountFilter, LeadContact } from './LeadListControls';
import { CalendarDays, CalendarClock, UserPlus, Clock, CreditCard, AlertCircle, RefreshCw, ExternalLink, CheckCircle2 } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useFetch, Card, Button, Modal, Field, Input, Loading, Empty, Pagination, usePaged, fmtDateTime, toast, errMsg } from '../../components/ui';
import { DateFilter, DUE_PRESETS } from './filterControls';
import { useIsManager, LeadNumber, LeadTabs, StageBadge, useLeadConfig } from './shared';

const ago = (d: string) => {
  const h = Math.round((Date.now() - new Date(d).getTime()) / 3600000);
  return h < 1 ? 'just now' : h < 48 ? `${h}h ago` : `${Math.round(h / 24)} days ago`;
};

/** What needs attention now: untouched leads, follow-ups due today and overdue, idle leads and unpaid applications. Refreshes every minute. */
export default function LeadPending() {
  const manager = useIsManager();
  const { user } = useAuth();
  const outcomeRequired = (user.actualRole ?? user.role) === 'admin';
  const { config } = useLeadConfig();
  const [dates, setDates] = useState({ from: '', to: '', range: '' });
  const dated = !!(dates.from || dates.to);
  const { data, loading, error, reload } = useFetch<any>('/leads/pending', { from: dates.from, to: dates.to });
  const [search, setSearch] = useState('');
  const [params, setParams] = useSearchParams();
  const [doneOf, setDoneOf] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setInterval(reload, 60000); return () => clearInterval(t); }, [reload]);

  const markDone = async () => {
    setBusy(true);
    try { await api.put(`/leads/followups/${doneOf._id}`, { done: true, outcome: doneOf.outcome }); toast('Follow-up done'); setDoneOf(null); reload(); }
    catch (e) { errMsg(e); } finally { setBusy(false); }
  };

  const sections = [
    { key: 'overdue', label: 'Overdue follow-ups', icon: AlertCircle, warn: true },
    { key: 'dueToday', label: 'Due today', icon: CalendarDays },
    { key: 'upcoming', label: 'Upcoming follow-ups', icon: CalendarClock },
    { key: 'untouched', label: 'Untouched leads', icon: UserPlus, warn: !!data?.counts.untouchedLate },
    { key: 'idle', label: `Inactive for ${data?.noActivityDays}+ days`, icon: Clock },
    { key: 'paymentPending', label: 'Payment pending', icon: CreditCard },
  ];
  const section = sections.find(s => s.key === params.get('activity'))?.key ?? ['overdue', 'dueToday', 'untouched', 'upcoming', 'idle', 'paymentPending']
    .find(key => data?.counts[key]) ?? 'overdue';
  const dateLabel = { untouched: 'Received', idle: 'Last activity', paymentPending: 'Submitted' }[section] || 'Due date';
  const changeDates = (next: typeof dates) => {
    setDates(next);
    setParams({ activity: section }, { replace: true }); // stay on this list when its count changes
  };
  const rows = data?.[section] || [];
  const term = search.trim().toLowerCase();
  const matches = !term ? rows : rows.filter(row => {
    const lead = row.lead || row;
    return [lead.name, lead.leadNo, lead.phone, lead.email, lead.owner?.name, lead.course, lead.source, row.title, lead.nextTask?.title]
      .some(value => value?.toLowerCase().includes(term));
  });
  const paged = usePaged<any>(matches, row => section + row._id);
  const backlog = usePaged<any>(data?.byOwner);

  return (
    <>
      <LeadTabs />
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-sans text-xl font-semibold">Pending activity</h1>
          <p className="mt-1 text-sm text-ink-soft">{manager ? 'Review team follow-ups and leads that need attention.' : 'Review your follow-ups and leads that need attention.'} Updates every minute.</p>
        </div>
        <Button variant="secondary" loading={loading} onClick={reload}>{!loading && <RefreshCw size={15}/>}Refresh</Button>
      </header>
      {error ? <Empty title="Could not load pending activity" hint={error} /> : !data ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            {sections.map(s => <CountFilter key={s.key} label={s.label} count={data.counts[s.key] || 0} icon={s.icon}
              selected={section === s.key} urgent={s.warn} onSelect={() => { setParams({ activity: s.key }, { replace: true }); setSearch(''); }} />)}
          </div>
          <div className={`mt-4 grid items-start gap-4 [overflow-wrap:anywhere] [&_section]:rounded-xl [&_h2]:font-sans ${manager && data.byOwner.length ? 'xl:grid-cols-[minmax(0,1fr)_310px]' : ''}`}>
            <Card pad={false}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-primary-100 px-4 py-3">
                <h2 className="text-base font-semibold">{sections.find(s => s.key === section)?.label}</h2>
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <DateFilter label={dateLabel} {...dates} presets={DUE_PRESETS} onChange={changeDates}/>
                {!!rows.length && <Input type="search" aria-label="Search this list" className="min-w-0 sm:!w-64" placeholder="Search this list" value={search}
                  onChange={e => { setSearch(e.target.value); paged.setPage(0); }} />}
                {dated && <Button size="sm" variant="ghost" onClick={() => changeDates({ from: '', to: '', range: '' })}>Clear dates</Button>}
                </div>
              </div>
              {section === 'untouched' && !!data.counts.untouchedLate && <p className="bg-amber-50 px-4 py-2 text-sm text-amber-900">{data.counts.untouchedLate} waiting over {data.untouchedHours} hours</p>}
              {data.counts[section] > rows.length && <p className="px-4 py-2 text-xs text-ink-soft">Showing and searching the first {rows.length} of {data.counts[section]}.</p>}
              {!rows.length ? <Empty title={dated ? 'Nothing in this date range' : 'All clear'} hint={dated ? 'Try other dates or clear the date filter.' : 'Nothing waiting in this list.'} /> : !matches.length && <Empty title="No matches in this list" action={<Button variant="secondary" onClick={() => setSearch('')}>Clear search</Button>}/>}
              <div className="divide-y divide-primary-100">
                {paged.items.map(row => {
                  const lead = row.lead || row;
                  const task = row.lead ? row : lead.nextTask;
                  const late = task && new Date(task.dueAt).getTime() < Date.now();
                  const waiting = section === 'untouched' && Date.now() - new Date(lead.createdAt).getTime() > data.untouchedHours * 3600000;
                  return <article key={row._id} className="grid gap-3 p-4 text-sm sm:grid-cols-2">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/leads/${lead._id}`} target="_blank" rel="noopener" className="font-semibold text-blue-700 hover:underline">{lead.name} <ExternalLink size={13} className="inline"/></Link>
                        <LeadNumber value={lead.leadNo}/>
                      </div>
                      <LeadContact phone={lead.phone} email={lead.email}/>
                      <p className="text-xs text-ink-soft">{[lead.course, lead.source].filter(Boolean).join(' · ')}</p>
                      {manager && <p className="text-xs text-ink-soft">Owner · {lead.owner?.name || 'Unassigned'}</p>}
                      {section === 'untouched' && <p className={`text-xs ${waiting ? 'font-medium text-red-700' : 'text-ink-soft'}`}>Received {fmtDateTime(lead.createdAt)} · {ago(lead.createdAt)}</p>}
                      {section === 'idle' && <p className="text-xs">Last activity · {lead.lastActivityAt ? ago(lead.lastActivityAt) : 'Never'}</p>}
                      {section === 'paymentPending' && lead.application?.submittedAt && <p className="text-xs text-ink-soft">Submitted · {fmtDateTime(lead.application.submittedAt)}</p>}
                    </div>
                    <div className="space-y-1.5 border-t border-primary-100 pt-3 sm:border-t-0 sm:pt-0 sm:border-l sm:border-primary-100 sm:pl-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <StageBadge stage={lead.stage} config={config}/>
                        {lead.subStage && lead.subStage !== 'NA' && <span className="text-xs text-ink-soft">{lead.subStage}</span>}
                      </div>
                      {task ? <>
                        <p className="font-medium">{task.title}</p>
                        <p className={late ? 'font-medium text-red-700' : 'font-medium text-primary'}>{late ? 'Overdue' : 'Due'} · {fmtDateTime(task.dueAt)}
                          {task.meta?.endAt && <> – {fmtDateTime(task.meta.endAt)}</>}
                        </p>
                        {task.body && <p className="whitespace-pre-wrap text-ink-soft">{task.body}</p>}
                      </> : <p className="text-ink-soft">{lead.nextFollowUp ? `Next follow-up · ${fmtDateTime(lead.nextFollowUp)}` : 'No follow-up scheduled'}</p>}
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <Link to={`/leads/${lead._id}?tab=followups`} target="_blank" rel="noopener" className="font-medium text-blue-600 hover:underline">
                          {task || lead.nextFollowUp ? 'View follow-ups' : 'Schedule follow-up'}{lead.openTasks > 1 && ` (${lead.openTasks})`}
                        </Link>
                        {task && <Button size="sm" onClick={() => setDoneOf({ ...task, leadName: lead.name, outcome: '' })}><CheckCircle2 size={14}/>Mark done</Button>}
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
                    <td className="px-2 py-3 text-[13px]">{o.name}</td><td className="text-center">{o.untouched}</td>
                    <td className={`text-center ${o.overdue ? 'font-semibold text-red-700' : ''}`}>{o.overdue}</td>
                  </tr>)}</tbody>
                </table>
                <Pagination paged={backlog}/>
              </Card>
            )}
          </div>
        </>
      )}
      <Modal open={!!doneOf} onClose={() => setDoneOf(null)} title="Complete follow-up"
        footer={<><Button variant="secondary" onClick={() => setDoneOf(null)}>Cancel</Button><Button onClick={markDone} disabled={outcomeRequired && !doneOf?.outcome?.trim()} loading={busy}>Mark done</Button></>}>
        <p className="mb-3 text-sm">{doneOf?.leadName} · {doneOf?.title}</p>
        <Field label={outcomeRequired ? 'Outcome (required)' : 'Outcome'}><Input required={outcomeRequired} placeholder="What happened?" value={doneOf?.outcome || ''} onChange={(e) => setDoneOf({ ...doneOf, outcome: e.target.value })} /></Field>
      </Modal>
    </>
  );
}
