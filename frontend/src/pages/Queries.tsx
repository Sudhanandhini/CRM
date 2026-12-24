import { PrivateFile } from '../components/PrivateFile';
import { useSectionTab } from '../components/sectionTabs';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Reply, Send, UserRound, Mail, MapPin, Paperclip, Phone, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../api';
import { Button, Empty, Input, Loading, PageHeader, Textarea, useFetch, toast, errMsg } from '../components/ui';

interface StudentQuery {
  _id: string;
  body: string;
  createdAt: string;
  assignee?: { name: string };
  meta: { replies?: { body: string; author: string; createdAt: string }[]; category: string; group: string; form: string; attachment?: { name: string; path: string } };
  student: {
    _id: string; name: string; leadNo: string; course?: string; email?: string; phone?: string;
    city?: string; state?: string; country?: string;
  };
}

const timestamp = (time: string) => new Date(time).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

function QueryCard({ item, admin, reload }: { item: StudentQuery; admin: boolean; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const replies = item.meta.replies || [];
  const send = async () => {
    if (!draft.trim() || sending) return;
    setSending(true);
    try {
      await api.post('/queries/' + item._id + '/replies', { body: draft.trim() });
      setOpen(false);
      setDraft('');
      toast('Reply sent to My Queries in the student portal');
      reload();
    } catch (e) { errMsg(e); } finally { setSending(false); }
  };
  const { student, meta, createdAt, body } = item;
  const location = [student.city, student.state, student.country].filter(Boolean).join(', ');
  return <article className="grid overflow-hidden rounded-xl bg-white shadow-panel [overflow-wrap:anywhere] md:grid-cols-[minmax(245px,30%)_minmax(0,1fr)]">
    <div className="min-w-0 space-y-2 border-b border-primary-100 bg-primary-50/50 p-5 text-sm md:border-b-0 md:border-r">
      <p className="text-xs font-medium uppercase tracking-wide text-ink-soft">Student</p>
      <Link to={'/leads/' + student._id} target="_blank" rel="noopener" title="Open lead in a new tab"
        className="inline-flex max-w-full items-center gap-2 text-base font-semibold text-primary hover:underline">
        {student.name}<ArrowUpRight size={16} className="shrink-0"/>
      </Link>
      <p className="font-medium text-primary-500">{[student.leadNo, student.course].filter(Boolean).join(' · ')}</p>
      {student.email && <a className="flex items-center gap-2 hover:underline" href={'mailto:' + student.email}><Mail size={15} className="shrink-0 text-primary-400"/>{student.email}</a>}
      {student.phone && <a className="flex items-center gap-2 hover:underline" href={'tel:' + student.phone}><Phone size={15} className="shrink-0 text-primary-400"/>{student.phone}</a>}
      {location && <p className="flex items-center gap-2 text-ink-soft"><MapPin size={15} className="shrink-0"/>{location}</p>}
      <div className="border-t border-primary-100 pt-3">
        <p className="text-xs text-ink-soft">Assigned to</p>
        <p className="mt-1 flex items-center gap-2 font-semibold"><UserRound size={15}/>{item.assignee?.name || 'Unassigned'}</p>
      </div>
    </div>
    <div className="min-w-0 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-sans text-base font-semibold">{meta.category || 'General query'}</h2>
          <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${replies.length ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
            {replies.length ? 'Replied' : 'Awaiting reply'}
          </span>
        </div>
        <time dateTime={createdAt} className="text-xs text-ink-soft">{timestamp(createdAt)}</time>
      </div>
      <p className="mt-1 text-sm text-ink-soft">{[meta.group, meta.form].filter(Boolean).join(' · ')}</p>
      <p className="mt-4 whitespace-pre-wrap leading-relaxed">{body}</p>
      {meta.attachment && <PrivateFile className="mt-4 inline-flex max-w-full items-center gap-2 text-sm font-medium text-primary-500 hover:underline"
        url={"/queries/" + item._id + "/attachment"} name={meta.attachment.name}>
        <Paperclip size={15} className="shrink-0"/>{meta.attachment.name}
      </PrivateFile>}
      {replies.map((reply, i) => <div key={i} className="mt-4 rounded-xl bg-primary-50 p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <strong>{reply.author}</strong><time className="text-xs text-ink-soft">{timestamp(reply.createdAt)}</time>
        </div>
        <p className="mt-1 whitespace-pre-wrap">{reply.body}</p>
      </div>)}
      {admin && <div className="mt-4 border-t border-primary-50 pt-4">
        {open ? <form onSubmit={e => { e.preventDefault(); void send(); }}>
          <label className="block text-sm font-medium">Reply to {student.name}
            <Textarea autoFocus required maxLength={2000} rows={4} placeholder="Write a reply for the student…" className="mt-2"
              value={draft} disabled={sending} onChange={e => setDraft(e.target.value)} />
          </label>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-soft">
            <span>Visible in the student’s My Queries section</span><span>{draft.length}/2000</span>
          </div>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" disabled={sending} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={!draft.trim()} loading={sending}><Send size={15}/>Send reply</Button>
          </div>
        </form> : <Button size="sm" variant={replies.length ? 'secondary' : 'primary'} onClick={() => setOpen(true)}>
          <Reply size={15}/>{draft ? 'Continue reply' : replies.length ? 'Reply again' : 'Reply'}
        </Button>}
      </div>}
    </div>
  </article>;
}

export default function Queries() {
  const { value, label } = useSectionTab('/queries');
  const group = value === 'general' || value === 'admission' ? label + ' Query' : '';
  return <QueryList key={group} group={group} />;
}

function QueryList({ group }: { group: string }) {
  const { value, select, tabs } = useSectionTab('/queries');
  const admin = useAuth().user.role === 'admin';
  const [text, setText] = useState('');
  const [groupStatus, setGroupStatus] = useState('all');
  const status = group ? groupStatus : value;
  const [search, setSearch] = useState('');
  const [paging, setPaging] = useState({ status, page: 1 });
  const params = { q: search, page: paging.status === status ? paging.page : 1, status: status === 'all' ? '' : status };
  const { data, loading, error, reload } = useFetch<{ items: StudentQuery[]; total: number; pageSize: number }>(admin ? '/queries' : '/queries/assigned', { ...params, group });
  useEffect(() => {
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);
  const pages = data ? Math.ceil(data.total / data.pageSize) : 0;
  useEffect(() => {
    if (paging.status !== status) setPaging({ status, page: 1 });
    else if (data && !loading && !error && paging.page > Math.max(1, pages)) setPaging({ status, page: Math.max(1, pages) });
  }, [data, loading, error, paging, status, pages]);
  const go = (page: number) => {
    setPaging({ status, page });
    window.scrollTo(0, 0);
  };
  return <>
    <PageHeader title={group || (admin ? 'Student Queries' : 'Assigned queries')}
      subtitle={admin ? 'Review questions and reply directly in the student portal.' : 'Questions from students assigned to you. Admissions staff send replies.'}
      actions={<Button variant="secondary" onClick={reload} disabled={loading}><RefreshCw size={15}/>Refresh</Button>} />
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3 shadow-panel">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Query status">
        {tabs.filter(([key]) => key !== 'general' && key !== 'admission').map(([key, label]) =>
          <button key={key} aria-pressed={status === key} onClick={() => group ? setGroupStatus(key) : select(key)}
            className={`rounded-lg px-3 py-2 text-sm font-medium ${status === key ? 'bg-primary text-white' : 'text-ink-soft hover:bg-primary-50'}`}>{key === 'all' ? 'All' : label}</button>)}
      </div>
      <form className="flex w-full flex-wrap items-center gap-2 sm:w-auto" onSubmit={e => {
        e.preventDefault();
        setSearch(text.trim()); setPaging({ status, page: 1 });
      }}>
      <Input type="search" className="min-w-0 sm:!w-72" placeholder="Student, lead no., owner or question" aria-label="Search student queries"
        maxLength={150} value={text} onChange={e => setText(e.target.value)}/>
      <Button type="submit" disabled={loading}><Search size={16}/>Search</Button>
      {params.q && <Button type="button" variant="ghost" onClick={() => { setText(''); setSearch(''); setPaging({ status, page: 1 }); }}>Clear</Button>}
      </form>
    </div>
    {data && !error && <p aria-live="polite" className="mb-3 text-sm font-medium text-ink-soft">{data.total} {data.total === 1 ? 'query' : 'queries'}</p>}
    {error ? <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800">{error}</p>
      : loading && !data ? <Loading/> : !data?.items.length ? <Empty title={params.q || params.status ? 'No matching queries' : 'No student queries yet'} />
      : <div className="space-y-4">{data.items.map(item => <QueryCard key={item._id} item={item} admin={admin} reload={reload}/>)}</div>}
    {!error && (pages > 1 || params.page > 1) && <nav aria-label="Query pages" className="mt-5 flex flex-wrap items-center justify-center gap-3 text-sm">
      <Button size="sm" variant="secondary" disabled={loading || params.page === 1} onClick={() => go(params.page - 1)}>Previous</Button>
      Page {params.page} of {pages}
      <Button size="sm" variant="secondary" disabled={loading || params.page >= pages} onClick={() => go(params.page + 1)}>Next</Button>
    </nav>}
  </>;
}
