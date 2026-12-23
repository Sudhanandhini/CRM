import { useSectionTab } from '../components/sectionTabs';
import { useState } from 'react';
import {
  CalendarDays, CalendarClock, ChartNoAxesColumn, CreditCard, Download, FileSpreadsheet,
  FileText, ListFilter, Search, UserRoundCheck, Users, UserRoundMinus, type LucideIcon,
} from 'lucide-react';
import { download } from '../api';
import { useAuth } from '../context/AuthContext';
import { useFetch, Button, Field, Input, Loading, Empty, errMsg, toast } from '../components/ui';

const META: Record<string, { name: string; desc: string; icon: LucideIcon }> = {
  'lead-list': { name: 'Lead list', desc: 'Contact details, source, campaign, owner, stage and remarks.', icon: Users },
  'lead-sources': { name: 'Leads by source', desc: 'Compare leads, applications and payments by publisher.', icon: ChartNoAxesColumn },
  // 'lead-campaigns': { name: 'Campaign performance', desc: 'Leads and conversions per campaign.', icon: ChartNoAxesColumn },
  'lead-owners': { name: 'Counsellor performance', desc: 'Assignments, response times, calls and conversions by owner.', icon: UserRoundCheck },
  'lead-stages': { name: 'Lead stages', desc: 'Lead counts by stage and sub-stage.', icon: ListFilter },
  'lead-followups': { name: 'Follow-ups', desc: 'Open, overdue and completed follow-ups by due date.', icon: CalendarClock },
  // 'lead-calls': { name: 'Call log', desc: 'Calls with outcome, duration and notes.', icon: FileText },
  'lead-lost': { name: 'Lost lead analysis', desc: 'Closed leads grouped by reason and source.', icon: UserRoundMinus },
  applications: { name: 'Applications', desc: 'Form Desk applications, review status and documents.', icon: FileText },
  'application-payments': { name: 'Application fee payments', desc: 'Fees received by payment date, method and receipt number.', icon: CreditCard },
};

type Range = { from: string; to: string };
const periods = ['All time', 'Today', 'Last 7 days', 'Last 30 days', 'This month', 'Custom'] as const;
type Period = typeof periods[number];

function dateRange(period: Period): Range {
  // Report endpoints use calendar days in India, including both endpoints.
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  if (period === 'All time' || period === 'Custom') return { from: '', to: '' };
  if (period === 'This month') return { from: today.slice(0, 8) + '01', to: today };
  const days = period === 'Last 30 days' ? 30 : period === 'Last 7 days' ? 7 : 1;
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - days + 1);
  return { from: start.toISOString().slice(0, 10), to: today };
}

function ReportCard({ type, range, disabled }: { type: string; range: Range; disabled: boolean }) {
  const { name, desc, icon: Icon } = META[type];
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const params = Object.fromEntries(Object.entries(range).filter(([, value]) => value));
      await download(`/reports/${type}`, params, type);
      toast(`${name} download started`);
    } catch (e) { errMsg(e); } finally { setBusy(false); }
  };
  return (
    <article className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-primary-100 bg-white p-4 transition-colors hover:border-primary-300 sm:p-5">
      <div className="flex min-w-0 flex-[1_1_240px] items-start gap-3">
        <span className={`shrink-0 rounded-xl p-2.5 ${type.startsWith('application') ? 'bg-teal-50 text-teal-700' : 'bg-primary-50 text-primary-500'}`}>
          <Icon size={20} aria-hidden />
        </span>
        <div>
          <h2 className="font-sans text-base font-semibold leading-5">{name}</h2>
          <p className="mt-1 text-sm leading-5 text-ink-soft">{desc}</p>
        </div>
      </div>
      <Button variant="secondary" className="w-full whitespace-nowrap sm:w-auto" aria-label={`Download ${name} as Excel`}
        onClick={run} loading={busy} disabled={disabled}>
        {!busy && <Download size={15} aria-hidden />}{busy ? 'Preparing…' : 'Download'}
      </Button>
    </article>
  );
}

export default function Reports() {
  const { value, label } = useSectionTab('/reports');
  const { user } = useAuth();
  const { data, loading, error, reload } = useFetch<string[]>('/reports');
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<Period>('All time');
  const [range, setRange] = useState<Range>({ from: '', to: '' });
  const invalid = !!range.from && !!range.to && range.from > range.to;
  const reports = (data || []).filter(type => Object.hasOwn(META, type) && (
    value === 'all' || (value === 'leads' && type.startsWith('lead-')) ||
    (value === 'applications' && type === 'applications') || (value === 'payments' && type === 'application-payments')
  ));
  const term = query.trim().toLowerCase();
  const results = reports.filter(type => {
    const { name, desc } = META[type];
    return `${name} ${desc} ${type}`.toLowerCase().includes(term);
  });

  return (
    <>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-sans text-2xl font-semibold tracking-tight">{value === 'all' ? 'Reports' : label}</h1>
          <p className="mt-1 text-sm text-ink-soft">{user.role === 'counsellor' ? 'Download Excel reports for your leads.' : 'Choose a date range, then download a report in Excel.'}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-800">
          <FileSpreadsheet size={16} aria-hidden />Excel (.xlsx)
        </span>
      </header>
      {loading ? <Loading /> : error ? <Empty title="Could not load reports" action={<Button onClick={reload}>Try again</Button>} />
        : !reports.length ? <Empty title="No reports available for your role" /> : <>
          <section aria-label="Report dates" className="mb-5 rounded-xl border border-primary-100 bg-white p-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <h2 className="flex items-center gap-2 font-sans text-sm font-semibold"><CalendarDays size={17} />Date range</h2>
              <div role="group" aria-label="Date range" className="flex flex-wrap gap-1">
                {periods.map(p => <button key={p} aria-pressed={period === p}
                  className={`rounded-lg px-3 py-2 text-sm font-medium ${p === period ? 'bg-primary text-white' : 'text-ink-soft hover:bg-primary-50'}`}
                  onClick={() => { setPeriod(p); setRange(p === 'Custom' ? range : dateRange(p)); }}>{p}</button>)}
              </div>
            </div>
            {period === 'Custom' && <div className="mt-3 grid items-end gap-3 border-t border-primary-50 pt-3 sm:grid-cols-[180px_180px_1fr]">
              <Field label="From"><Input type="date" value={range.from} max={range.to || undefined} onChange={e => setRange({ ...range, from: e.target.value })}/></Field>
              <Field label="To"><Input type="date" value={range.to} min={range.from || undefined} onChange={e => setRange({ ...range, to: e.target.value })}/></Field>
              {invalid ? <p role="alert" className="pb-2 text-sm text-red-700">The end date must be on or after the start date.</p>
                : <p className="pb-2 text-sm text-ink-soft">Leave either date blank for an open-ended range.</p>}
            </div>}
          </section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p aria-live="polite" className="text-sm font-semibold">{results.length} {results.length === 1 ? 'report' : 'reports'}{term ? ' found' : ' available'}</p>
            <div className="relative w-full sm:w-80">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
              <Input type="search" aria-label="Search reports" placeholder="Search reports" className="!pl-9" value={query} onChange={e => setQuery(e.target.value)} />
            </div>
          </div>
          {results.length ? <div className="grid gap-3 lg:grid-cols-2">
            {results.map(type => <ReportCard key={type} type={type} range={range} disabled={invalid} />)}
          </div> : <Empty title="No matching reports" action={<Button variant="secondary" onClick={() => setQuery('')}>Clear search</Button>} />}
        </>}
    </>
  );
}
