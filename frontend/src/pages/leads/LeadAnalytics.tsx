import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { download } from '../../api';
import { useFetch, PageHeader, Card, Button, Field, Input, Select, Loading, Stat, Table, inr, isoDate, errMsg } from '../../components/ui';
import { useIsManager, LeadTabs, BarList, useLeadConfig } from './shared';

const PRESETS = [{ value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: '365', label: 'Last 12 months' }, { value: 'custom', label: 'Custom' }];
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '-');

/** Leads per day, one series. Bars anchored to the baseline with a 2px gap; hover shows the day's count. */
function DailyChart({ from, to, daily }: { from: string; to: string; daily: { day: string; n: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const days = useMemo(() => {
    const totals = new Map<string, number>();
    daily.forEach((d) => totals.set(d.day, (totals.get(d.day) || 0) + d.n));
    const out: { day: string; n: number }[] = [];
    for (let d = new Date(`${from}T00:00:00`); d <= new Date(`${to}T00:00:00`) && out.length < 400; d.setDate(d.getDate() + 1)) {
      const k = isoDate(d); out.push({ day: k, n: totals.get(k) || 0 });
    }
    return out;
  }, [from, to, daily]);
  if (!days.length) return null;
  if (days.at(-1)?.day !== to) return <p className="text-sm text-ink-soft">Choose up to 400 days to view the daily chart. Totals cover the entire period.</p>;
  const max = Math.max(...days.map((d) => d.n), 1);
  const W = 1100; const H = 220; const pad = { l: 30, b: 24, t: 10 };
  const bw = (W - pad.l) / days.length;
  const h = (n: number) => ((H - pad.b - pad.t) * n) / max;
  const tickEvery = Math.ceil(days.length / 8);
  const label = (k: string) => new Date(`${k}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Leads per day">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={W} y1={H - pad.b - (H - pad.b - pad.t) * f} y2={H - pad.b - (H - pad.b - pad.t) * f} stroke="#d9e3ef" strokeWidth="1" />
            <text x={pad.l - 6} y={H - pad.b - (H - pad.b - pad.t) * f + 4} textAnchor="end" fontSize="10" fill="#8792a2">{Math.round(max * f)}</text>
          </g>
        ))}
        {days.map((d, i) => {
          const x = pad.l + i * bw + 1; const w = Math.max(bw - 2, 1); const bh = h(d.n);
          return (
            <g key={d.day} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={pad.l + i * bw} y={pad.t} width={bw} height={H - pad.b - pad.t} fill="transparent" />
              {d.n > 0 && <rect x={x} y={H - pad.b - bh} width={w} height={bh} rx={Math.min(4, w / 2)} fill={hover === i ? '#22507f' : '#062a52'} />}
              {i % tickEvery === 0 && <text x={x + w / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="#8792a2">{label(d.day)}</text>}
            </g>
          );
        })}
      </svg>
      {hover != null && days[hover] && (
        <div className="pointer-events-none absolute top-0 rounded-md bg-white px-2.5 py-1.5 text-xs shadow-lg ring-1 ring-primary-100"
          style={{ left: `${Math.min(((pad.l + hover * bw) / W) * 100, 80)}%` }}>
          <b className="text-primary">{days[hover].n}</b> <span className="text-ink-soft">leads on {label(days[hover].day)}</span>
        </div>
      )}
    </div>
  );
}

export default function LeadAnalytics() {
  const manager = useIsManager();
  const { config } = useLeadConfig();
  const [preset, setPreset] = useState('30');
  const [range, setRange] = useState({ from: isoDate(new Date(Date.now() - 29 * 864e5)), to: isoDate() });
  const [source, setSource] = useState('');
  const choose = (v: string) => {
    setPreset(v);
    if (v !== 'custom') setRange({ from: isoDate(new Date(Date.now() - (Number(v) - 1) * 864e5)), to: isoDate() });
  };
  const valid = !!range.from && !!range.to && range.from <= range.to;
  const filters = { ...range, ...(source && { source }) };
  const { data, loading, error, reload } = useFetch<any>(valid && '/leads/analytics', filters);
  const f = data?.funnel;
  const exportReport = (type: string) => download(`/reports/${type}`, filters, type).catch(errMsg);

  return (
    <>
      <LeadTabs />
      <PageHeader title="Analytics" subtitle="Where leads come from and how many turn into admissions." />
      <div className="mb-5 flex flex-wrap items-end gap-2">
        <Field label="Period" className="w-44"><Select value={preset} onChange={(e) => choose(e.target.value)} options={PRESETS} /></Field>
        {preset === 'custom' && <>
          <Field label="From" className="w-40"><Input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
          <Field label="To" className="w-40"><Input type="date" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
        </>}
        <Field label="Source" className="w-44"><Select value={source} placeholder="All sources" onChange={(e) => setSource(e.target.value)} options={config.sources} /></Field>
        {manager && valid && <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => exportReport('lead-sources')}><Download size={14} />Sources (Excel)</Button>
          <Button variant="secondary" size="sm" onClick={() => exportReport('lead-owners')}><Download size={14} />Counsellors (Excel)</Button>
        </div>}
      </div>

      {!valid ? <Card>Choose both dates and make sure the start date is on or before the end date.</Card>
        : error ? <Card><p className="mb-2 text-sm text-red-800">Could not load analytics. {error}</p><Button onClick={reload}>Retry</Button></Card>
        : loading || !data ? <Loading /> : (
        <div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(4,minmax(0,1fr))_minmax(190px,1.4fr)] [&>div:last-child]:col-span-2 md:[&>div:last-child]:col-span-1 [&>div]:[overflow-wrap:anywhere]">
            <Stat label="Leads" value={data.total} />
            <Stat label="Contacted" value={f.contacted} note={`${pct(f.contacted, f.total)} of leads`} />
            <Stat label="Applied" value={f.applied} note={`${pct(f.applied, f.total)} conversion`} />
            <Stat label="Fee paid" value={f.paid} note={`${pct(f.paid, f.total)} of leads`} />
            <Stat label="Fees collected" value={inr(data.revenue.amount)} note={`${data.revenue.payments} payments`} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card title="Leads by source">
              <BarList rows={data.bySource.map((s) => ({ key: s.source, label: s.source, value: s.leads, note: `${s.applied} applied · ${s.conversion}%` }))} />
            </Card>
            <Card title="Admission funnel">
              <BarList max={f.total || 1} format={(n) => String(n)} rows={[
                ['Leads', f.total], ['Contacted', f.contacted], ['Interested (Warm / Hot)', f.interested], ['Applied', f.applied], ['Fee paid', f.paid], ['Enrolled', f.enrolled],
              ].map(([l, v]) => ({ key: String(l), label: String(l), value: Number(v), note: pct(Number(v), f.total) }))} />
            </Card>
            <Card title="Leads per day" className="lg:col-span-2"><DailyChart from={range.from} to={range.to} daily={data.daily} /></Card>
            <Card title="Lead stages">
              <BarList rows={data.byStage.map(x => ({ key: x.stage || 'Unknown', label: x.stage || 'Unknown', value: x.n }))} />
            </Card>
            <Card title="Why leads were closed">
              <BarList rows={data.lost.map((x) => ({ key: x.reason, label: x.reason, value: x.n }))} empty="No closed leads in this period" />
            </Card>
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
