import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Upload, Download, RefreshCw, Columns3, SlidersHorizontal, Bookmark, Trash2, MessageCircle, Phone } from 'lucide-react';
import api, { download } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useFetch, PageHeader, Card, Button, Modal, Field, Input, Textarea, Select, Loading, Empty, fmtDateTime, toast, errMsg } from '../../components/ui';
import { DeletedItems } from '../../components/listTools';
import { useLeadConfig, useIsManager, StageBadge, LeadTabs, waLink } from './shared';

type Filters = Record<string, string>;
const BLANK_FILTERS: Filters = { q: '', from: '', to: '', stage: '', subStage: '', owner: '', source: '', campaign: '', level: '', course: '', country: '', state: '', city: '', medium: '', followUp: '', payment: '', applied: '', reenquiry: '' };
const QUICK = ['from', 'to', 'stage', 'owner', 'source'];

// Columns of the lead grid; users choose which to show (remembered in this browser).
const COLUMNS: { key: string; label: string; sort?: string; render: (l: any, cfg: any) => any }[] = [
  { key: 'email', label: 'Email', sort: 'email', render: (l) => l.email || '-' },
  { key: 'phone', label: 'Mobile', render: (l) => (l.phone ? (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <a href={waLink(l.phone)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-emerald-700" aria-label={`WhatsApp ${l.phone}`}><MessageCircle size={14} /></a>
      <a href={`tel:${l.phone}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{l.phone}</a>
    </span>) : '-') },
  { key: 'createdAt', label: 'Registration date', sort: 'createdAt', render: (l) => <span className="whitespace-nowrap">{fmtDateTime(l.createdAt)}</span> },
  { key: 'source', label: 'Publisher', sort: 'source', render: (l) => l.source },
  { key: 'owner', label: 'Lead owner', render: (l) => (l.owner ? <><p className="whitespace-nowrap">{l.owner.name}</p><p className="text-xs text-ink-faint">{l.owner.email}</p></> : <span className="text-ink-faint">Not assigned</span>) },
  { key: 'country', label: 'Country', sort: 'country', render: (l) => l.country || '-' },
  { key: 'state', label: 'State', sort: 'state', render: (l) => l.state || '-' },
  { key: 'city', label: 'City', sort: 'city', render: (l) => l.city || '-' },
  { key: 'level', label: 'Program', sort: 'level', render: (l) => l.level || '-' },
  { key: 'course', label: 'Course', sort: 'course', render: (l) => l.course || '-' },
  { key: 'stage', label: 'Lead stage', sort: 'stage', render: (l, cfg) => <StageBadge stage={l.stage} config={cfg} /> },
  { key: 'subStage', label: 'Sub stage', sort: 'subStage', render: (l) => l.subStage || '-' },
  { key: 'remark', label: 'Remark', render: (l) => <span className="line-clamp-2 max-w-[220px] text-ink-soft">{l.remark || '-'}</span> },
  { key: 'nextFollowUp', label: 'Next follow-up', sort: 'nextFollowUp', render: (l) => (l.nextFollowUp
    ? <span className={`whitespace-nowrap ${new Date(l.nextFollowUp) < new Date() ? 'font-medium text-red-700' : ''}`}>{fmtDateTime(l.nextFollowUp)}</span> : '-') },
  { key: 'campaign', label: 'Campaign', sort: 'campaign', render: (l) => <span className="line-clamp-1 max-w-[220px]">{l.campaign || '-'}</span> },
  { key: 'enquiries', label: 'Enquiries', render: (l) => l.enquiries || 1 },
  { key: 'payment', label: 'Payment', render: (l) => (l.payment === 'paid' ? 'Paid' : l.payment === 'pending' ? 'Pending' : '-') },
];
const DEFAULT_COLS = ['email', 'phone', 'createdAt', 'source', 'owner', 'state', 'city', 'level', 'course', 'stage', 'subStage', 'remark', 'campaign'];
const COLS_KEY = 'vq_lead_columns';
const readCols = () => { try { const v = JSON.parse(localStorage.getItem(COLS_KEY) || 'null'); return Array.isArray(v) && v.length ? v : DEFAULT_COLS; } catch { return DEFAULT_COLS; } };

function AddLead({ open, onClose, onSaved, config }) {
  const manager = useIsManager();
  const blank = { name: '', phone: '', email: '', country: 'India', state: '', city: '', level: '', course: '', source: 'Walk-in', campaign: '', remark: '', owner: manager ? 'auto' : 'me' };
  const [f, setF] = useState<any>(blank);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setF(blank); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const { data, status } = await api.post('/leads', f);
      toast(status === 201 ? `Lead added${data.lead.owner ? '' : '. No lead owners are set up, so it is not assigned'}` : 'This student is already a lead. The enquiry was added to their timeline');
      onSaved(data.lead); onClose();
    } catch (err) { errMsg(err); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add lead"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button form="add-lead" type="submit" loading={busy}>Add lead</Button></>}>
      <form id="add-lead" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2"><Input required value={f.name} onChange={set('name')} /></Field>
        <Field label="Mobile" hint="Used to find duplicates"><Input value={f.phone} onChange={set('phone')} inputMode="tel" /></Field>
        <Field label="Email"><Input type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Country"><Input value={f.country} onChange={set('country')} /></Field>
        <Field label="State"><Input value={f.state} onChange={set('state')} /></Field>
        <Field label="City"><Input value={f.city} onChange={set('city')} /></Field>
        <Field label="Program"><Select value={f.level} onChange={set('level')} placeholder="Select" options={[...new Set(['UG', 'PG', ...config.programs.map((p) => p.level).filter(Boolean)])]} /></Field>
        <Field label="Course"><Input value={f.course} onChange={set('course')} placeholder="BCA, MBA..." list="lead-courses" />
          <datalist id="lead-courses">{config.programs.map((p) => <option key={`${p.level}${p.course}`} value={p.course} />)}</datalist></Field>
        <Field label="Source"><Select value={f.source} onChange={set('source')} options={config.sources} /></Field>
        <Field label="Campaign" className="sm:col-span-2"><Input value={f.campaign} onChange={set('campaign')} placeholder="Optional, e.g. Edu fair November" /></Field>
        {manager && (
          <Field label="Lead owner" className="sm:col-span-2">
            <Select value={f.owner} onChange={set('owner')} options={[{ value: 'auto', label: 'Assign automatically (round-robin)' }, { value: 'me', label: 'Me' },
              ...config.owners.map((o) => ({ value: o.user._id, label: `${o.user.name}${o.active ? '' : ' (on leave)'}` }))]} />
          </Field>
        )}
        <Field label="Remark" className="sm:col-span-2"><Textarea rows={2} value={f.remark} onChange={set('remark')} /></Field>
      </form>
    </Modal>
  );
}

function ImportLeads({ open, onClose, onDone, config }) {
  const manager = useIsManager();
  const [file, setFile] = useState<File | null>(null);
  const [opt, setOpt] = useState({ source: 'Excel import', campaign: '', owner: 'auto', welcome: false });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);
  useEffect(() => { if (open) { setFile(null); setResult(null); } }, [open]);
  const run = async () => {
    if (!file) return toast('Choose a file first', 'error');
    const fd = new FormData();
    fd.append('file', file);
    Object.entries(opt).forEach(([k, v]) => fd.append(k, String(v)));
    setBusy(true);
    try { const { data } = await api.post('/leads/import', fd); setResult(data); onDone(); } catch (e) { errMsg(e); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Import leads from Excel"
      footer={result ? <Button onClick={onClose}>Done</Button> : <><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={run} loading={busy}>Import</Button></>}>
      {result ? (
        <div className="space-y-2">
          <p><b className="text-primary">{result.created}</b> new leads added and assigned.</p>
          <p><b className="text-primary">{result.duplicates}</b> already existed; the enquiry was added to their timeline.</p>
          {result.errors.length > 0 && (
            <div className="rounded-md bg-red-50 p-3 text-sm text-red-800">
              <p className="font-medium">{result.errors.length} rows skipped</p>
              <ul className="mt-1 list-disc pl-5">{result.errors.slice(0, 10).map((e) => <li key={e.row}>Row {e.row}: {e.message}</li>)}</ul>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-ink-soft">Columns are matched by name (Name, Mobile, Email, City, Course, Source, Campaign...). Duplicates by mobile or email are not created twice.
            <button type="button" className="ml-1 font-medium text-primary-500 underline" onClick={() => download('/leads/import-template', undefined, 'lead-import-template').catch(errMsg)}>Download template</button></p>
          <Field label="Excel or CSV file"><input type="file" accept=".xlsx,.csv" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-sm" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Source for these leads" hint="A Source column in the file wins"><Select value={opt.source} onChange={(e) => setOpt({ ...opt, source: e.target.value })} options={config.sources} /></Field>
            <Field label="Campaign"><Input value={opt.campaign} onChange={(e) => setOpt({ ...opt, campaign: e.target.value })} /></Field>
          </div>
          {manager && (
            <Field label="Lead owner"><Select value={opt.owner} onChange={(e) => setOpt({ ...opt, owner: e.target.value })}
              options={[{ value: 'auto', label: 'Share among owners (round-robin)' }, ...config.owners.map((o) => ({ value: o.user._id, label: o.user.name }))]} /></Field>
          )}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={opt.welcome} onChange={(e) => setOpt({ ...opt, welcome: e.target.checked })} />Send the welcome email to imported leads</label>
        </div>
      )}
    </Modal>
  );
}

export default function LeadManager() {
  const { user } = useAuth();
  const manager = useIsManager();
  const nav = useNavigate();
  const { config } = useLeadConfig();
  const [filters, setFilters] = useState<Filters>(BLANK_FILTERS);
  const [draft, setDraft] = useState<Filters | null>(null); // advanced filter being edited
  const [qText, setQText] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' }>({ key: 'createdAt', dir: 'desc' });
  const [cols, setCols] = useState<string[]>(readCols);
  const [colPicker, setColPicker] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<'' | 'add' | 'import' | 'view' | 'bulk-assign' | 'bulk-stage'>('');
  const [bulk, setBulk] = useState<any>({});
  const [busy, setBusy] = useState(false);

  // Debounce the search box
  useEffect(() => { const t = setTimeout(() => { setFilters((f) => ({ ...f, q: qText })); setPage(1); }, 300); return () => clearTimeout(t); }, [qText]);

  const params = useMemo(() => ({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), page, limit, sort: sort.key, dir: sort.dir }), [filters, page, limit, sort]);
  const { data, loading, reload } = useFetch<{ items: any[]; total: number; syncedAt: string }>('/leads', params);
  const views = useFetch<any[]>('/leads/views');
  useEffect(() => { setSelected(new Set()); }, [data]);

  const setFilter = (k: string, v: string) => { setFilters({ ...filters, [k]: v }); setPage(1); };
  const activeCount = Object.entries(filters).filter(([k, v]) => v && k !== 'q').length;
  const extraCount = Object.entries(filters).filter(([k, v]) => v && k !== 'q' && !QUICK.includes(k)).length;
  const items = data?.items || [];
  const pages = Math.max(1, Math.ceil((data?.total || 0) / limit));
  const shown = COLUMNS.filter((c) => cols.includes(c.key));
  const stage = config.stages.find((s) => s.name === filters.stage);

  const toggleCol = (k) => {
    const next = cols.includes(k) ? cols.filter((x) => x !== k) : COLUMNS.map((c) => c.key).filter((x) => x === k || cols.includes(x));
    setCols(next);
    try { localStorage.setItem(COLS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  const sortBy = (key?: string) => { if (!key) return; setSort((s) => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : 'desc' })); };
  const applyView = (id: string) => {
    const v = views.data?.find((x) => x._id === id);
    if (!v) { setFilters(BLANK_FILTERS); setQText(''); return; }
    setFilters({ ...BLANK_FILTERS, ...v.filters }); setQText(v.filters?.q || ''); setPage(1);
    if (v.columns?.length) setCols(v.columns);
  };
  const [viewName, setViewName] = useState({ name: '', shared: false });
  const saveView = async () => {
    if (!viewName.name.trim()) return toast('Name the view', 'error');
    try { await api.post('/leads/views', { name: viewName.name, shared: viewName.shared, filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), columns: cols }); toast('View saved'); setModal(''); views.reload(); }
    catch (e) { errMsg(e); }
  };
  const deleteView = async (v) => {
    if (!window.confirm(`Delete the view "${v.name}"?`)) return;
    try { await api.delete(`/leads/views/${v._id}`); views.reload(); } catch (e) { errMsg(e); }
  };
  const runBulk = async (action: string, extra: any = {}) => {
    if (action === 'delete' && !window.confirm(`Delete ${selected.size} leads? You can restore them from Deleted leads.`)) return;
    setBusy(true);
    try { const { data: r } = await api.post('/leads/bulk', { ids: [...selected], action, ...extra }); toast(`${r.updated} leads updated`); setModal(''); reload(); }
    catch (e) { errMsg(e); } finally { setBusy(false); }
  };

  const allChecked = items.length > 0 && items.every((l) => selected.has(l._id));
  const sortMark = (key?: string) => (key && sort.key === key ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : '');

  return (
    <>
      <PageHeader title="Leads" subtitle={manager ? 'Every admission enquiry from every source, in one list.' : 'Leads assigned to you.'}
        actions={<>
          {manager && <DeletedItems base="/leads" title="Deleted leads" onRestored={reload} name={(l) => l.name}
            label={(l) => <><p className="font-medium">{l.name}</p><p className="text-xs text-ink-faint">{l.phone} {l.source} {l.owner?.name ? `| ${l.owner.name}` : ''}</p></>} />}
          {manager && <Button variant="secondary" onClick={() => setModal('import')}><Upload size={15} />Import</Button>}
          <Button onClick={() => setModal('add')}><Plus size={16} />Add lead</Button>
        </>} />
      <LeadTabs />

      <Card pad={false}>
        {/* Toolbar: views, search, tools */}
        <div className="flex flex-wrap items-center gap-2 border-b border-primary-50 p-3">
          <Select aria-label="Saved view" className="!w-auto" placeholder="All leads" value="" onChange={(e) => applyView(e.target.value)}
            options={(views.data || []).map((v) => ({ value: v._id, label: `${v.name}${v.shared ? ' (shared)' : ''}` }))} />
          <Button variant="ghost" size="sm" onClick={() => { setViewName({ name: '', shared: false }); setModal('view'); }}><Bookmark size={14} />Save view</Button>
          <Input type="search" placeholder="Search name, email, mobile, city" value={qText} onChange={(e) => setQText(e.target.value)} className="!w-auto min-w-[14rem] flex-1 sm:max-w-sm" />
          <div className="ml-auto flex items-center gap-1">
            {data?.syncedAt && <span className="hidden text-xs text-ink-faint md:inline">Updated {fmtDateTime(data.syncedAt)}</span>}
            <Button variant="ghost" size="sm" onClick={reload} aria-label="Refresh"><RefreshCw size={15} /></Button>
            <div className="relative">
              <Button variant="ghost" size="sm" onClick={() => setColPicker(!colPicker)} aria-expanded={colPicker}><Columns3 size={15} />Columns</Button>
              {colPicker && (
                <div className="absolute right-0 z-30 mt-1 w-56 rounded-md bg-white p-2 shadow-lg ring-1 ring-primary-100">
                  {COLUMNS.map((c) => (
                    <label key={c.key} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-primary-50">
                      <input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={cols.includes(c.key)} onChange={() => toggleCol(c.key)} />{c.label}
                    </label>
                  ))}
                  <button className="mt-1 w-full rounded px-2 py-1 text-left text-xs text-primary-500 hover:bg-primary-50" onClick={() => { setCols(DEFAULT_COLS); try { localStorage.removeItem(COLS_KEY); } catch { /* */ } }}>Reset to default</button>
                </div>
              )}
            </div>
            {manager && <Button variant="ghost" size="sm" onClick={() => download('/leads/export', Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), 'leads').catch(errMsg)}><Download size={15} />Export</Button>}
          </div>
        </div>

        {/* Quick filters */}
        <div className="flex flex-wrap items-end gap-2 border-b border-primary-50 bg-canvas/60 p-3">
          <Field label="Registered from" className="w-36"><Input type="date" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} /></Field>
          <Field label="To" className="w-36"><Input type="date" value={filters.to} min={filters.from} onChange={(e) => setFilter('to', e.target.value)} /></Field>
          <Field label="Lead stage" className="w-40"><Select value={filters.stage} placeholder="Any" onChange={(e) => setFilters({ ...filters, stage: e.target.value, subStage: '' })} options={config.stages.map((s) => s.name)} /></Field>
          {stage && stage.subStages.length > 1 && <Field label="Sub stage" className="w-44"><Select value={filters.subStage} placeholder="Any" onChange={(e) => setFilter('subStage', e.target.value)} options={stage.subStages} /></Field>}
          {manager && (
            <Field label="Lead owner" className="w-44"><Select value={filters.owner} placeholder="Anyone" onChange={(e) => setFilter('owner', e.target.value)}
              options={[{ value: 'none', label: 'Not assigned' }, ...config.owners.map((o) => ({ value: o.user._id, label: o.user.name }))]} /></Field>
          )}
          <Field label="Source" className="w-40"><Select value={filters.source} placeholder="Any" onChange={(e) => setFilter('source', e.target.value)} options={config.sources} /></Field>
          <Button variant="secondary" size="sm" className="mb-0.5" onClick={() => setDraft(filters)}><SlidersHorizontal size={14} />More filters{extraCount ? ` (${extraCount})` : ''}</Button>
          {activeCount > 0 && <Button variant="ghost" size="sm" className="mb-0.5" onClick={() => { setFilters({ ...BLANK_FILTERS, q: filters.q }); setPage(1); }}>Clear filters</Button>}
        </div>

        {/* Bulk bar */}
        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-sand-200 bg-sand-50 px-3 py-2 text-sm">
            <b className="text-primary">{selected.size} selected</b>
            <Button size="sm" variant="secondary" onClick={() => { setBulk({ stage: '', subStage: '', remark: '' }); setModal('bulk-stage'); }}>Change stage</Button>
            {manager && <Button size="sm" variant="secondary" onClick={() => { setBulk({ owner: 'auto' }); setModal('bulk-assign'); }}>Assign owner</Button>}
            {manager && <Button size="sm" variant="danger" onClick={() => runBulk('delete')}><Trash2 size={14} />Delete</Button>}
            <button className="ml-auto text-ink-soft hover:underline" onClick={() => setSelected(new Set())}>Clear selection</button>
          </div>
        )}

        {/* Grid */}
        {loading && !data ? <Loading /> : !items.length ? (
          <Empty title={activeCount || filters.q ? 'No leads match these filters' : 'No leads yet'}
            hint={activeCount || filters.q ? 'Try clearing a filter.' : 'Leads arrive from your website form, Facebook, Google Ads and partner APIs, or add and import them here.'}
            action={!activeCount && !filters.q && <Button onClick={() => setModal('add')}><Plus size={16} />Add lead</Button>} />
        ) : (
          <div className={`overflow-x-auto ${loading ? 'opacity-60' : ''}`}>
            <table className="tbl w-full min-w-[900px] border-collapse text-[13.5px]">
              <thead>
                <tr>
                  <th className="w-8"><input type="checkbox" aria-label="Select all on this page" className="h-4 w-4 accent-[#062a52]" checked={allChecked}
                    onChange={() => setSelected(allChecked ? new Set() : new Set(items.map((l) => l._id)))} /></th>
                  <th><button className="font-semibold" onClick={() => sortBy('name')}>Registered name{sortMark('name')}</button></th>
                  {shown.map((c) => <th key={c.key} className="whitespace-nowrap">{c.sort ? <button className="font-semibold" onClick={() => sortBy(c.sort)}>{c.label}{sortMark(c.sort)}</button> : c.label}</th>)}
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((l) => (
                  <tr key={l._id} className="cursor-pointer" onClick={() => nav(`/leads/${l._id}`)}>
                    <td className={l.stage === 'Untouched' && !l.firstContactAt ? 'border-l-[3px] border-l-red-600' : ''} onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label={`Select ${l.name}`} className="h-4 w-4 accent-[#062a52]" checked={selected.has(l._id)}
                        onChange={() => { const s = new Set(selected); if (s.has(l._id)) s.delete(l._id); else s.add(l._id); setSelected(s); }} />
                    </td>
                    <td className="whitespace-nowrap">
                      <Link to={`/leads/${l._id}`} onClick={(e) => e.stopPropagation()} className="font-medium text-primary-500 hover:underline">{l.name}</Link>
                      {l.enquiries > 1 && <span className="ml-1.5 rounded bg-sand-100 px-1 text-[11px] text-sand-600" title="Enquired more than once">×{l.enquiries}</span>}
                    </td>
                    {shown.map((c) => <td key={c.key}>{c.render(l, config)}</td>)}
                    <td onClick={(e) => e.stopPropagation()}>{l.phone && <a href={`tel:${l.phone}`} className="inline-flex rounded p-1 text-primary hover:bg-primary-50" aria-label={`Call ${l.name}`}><Phone size={15} /></a>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Paging */}
        {data && data.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-primary-50 px-4 py-3 text-[13px] text-ink-soft">
            <span>Showing <b className="text-primary">{(page - 1) * limit + 1}–{Math.min(page * limit, data.total)}</b> of <b className="text-primary">{data.total}</b> leads</span>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5">Rows
                <select className="field !w-auto !py-1" value={limit} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }}>{[20, 50, 100].map((n) => <option key={n}>{n}</option>)}</select>
              </label>
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <span>Page {page} of {pages}</span>
              <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          </div>
        )}
      </Card>

      <AddLead open={modal === 'add'} onClose={() => setModal('')} onSaved={(l) => { reload(); if (l?._id) nav(`/leads/${l._id}`); }} config={config} />
      <ImportLeads open={modal === 'import'} onClose={() => setModal('')} onDone={reload} config={config} />

      {/* Advanced filter */}
      <Modal open={!!draft} onClose={() => setDraft(null)} title="More filters" wide
        footer={<><Button variant="ghost" onClick={() => setDraft({ ...BLANK_FILTERS, q: filters.q })}>Clear all</Button><Button onClick={() => { setFilters(draft!); setPage(1); setDraft(null); }}>Apply filters</Button></>}>
        {draft && (
          <div className="grid gap-4 sm:grid-cols-3">
            {[['level', 'Program'], ['course', 'Course'], ['country', 'Country'], ['state', 'State'], ['city', 'City'], ['campaign', 'Campaign'], ['medium', 'Traffic channel']].map(([k, label]) => (
              <Field key={k} label={label}><Input value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} placeholder="Exact value; comma for several" /></Field>
            ))}
            <Field label="Follow-up"><Select value={draft.followUp} placeholder="Any" onChange={(e) => setDraft({ ...draft, followUp: e.target.value })}
              options={[{ value: 'today', label: 'Due today' }, { value: 'overdue', label: 'Overdue' }, { value: 'none', label: 'None scheduled' }]} /></Field>
            <Field label="Payment"><Select value={draft.payment} placeholder="Any" onChange={(e) => setDraft({ ...draft, payment: e.target.value })}
              options={[{ value: 'pending', label: 'Pending' }, { value: 'paid', label: 'Paid' }, { value: 'none', label: 'Not applied' }]} /></Field>
            <div className="space-y-2 pt-6 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={draft.applied === 'true'} onChange={(e) => setDraft({ ...draft, applied: e.target.checked ? 'true' : '' })} />Has an application</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={draft.reenquiry === 'true'} onChange={(e) => setDraft({ ...draft, reenquiry: e.target.checked ? 'true' : '' })} />Enquired more than once</label>
            </div>
          </div>
        )}
      </Modal>

      {/* Save view */}
      <Modal open={modal === 'view'} onClose={() => setModal('')} title="Save view"
        footer={<><Button variant="secondary" onClick={() => setModal('')}>Cancel</Button><Button onClick={saveView}>Save view</Button></>}>
        <div className="space-y-4">
          <p className="text-sm text-ink-soft">Saves the current filters and columns{activeCount ? ` (${activeCount} filters)` : ''}.</p>
          <Field label="View name"><Input value={viewName.name} onChange={(e) => setViewName({ ...viewName, name: e.target.value })} placeholder="e.g. Facebook leads this week" /></Field>
          {manager && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={viewName.shared} onChange={(e) => setViewName({ ...viewName, shared: e.target.checked })} />Share with the whole team</label>}
          {!!views.data?.length && (
            <div><p className="label">Saved views</p>
              <ul className="divide-y divide-primary-50 rounded-md border border-primary-100">
                {views.data.map((v) => (
                  <li key={v._id} className="flex items-center justify-between px-3 py-1.5 text-sm">
                    <span>{v.name} <span className="text-xs text-ink-faint">{v.shared ? 'shared' : ''}{String(v.user?._id) !== String(user._id) ? ` by ${v.user?.name}` : ''}</span></span>
                    {(String(v.user?._id) === String(user._id) || manager) && <button className="text-ink-faint hover:text-red-700" onClick={() => deleteView(v)} aria-label={`Delete ${v.name}`}><Trash2 size={14} /></button>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Modal>

      {/* Bulk modals */}
      <Modal open={modal === 'bulk-assign'} onClose={() => setModal('')} title={`Assign ${selected.size} leads`}
        footer={<><Button variant="secondary" onClick={() => setModal('')}>Cancel</Button><Button loading={busy} onClick={() => runBulk('assign', { owner: bulk.owner })}>Assign</Button></>}>
        <Field label="Lead owner"><Select value={bulk.owner} onChange={(e) => setBulk({ ...bulk, owner: e.target.value })}
          options={[{ value: 'auto', label: 'Share among owners (round-robin)' }, ...config.owners.map((o) => ({ value: o.user._id, label: o.user.name }))]} /></Field>
      </Modal>
      <Modal open={modal === 'bulk-stage'} onClose={() => setModal('')} title={`Change stage of ${selected.size} leads`}
        footer={<><Button variant="secondary" onClick={() => setModal('')}>Cancel</Button><Button loading={busy} disabled={!bulk.stage} onClick={() => runBulk('stage', bulk)}>Change stage</Button></>}>
        <div className="space-y-4">
          <Field label="Stage"><Select value={bulk.stage} placeholder="Choose" onChange={(e) => setBulk({ ...bulk, stage: e.target.value, subStage: '' })} options={config.stages.map((s) => s.name)} /></Field>
          {bulk.stage && <Field label="Sub stage"><Select value={bulk.subStage} placeholder="Choose" onChange={(e) => setBulk({ ...bulk, subStage: e.target.value })} options={config.stages.find((s) => s.name === bulk.stage)?.subStages || []} /></Field>}
          <Field label="Remark"><Textarea rows={2} value={bulk.remark} onChange={(e) => setBulk({ ...bulk, remark: e.target.value })} /></Field>
        </div>
      </Modal>
    </>
  );
}

