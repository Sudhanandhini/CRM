import { useSectionTab } from '../components/sectionTabs';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { Phone, Users, PhoneCall, FileCheck2, CreditCard, Clock, UserPlus, CalendarDays, CalendarClock, CircleAlert, ChevronRight, ArrowUpRight, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFetch, Loading, PageHeader, Card, Stat, Empty, Table, StatusBadge, fmtDateTime, fmtDate, inr, Button } from '../components/ui';
import SourcePie from './leads/SourcePie';
import { StageBadge, useLeadConfig } from './leads/shared';

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '-');
function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
const more = (to: string, label: string) => <Link to={to} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary-500 hover:underline">{label}<ArrowUpRight size={15}/></Link>;

/** Leads home for Super Admin, Admission Manager and Counsellors: last 30 days, what needs attention, newest leads. */
function LeadHome({ manager }: { manager: boolean }) {
  const { value } = useSectionTab('/');
  const { config } = useLeadConfig();
  const [days, setDays] = useState(30);
  const today = Date.now() + 330 * 60000;
  const range = { from: new Date(today - (days - 1) * 864e5).toISOString().slice(0, 10), to: new Date(today).toISOString().slice(0, 10) };
  const a = useFetch<any>('/leads/analytics', range);
  const p = useFetch<any>('/leads/pending');
  const recent = useFetch<any>('/leads', { limit: 6 });
  const f = a.data?.funnel || {};
  const c = p.data?.counts || {};
  const metrics = [
    { label: manager ? 'New leads' : 'My new leads', count: f.total, note: days === 1 ? 'Today' : 'Last ' + days + ' days', icon: Users, tone: 'bg-white/15 text-white' },
    { label: 'Contacted', count: f.contacted, note: pct(f.contacted, f.total) + ' of leads', icon: PhoneCall, tone: 'bg-blue-50 text-blue-700' },
    { label: 'Applied', count: f.applied, note: pct(f.applied, f.total) + ' of leads', icon: FileCheck2, tone: 'bg-violet-50 text-violet-700' },
    { label: 'Fee paid', count: f.paid, note: inr(a.data?.revenue?.amount ?? 0) + ' collected', icon: CreditCard, tone: 'bg-teal-50 text-teal-700' },
  ];
  const tasks = [
    { key: 'overdue', label: 'Overdue follow-ups', icon: CircleAlert, urgent: true },
    { key: 'dueToday', label: 'Due today', icon: CalendarDays },
    { key: 'upcoming', label: 'Upcoming follow-ups', icon: CalendarClock },
    { key: 'untouched', label: 'Untouched leads', icon: UserPlus, urgent: c.untouchedLate > 0 },
    { key: 'idle', label: 'Inactive for ' + (p.data?.noActivityDays ?? 5) + '+ days', icon: Clock },
    { key: 'paymentPending', label: 'Payment pending', icon: CreditCard },
  ];
  const loading = a.loading || p.loading || recent.loading;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-xl border border-primary-100 bg-white p-1" role="group" aria-label="Lead reporting period">
          {[1, 7, 30, 90].map(n => <button key={n} aria-pressed={days === n} disabled={a.loading} onClick={() => setDays(n)}
            className={`rounded-lg px-2 py-2 text-xs font-medium sm:px-4 sm:text-sm ${days === n ? 'bg-primary text-white' : 'text-ink-soft hover:bg-primary-50'}`}>
            {n === 1 ? 'Today' : n + ' days'}
          </button>)}
        </div>
        <Button variant="secondary" aria-label="Refresh dashboard" disabled={loading} onClick={() => { a.reload(); p.reload(); recent.reload(); }}>
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''}/><span className="hidden sm:inline">Refresh</span>
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-busy={a.loading}>
        {metrics.map(({ label, count, note, icon: Icon, tone }, i) => (
          <div key={label} className={`rounded-xl border p-3 shadow-sm sm:px-5 sm:py-4 ${i ? 'border-slate-200 bg-white' : 'border-primary bg-primary text-white'}`}>
            <div className="flex items-center justify-between gap-1 text-sm font-medium">
              {label}<span className={'rounded-lg p-2 ' + tone}><Icon size={17} /></span>
            </div>
            <div className="text-3xl font-semibold tabular-nums">{a.loading || a.error ? '—' : count ?? '—'}</div>
            <p className={`mt-1 text-xs ${i ? 'text-ink-soft' : 'text-primary-100'}`}>{a.loading ? 'Updating…' : a.error ? 'Unavailable' : note}</p>
          </div>
        ))}
      </div>
      {a.error && <p className="mt-3 text-sm text-red-800" role="alert">Could not load lead figures. {a.error}</p>}
      <div className={`mt-4 grid grid-cols-1 gap-4 [&_h2]:font-sans ${value === 'overview' ? 'lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]' : ''}`}>
        {(value === 'overview' || value === 'attention') && <Card title="Needs attention" pad={false} actions={more('/leads/pending', 'View all')}>
          {p.error ? <Empty title="Could not load activity" hint={p.error}/> : !p.data ? <Loading/> :
          <ul className="divide-y divide-primary-50 px-3 py-1">
            {tasks.map(({key, label, icon: Icon, urgent}) => {
              const warn = urgent && c[key] > 0;
              return <li key={key}>
                <Link to={'/leads/pending?activity=' + key} className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm hover:bg-primary-50">
                  <Icon size={17} className={warn ? 'text-red-600' : 'text-primary-500'}/>
                  <span className="flex-1">{label}</span>
                  <span className={`min-w-7 rounded-md px-2 py-0.5 text-center font-semibold tabular-nums ${warn ? 'bg-red-50 text-red-700' : 'bg-slate-100'}`}>{c[key] ?? '—'}</span>
                  <ChevronRight size={15} className="text-slate-400"/>
                </Link>
              </li>;
            })}
          </ul>}
        </Card>}
        {(value === 'overview' || value === 'sources') && <Card title="Leads by source" className="flex flex-col [&>div:last-child]:grid [&>div:last-child]:grow [&>div:last-child]:items-center" actions={more('/leads/analytics', 'Analytics')}>
          {a.loading ? <Loading/> : a.error ? <Empty title="Sources unavailable"/> : <SourcePie sources={a.data?.bySource || []} />}
        </Card>}
        {(value === 'overview' || value === 'recent') && <Card title="Newest leads" pad={false} className={value === 'overview' ? 'lg:col-span-2' : ''} actions={more('/leads', 'Lead Manager')}>
          {recent.error ? <Empty title="Could not load leads" hint={recent.error}/> : !recent.data && recent.loading ? <Loading/> : !recent.data?.items?.length ? <Empty title="No leads yet" /> : (
            <>
              <ul className="divide-y divide-primary-50 lg:hidden">
                {recent.data.items.map(l => <li key={l._id} className="space-y-2 p-4 text-sm [overflow-wrap:anywhere]">
                  <div className="flex items-start justify-between gap-2">
                    <Link to={'/leads/' + l._id} className="font-semibold text-primary-500">{l.name}<span className="block text-xs text-ink-soft">{l.leadNo}</span></Link>
                    <StageBadge stage={l.stage} config={config}/>
                  </div>
                  <p>{[l.level, l.course, l.source, l.campaign].filter(Boolean).join(' · ')}</p>
                  {manager && <p className="text-xs text-ink-soft">Owner · {l.owner?.name || 'Not assigned'}</p>}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {l.phone && <a href={'tel:' + l.phone} className="inline-flex items-center gap-2 py-1 text-primary-500"><Phone size={14}/>{l.phone}</a>}
                    <span className="text-xs text-ink-soft">{fmtDateTime(l.createdAt)}</span>
                  </div>
                </li>)}
              </ul>
              <div className="hidden lg:block [&_td]:[overflow-wrap:anywhere]">
                <Table rows={recent.data.items} columns={[
                  { label: 'Name', render: (l) => <Link to={`/leads/${l._id}`} className="font-medium text-primary-500 hover:underline">{l.name}<span className="block text-xs text-ink-soft">{l.leadNo}</span></Link> },
                  { label: 'Mobile', render: (l) => (l.phone ? <a href={`tel:${l.phone}`} className="inline-flex items-center gap-1 hover:underline"><Phone size={13} />{l.phone}</a> : '-') },
                  { label: 'Source', render: (l) => <>{l.source}<p className="max-w-[220px] truncate text-xs text-ink-faint">{l.campaign}</p></> },
                  { label: 'Course', render: (l) => [l.level, l.course].filter(Boolean).join(' / ') || '-' },
                  ...(manager ? [{ label: 'Owner', render: (l) => l.owner?.name || 'Not assigned' }] : []),
                  { label: 'Stage', render: (l) => <StageBadge stage={l.stage} config={config} /> },
                  { label: 'Registered', render: (l) => fmtDateTime(l.createdAt) },
                ]} />
              </div>
            </>
          )}
        </Card>}
      </div>
    </>
  );
}

/** Accounts home: application fees collected and pending. */
function AccountsHome() {
  const { value } = useSectionTab('/');
  const { data, loading } = useFetch<any>('/applications', {});
  if (loading || !data) return <Loading />;
  const pending = data.items.filter((x) => x.payment?.status === 'pending');
  return (
    <>
      {value === 'overview' && <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Fees collected" value={inr(data.collected)} note={`${data.paidCount} payments`} />
        <Stat label="Payment pending" value={pending.length} note={inr(pending.reduce((s, x) => s + (x.fee || 0), 0))} />
        <Stat label="Submitted applications" value={data.counts.submitted || 0} />
        <Stat label="Approved" value={data.counts.approved || 0} />
      </div>}
      <Card title="Waiting for payment" pad={false} className="mt-6" actions={more('/formdesk', 'Form Desk')}>
        <Table rows={value === 'payments' ? pending : pending.slice(0, 10)} empty="No pending payments" columns={[
          { label: 'Application', render: (x) => <><p className="font-medium">{x.applicationNo}</p><p className="text-xs text-ink-faint">{fmtDate(x.submittedAt)}</p></> },
          { label: 'Student', render: (x) => <>{x.name}<p className="text-xs text-ink-faint">{x.phone}</p></> },
          { label: 'Course', render: (x) => [x.level, x.course].filter(Boolean).join(' / ') },
          { label: 'Fee', render: (x) => inr(x.fee) },
          { label: 'Status', render: (x) => <StatusBadge status={x.status} /> },
        ]} />
      </Card>
    </>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <>
      <PageHeader title={`${greeting()}, ${user.name.replace(/^(Dr|Prof|Mr|Mrs|Ms)\.?\s+/i, '').split(' ')[0]}`} subtitle={today} />
      {user.role === 'accounts' ? <AccountsHome /> : <LeadHome manager={['admin', 'manager'].includes(user.role)} />}
    </>
  );
}
