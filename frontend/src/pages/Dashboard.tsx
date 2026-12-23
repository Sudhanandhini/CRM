import { useSectionTab } from '../components/sectionTabs';
import { Link } from 'react-router-dom';
import { Phone } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFetch, Loading, PageHeader, Card, Stat, Empty, Table, StatusBadge, fmtDateTime, fmtDate, inr, isoDate } from '../components/ui';
import { BarList, StageBadge, useLeadConfig } from './leads/shared';

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '-');
function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
const more = (to: string, label: string) => <Link to={to} className="text-sm font-medium text-primary-500 hover:underline">{label}</Link>;

/** Leads home for Super Admin, Admission Manager and Counsellors: last 30 days, what needs attention, newest leads. */
function LeadHome({ manager }: { manager: boolean }) {
  const { value } = useSectionTab('/');
  const { config } = useLeadConfig();
  const range = { from: isoDate(new Date(Date.now() - 29 * 864e5)), to: isoDate() };
  const a = useFetch<any>('/leads/analytics', range);
  const p = useFetch<any>('/leads/pending');
  const recent = useFetch<any>('/leads', { limit: 6 });
  if (!a.data && a.loading) return <Loading />;
  const f = a.data?.funnel || {};
  const c = p.data?.counts || {};
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label={manager ? 'Leads (30 days)' : 'My leads (30 days)'} value={f.total ?? '-'} />
        <Stat label="Contacted" value={f.contacted ?? '-'} note={`${pct(f.contacted, f.total)} of leads`} />
        <Stat label="Applied" value={f.applied ?? '-'} note={`${pct(f.applied, f.total)} conversion`} />
        <Stat label="Fee paid" value={f.paid ?? '-'} note={a.data ? inr(a.data.revenue.amount) : ''} />
        <Stat label="Overdue follow-ups" value={c.overdue ?? '-'} tone={c.overdue ? 'warn' : ''} note={`${c.dueToday ?? 0} due today`} />
      </div>
      {a.error && <p className="mt-3 text-sm text-red-800">Lead figures could not be loaded: {a.error}</p>}

      <div className={`mt-6 grid gap-6 ${value === 'overview' ? 'lg:grid-cols-2' : ''}`}>
        {(value === 'overview' || value === 'attention') && <Card title="Needs attention" actions={more('/leads/pending', 'Pending activity')}>
          <ul className="divide-y divide-primary-50 text-[14px]">
            {[
              ['Overdue follow-ups', c.overdue, '/leads/pending', true],
              ['Follow-ups due today', c.dueToday, '/leads/pending', false],
              ['Untouched leads', c.untouched, '/leads/pending', (c.untouchedLate || 0) > 0],
              [`No activity for ${p.data?.noActivityDays ?? 5}+ days`, c.idle, '/leads/pending', false],
              ['Applied, fee not paid', c.paymentPending, '/leads/pending', false],
            ].map(([label, n, to, warn]) => (
              <li key={String(label)} className="flex items-center justify-between py-2.5">
                <Link to={String(to)} className="hover:underline">{label}</Link>
                <span className={`font-serif text-xl font-semibold ${warn && n ? 'text-red-700' : 'text-primary'}`}>{n ?? '-'}</span>
              </li>
            ))}
          </ul>
        </Card>}
        {(value === 'overview' || value === 'sources') && <Card title="Leads by source (30 days)" actions={more('/leads/analytics', 'Analytics')}>
          <BarList rows={(a.data?.bySource || []).map((s) => ({ key: s.source, label: s.source, value: s.leads, note: `${s.applied} applied` }))} />
        </Card>}
        {(value === 'overview' || value === 'recent') && <Card title="Newest leads" pad={false} className={value === 'overview' ? 'lg:col-span-2' : ''} actions={more('/leads', 'Lead Manager')}>
          {!recent.data?.items?.length ? <Empty title="No leads yet" /> : (
            <Table rows={recent.data.items} columns={[
              { label: 'Name', render: (l) => <Link to={`/leads/${l._id}`} className="font-medium text-primary-500 hover:underline">{l.name}</Link> },
              { label: 'Mobile', render: (l) => (l.phone ? <a href={`tel:${l.phone}`} className="inline-flex items-center gap-1 hover:underline"><Phone size={13} />{l.phone}</a> : '-') },
              { label: 'Source', render: (l) => <>{l.source}<p className="max-w-[220px] truncate text-xs text-ink-faint">{l.campaign}</p></> },
              { label: 'Course', render: (l) => [l.level, l.course].filter(Boolean).join(' / ') || '-' },
              ...(manager ? [{ label: 'Owner', render: (l) => l.owner?.name || 'Not assigned' }] : []),
              { label: 'Stage', render: (l) => <StageBadge stage={l.stage} config={config} /> },
              { label: 'Came in', render: (l) => fmtDateTime(l.createdAt) },
            ]} />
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
