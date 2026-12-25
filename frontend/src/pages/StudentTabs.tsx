import { PrivateFile } from '../components/PrivateFile';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AxiosInstance } from 'axios';
import { ArrowRight, CheckCircle2, ChevronDown, CreditCard, FileQuestion, Mail, MessageSquare, MessagesSquare, Paperclip, RefreshCw, Search } from 'lucide-react';
import { Modal, Pagination, usePaged } from '../components/ui';


const input = 'w-full rounded-md border border-primary-100 bg-white px-3 py-2.5 text-sm font-normal text-ink outline-none focus:border-primary disabled:bg-canvas';
const button = 'rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-white hover:bg-primary-800 disabled:opacity-50';
const outline = 'rounded-md border border-primary-100 px-3 py-2 text-sm font-medium text-primary hover:bg-canvas disabled:opacity-50';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const errorOf = (e: any) => e.response?.data?.message || 'Could not reach admissions. Please try again.';
const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPT = '.pdf,.doc,.docx,.jpg,.jpeg,.png';

type Progress = { name: string; filled: number; total: number };

export function StudentDashboard({ profile, action, navigate }: { profile: any; action: ReactNode; navigate: (tab: string) => void }) {
  const app = profile.app;
  const sections: Progress[] = app?.progress || [];
  const total = sections.reduce((n, s) => n + s.total, 0);
  const filled = sections.reduce((n, s) => n + s.filled, 0);
  const percent = total ? Math.floor(100 * filled / total) : 0;
  const next = sections.find(s => s.filled < s.total);
  const status = !app ? 'Not started' :
    ({ draft: 'In progress', correction: 'Corrections requested', submitted: 'Submitted', approved: 'Approved', rejected: 'Not approved' }[app.status] || app.status);
  const note = !profile.emailVerified || !profile.profileComplete ? 'Verify your email and complete My Profile to start your application.'
    : !app ? 'Your profile is ready. Open the application to begin filling in your details.'
    : app.status === 'correction' ? 'Open your application to review the requested corrections and resubmit.'
    : app.status === 'draft' ? next ? `Continue with ${next.name} and save your changes.` : 'All required fields are complete. Review your answers and confirm submission.'
    : app.submittedAt ? 'Submitted on ' + when(app.submittedAt) : 'Open the application to view the admission decision.';
  const payment = app?.payment;
  const paid = payment?.status === 'paid';
  const paused = app?.status === 'correction' || app?.status === 'rejected';
  const due = app?.fee > 0 && !paused && (payment?.status === 'pending' || payment?.status === 'failed');
  const paymentStatus = !app ? 'Not started' : paid ? 'Paid' : paused ? 'Not due' : app.fee === 0 ? 'No fee' : payment?.status === 'failed' ? 'Failed' : due ? 'Pending' : 'Not due yet';
  const paymentNote = !app ? 'Your application fee will appear here after you save your first draft.'
    : paid ? 'Payment received. Your receipt is available in the application.'
    : paused ? 'No payment is due while the application is in this status.'
    : app.fee === 0 ? 'No payment is required for this application.'
    : payment?.status === 'failed' ? 'Payment failed. Check the payment details before trying again.'
    : due ? 'Open your application to complete payment or view payment instructions.'
    : 'Complete the form and confirm your details before paying the application fee.';
  return <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.8fr)_minmax(320px,1fr)]">
    <section className="min-w-0 overflow-hidden rounded-2xl bg-white shadow-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-br from-primary to-primary-500 p-4 text-white sm:gap-5 sm:p-8">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p className="text-xs font-semibold uppercase tracking-widest text-sand-200">Admission overview</p>
          <h2 className="mt-2 font-sans text-xl font-semibold text-white sm:text-2xl">{app?.course || profile.course} application</h2>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <span className="rounded-full bg-white/15 px-3 py-1">{status}</span>
            {app?.applicationNo && <span>{app.applicationNo}</span>}
          </div>
        </div>
        <div className="relative grid h-20 w-20 shrink-0 place-content-center text-center sm:h-28 sm:w-28">
          <svg className="absolute inset-0 -rotate-90" viewBox="0 0 100 100" fill="none" strokeWidth="7" aria-hidden>
            <circle cx="50" cy="50" r="45" stroke="currentColor" opacity=".16"/>
            <circle cx="50" cy="50" r="45" pathLength="100" strokeDasharray={`${percent} 100`} stroke="currentColor" className="text-teal-300"/>
          </svg>
          <strong className="text-lg sm:text-2xl">{percent}%</strong><span className="text-[10px] text-primary-100 sm:text-xs">Form filled</span>
        </div>
      </div>
      <div className="space-y-5 p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-sans text-base font-semibold">Application progress</h3>
          {!!total && <span className="text-sm text-ink-soft">{filled} of {total} fields filled</span>}
        </div>
        {sections.map((s, i) => <div key={s.name}>
          <div className="mb-2 flex items-center gap-2 text-sm">
            {s.filled === s.total ? <CheckCircle2 size={18} className="text-teal-600"/> : <span className="grid h-5 w-5 place-items-center rounded-full bg-primary-50 text-xs text-primary-500">{i+1}</span>}
            <span className="font-medium">{s.name}</span><span className="ml-auto tabular-nums text-ink-soft">{s.filled} / {s.total}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-primary-50"><div className={'h-full rounded-full ' + (s.filled === s.total ? 'bg-teal-600' : 'bg-primary-400')} style={{ width: 100 * s.filled / s.total + '%' }}/></div>
        </div>)}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-primary-50 pt-5">
          <p className="min-w-[12rem] flex-1 text-sm leading-relaxed text-ink-soft">{note}</p>{action}
        </div>
      </div>
    </section>
    <div className="grid min-w-0 gap-5">
      <section className="space-y-4 rounded-2xl bg-white p-6 shadow-panel">
        <h2 className="flex items-center gap-2 font-sans text-base font-semibold"><CreditCard size={19}/>Application fee</h2>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-2xl text-primary">{app?.fee != null ? '₹' + Number(app.fee).toLocaleString('en-IN') : '—'}</strong>
          <span className={'rounded-full px-3 py-1 text-xs font-medium ' + (paid ? 'bg-teal-50 text-teal-800' : due ? 'bg-amber-50 text-amber-900' : 'bg-primary-50 text-primary-500')}>{paymentStatus}</span>
        </div>
        {paid && <div className="space-y-1 text-sm text-ink-soft">
          {payment.paidAt && <p>Paid on {when(payment.paidAt)}</p>}
          {payment.receiptNo && <p>Receipt {payment.receiptNo}</p>}
        </div>}
        <p className="rounded-lg bg-canvas p-4 text-sm leading-relaxed text-ink-soft">{paymentNote}</p>
        {app && <button className="flex items-center gap-2 text-sm font-semibold text-primary-500 hover:underline" onClick={() => navigate(paid ? 'All Application Forms' : 'My Payments')}>{paid ? 'View receipt' : 'View payment details'}<ArrowRight size={16}/></button>}
      </section>
      <button onClick={() => navigate('My Queries')} className="flex items-center gap-4 rounded-2xl bg-white p-5 text-left shadow-panel hover:ring-1 hover:ring-primary-200">
        <MessagesSquare className="shrink-0 text-primary-500" size={22}/>
        <span className="flex-1"><strong className="block font-semibold text-primary">My Queries</strong><span className="text-sm text-ink-soft">{profile.queries?.length ? 'View questions sent to admissions' : 'Ask the admissions team a question'}</span></span>
        <ArrowRight size={17}/>
      </button>
    </div>
  </div>;
}

/** Searchable dropdown with group headings, e.g. "Admission Query" > "Fees Details". */
function CategorySelect({ groups, value, onChange }: { groups: Record<string, string[]>; value: { group: string; category: string }; onChange: (v: { group: string; category: string }) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const term = q.trim().toLowerCase();
  const shown = Object.entries(groups).map(([g, items]) => [g, g.toLowerCase().includes(term) ? items : items.filter(i => i.toLowerCase().includes(term))] as const).filter(([, items]) => items.length);
  return <div ref={box} className="relative min-w-0" onKeyDown={e => {
    if (open && e.key === 'Escape') { e.preventDefault(); setOpen(false); box.current?.querySelector('button')?.focus(); }
  }}>
    <button type="button" aria-labelledby="category-label category-value" aria-haspopup="listbox" aria-expanded={open} className={input + ' flex items-center justify-between gap-2 text-left'} onClick={() => { setOpen(!open); setQ(''); }}>
      <span id="category-value" className={'truncate ' + (value.category ? '' : 'text-ink-soft')}>{value.category ? `${value.category} (${value.group})` : 'Select query category'}</span><ChevronDown size={16} className="shrink-0"/>
    </button>
    {open && <div className="absolute z-20 mt-1 w-full rounded-md border border-primary-100 bg-white p-2 shadow-lg">
      <label className="flex items-center gap-2 rounded border border-primary-100 px-2"><input autoFocus aria-label="Search categories" className="w-full py-1.5 text-sm outline-none" value={q} onChange={e => setQ(e.target.value)}/><Search size={15} className="text-ink-soft"/></label>
      <ul role="listbox" className="mt-2 max-h-60 overflow-y-auto text-sm">
        {shown.map(([g, items]) => <li key={g}><div className="px-2 py-1 font-semibold text-primary">{g}</div>
          <ul>{items.map(i => <li key={i}><button type="button" role="option" aria-selected={value.category === i && value.group === g}
            className={'w-full rounded px-5 py-1.5 text-left hover:bg-canvas ' + (value.category === i && value.group === g ? 'bg-canvas font-medium' : '')}
            onClick={() => { onChange({ group: g, category: i }); setOpen(false); }}>{i}</button></li>)}</ul></li>)}
        {!shown.length && <li className="px-2 py-2 text-ink-soft">No matching category</li>}
      </ul>
    </div>}
  </div>;
}

export function MyQueries({ client, profile, reload }: { client: AxiosInstance; profile: any; reload: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState({ group: '', category: '' });
  const [form, setForm] = useState(profile.app ? 'application' : 'general');
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [captcha, setCaptcha] = useState({ svg: '', token: '' });
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const refresh = () => { setAnswer(''); setCaptcha({ svg: '', token: '' }); client.get('/captcha').then(r => setCaptcha(r.data)).catch(e => setError(errorOf(e))); };
  const show = () => {
    setOpen(true); setError(''); setNotice(''); setPick({ group: '', category: '' }); setBody(''); setFile(null);
    setForm(profile.app ? 'application' : 'general'); refresh();
  };
  const choose = (f: File | undefined) => {
    setError('');
    if (!f) return setFile(null);
    if (f.size > MAX_BYTES) { setFile(null); setError('The attachment must be 2 MB or smaller.'); if (fileInput.current) fileInput.current.value = ''; return; }
    setFile(f);
  };
  const submit = async () => {
    if (!pick.category) return setError('Select a query category.');
    setBusy(true); setError('');
    try {
      const data = new FormData();
      Object.entries({ group: pick.group, category: pick.category, form, body, captcha: answer, captchaToken: captcha.token }).forEach(([k, v]) => data.append(k, v));
      if (file) data.append('attachment', file);
      await client.post('/queries', data);
      await reload();
      setOpen(false); setNotice('Your query has been sent to the admissions team.');
    } catch (e) { setError(errorOf(e)); refresh(); } finally { setBusy(false); }
  };
  const appLabel = profile.app ? `${profile.app.course || profile.course} application${profile.app.applicationNo ? ' ' + profile.app.applicationNo : ''}` : '';
  const [queries, setQueries] = useState<any[]>(profile.queries || []);
  const paged = usePaged(queries);
  const [refreshError, setRefreshError] = useState(false);
  useEffect(() => {
    setQueries(profile.queries || []);
    let active = true;
    const checkReplies = async () => {
      if (document.hidden) return;
      try {
        const { data } = await client.get('/queries');
        if (active) { setQueries(data); setRefreshError(false); }
      } catch { if (active) setRefreshError(true); }
    };
    void checkReplies();
    const timer = window.setInterval(checkReplies, 60000);
    window.addEventListener('focus', checkReplies);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', checkReplies); };
  }, [client, profile.queries]);
  return <section className="space-y-4">
    {refreshError && <p role="alert" className="text-sm text-amber-800">Could not refresh replies. Your last saved questions are shown.</p>}
    {notice && <p role="status" className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {queries.length ? <>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-sans text-lg font-semibold">Query history</h2><button className={button + ' inline-flex items-center gap-2'} onClick={show}><MessagesSquare size={16}/>Ask a Query</button></div>
      {paged.items.map(q => <article key={q._id} className="rounded-xl border border-primary-100 bg-white p-5 shadow-sm [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div><p className="font-semibold text-primary">{q.meta?.category || 'General query'}</p>
            <p className="text-xs text-ink-soft">{[q.meta?.group, q.meta?.form].filter(Boolean).join(' · ')}</p></div>
          <time className="text-xs text-ink-soft">{when(q.createdAt)}</time>
        </div>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm">{q.body}</p>
        {q.meta?.attachment && <PrivateFile className="mt-3 inline-flex items-center gap-1 text-sm text-blue-700 underline" url={"/student/queries/" + q._id + "/attachment"} name={q.meta.attachment.name}><Paperclip size={14}/>{q.meta.attachment.name}</PrivateFile>}
        {q.meta?.replies?.length ? q.meta.replies.map((reply, i) => (
          <div key={i} className="mt-4 rounded-lg border-l-4 border-teal-600 bg-teal-50/60 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-teal-800">Admissions reply · {reply.author}</strong>
              <time className="text-xs text-ink-soft">{when(reply.createdAt)}</time>
            </div>
            <p className="mt-2 whitespace-pre-wrap">{reply.body}</p>
          </div>
        )) : <p className="mt-3 inline-block rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">Awaiting reply</p>}
      </article>)}
      <Pagination paged={paged} className="rounded-xl border border-primary-100 bg-white"/>
    </> : <div className="grid place-items-center gap-3 rounded-lg border border-primary-100 bg-white p-10 text-center shadow-sm">
      <FileQuestion size={56} className="text-sand"/>
      <p className="font-semibold text-primary">No queries yet</p>
      <p className="text-sm text-ink-soft">Have a question about admissions, fees or your application? Ask our team.</p>
      <button className={button} onClick={show}>Ask a Query</button>
    </div>}

    <Modal centered open={open} title="Ask a Query" onClose={() => !busy && setOpen(false)} footer={<>
      <button type="button" className={outline} disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
      <button type="submit" form="student-query" className={button} disabled={busy || !profile.emailVerified || !captcha.token}>{busy ? 'Sending…' : 'Send query'}</button>
    </>}>
      <form id="student-query" className="grid items-start gap-5 p-4 sm:grid-cols-2 sm:p-6" onSubmit={e => { e.preventDefault(); void submit(); }}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-primary-50 px-4 py-3 text-sm sm:col-span-2">
          <span className="text-ink-soft">From</span>
          <strong className="font-semibold text-primary [overflow-wrap:anywhere]">{profile.name}</strong>
          <span className="text-ink-soft [overflow-wrap:anywhere]">{profile.email}</span>
        </div>
        <div className="grid min-w-0 gap-2 text-sm font-medium">
          <span id="category-label">Query category <span className="text-red-600">*</span></span>
          <CategorySelect groups={profile.queryCategories || {}} value={pick} onChange={setPick}/>
        </div>
        <label className="grid min-w-0 gap-2 text-sm font-medium">
          <span>Related application <span className="text-red-600">*</span></span>
          <select className={input + ' h-[42px] min-w-0'} required value={form} onChange={e => setForm(e.target.value)}>
            {profile.app && <option value="application">{appLabel}</option>}
            <option value="general">General (no application)</option>
          </select>
        </label>
        <div className="grid gap-2 sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="query-body" className="text-sm font-medium">Your question <span className="text-red-600">*</span></label>
            <span className="text-xs tabular-nums text-ink-soft">{body.length}/500</span>
          </div>
          <textarea id="query-body" className={input} rows={4} required maxLength={500} placeholder="Describe your question for the admissions team." value={body} onChange={e => setBody(e.target.value)}/>
        </div>
        <div className="grid min-w-0 gap-2 text-sm">
          <span className="font-medium">Attachment <span className="font-normal text-ink-soft">(optional)</span></span>
          <label className="flex min-w-0 cursor-pointer items-center gap-2 rounded-md border border-dashed border-primary-200 bg-canvas px-3 py-3.5 text-primary hover:bg-primary-50 focus-within:ring-2 focus-within:ring-primary-300">
            <Paperclip size={16} className="shrink-0"/><span className="truncate">{file ? file.name : 'Choose a file'}</span>
            <input ref={fileInput} type="file" accept={ACCEPT} className="sr-only" onChange={e => choose(e.target.files?.[0])}/>
          </label>
          {file && <button type="button" className="justify-self-start text-xs text-red-700 underline" onClick={() => { setFile(null); if (fileInput.current) fileInput.current.value = ''; }}>Remove attachment</button>}
          <p className="text-xs text-ink-soft">PDF, DOC, DOCX, JPG, JPEG or PNG up to 2 MB</p>
        </div>
        <div className="grid min-w-0 gap-2">
          <label htmlFor="captcha-answer" className="text-sm font-medium">Verification code <span className="text-red-600">*</span></label>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-md border border-primary-100 bg-white p-1">
              {captcha.svg ? <img alt="Verification code" width={140} height={40} src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(captcha.svg)}/> : <span className="h-10 w-[140px]"/>}
              <button type="button" aria-label="New captcha" className="rounded p-1 hover:bg-canvas" onClick={refresh}><RefreshCw size={16}/></button>
            </div>
            <input id="captcha-answer" className={input + ' h-[50px] min-w-0 flex-[1_1_9rem]'} required autoComplete="off" placeholder="Enter the code" value={answer} onChange={e => setAnswer(e.target.value)}/>
          </div>
        </div>
        {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800 sm:col-span-2">{error}</p>}
        {!profile.emailVerified && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900 sm:col-span-2">Verify your email in My Profile before sending a query.</p>}
      </form>
    </Modal>
  </section>;
}

export function MyCommunications({ client, profile }: { client: AxiosInstance; profile: any }) {
  const now = new Date();
  const first = Math.min(now.getFullYear() - 5, profile.joined ? new Date(profile.joined).getFullYear() : now.getFullYear());
  const years = Array.from({ length: now.getFullYear() - first + 1 }, (_, i) => now.getFullYear() - i);
  const [year, setYear] = useState('');
  const [month, setMonth] = useState('');
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState('');
  const search = (params: Record<string, string> = {}) => {
    setError('');
    client.get('/communications', { params }).then(r => setItems(r.data)).catch(e => { setError(errorOf(e)); setItems([]); });
  };
  useEffect(() => { search(); }, []);
  const paged = usePaged(items);
  const groups: [string, any[]][] = [];
  paged.items.forEach(m => {
    const d = new Date(m.createdAt); const key = MONTHS[d.getMonth()] + ' ' + d.getFullYear();
    const last = groups[groups.length - 1];
    if (last?.[0] === key) last[1].push(m); else groups.push([key, [m]]);
  });
  return <section className="space-y-5">
    {/* <form className="grid gap-3 rounded-lg bg-primary-50/60 p-4 md:grid-cols-[1fr_1fr_auto]" onSubmit={e => { e.preventDefault(); search(year ? { year, ...(month ? { month } : {}) } : {}); }}>
      <select aria-label="Select year" className={input} value={year} onChange={e => { setYear(e.target.value); if (!e.target.value) setMonth(''); }}>
        <option value="">Select Year</option>{years.map(y => <option key={y} value={y}>{y}</option>)}
      </select>
      <select aria-label="Select month" className={input} value={month} disabled={!year} title={year ? '' : 'Select a year first'} onChange={e => setMonth(e.target.value)}>
        <option value="">Select Month</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </select>
      <button className={button + ' inline-flex items-center justify-center gap-2 md:min-w-[200px]'}><Search size={16}/>Search</button>
    </form> */}
    {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {items === null ? <p className="text-sm text-ink-soft">Loading…</p> : !items.length ?
      <div className="rounded-lg border border-primary-100 bg-white p-10 text-center text-sm text-ink-soft shadow-sm">No communications found{year ? ' for this period' : ''}.</div> :
      groups.map(([label, list]) => <div key={label} className="space-y-2">
        <h2 className="text-sm text-ink-soft">{label}</h2>
        <div className="divide-y divide-primary-50 rounded-lg border border-primary-100 bg-white shadow-sm">
          {list.map(m => <div key={m._id} className="grid gap-3 p-5 sm:grid-cols-[170px_1fr]">
            <div><p className="text-xs text-ink-soft">Date &amp; Time</p><p className="text-sm">{when(m.createdAt)}</p></div>
            <div className="min-w-0">
              {m.type === 'sms' ? <MessageSquare size={18} className="text-primary"/> : <Mail size={18} className="text-primary"/>}
              <p className="mt-1 text-sm font-semibold">{m.type === 'application' ? 'Admission notification' : m.type === 'sms' ? 'SMS message' : 'Email'}</p>
              {m.body ? <button type="button" aria-expanded={openId === m._id} className="text-left text-sm font-medium text-blue-700 hover:underline" onClick={() => setOpenId(openId === m._id ? '' : m._id)}>{m.subject}</button>
                : <p className="text-sm font-medium text-blue-700">{m.subject}</p>}
              {openId === m._id && <p className="mt-2 whitespace-pre-wrap break-words rounded-md bg-canvas p-3 text-sm">{m.body}</p>}
            </div>
          </div>)}
        </div>
      </div>)}
    <Pagination paged={paged} className="rounded-lg border border-primary-100 bg-white"/>
  </section>;
}
