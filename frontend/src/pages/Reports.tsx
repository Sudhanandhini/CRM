import { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { download } from '../api';
import { useAuth } from '../context/AuthContext';
import { useFetch, PageHeader, Card, Button, Field, Input, Loading, Empty, errMsg } from '../components/ui';

const META: Record<string, { name: string; desc: string }> = {
  'lead-list': { name: 'Lead list', desc: 'Every lead with source, campaign, owner, stage and remark.' },
  'lead-sources': { name: 'Source-wise leads', desc: 'Leads, contacted, applied and paid by publisher (Facebook, Google Ads, website...).' },
  // 'lead-campaigns': { name: 'Campaign performance', desc: 'Leads and conversions per campaign.' },
  'lead-owners': { name: 'Counsellor performance', desc: 'Assigned, contacted, first response time, calls, follow-ups and conversions per owner.' },
  'lead-stages': { name: 'Lead stages', desc: 'Leads by stage and sub stage.' },
  'lead-followups': { name: 'Follow-ups', desc: 'Follow-ups done, open and overdue.' },
  // 'lead-calls': { name: 'Call log', desc: 'Calls with outcome, duration and notes.' },
  'lead-lost': { name: 'Lost lead analysis', desc: 'Closed leads by reason and source.' },
  applications: { name: 'Applications', desc: 'Form Desk applications with status and documents.' },
  'application-payments': { name: 'Application fee payments', desc: 'Online and counter payments with receipts.' },
};

function ReportCard({ type }: { type: string }) {
  const m = META[type];
  const [p, setP] = useState({ from: '', to: '' });
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { await download(`/reports/${type}`, Object.fromEntries(Object.entries(p).filter(([, v]) => v)), type); }
    catch (e) { errMsg(e); } finally { setBusy(false); }
  };
  return (
    <Card>
      <div className="flex items-start gap-3">
        <FileSpreadsheet className="mt-0.5 shrink-0 text-sand-500" size={20} />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold">{m.name}</h3>
          <p className="text-sm text-ink-soft">{m.desc}</p>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="From"><Input type="date" value={p.from} onChange={(e) => setP({ ...p, from: e.target.value })} /></Field>
        <Field label="To"><Input type="date" value={p.to} min={p.from} onChange={(e) => setP({ ...p, to: e.target.value })} /></Field>
      </div>
      <Button variant="secondary" className="mt-4" onClick={run} loading={busy}>Download Excel</Button>
    </Card>
  );
}

export default function Reports() {
  const { user } = useAuth();
  const { data, loading } = useFetch<string[]>('/reports');
  return (
    <>
      <PageHeader title="Reports" subtitle={`Excel reports${user.role === 'counsellor' ? ' on your own leads' : ''}. Leave the dates blank for all time.`} />
      {loading ? <Loading /> : !data?.length ? <Empty title="No reports available for your role" /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.filter((t) => META[t]).map((t) => <ReportCard key={t} type={t} />)}
        </div>
      )}
    </>
  );
}
