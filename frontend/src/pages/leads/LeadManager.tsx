import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Upload, Download, RefreshCw, Columns3, Bookmark, Trash2, MessageCircle, Phone, Search, Filter, ListFilter, ChevronDown, MoreVertical, FilterX, ExternalLink, Copy } from 'lucide-react';
import api, { download } from '../../api';
import { useFetch, Button, Modal, Field, Input, Textarea, Select, Loading, Empty, fmtDateTime, toast, errMsg } from '../../components/ui';
import { DeletedItems } from '../../components/listTools';
import { useLeadConfig, useIsManager, StageBadge, LeadTabs, LeadNumber, waLink } from './shared';
import { MultiFilter, DateFilter, DATE_PRESETS, Menu, MenuItem, usePopover } from './filterControls';

type Filters = Record<string, string>;
const BLANK_FILTERS: Filters = { q: '', range: '', from: '', to: '', stage: '', owner: '', course: '', country: '', state: '', followUp: '', payment: '', applied: '', reenquiry: '' };
const QUICK = ['range', 'from', 'to', 'stage', 'owner', 'course', 'country', 'state'];
const syncFmt = (d?: string) => (d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(' at ', ' ') : '-');
const AUTO_SYNC_MS = 120000; // refresh the grid every 2 minutes while the tab is open

function openLeadTab(id: string) {
  const details = window.open(`/leads/${encodeURIComponent(id)}`, '_blank');
  if (!details) {
    toast('Allow pop-ups for this site to open Lead Details in a new tab.', 'error');
    return;
  }
  // Let the tab inherit sessionStorage for Previous/Next before clearing its opener.
  details.opener = null;
}

// Columns of the lead grid; users choose which to show (remembered in this browser).
const COLUMNS: { key: string; label: string; sort?: string; render: (l: any, cfg: any) => any }[] = [
  { key: 'email', label: 'Email', sort: 'email', render: (l) => l.email ? <a href={'mailto:' + l.email} className="hover:underline" onClick={e => e.stopPropagation()}>{l.email}</a> : '-' },
  { key: 'phone', label: 'Mobile', render: (l) => (l.phone ? (
    <span className="inline-flex max-w-full items-center gap-1.5">
      <a href={waLink(l.phone)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-emerald-700" aria-label={`WhatsApp ${l.phone}`}><MessageCircle size={14} /></a>
      <a href={`tel:${l.phone}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{l.phone}</a>
    </span>) : '-') },
  { key: 'createdAt', label: 'Registered', sort: 'createdAt', render: (l) => fmtDateTime(l.createdAt) },
  { key: 'source', label: 'Source', sort: 'source', render: (l) => l.source },
  { key: 'owner', label: 'Lead Owner', render: (l) => (l.owner ? <><p>{l.owner.name}</p><p className="text-xs text-ink-faint">{l.owner.email}</p></> : <span className="text-ink-faint">Not assigned</span>) },
  { key: 'country', label: 'Registered Country', sort: 'country', render: (l) => l.country || '-' },
  { key: 'state', label: 'State', sort: 'state', render: (l) => l.state || <span className="text-ink-faint">State Not Available</span> },
  { key: 'city', label: 'City', sort: 'city', render: (l) => l.city || <span className="text-ink-faint">City Not Available</span> },
  { key: 'level', label: 'Program', sort: 'level', render: (l) => l.level || <span className="text-ink-faint">Program Not Available</span> },
  { key: 'course', label: 'Course', sort: 'course', render: (l) => l.course || <span className="text-ink-faint">Course Not Available</span> },
  { key: 'stage', label: 'Lead Stage', sort: 'stage', render: (l, cfg) => <StageBadge stage={l.stage} config={cfg} /> },
  { key: 'subStage', label: 'Lead Sub Stage', sort: 'subStage', render: (l) => l.subStage || '-' },
  { key: 'remark', label: 'Lead Remark', render: (l) => <span className="line-clamp-2 max-w-[220px] text-ink-soft">{l.remark || '-'}</span> },
  { key: 'nextFollowUp', label: 'Next Follow-up', sort: 'nextFollowUp', render: (l) => (l.nextFollowUp
    ? <span className={new Date(l.nextFollowUp) < new Date() ? 'font-medium text-red-700' : undefined}>{fmtDateTime(l.nextFollowUp)}</span> : '-') },
  { key: 'campaign', label: 'Primary Registration Campaign', sort: 'campaign', render: (l) => <span className="line-clamp-1 block max-w-[260px]" title={l.campaign}>{l.campaign || '-'}</span> },
  { key: 'enquiries', label: 'Enquiries', render: (l) => l.enquiries || 1 },
  { key: 'payment', label: 'Payment', render: (l) => (l.payment === 'paid' ? 'Paid' : l.payment === 'pending' ? 'Pending' : '-') },
];
const DEFAULT_COLS = ['email', 'phone', 'createdAt', 'source', 'owner'];
const COLS_KEY = 'vq_lead_columns_v2';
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
      toast(status === 201 ? `Lead ${data.lead.leadNo} added${data.lead.owner ? '' : '. No lead owners are set up, so it is not assigned'}` : `Repeat enquiry added to ${data.lead.leadNo}`);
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
  const manager = useIsManager();
  const nav = useNavigate();
  const { config } = useLeadConfig();
  const opts = useFetch<Record<string, string[]>>('/leads/filter-options');
  const [filters, setFilters] = useState<Filters>(BLANK_FILTERS);
  const [draft, setDraft] = useState<Filters | null>(null); // advanced filter being edited
  const [qText, setQText] = useState('');

  const [showFilters, setShowFilters] = useState(() => window.innerWidth >= 640);

  const [limit, setLimit] = useState(20);
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' }>({ key: 'createdAt', dir: 'desc' });
  const [cols, setCols] = useState<string[]>(readCols);
  const [colPicker, setColPicker] = useState(false);
  const columnsRef = usePopover(colPicker, () => setColPicker(false));

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<'' | 'add' | 'import' | 'bulk-assign' | 'bulk-stage'>('');
  const [bulk, setBulk] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [viewId, setViewId] = useState('');
  // "Load more" pages appended under the first page
  const [more, setMore] = useState<{ page: number; items: any[] }>({ page: 1, items: [] });
  const [loadingMore, setLoadingMore] = useState(false);

  // Debounce the search box
  useEffect(() => { const t = setTimeout(() => setFilters((f) => (f.q === qText ? f : { ...f, q: qText })), 300); return () => clearTimeout(t); }, [qText]);

  const query = useMemo(() => ({
    ...Object.fromEntries(Object.entries(filters).filter(([k, v]) => v && k !== 'range')),
    ...(viewId === 'untouched' && filters.stage === 'Untouched' && { untouched: 'true' }),
  }), [filters, viewId]);
  const params = useMemo(() => ({ ...query, page: 1, limit, sort: sort.key, dir: sort.dir }), [query, limit, sort]);
  const { data, loading, error, reload } = useFetch<{ items: any[]; total: number; syncedAt: string }>('/leads', params);
  const views = useFetch<any[]>('/leads/views');
  useEffect(() => { setSelected(new Set()); setMore({ page: 1, items: [] }); }, [data]);

  // Sync: refresh every 2 minutes while the tab is visible (relative date presets move with the clock).
  const sync = () => {
    if (filters.range && DATE_PRESETS[filters.range]) {
      const [from, to] = DATE_PRESETS[filters.range]();
      if (from !== filters.from || to !== filters.to) { setFilters({ ...filters, from, to }); return; }
    }
    reload(); opts.reload();
  };
  const syncRef = useRef(sync);
  syncRef.current = sync; // the timer always calls the latest version (current filters)
  const selRef = useRef(0);
  selRef.current = selected.size;
  const canResumeSync = useRef(false);
  canResumeSync.current = !selected.size && !loading && !loadingMore && more.page === 1;
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === 'visible' && canResumeSync.current) syncRef.current();
    };
    document.addEventListener('visibilitychange', onReturn);
    const t = setInterval(() => { if (document.visibilityState === 'visible' && !selRef.current) syncRef.current(); }, AUTO_SYNC_MS);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, []);

  const setFilter = (k: string, v: string) => {
    if (k === 'stage' && viewId === 'untouched' && v !== 'Untouched') setViewId('');
    setFilters({ ...filters, [k]: v });
  };
  // Date range counts once; search is shown separately
  const activeCount = Object.entries(filters).filter(([k, v]) => v && !['q', 'range', 'from', 'to'].includes(k)).length + (filters.from || filters.to ? 1 : 0);
  const advActive = Object.entries(filters).filter(([k, v]) => v && k !== 'q' && !QUICK.includes(k)).length;
  const items = [...(data?.items || []), ...more.items];
  useEffect(() => { try { sessionStorage.setItem('vq_lead_nav', JSON.stringify(items.map((l) => l._id))); } catch { /* */ } }, [data, more]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = data?.total || 0;
  const shown = COLUMNS.filter(c => cols.includes(c.key));
  const additional = shown.length - DEFAULT_COLS.length;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const { data: d } = await api.get('/leads', { params: { ...params, page: more.page + 1 } });
      setMore({ page: more.page + 1, items: [...more.items, ...d.items] });
    } catch (e) { errMsg(e); } finally { setLoadingMore(false); }
  };
  const toggleCol = (k) => {
    const next = cols.includes(k) ? cols.filter((x) => x !== k) : COLUMNS.map((c) => c.key).filter((x) => x === k || cols.includes(x));
    setCols(next);
    try { localStorage.setItem(COLS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  const sortBy = (key?: string) => { if (!key) return; setSort((st) => ({ key, dir: st.key === key && st.dir === 'desc' ? 'asc' : 'desc' })); };
  const applyView = (id: string) => {
    setViewId(id);
    if (id === 'untouched') {
      setFilters({ ...filters, stage: 'Untouched' });
      return;
    }
    const v = views.data?.find((x) => x._id === id);
    if (!v) { setFilters(BLANK_FILTERS); setQText(''); return; }
    const f = { ...BLANK_FILTERS };
    for (const key of Object.keys(f)) f[key] = v.filters?.[key] || '';
    if (f.range && DATE_PRESETS[f.range]) [f.from, f.to] = DATE_PRESETS[f.range](); // "Today" in a saved view means today
    setFilters(f); setQText(v.filters?.q || '');
    if (v.columns?.length) setCols(v.columns);
  };
  const runBulk = async (action: string, extra: any = {}) => {
    if (action === 'delete' && !window.confirm(`Delete ${selected.size} leads? You can restore them from Deleted leads.`)) return;
    setBusy(true);
    try { const { data: r } = await api.post('/leads/bulk', { ids: [...selected], action, ...extra }); toast(`${r.updated} leads updated`); setModal(''); reload(); }
    catch (e) { errMsg(e); } finally { setBusy(false); }
  };
  const clearFilters = () => { setFilters({ ...BLANK_FILTERS, q: filters.q }); setViewId(''); };

  const allChecked = items.length > 0 && items.every((l) => selected.has(l._id));
  const SortIcon = ({ k }: { k?: string }) => (k ? <span className={`ml-1 text-[11px] ${sort.key === k ? 'text-blue-600' : 'text-ink-faint'}`}>{sort.key === k ? (sort.dir === 'asc' ? '↑' : '↓') : '↑↓'}</span> : null);
  const iconBtn = 'inline-flex h-[38px] items-center justify-center gap-1.5 rounded-md border border-primary-100 px-2 text-[13px] font-medium hover:bg-primary-50 sm:px-3';
  const owners = [{ value: 'none', label: 'Not assigned' }, ...config.owners.map((o) => ({ value: o.user._id, label: o.user.name }))];
  return (
    <>
      <LeadTabs />

      <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-sans text-xl font-semibold">Lead Manager</h1>
            {data && <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-white">{total.toLocaleString('en-IN')}</span>}
          </div>
          <button type="button" onClick={sync} disabled={loading} title="Refresh leads · Updates automatically every 2 minutes"
            className="mt-1 inline-flex items-center gap-1.5 text-xs text-ink-soft hover:text-blue-700">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''}/>
            {error ? 'Refresh failed · Retry' : loading ? 'Refreshing leads…' : `Updated ${syncFmt(data?.syncedAt)}`}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {manager && <button type="button" className={iconBtn} onClick={() => download('/leads/export', query, 'leads').catch(errMsg)} aria-label="Download Excel" title="Download Excel"><Download size={16} /><span className="hidden sm:inline">Export</span></button>}
          {manager && <DeletedItems base="/leads" title="Deleted leads" onRestored={reload} name={(l) => l.name}
            label={(l) => <><p className="font-medium">{l.name}</p><p className="text-xs text-ink-faint">{l.phone} {l.source} {l.owner?.name ? `| ${l.owner.name}` : ''}</p></>} />}
          <div className="flex rounded-md bg-primary text-white">
            <button type="button" onClick={() => setModal('add')} className="inline-flex items-center gap-1 rounded-l-md px-2 py-2 text-sm font-medium hover:bg-primary-700 sm:px-4"><Plus size={15}/>Add lead</button>
            {manager && (
              <Menu align="right" button={(toggle) => <button type="button" onClick={toggle} className="h-full border-l border-white/25 px-2 hover:bg-primary-700" aria-label="More add options"><ChevronDown size={16} /></button>}>
                {(close) => <>
                  <MenuItem onClick={() => { close(); setModal('add'); }}><Plus size={14} />Add a lead</MenuItem>
                  <MenuItem onClick={() => { close(); setModal('import'); }}><Upload size={14} />Import from Excel</MenuItem>
                </>}
              </Menu>
            )}
          </div>
        </div>
      </header>

      <div className="mb-3 rounded-xl border border-primary-100 bg-white p-3">
        <div className="relative flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 basis-full md:flex-1 md:min-w-[250px]">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
            <Input type="search" aria-label="Search leads" placeholder="Name, lead no., email or mobile" value={qText} onChange={(e) => setQText(e.target.value)} className="!w-full !py-2 !pl-9 !text-[13px]" />
          </div>
          <div className="flex max-w-full flex-auto md:flex-none items-center rounded-md border border-primary-100 bg-white">
            <label className="flex min-w-0 grow items-center gap-1.5 pl-3 text-[14px]">
              <Bookmark size={14} className="text-ink-soft" />
              <select aria-label="Saved view" value={viewId} onChange={(e) => applyView(e.target.value)} className="min-w-0 w-full md:max-w-[150px] cursor-pointer bg-transparent py-2 pr-1 text-[14px] focus:outline-none">
                <option value="">{manager ? 'All leads' : 'My leads'}</option>
                <option value="untouched">Untouched</option>
                {(views.data || []).map((v) => <option key={v._id} value={v._id}>{v.name}{v.shared ? ' (shared)' : ''}</option>)}
              </select>
            </label>
          </div>
          <div ref={columnsRef} className="md:relative">
            <button type="button" className={`${iconBtn} ${colPicker ? 'bg-blue-50 text-blue-600' : ''}`} onClick={() => setColPicker(!colPicker)} aria-expanded={colPicker} aria-label="Columns" title="Columns"><Columns3 size={16} /><span className="hidden sm:inline">Columns</span></button>
            {colPicker && (
              <div className="absolute left-0 z-40 mt-1 max-h-[60dvh] w-60 max-w-full overflow-y-auto rounded-lg bg-white p-2 shadow-xl ring-1 ring-primary-100 md:left-auto md:right-0 md:max-w-none">
                <p className="px-2 pb-1 text-xs font-medium text-ink-faint">Choose columns</p>
                {COLUMNS.map((c) => (
                  <label key={c.key} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-blue-50">
                    <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={cols.includes(c.key)} onChange={() => toggleCol(c.key)} />{c.label}
                  </label>
                ))}
                <button className="mt-1 w-full rounded px-2 py-1 text-left text-xs text-blue-600 hover:bg-blue-50" onClick={() => { setCols(DEFAULT_COLS); try { localStorage.removeItem(COLS_KEY); } catch { /* */ } }}>Reset to default</button>
              </div>
            )}
          </div>
          <button type="button" className={`${iconBtn} ${showFilters ? 'border-primary-200 bg-primary-50 text-primary' : ''} relative`} onClick={() => setShowFilters(!showFilters)} aria-pressed={showFilters} aria-label="Show filters" title="Filters">
            <Filter size={16} />Filters{activeCount > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[16px] rounded-full bg-blue-600 px-1 text-[10px] font-bold leading-4 text-white">{activeCount}</span>}
          </button>
          {!!activeCount && <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 py-2 text-[13px] font-medium text-blue-700 hover:underline">
            <FilterX size={15}/>Clear filters
          </button>}
        </div>
        {showFilters && (
          <div className={`mt-3 grid grid-cols-2 items-center gap-x-2 gap-y-4 border-t border-primary-50 pt-4 sm:grid-cols-3 [&>div>button]:w-full ${manager ? 'xl:grid-cols-7' : 'xl:grid-cols-6'}`}>
            <DateFilter label="Registered" from={filters.from} to={filters.to} range={filters.range} onChange={(v) => setFilters({ ...filters, ...v })} />
            <MultiFilter label="Lead Stage" value={filters.stage} options={config.stages.map((st) => st.name)} onChange={(v) => setFilter('stage', v)} />
            {manager && <MultiFilter label="Owner" value={filters.owner} options={owners} onChange={(v) => setFilter('owner', v)} />}
            <MultiFilter label="Course" value={filters.course} options={opts.data?.course || []} onChange={(v) => setFilter('course', v)} />
            <MultiFilter label="Country" value={filters.country} options={opts.data?.country || []} onChange={(v) => setFilter('country', v)} />
            <MultiFilter label="State" value={filters.state} options={opts.data?.state || []} onChange={(v) => setFilter('state', v)} />
            <button type="button" onClick={() => setDraft(filters)} className="flex h-[38px] items-center justify-center gap-1 rounded-md bg-primary-50 text-[13px] font-medium text-primary hover:bg-primary-100">
              <ListFilter size={16} />Advanced{advActive ? ` (${advActive})` : ''}
            </button>
          </div>
        )}
      </div>

      <div className="panel rounded-xl">
        {/* Bulk bar */}
        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-blue-100 bg-blue-50 px-3 py-2 text-sm">
            <b className="text-blue-700">{selected.size} selected</b>
            <Button size="sm" variant="secondary" onClick={() => { setBulk({ stage: '', subStage: '', remark: '' }); setModal('bulk-stage'); }}>Change stage</Button>
            {manager && <Button size="sm" variant="secondary" onClick={() => { setBulk({ owner: 'auto' }); setModal('bulk-assign'); }}>Assign owner</Button>}
            {manager && <Button size="sm" variant="danger" onClick={() => runBulk('delete')}><Trash2 size={14} />Delete</Button>}
            <button className="ml-auto text-ink-soft hover:underline" onClick={() => setSelected(new Set())}>Clear selection</button>
          </div>
        )}

        {/* Grid */}
        {error ? <Empty title="Could not load leads" hint={error} action={<Button onClick={reload}>Retry</Button>} /> : loading && !data ? <Loading /> : !items.length ? (
          <Empty title={activeCount || filters.q ? 'No leads match these filters' : 'No leads yet'}
            hint={activeCount || filters.q ? 'Try clearing a filter.' : 'Leads arrive from your website form, Facebook, Google Ads and partner APIs, or add and import them here.'}
            action={activeCount || filters.q ? <Button variant="secondary" onClick={() => { clearFilters(); setQText(''); }}>Clear filters</Button> : <Button onClick={() => setModal('add')}><Plus size={16} />Add lead</Button>} />
        ) : (
          <div className={`lead-list ${additional > 0 ? 'overflow-x-auto' : 'lead-compact'} ${loading ? 'opacity-60' : ''}`}>
            <table style={{ minWidth: additional > 0 ? 1216 + additional * 150 : undefined }} className="w-full table-fixed border-separate border-spacing-0 text-[13px] [overflow-wrap:anywhere]">
              <thead className={additional > 0 ? undefined : "sticky top-14 z-20"}>
                <tr className="[&>th]:border-b [&>th]:border-primary-100 [&>th]:bg-primary-50 [&>th]:px-2 [&>th]:py-2 [&>th]:text-left [&>th]:font-medium [&>th]:text-ink">
                  <th className="w-9"><input type="checkbox" aria-label="Select all shown" className="h-4 w-4 accent-blue-600" checked={allChecked}
                    onChange={() => setSelected(allChecked ? new Set() : new Set(items.map((l) => l._id)))} /></th>
                  <th className={additional > 0 ? 'w-[218px]' : 'w-[18%]'}><button className="font-medium" onClick={() => sortBy('name')}>Name<SortIcon k="name" /></button></th>
                  <th className="w-[124px]"><button className="font-medium" onClick={() => sortBy('leadNo')}>Lead no.<SortIcon k="leadNo" /></button></th>
                  {shown.map((c) => <th key={c.key} className={c.key === 'email' ? (additional > 0 ? 'w-[256px]' : 'w-[21%]') : undefined}>{c.sort ? <button className="font-medium" onClick={() => sortBy(c.sort)}>{c.label}<SortIcon k={c.sort} /></button> : c.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {items.map((l) => {
                  const fresh = l.stage === 'Untouched' && !l.firstContactAt;
                  return (
                    <tr key={l._id} className={`lead-row group cursor-pointer ${selected.has(l._id) ? '[&>td]:!bg-blue-50' : ''} [&>td]:border-b [&>td]:border-primary-50 [&>td]:bg-white [&>td]:px-2 [&>td]:py-2 [&>td]:align-middle hover:[&>td]:bg-[#f5f8ff]`} onClick={() => openLeadTab(l._id)}>
                      <td className={`${fresh ? 'shadow-[inset_3px_0_0_#dc2626]' : ''}`} onClick={(e) => e.stopPropagation()} title={fresh ? 'Not contacted yet' : undefined}>
                        <input type="checkbox" aria-label={`Select ${l.name}`} className="h-4 w-4 accent-blue-600" checked={selected.has(l._id)}
                          onChange={() => { const st = new Set(selected); if (st.has(l._id)) st.delete(l._id); else st.add(l._id); setSelected(st); }} />
                      </td>
                      <td>
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                          <Link to={`/leads/${l._id}`} target="_blank" rel="noopener" title={`${l.name} (opens in a new tab)`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
                              e.preventDefault();
                              openLeadTab(l._id);
                            }} className="min-w-0 font-semibold text-blue-700 hover:underline">
                            <span className="block">{l.name}</span>
                          </Link>
                          {fresh && !cols.includes('stage') && <span className="block text-xs font-medium text-red-700">Untouched</span>}
                          </div>
                          <span className="flex shrink-0 items-center" onClick={(e) => e.stopPropagation()}>
                            {l.enquiries > 1 && <Link to={`/leads/duplicates?q=${l.leadNo}`} className="mr-1 rounded bg-sand-100 px-1.5 py-1 text-xs text-sand-600 hover:underline" title="View repeat enquiries">×{l.enquiries}</Link>}
                            <Menu align="left" button={(toggle) => <button type="button" onClick={toggle} className="rounded p-1 text-ink-soft hover:bg-primary-50" aria-label={`Actions for ${l.name}`}><MoreVertical size={16} /></button>}>
                              {(close) => <>
                                <MenuItem onClick={() => { close(); openLeadTab(l._id); }}><ExternalLink size={14} />Open lead</MenuItem>
                                {l.phone && <MenuItem onClick={() => { close(); window.location.href = `tel:${l.phone}`; }}><Phone size={14} />Call {l.phone}</MenuItem>}
                                {l.phone && <MenuItem onClick={() => { close(); window.open(waLink(l.phone), '_blank', 'noopener'); }}><MessageCircle size={14} />WhatsApp</MenuItem>}
                                {l.phone && <MenuItem onClick={() => { close(); navigator.clipboard?.writeText(l.phone).then(() => toast('Mobile number copied')); }}><Copy size={14} />Copy mobile</MenuItem>}
                              </>}
                            </Menu>
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap"><LeadNumber value={l.leadNo} /></td>
                      {shown.map(c => <td key={c.key} data-label={c.label}>{c.render(l, config)}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer: load more, total, rows */}
        {data && total > 0 && (
          <div className="grid grid-cols-1 items-center gap-2 border-t border-primary-50 px-4 py-2.5 text-[13px] text-ink-soft sm:grid-cols-3">
            <span>Showing {items.length} of {total} leads</span>
            <div className="flex justify-center">
              {items.length < total
                ? <Button size="sm" variant="secondary" loading={loadingMore} onClick={loadMore}><RefreshCw size={13} />Load More Leads</Button>
                : <span className="text-xs text-ink-faint">All leads shown</span>}
            </div>
            <div className="flex items-center justify-end gap-2">
              <label className="flex items-center gap-1.5">Show Rows
                <select className="field !w-auto !py-1" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>{[20, 50, 100, 200].map((n) => <option key={n}>{n}</option>)}</select>
              </label>
            </div>
          </div>
        )}
      </div>

      <AddLead open={modal === 'add'} onClose={() => setModal('')} onSaved={(l) => { reload(); if (l?._id) nav(`/leads/${l._id}`); }} config={config} />
      <ImportLeads open={modal === 'import'} onClose={() => setModal('')} onDone={reload} config={config} />

      {/* Advanced filter */}
      <Modal open={!!draft} onClose={() => setDraft(null)} title="Advanced filter" wide
        footer={<><Button variant="ghost" onClick={() => setDraft({ ...BLANK_FILTERS, q: filters.q })}>Clear all</Button><Button onClick={() => { if (!draft?.stage && viewId === 'untouched') setViewId(''); setFilters(draft!); setDraft(null); }}>Apply filters</Button></>}>
        {draft && (
          <div className="grid gap-4 sm:grid-cols-3">
            {[['course', 'Course'], ['country', 'Country'], ['state', 'State']].map(([k, label]) => (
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

