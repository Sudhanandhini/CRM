import { useMemo, useState } from 'react';
import { Download, Users, PhoneCall, FileCheck2, CreditCard, IndianRupee, RotateCcw, type LucideIcon } from 'lucide-react';
import { download } from '../../api';
import { useFetch, Card, Button, Field, Input, Select, Loading, Table, errMsg } from '../../components/ui';
import { useIsManager, LeadTabs, BarList, useLeadConfig } from './shared';

const PRESETS = [{ value: '1', label: 'Today' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: '365', label: 'Last 365 days' }, { value: 'custom', label: 'Custom' }];
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '-');

const dayMs = 86400000;
const indiaDay = (offset = 0) => new Date(Date.now() + 330 * 60000 - offset * dayMs).toISOString().slice(0, 10);
const dateLabel = (date: string, year = false) => new Date(date).toLocaleDateString('en-IN', {
  day: 'numeric', month: 'short', year: year ? 'numeric' : undefined, timeZone: 'UTC',
});

function Trend({ from, to, daily }: { from: string; to: string; daily: { day: string; n: number }[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  const [showDaily, setShowDaily] = useState(false);
  const length = Math.round((Date.parse(to) - Date.parse(from)) / dayMs) + 1;
  // Keep bars wide enough to select even across a year. Include intervals with zero leads.
  const step = showDaily || length <= 31 ? 1 : length <= 180 ? 7 : Math.ceil(length / 30);
  const bars = useMemo(() => {
    const start = Date.parse(from);
    const date = (day: number) => new Date(start + day * dayMs).toISOString().slice(0, 10);
    const bins = Array.from({ length: Math.ceil(length / step) }, (_, i) => ({
      start: date(i * step), end: date(Math.min(length, (i + 1) * step) - 1), n: 0,
    }));
    for (const d of daily) {
      const i = Math.floor((Date.parse(d.day) - start) / (dayMs * step));
      if (bins[i]) bins[i].n += d.n;
    }
    return bins;
  }, [from, daily, length, step]);
  const max = Math.max(...bars.map(b => b.n), 0);
  if (!max) return <div className="grid min-h-40 place-items-center text-sm text-ink-soft">No new leads for these filters.</div>;
  const peak = bars.findIndex(b => b.n === max);
  const index = selected ?? peak;
  const describe = (i: number) => {
    const b = bars[i];
    return `${dateLabel(b.start)}${b.start !== b.end ? ' – ' + dateLabel(b.end) : ''} · ${b.n} ${b.n === 1 ? 'lead' : 'leads'}`;
  };
  const interval = Math.ceil(max / 4);
  const ticks = Math.ceil(max / interval);
  return <>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-1 text-xs text-ink-soft">
      <div className="flex flex-wrap items-center gap-2">
        <span>{step === 1 ? 'Daily totals' : `Totals by ${step}-day interval`}</span>
        {length > 31 && length <= 400 && <button className="font-medium text-blue-700 hover:underline"
          onClick={() => { setSelected(null); setShowDaily(!showDaily); }}>{showDaily ? 'Group days' : 'Show daily'}</button>}
      </div>
      <span className="font-medium text-teal-800">{index === peak && 'Peak · '}{describe(index)}</span>
    </div>
    <div className="relative ml-10 h-40">
      {Array.from({ length: ticks + 1 }, (_, i) => (
        <div key={i} className="absolute inset-x-0 border-t border-dashed border-primary-100" style={{ bottom: `${100 * i / ticks}%` }}>
          <span className="absolute right-full mr-2 -translate-y-1/2 text-xs tabular-nums text-ink-soft">{i * interval}</span>
        </div>
      ))}
      <div className="absolute inset-0 flex cursor-crosshair rounded focus-visible:outline-2 focus-visible:outline-blue-600"
        role="slider" tabIndex={0} aria-label="Lead totals by date" aria-valuemin={1} aria-valuemax={bars.length}
        aria-valuenow={index + 1} aria-valuetext={describe(index)}
        onKeyDown={e => {
          const positions = { ArrowLeft: index - 1, ArrowRight: index + 1, ArrowDown: index - 1, ArrowUp: index + 1, Home: 0, End: bars.length - 1 };
          if (Object.hasOwn(positions, e.key)) {
            e.preventDefault();
            setSelected(Math.max(0, Math.min(bars.length - 1, positions[e.key])));
          }
        }}
        onPointerLeave={e => { if (e.pointerType === 'mouse') setSelected(null); }}>
        {bars.map((b, i) => <div key={b.start} className="flex min-w-0 flex-1 items-end justify-center"
          onPointerEnter={() => setSelected(i)} onClick={() => setSelected(i)}>
          <div className={`w-[72%] max-w-12 rounded-t-md ${index === i ? 'bg-teal-600' : 'bg-primary-500'}`}
            style={{ height: `${100 * b.n / (ticks * interval)}%`, minHeight: b.n || index === i ? 2 : 0 }} />
        </div>)}
      </div>
    </div>
    <div className="ml-10 mt-2 flex justify-between text-xs text-ink-soft">
      <span>{dateLabel(from)}</span>
      {bars.length > 3 && <span>{dateLabel(bars[Math.floor(bars.length / 2)].start)}</span>}
      {from !== to && <span>{dateLabel(to)}</span>}
    </div>
  </>;
}

type LeadSource = { source: string; leads: number; applied: number; paid: number; conversion: number };
const sliceColors = ['#1d528b', '#0f857c', '#a34e11', '#7546b7', '#be365f', '#44742b'];

function SourcePie({ sources }: { sources: LeadSource[] }) {
  const [active, setActive] = useState<number | null>(null);
  const total = sources.reduce((sum, s) => sum + s.leads, 0);
  if (!total) return <p className="text-sm text-ink-soft">No sources for this period.</p>;

  const turn = 2 * Math.PI;
  const point = (angle: number, radius = 96) =>
    [100 + radius * Math.sin(angle), 100 - radius * Math.cos(angle)];
  let count = 0;
  const slices = sources.map((s, i) => {
    const start = turn * count / total;
    count += s.leads;
    const end = turn * count / total;
    const [x, y] = point((start + end) / 2, s.leads === total ? 0 : 63);
    const path = `M100 100 L${point(start)} A96 96 0 ${s.leads > total / 2 ? 1 : 0} 1 ${point(end)} Z`;
    const color = sliceColors[i] ?? `hsl(${(i * 137.5) % 360} 55% 36%)`;
    return { ...s, path, color, x, y, share: pct(s.leads, total) };
  });

  return <div className="flex flex-wrap items-center justify-center gap-4" onPointerLeave={() => setActive(null)}>
    <svg viewBox="0 0 200 200" role="img" aria-label={`Lead source distribution, ${total} leads`} className="w-48 max-w-full">
      {slices.map((s, i) => <g key={i} fill={s.color} onPointerEnter={() => setActive(i)}
        className="transition-opacity" opacity={active === null || active === i ? 1 : 0.55}>
        <title>{s.source} · {s.leads} ({s.share})</title>
        {s.leads === total ? <circle cx="100" cy="100" r="96" /> :
          <path d={s.path} stroke="white" strokeWidth="1.5" />}
        {s.leads / total >= 0.1 && <text x={s.x} y={s.y} textAnchor="middle" dominantBaseline="central"
          fill="white" fontSize="13" fontWeight="600">{s.share}</text>}
      </g>)}
    </svg>
    <ul className="min-w-0 flex-[1_1_15rem] divide-y divide-primary-50">
      {slices.map((s, i) => <li key={i} onPointerEnter={() => setActive(i)}
        className={`rounded-md px-2 py-2 ${active === i ? 'bg-primary-50' : ''}`}>
        <div className="flex flex-wrap items-center justify-between gap-1 text-sm font-medium">
          <span className="flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />{s.source}
          </span>
          <span className="tabular-nums">{s.leads} {s.leads === 1 ? 'lead' : 'leads'} · {s.share}</span>
        </div>
        <p className="mt-1 pl-5 text-xs text-ink-soft">{s.applied} applied · {s.paid} paid · {s.conversion}% application rate</p>
      </li>)}
    </ul>
  </div>;
}

function ProgressRow({ label, count, total, stage = false }: {
  label: string; count: number; total: number; stage?: boolean;
}) {
  return (
    <div className="grid grid-cols-[5rem_1fr_auto_2.6rem] items-center gap-1.5 text-[13px] tabular-nums">
      <span className="[overflow-wrap:anywhere]">{label}</span>
      <div className="h-2 rounded-full bg-primary-50">
        <div className={`h-full rounded-full ${stage ? 'bg-primary' : 'bg-teal-600'}`} style={{ width: `${total ? 100 * count / total : 0}%` }} />
      </div>
      <strong className="min-w-6 text-right">{count}</strong>
      <span className="text-right text-xs text-ink-soft">{pct(count, total)}</span>
    </div>
  );
}

function Metric({ icon: Icon, label, value, note, accent }: {
  icon: LucideIcon; label: string; value: string | number; note: string; accent: string;
}) {
  return <div className="min-w-0 rounded-xl border border-primary-100 bg-white p-3 sm:p-4">
    <div className="flex items-center gap-2 text-[13px] font-medium">
      <span className={`rounded-lg p-1.5 ${accent}`}><Icon size={16} aria-hidden /></span>{label}
    </div>
    <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere]">{value}</p>
    <p className="mt-1 text-xs text-ink-soft">{note}</p>
  </div>;
}

export default function LeadAnalytics() {
  const manager = useIsManager();
  const { config } = useLeadConfig();
  const [preset, setPreset] = useState('30');
  const [range, setRange] = useState({ from: indiaDay(29), to: indiaDay() });
  const [source, setSource] = useState('');
  const choose = (v: string) => {
    setPreset(v);
    if (v !== 'custom') setRange({ from: indiaDay(Number(v) - 1), to: indiaDay() });
  };
  const valid = !!range.from && !!range.to && range.from <= range.to;
  const filters = { ...range, ...(source && { source }) };
  const { data, loading, error, reload } = useFetch<any>(valid && '/leads/analytics', filters);
  const f = data?.funnel;
  const [exporting, setExporting] = useState('');
  const exportReport = async (type: string) => {
    setExporting(type);
    try { await download(`/reports/${type}`, filters, type); }
    catch (e) { errMsg(e); } finally { setExporting(''); }
  };

  return (
    <>
      <LeadTabs />
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-sans text-2xl font-semibold tracking-tight">Analytics</h1>
          {valid && <p className="mt-1 text-sm text-ink-soft">{dateLabel(range.from, true)}{range.from !== range.to && ' – ' + dateLabel(range.to, true)} · {source || 'All sources'}</p>}
        </div>
        {manager && <div className="flex flex-wrap gap-2">
          {['lead-sources', 'lead-owners'].map((type, i) => <Button key={type} variant="secondary" size="sm"
            disabled={!valid || !!exporting} loading={exporting === type} onClick={() => exportReport(type)}>
            {exporting !== type && <Download size={14} />}{i ? 'Counsellors' : 'Sources'} (Excel)
          </Button>)}
        </div>}
      </header>
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-primary-100 bg-white p-3 sm:px-4">
        <Field label="Period" className="min-w-0 basis-full sm:basis-44"><Select value={preset} onChange={(e) => choose(e.target.value)} options={PRESETS} /></Field>
        {preset === 'custom' && <>
          <Field label="From" className="w-40"><Input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
          <Field label="To" className="w-40"><Input type="date" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
        </>}
        <Field label="Source" className="min-w-0 basis-full sm:basis-56"><Select value={source} placeholder="All sources" onChange={(e) => setSource(e.target.value)} options={config.sources} /></Field>
        {(preset !== '30' || source) && <Button variant="ghost" size="sm" onClick={() => { choose('30'); setSource(''); }}><RotateCcw size={14}/>Reset filters</Button>}
      </div>

      {!valid ? <Card>Choose both dates and make sure the start date is on or before the end date.</Card>
        : error ? <Card><p className="mb-2 text-sm text-red-800">Could not load analytics. {error}</p><Button onClick={reload}>Retry</Button></Card>
        : loading || !data ? <Loading /> : (
        <div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(4,minmax(0,1fr))_minmax(190px,1.4fr)] [&>div:last-child]:col-span-2 md:[&>div:last-child]:col-span-1 [&>div]:[overflow-wrap:anywhere]">
            <Metric icon={Users} label="New leads" value={data.total} note={`${data.bySource.length} ${data.bySource.length === 1 ? 'source' : 'sources'}`} accent="bg-blue-50 text-blue-700" />
            <Metric icon={PhoneCall} label="Contacted" value={f.contacted} note={`${pct(f.contacted, f.total)} of leads`} accent="bg-indigo-50 text-indigo-700" />
            <Metric icon={FileCheck2} label="Applied" value={f.applied} note={`${pct(f.applied, f.total)} conversion`} accent="bg-violet-50 text-violet-700" />
            <Metric icon={CreditCard} label="Fee paid" value={f.paid} note={`${pct(f.paid, f.total)} of leads`} accent="bg-amber-50 text-amber-700" />
            <Metric icon={IndianRupee} label="Fees collected" value={`₹${data.revenue.amount.toLocaleString('en-IN')}`}
              note={`${data.revenue.payments} ${data.revenue.payments === 1 ? 'payment' : 'payments'} in period`} accent="bg-teal-50 text-teal-700" />
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] [&>section]:rounded-xl [&_h2]:font-sans">
            <Card title="New lead trend">
              <Trend key={range.from + range.to} from={range.from} to={range.to} daily={data.daily} />
            </Card>
            <Card title="Admission progress">
              <div className="space-y-3.5">
                {[
                  ['Leads', f.total], ['Contacted', f.contacted], ['Interested', f.interested], ['Applied', f.applied], ['Fee paid', f.paid], ['Enrolled', f.enrolled],
                ].map(([label, n]) => (
                  <ProgressRow key={label} label={label} count={n} total={f.total} />
                ))}
              </div>
              <p className="mt-4 text-xs text-ink-soft">Each percentage uses all new leads in the selected period.</p>
            </Card>
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] [&_section]:rounded-xl [&_h2]:font-sans">
            <Card title="Leads by source" className="flex flex-col [&>div:last-child]:grid [&>div:last-child]:grow [&>div:last-child]:items-center">
              <SourcePie sources={data.bySource} />
            </Card>
            <div className="grid min-w-0 gap-4">
              <Card title="Lead stages" pad={false}>
                <div className="space-y-3 px-5 py-4">
                  {data.byStage.map(x => (
                    <ProgressRow key={x.stage || 'Unknown'} label={x.stage || 'Unknown'} count={x.n} total={f.total} stage />
                  ))}
                  {!data.byStage.length && <p className="text-sm text-ink-soft">No stages for this period.</p>}
                </div>
              </Card>
              <Card title="Why leads were closed" pad={false}>
                <div className="px-5 py-3">
                  {data.lost.length ? <BarList rows={data.lost.map(x => ({ key: x.reason, label: x.reason, value: x.n }))} />
                    : <p className="text-sm text-ink-soft">No closed leads in this period.</p>}
                </div>
              </Card>
            </div>
            <Card title="Campaigns" pad={false} className="lg:col-span-2">
              <Table rows={data.byCampaign} rowKey={(r, i) => `${r.source}${r.campaign}${i}`} empty="No campaigns in this period" columns={[
                { label: 'Source', key: 'source' }, { label: 'Campaign', key: 'campaign' }, { label: 'Leads', key: 'leads' }, { label: 'Applied', key: 'applied' },
                { label: 'Paid', key: 'paid' }, { label: 'Conversion', render: (r) => pct(r.applied, r.leads) },
              ]} />
            </Card>
            {manager && (
              <Card title="Counsellor performance" pad={false} className="lg:col-span-2">
                <Table rows={data.owners} rowKey={(r, i) => r._id || `none${i}`} empty="No assigned leads in this period" columns={[
                  { label: 'Lead owner', key: 'name' }, { label: 'Assigned', key: 'assigned' }, { label: 'Contacted', render: (o) => `${o.contacted} (${pct(o.contacted, o.assigned)})` },
                  { label: 'First response', render: (o) => (o.avgResponseMins == null ? '-' : o.avgResponseMins < 60 ? `${o.avgResponseMins} min` : `${(o.avgResponseMins / 60).toFixed(1)} h`) },
                  { label: 'Calls', key: 'calls' }, { label: 'Follow-ups done', key: 'followUpsDone' }, { label: 'Applied', key: 'applied' }, { label: 'Paid', key: 'paid' },
                  { label: 'Conversion', render: (o) => `${o.conversion}%` },
                ]} />
              </Card>
            )}
          </div>
        </div>
      )}
    </>
  );
}
