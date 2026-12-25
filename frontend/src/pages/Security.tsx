import { useEffect, useState } from 'react';
import { LogOut, RefreshCw } from 'lucide-react';
import api from '../api';
import { DateFilter } from './leads/filterControls';
import { Button, Empty, Input, Loading, PageHeader, ServerPagination, errMsg, toast, useFetch, usePageState } from '../components/ui';

interface Entry { _id: string; kind: string; action: string; who?: string; role?: string; about?: string; ip?: string; device?: string; createdAt: string }
interface Log { items: Entry[]; total: number; summary: { failed: number; exported: number; refused: number } }

const KINDS: [string, string][] = [['', 'All'], ['signin', 'Sign-ins'], ['failed', 'Failed sign-ins'], ['view', 'Records opened'], ['export', 'Exports'], ['change', 'Changes'], ['refused', 'Refused']];
const COLOR: Record<string, string> = { failed: 'bg-red-50 text-red-700', refused: 'bg-red-50 text-red-700', export: 'bg-amber-50 text-amber-800', change: 'bg-primary-50 text-primary', signin: 'bg-emerald-50 text-emerald-700', view: 'bg-slate-100 text-slate-700' };
const ROLE: Record<string, string> = { admin: 'Super Admin', manager: 'Admission Manager', counsellor: 'Counsellor', accounts: 'Accounts', student: 'Student' };
const time = (d: string) => new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const device = (ua = '') => {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other';
  const system = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone / iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return [browser, system].filter(Boolean).join(' on ');
};

export default function Security() {
  const [kind, setKind] = useState('');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [dates, setDates] = useState({ from: '', to: '', range: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const params = { kind, q, from: dates.from, to: dates.to };
  const pager = usePageState(params);
  const { data, loading, error, reload } = useFetch<Log>('/security', { ...params, page: pager.page + 1, limit: pager.size });

  const signOut = async () => {
    if (!window.confirm('Sign out every other staff member and student now? They can sign in again with their password. You stay signed in.')) return;
    setBusy(true);
    try { await api.post('/security/sign-out'); toast('Everyone else has been signed out.'); reload(); } catch (e) { errMsg(e); } finally { setBusy(false); }
  };

  return <>
    <PageHeader title="Security" subtitle="Who signed in, and who opened, exported or changed data. Entries are kept for 180 days."
      actions={<><Button variant="secondary" onClick={reload} disabled={loading}><RefreshCw size={15} />Refresh</Button>
        <Button variant="secondary" onClick={signOut} loading={busy}><LogOut size={15} />Sign everyone else out</Button></>} />
    {data && <div className="mb-4 grid gap-3 sm:grid-cols-3">
      {([['Failed sign-ins', data.summary.failed, 'failed'], ['Exports', data.summary.exported, 'export'], ['Refused actions', data.summary.refused, 'refused']] as const).map(([label, n, k]) =>
        <button key={k} type="button" onClick={() => setKind(k)} className="panel p-4 text-left hover:bg-primary-50">
          <p className="text-sm text-ink-soft">{label}, last 24 hours</p><p className="mt-1 text-2xl font-semibold text-primary">{n}</p>
        </button>)}
    </div>}
    <div className="panel stack-table">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-primary-50 p-3">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Type of entry">
          {KINDS.map(([k, label]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
            className={`rounded-lg px-3 py-2 text-sm font-medium ${kind === k ? 'bg-primary text-white' : 'text-ink-soft hover:bg-primary-50'}`}>{label}</button>)}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DateFilter label="Date" {...dates} onChange={setDates} />
          <Input aria-label="Search the security log" placeholder="Name, email or address" value={text} onChange={(e) => setText(e.target.value)} className="sm:!w-56" />
        </div>
      </div>
      {error ? <p className="p-5 text-red-700" role="alert">{error}</p> : !data ? <Loading /> : !data.items.length ? <Empty title="No entries match." /> : <>
        <div className="overflow-x-auto"><table className="tbl w-full text-sm">
          <thead><tr><th className="w-[21%]">Time</th><th className="w-[27%]">Who</th><th>What</th><th className="w-[24%]">Network address and device</th></tr></thead>
          <tbody>{data.items.map((x) => <tr key={x._id}>
            <td>{time(x.createdAt)}</td>
            <td><p className="font-medium [overflow-wrap:anywhere]">{x.who || '-'}</p>{x.role && <p className="text-xs text-ink-soft">{ROLE[x.role] || x.role}</p>}</td>
            <td><span className={`inline-block rounded px-2 py-0.5 ${COLOR[x.kind] || ''}`}>{x.action}</span>{x.about && <p className="mt-0.5 text-xs text-ink-soft">{x.about}</p>}</td>
            <td className="[overflow-wrap:anywhere]"><p>{x.ip}</p><p className="text-xs text-ink-soft">{device(x.device)}</p></td>
          </tr>)}</tbody>
        </table></div>
        <ServerPagination pager={pager} total={data.total} />
      </>}
    </div>
  </>;
}
