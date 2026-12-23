import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Mail, MapPin, Paperclip, Phone, RefreshCw, Search } from 'lucide-react';
import { fileUrl } from '../api';
import { Button, Empty, Input, Loading, PageHeader, useFetch } from '../components/ui';

interface StudentQuery {
  _id: string;
  body: string;
  createdAt: string;
  meta: { category: string; group: string; form: string; attachment?: { name: string; path: string } };
  student: {
    _id: string; name: string; leadNo: string; course?: string; email?: string; phone?: string;
    city?: string; state?: string; country?: string;
  };
}

function QueryCard({ item }: { item: StudentQuery }) {
  const { student, meta, createdAt, body } = item;
  const location = [student.city, student.state, student.country].filter(Boolean).join(', ');
  return <article className="grid overflow-hidden rounded-xl bg-white shadow-panel [overflow-wrap:anywhere] md:grid-cols-[minmax(245px,32%)_minmax(0,1fr)]">
    <div className="min-w-0 space-y-2 border-b border-primary-100 bg-primary-50/50 p-5 text-sm md:border-b-0 md:border-r">
      <Link to={'/leads/' + student._id} target="_blank" rel="noopener" title="Open lead in a new tab"
        className="inline-flex items-center gap-2 text-base font-semibold text-primary hover:underline">
        {student.name}<ArrowUpRight size={16} className="shrink-0"/>
      </Link>
      <p className="font-medium text-primary-500">{[student.leadNo, student.course].filter(Boolean).join(' · ')}</p>
      {student.email && <a className="flex items-center gap-2 hover:underline" href={'mailto:' + student.email}><Mail size={15} className="shrink-0 text-primary-400"/>{student.email}</a>}
      {student.phone && <a className="flex items-center gap-2 hover:underline" href={'tel:' + student.phone}><Phone size={15} className="shrink-0 text-primary-400"/>{student.phone}</a>}
      {location && <p className="flex items-center gap-2 text-ink-soft"><MapPin size={15} className="shrink-0"/>{location}</p>}
    </div>
    <div className="min-w-0 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-sans text-base font-semibold">{meta.category || 'General query'}</h2>
        <time dateTime={createdAt} className="text-xs text-ink-soft">{new Date(createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time>
      </div>
      <p className="mt-1 text-sm text-ink-soft">{[meta.group, meta.form].filter(Boolean).join(' · ')}</p>
      <p className="mt-4 whitespace-pre-wrap leading-relaxed">{body}</p>
      {meta.attachment && <a className="mt-4 inline-flex max-w-full items-center gap-2 text-sm font-medium text-primary-500 hover:underline"
        href={fileUrl(meta.attachment.path)} target="_blank" rel="noreferrer">
        <Paperclip size={15} className="shrink-0"/>{meta.attachment.name}
      </a>}
    </div>
  </article>;
}

export default function Queries() {
  const [text, setText] = useState('');
  const [params, setParams] = useState({ q: '', page: 1 });
  const { data, loading, error, reload } = useFetch<{ items: StudentQuery[]; total: number; pageSize: number }>('/queries', params);
  useEffect(() => {
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);
  const pages = data ? Math.ceil(data.total / data.pageSize) : 0;
  const go = (page: number) => {
    setParams({ ...params, page });
    window.scrollTo(0, 0);
  };
  return <>
    <PageHeader title="Student Queries" subtitle="Questions from the student portal, newest first."
      actions={<Button variant="secondary" onClick={reload} disabled={loading}><RefreshCw size={15}/>Refresh</Button>} />
    <form className="mb-5 flex flex-wrap items-center gap-2" onSubmit={e => {
      e.preventDefault();
      setParams({ q: text.trim(), page: 1 });
    }}>
      <Input type="search" className="min-w-0 sm:max-w-lg" placeholder="Student, lead number, contact, category or question" aria-label="Search student queries"
        maxLength={150} value={text} onChange={e => setText(e.target.value)}/>
      <Button type="submit" disabled={loading}><Search size={16}/>Search</Button>
      {params.q && <Button type="button" variant="ghost" onClick={() => { setText(''); setParams({ q: '', page: 1 }); }}>Clear</Button>}
      {data && !error && <span className="ml-auto text-sm text-ink-soft">{data.total} {data.total === 1 ? 'query' : 'queries'}</span>}
    </form>
    {error ? <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800">{error}</p>
      : loading ? <Loading/> : !data?.items.length ? <Empty title={params.q ? 'No matching queries' : 'No student queries yet'} />
      : <div className="space-y-4">{data.items.map(item => <QueryCard key={item._id} item={item}/>)}</div>}
    {!error && (pages > 1 || params.page > 1) && <nav aria-label="Query pages" className="mt-5 flex flex-wrap items-center justify-center gap-3 text-sm">
      <Button size="sm" variant="secondary" disabled={loading || params.page === 1} onClick={() => go(params.page - 1)}>Previous</Button>
      Page {params.page} of {pages}
      <Button size="sm" variant="secondary" disabled={loading || params.page >= pages} onClick={() => go(params.page + 1)}>Next</Button>
    </nav>}
  </>;
}
