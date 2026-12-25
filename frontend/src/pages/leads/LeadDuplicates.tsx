import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CountFilter, LeadContact } from './LeadListControls';
import { DateFilter } from './filterControls';
import { ExternalLink, Search, Mail, Phone, Layers, Repeat2 } from 'lucide-react';
import { Button, Empty, Input, Loading, ServerPagination, fmtDateTime, useFetch, usePageState } from '../../components/ui';
import { LeadNumber, LeadTabs, StageBadge, useLeadConfig } from './shared';

const labels = { mobile: 'Same mobile', email: 'Same email', repeat: 'Repeat enquiries' };
const icons = { all: Layers, mobile: Phone, email: Mail, repeat: Repeat2 };
type Kind = keyof typeof labels;
type Row = {
  _id: string; name: string; leadNo: string; phone?: string; email?: string; course?: string;
  owner?: { name: string }; stage?: string; source?: string; enquiries: number;
  lastEnquiryAt?: string; createdAt: string;
};
type Results = {
  all: number;
  counts: Partial<Record<Kind, number>>;
  groups: {
    kind: Kind; value: string; leads: Row[];
    history: { _id: string; title: string; body?: string; createdAt: string }[];
  }[];
};

export default function LeadDuplicates() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [dates, setDates] = useState({ from: '', to: '', range: '' });
  const filters = { q, kind, from: dates.from, to: dates.to };
  const dated = !!(dates.from || dates.to);
  const clear = () => { setParams({}); setDates({ from: '', to: '', range: '' }); };
  const pager = usePageState(filters);
  const { data, error, loading, reload } = useFetch<Results>('/leads/duplicates', { ...filters, page: pager.page + 1, limit: pager.size });
  const { config } = useLeadConfig();
  const counts = data?.counts || {};
  const all = data?.all || 0;
  const total = kind === 'all' ? all : counts[kind] || 0;

  return <>
    <LeadTabs />
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="font-sans text-xl font-semibold">Duplicates</h1>
        <p className="mt-1 text-sm text-ink-soft">Leads and repeat enquiries sharing a mobile or email. Repeat enquiries stay on the original lead.</p>
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
      <DateFilter label="Last enquiry" {...dates} onChange={setDates}/>
      <form key={q} className="flex w-full gap-2 sm:w-auto" onSubmit={e => {
        e.preventDefault();
        const term = String(new FormData(e.currentTarget).get('q') || '').trim();
        setParams(term ? { q: term } : {});
      }}>
        <Input name="q" type="search" defaultValue={q} maxLength={120} aria-label="Search duplicate leads"
          placeholder="Lead no., name, mobile or email" className="min-w-0 sm:!w-72"
          onChange={e => { if (!e.target.value && q) setParams({}); }} />
        <Button type="submit" aria-label="Search"><Search size={16}/><span className="hidden sm:inline">Search</span></Button>
      </form>
      </div>
    </div>
    <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {(['all', 'mobile', 'email', 'repeat'] as const).map(key =>
        <CountFilter key={key} icon={icons[key]} label={key === 'all' ? 'All groups' : labels[key]}
          selected={kind === key} count={data ? key === 'all' ? all : counts[key] || 0 : undefined}
          onSelect={() => setKind(key)} />)}
    </div>
    {(q || dated) && <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
      <span className="[overflow-wrap:anywhere]">{q ? `Results for “${q}”` : 'Filtered by last enquiry date'}</span>
      <button className="font-medium text-blue-700 hover:underline" onClick={clear}>Clear filters</button>
    </div>}
    {loading ? <Loading/> : error ? <Empty title="Could not load duplicates" action={<Button onClick={reload}>Retry</Button>}/> :
      !data?.groups.length ? <Empty title="No matches found" hint={q || dated ? 'Try another search or date range.' : 'No matching leads in this section.'}/> :
      data.groups.map(({ kind, value, leads, history }) =>
        <section key={kind + value} className="mb-4 overflow-hidden rounded-xl bg-white text-sm ring-1 ring-primary-100 [overflow-wrap:anywhere]">
          <header className="flex flex-wrap items-center gap-2 border-b border-primary-100 bg-primary-50/60 px-4 py-3">
            <h2 className="font-sans text-[15px] font-semibold">{labels[kind]}</h2>
            {kind !== 'repeat' && <span>{value}</span>}
            <span className="ml-auto rounded-full bg-white px-3 py-1 text-xs font-medium">
              {leads.length === 1 ? `${leads[0].enquiries} total enquiries` : `${leads.length} leads`}
            </span>
          </header>
          <div className="divide-y divide-primary-100">
            <div aria-hidden="true" className="hidden gap-3 px-4 py-2 text-xs font-medium text-ink-soft xl:grid xl:grid-cols-[1fr_1.4fr_1fr_1fr]">
              <span>Lead</span><span>Contact</span><span>Course and owner</span><span>Stage and last enquiry</span>
            </div>
            {leads.map(l => <div key={l._id} className="grid items-center gap-3 px-4 py-3 sm:grid-cols-2 xl:grid-cols-[1fr_1.4fr_1fr_1fr]">
              <div>
                <Link to={`/leads/${l._id}`} target="_blank" rel="noopener" className="mb-1 block font-semibold text-blue-600 hover:underline">
                  {l.name} <ExternalLink size={13} className="inline"/>
                </Link>
                <LeadNumber value={l.leadNo}/>
              </div>
              <LeadContact phone={l.phone} email={l.email}/>
              <div><p>{l.course || 'No course'} · {l.source || 'Unknown source'}</p><p className="text-ink-soft">Owner · {l.owner?.name || 'Unassigned'}</p></div>
              <div><StageBadge stage={l.stage} config={config}/><p className="mt-1 text-xs text-ink-soft">Last enquiry · {fmtDateTime(l.lastEnquiryAt || l.createdAt)}</p></div>
            </div>)}
          </div>
          {!!history.length && <div className="mx-4 border-t border-primary-100 py-3">
            <h3 className="mb-2 font-sans text-[13px] font-semibold">Recent repeat enquiries</h3>
            <ol className="space-y-2">
              {history.map(h => <li key={h._id} className="grid gap-1 border-l-2 border-teal-600 pl-3 sm:grid-cols-[8rem_1fr]">
                <time dateTime={h.createdAt} className="text-xs leading-5 text-ink-soft">{fmtDateTime(h.createdAt)}</time>
                <div><p className="font-medium">{h.title}</p>{h.body && <p className="mt-0.5 whitespace-pre-wrap text-ink-soft">{h.body}</p>}</div>
              </li>)}
            </ol>
          </div>}
        </section>)}
    {data && !error && <ServerPagination pager={pager} total={total} className="rounded-xl bg-white ring-1 ring-primary-100"/>}
  </>;
}
