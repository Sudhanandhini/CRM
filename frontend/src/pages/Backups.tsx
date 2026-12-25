import { useEffect, useState } from 'react';
import { CheckCircle2, Database, Download, Lock, RefreshCw } from 'lucide-react';
import api from '../api';
import { Button, Card, PageHeader, toast, useFetch } from '../components/ui';

type Backup = { day: string; completed: string; bytes: number };
type Status = { today: string; failed: boolean; running: boolean; files: Backup[] };
const dayLabel = (day: string) => new Date(day + 'T00:00:00Z').toLocaleDateString('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
});

export default function Backups() {
  const { data, error, loading, reload } = useFetch<Status>('/backups');
  const [busy, setBusy] = useState('');
  useEffect(() => {
    const timer = setInterval(reload, data?.running ? 4000 : 60000);
    return () => clearInterval(timer);
  }, [reload, data?.running]);
  async function run(day?: string) {
    setBusy(day || 'create');
    try {
      if (day) {
        const response = await api.get('/backups/' + day, { responseType: 'blob' });
        const href = URL.createObjectURL(response.data);
        const a = Object.assign(document.createElement('a'), { href, download: 'CRM-' + day + '.vqbackup' });
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(href), 30000);
      } else {
        await api.post('/backups');
        toast('Today’s backup is ready.');
      }
    } catch (e) { toast(e.message, 'error'); }
    finally { setBusy(''); void reload(); }
  }
  const ready = data?.files.some(f => f.day === data.today);
  return <>
    <PageHeader title="Database backups" subtitle="Automatic daily backups for the last seven days."
      actions={<Button variant="secondary" loading={loading} onClick={reload}><RefreshCw size={15}/> Refresh</Button>} />
    {error && <p className="mb-3 text-red-700" role="alert">{error}</p>}
    {data && <div className="space-y-4">
      <section className="flex flex-wrap items-center gap-4 rounded-xl bg-primary p-5 text-white">
        <Database size={26} aria-hidden />
        <div className="min-w-0 flex-1 basis-48" role="status">
          <h2 className="font-semibold text-white">{data.running || busy === 'create' ? 'Backup in progress' : data.failed ? 'Backup needs attention' : ready ? 'Today’s backup is ready' : 'Waiting for today’s backup'}</h2>
          <p className="mt-1 text-sm text-white/80">{data.failed ? 'Check server storage and the backup key. Automatic retries run every 15 minutes.' : 'Runs at midnight IST or when the server starts.'}</p>
        </div>
        {(!ready || data.failed) && <Button variant="secondary" loading={data.running || busy === 'create'} disabled={!!busy} onClick={() => run()}>{data.failed ? 'Retry' : 'Back up now'}</Button>}
      </section>
      <Card title={'Backup history (' + data.files.length + ')'} pad={false}>
        {!data.files.length && <p className="p-5 text-sm">Completed backups will appear here.</p>}
        <ul className="divide-y divide-slate-100">
          {data.files.map(f => <li key={f.day} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <CheckCircle2 size={18} className="text-teal-700" aria-hidden />
            <div className="flex-1 basis-36">
              <p className="font-semibold">{dayLabel(f.day)}</p>
              <p className="text-xs text-slate-600">{new Date(f.completed).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })} IST · {(f.bytes / 1048576).toFixed(2)} MB</p>
            </div>
            <Button size="sm" variant="secondary" disabled={!!busy} loading={busy === f.day} aria-label={'Download backup for ' + dayLabel(f.day)} onClick={() => run(f.day)}><Download size={15}/> Download</Button>
          </li>)}
        </ul>
      </Card>
      <div className="flex gap-2 text-sm text-slate-600"><Lock className="mt-0.5 shrink-0" size={16}/>
        <div>Encrypted database only. Uploaded files are stored separately. Keep the recovery key in a secure location.
          <p className="mt-1">After a successful backup, copies older than seven calendar days are removed from the server. Downloaded copies stay on your device.</p>
        </div>
      </div>
    </div>}
  </>;
}
