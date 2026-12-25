import { useEffect, useState, useCallback, useRef } from 'react';
import type { ReactNode, ButtonHTMLAttributes, InputHTMLAttributes, TextareaHTMLAttributes, SelectHTMLAttributes, Dispatch, SetStateAction } from 'react';
import { X, Loader2, ChevronLeft, ChevronRight, Paperclip } from 'lucide-react';
import api from '../api';

/* ---------- data hook ---------- */
// Responses are untyped JSON by default; pass a type (useFetch<Course[]>) where the shape matters.
export function useFetch<T = any>(url: string | null | undefined | false, params?: Record<string, unknown>) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!!url);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(params || {});
  const latest = useRef(0); // ignore a slow response once a newer request has started
  const load = useCallback(async () => {
    const request = ++latest.current;
    const current = () => request === latest.current;
    if (!url) { setData(null); setLoading(false); return; }
    setLoading(true); setError(null);
    try { const { data: next } = await api.get(url, { params }); if (current()) setData(next); }
    catch (e) { if (current()) setError(e.message); }
    finally { if (current()) setLoading(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, key]);
  useEffect(() => { load(); }, [load]);
  return { data: data as T, loading, error, reload: load, setData: setData as Dispatch<SetStateAction<T>> };
}

/* ---------- toast ---------- */
// `action` = { label, onClick } adds a button to the toast (e.g. Restore after a delete).
export interface ToastAction { label: string; onClick: () => void }
type ToastTone = 'ok' | 'error';
interface ToastItem { id: number; message: string; tone: ToastTone; action?: ToastAction }

export const toast = (message: string, tone: ToastTone = 'ok', action?: ToastAction) => window.dispatchEvent(new CustomEvent('vq-toast', { detail: { message, tone, action } }));
export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    const on = (ev: Event) => {
      const e = ev as CustomEvent<Omit<ToastItem, 'id'>>;
      const id = Math.random();
      setItems((x) => [...x, { id, ...e.detail }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), e.detail.action ? 8000 : 3800);
    };
    window.addEventListener('vq-toast', on);
    return () => window.removeEventListener('vq-toast', on);
  }, []);
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex w-[min(92vw,360px)] flex-col gap-2" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`flex items-center justify-between gap-3 rounded-md border-l-4 bg-white px-4 py-3 text-sm shadow-lg ${t.tone === 'error' ? 'border-red-600 text-red-800' : 'border-sand-400 text-primary'}`}>
          <span>{t.message}</span>
          {t.action && (
            <button className="shrink-0 rounded px-2 py-1 font-semibold text-primary underline-offset-2 hover:bg-primary-50 hover:underline"
              onClick={() => { setItems((x) => x.filter((i) => i.id !== t.id)); t.action!.onClick(); }}>{t.action.label}</button>
          )}
        </div>
      ))}
    </div>
  );
}

/* ---------- primitives ---------- */
const VARIANTS: Record<string, string> = {
  primary: 'bg-primary text-white hover:bg-primary-600',
  sand: 'bg-sand text-primary hover:bg-sand-400',
  secondary: 'bg-white text-primary ring-1 ring-primary-200 hover:bg-primary-50',
  ghost: 'text-primary hover:bg-primary-50',
  danger: 'bg-white text-red-700 ring-1 ring-red-200 hover:bg-red-50',
};
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'sand' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  loading?: boolean;
}

export function Button({ variant = 'primary', size = 'md', loading, className = '', children, ...p }: ButtonProps) {
  const sz = size === 'sm' ? 'px-2.5 py-1.5 text-[13px]' : 'px-4 py-2 text-[14px]';
  return (
    <button {...p} disabled={loading || p.disabled}
      className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${sz} ${VARIANTS[variant]} ${className}`}>
      {loading && <Loader2 size={15} className="animate-spin" />}{children}
    </button>
  );
}

interface FieldProps { label?: ReactNode; hint?: ReactNode; children?: ReactNode; className?: string }
export const Field = ({ label, hint, children, className = '' }: FieldProps) => (
  <label className={`block ${className}`}><span className="label">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-ink-faint">{hint}</span>}</label>
);
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`field ${p.className || ''}`} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={4} {...p} className={`field ${p.className || ''}`} />;
export type Option = string | { value: string | number; label: ReactNode };
export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> { options?: readonly Option[]; placeholder?: string }
export const Select = ({ options = [], placeholder, ...p }: SelectProps) => (
  <select {...p} className={`field ${p.className || ''}`}>
    {placeholder !== undefined && <option value="">{placeholder}</option>}
    {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
  </select>
);

/* ---------- file picker ---------- */
// Keep in step with backend/src/middleware/upload.ts
export const MAX_FILES = 10;
export const MAX_FILE_MB = 10;
const FILE_ACCEPT = '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.png,.jpg,.jpeg,.webp,.gif,.zip';
const fmtSize = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function FileChip({ file, onRemove }: { file: File; onRemove: () => void }) {
  const isImage = file.type.startsWith('image/');
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!isImage) return undefined;
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file, isImage]);
  return (
    <li className="flex items-center gap-2 rounded-md border border-primary-100 bg-white p-2">
      {url ? <img src={url} alt="" className="h-10 w-10 shrink-0 rounded object-cover" />
        : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-primary-50 text-[10px] font-semibold uppercase text-primary">{file.name.split('.').pop()!.slice(0, 4)}</span>}
      <span className="min-w-0 flex-1"><span className="block truncate text-sm">{file.name}</span><span className="block text-xs text-ink-faint">{fmtSize(file.size)}</span></span>
      <button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`} className="rounded p-1 text-ink-faint hover:bg-red-50 hover:text-red-700"><X size={15} /></button>
    </li>
  );
}

// Each pick (or drop) adds to the list instead of replacing it; images show a thumbnail.
interface FilePickerProps { label?: ReactNode; hint?: ReactNode; files: File[]; onChange: (files: File[]) => void; max?: number; className?: string }
export function FilePicker({ label, hint, files, onChange, max = MAX_FILES, className = '' }: FilePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const add = (picked: File[]) => {
    const next = [...files];
    for (const f of picked) {
      if (f.size > MAX_FILE_MB * 1048576) { toast(`"${f.name}" is larger than ${MAX_FILE_MB} MB`, 'error'); continue; }
      if (next.some((x) => x.name === f.name && x.size === f.size)) continue;
      if (next.length >= max) { toast(`You can attach up to ${max} files`, 'error'); break; }
      next.push(f);
    }
    onChange(next);
  };
  return (
    <div className={className}>
      {label && <span className="label">{label}</span>}
      <div onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); add([...e.dataTransfer.files]); }}
        className={`rounded-md border border-dashed p-3 ${dragging ? 'border-primary-400 bg-primary-50' : 'border-primary-200'}`}>
        <input ref={inputRef} type="file" multiple accept={FILE_ACCEPT} className="hidden"
          onChange={(e) => { add([...(e.target.files || [])]); e.target.value = ''; }} />
        {files.length > 0 && (
          <ul className="mb-3 grid gap-2 sm:grid-cols-2">
            {files.map((f, i) => <FileChip key={`${f.name}-${f.size}-${f.lastModified}`} file={f} onRemove={() => onChange(files.filter((_, j) => j !== i))} />)}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => inputRef.current?.click()} disabled={files.length >= max}>
            <Paperclip size={14} />{files.length ? 'Add more files' : 'Choose files'}
          </Button>
          <span className="text-xs text-ink-faint">{files.length ? `${files.length} of ${max} attached` : 'or drag and drop here'}</span>
        </div>
      </div>
      {hint && <span className="mt-1 block text-xs text-ink-faint">{hint}</span>}
    </div>
  );
}


export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-primary-100 pb-4">
      <div>
        <h1 className="text-[26px] font-semibold leading-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-ink-soft">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

interface CardProps { title?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; pad?: boolean }
export function Card({ title, actions, children, className = '', pad = true }: CardProps) {
  return (
    <section className={`panel ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-2 border-b border-primary-50 px-5 py-3">
          {title && <h2 className="text-[17px] font-semibold">{title}</h2>}{actions}
        </div>
      )}
      <div className={pad ? 'p-5' : ''}>{children}</div>
    </section>
  );
}

export type Tone = 'green' | 'red' | 'amber' | 'blue' | 'sand' | 'grey';
const TONES: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200', red: 'bg-red-50 text-red-800 ring-red-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200', blue: 'bg-primary-50 text-primary ring-primary-100',
  sand: 'bg-sand-100 text-sand-600 ring-sand-200', grey: 'bg-canvas text-ink-soft ring-primary-100',
};
export const Badge = ({ tone = 'grey', children }: { tone?: Tone; children?: ReactNode }) => (
  <span className={`inline-flex items-center rounded px-2 py-0.5 text-[12px] font-medium ring-1 ring-inset ${TONES[tone]}`}>{children}</span>
);
const STATUS_TONE: Record<string, Tone> = { paid: 'green', evaluated: 'green', sent: 'green', completed: 'green', approved: 'green', published: 'green', verified: 'blue',
  pending: 'amber', submitted: 'blue', scheduled: 'sand', draft: 'grey', resubmit: 'amber', rejected: 'red', failed: 'red', overdue: 'red', missing: 'red' };
export const StatusBadge = ({ status }: { status?: string }) => <Badge tone={(status && STATUS_TONE[status]) || 'grey'}>{status?.[0]?.toUpperCase() + (status?.slice(1) ?? '')}</Badge>;

/* ---------- pagination ---------- */
const PAGE_SIZES = [10, 25, 50, 100];

/** Client-side paging. Jumps back to page 1 when the list changes (new search/filter), stays put when rows are only removed. */
export function usePaged<T = any>(rows: T[] | null | undefined, keyOf: (r: T, i: number) => unknown = (r: any) => r?._id, initialSize = PAGE_SIZES[0]) {
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(initialSize);
  const total = rows?.length || 0;
  const pages = Math.max(1, Math.ceil(total / size));
  const first = total ? keyOf(rows![0], 0) : null;
  useEffect(() => { setPage(0); }, [first]);
  const p = Math.min(page, pages - 1);
  const offset = p * size;
  return {
    items: (rows || []).slice(offset, offset + size), offset, page: p, pages, size, total,
    setPage: setPage as (n: number) => void, setSize: (n: number) => { setSize(n); setPage(0); },
  };
}

const pageList = (page: number, pages: number) => {
  const out: (number | '…')[] = [];
  for (let i = 0; i < pages; i++) {
    if (i === 0 || i === pages - 1 || Math.abs(i - page) <= 1) out.push(i);
    else if (out[out.length - 1] !== '…') out.push('…');
  }
  return out;
};

export type Paged<T = any> = ReturnType<typeof usePaged<T>>;

/** Page and size for a list paged by the API. Returns to page 1 when `filters` change. Send `page + 1` and `size`. */
export function usePageState(filters: unknown) {
  const key = JSON.stringify(filters);
  const [state, setState] = useState({ key, page: 0, size: PAGE_SIZES[0] });
  return {
    page: state.key === key ? state.page : 0, size: state.size,
    setPage: (page: number) => setState((s) => ({ ...s, key, page })),
    setSize: (size: number) => setState({ key, page: 0, size }),
  };
}

/** Page bar for a list paged by the API. Steps back when the last page empties. */
export function ServerPagination({ pager, total, className }: { pager: ReturnType<typeof usePageState>; total: number; className?: string }) {
  const { page, size, setPage } = pager;
  const pages = Math.max(1, Math.ceil(total / size));
  useEffect(() => { if (page >= pages) setPage(pages - 1); }, [page, pages]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = Math.min(page, pages - 1);
  return <Pagination className={className} paged={{ ...pager, items: [], total, pages, page: shown, offset: shown * size }} />;
}

export function Pagination({ paged, className = '' }: { paged: Paged; className?: string }) {
  const { page, pages, size, total, offset, setPage, setSize } = paged;
  if (total <= PAGE_SIZES[0]) return null;
  const btn = 'inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-[13px] disabled:opacity-40';
  return (
    <nav aria-label="Pagination" className={`flex flex-wrap items-center justify-between gap-3 border-t border-primary-50 px-4 py-3 text-[13px] text-ink-soft ${className}`}>
      <div className="flex items-center gap-3">
        <span>Showing <b className="text-primary">{offset + 1}–{Math.min(offset + size, total)}</b> of <b className="text-primary">{total}</b></span>
        <label className="flex items-center gap-1.5">Rows
          <select className="field !w-auto !py-1" value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>
      {pages > 1 && (
        <div className="flex items-center gap-1">
          <button className={`${btn} hover:bg-primary-50`} disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
          {pageList(page, pages).map((n, i) => (n === '…'
            ? <span key={`e${i}`} className="px-1">…</span>
            : <button key={n} onClick={() => setPage(n)} aria-current={n === page ? 'page' : undefined}
              className={`${btn} ${n === page ? 'bg-primary font-semibold text-white' : 'text-primary hover:bg-primary-50'}`}>{n + 1}</button>))}
          <button className={`${btn} hover:bg-primary-50`} disabled={page === pages - 1} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
        </div>
      )}
    </nav>
  );
}

export interface Column<T = any> { key?: string; label: ReactNode; className?: string; render?: (row: T, i: number) => ReactNode }
interface TableProps<T> { columns: (Column<T> | false | null | undefined)[]; rows: T[] | null | undefined; empty?: string; rowKey?: (r: T, i: number) => any }
export function Table<T = any>({ columns: cols, rows, empty = 'Nothing to show yet', rowKey = (r: any) => r._id }: TableProps<T>) {
  const columns = cols.filter(Boolean) as Column<T>[];
  const paged = usePaged(rows, rowKey);
  if (!rows?.length) return <Empty title={empty} />;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="tbl w-full min-w-[560px] border-collapse text-[14px]">
          <thead><tr>{columns.map((c) => <th key={c.key || String(c.label)} className={c.className}>{c.label}</th>)}</tr></thead>
          <tbody>
            {paged.items.map((r, j) => {
              const i = paged.offset + j;
              return <tr key={rowKey(r, i)}>{columns.map((c) => <td key={c.key || String(c.label)} className={c.className}>{c.render ? c.render(r, i) : (r as any)[c.key!]}</td>)}</tr>;
            })}
          </tbody>
        </table>
      </div>
      <Pagination paged={paged} />
    </>
  );
}

export const Empty = ({ title, hint, action }: { title: ReactNode; hint?: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-col items-center px-4 py-10 text-center">
    <div className="mb-3 h-px w-10 bg-sand-300" />
    <p className="font-medium text-primary">{title}</p>
    {hint && <p className="mt-1 max-w-sm text-sm text-ink-soft">{hint}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const Loading = () => <div className="flex justify-center py-12 text-primary-300"><Loader2 className="animate-spin" /></div>;

interface ModalProps { open: boolean; onClose: () => void; title: string; children?: ReactNode; footer?: ReactNode; wide?: boolean; drawer?: boolean; centered?: boolean }
export function Modal({ open, onClose, title, children, footer, wide, drawer, centered }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  // Callers pass inline onClose arrows; keep the latest in a ref so typing (re-render) doesn't re-run the focus effect.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && closeRef.current();
    document.addEventListener('keydown', k);
    // Focus the first field in the body, not the header's close button.
    (ref.current?.querySelector<HTMLElement>('[data-modal-body] :is(input,select,textarea,button[aria-haspopup=listbox])') || ref.current?.querySelector<HTMLElement>('input,select,textarea,button'))?.focus();
    return () => document.removeEventListener('keydown', k);
  }, [open]);
  if (!open) return null;
  return (
    <div className={`fixed inset-0 z-50 flex bg-primary-900/50 ${drawer ? 'justify-end' : centered ? 'items-center justify-center p-2 sm:p-6' : 'items-start justify-center overflow-y-auto p-3 sm:p-8'}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={`flex max-h-full w-full flex-col bg-white shadow-xl ${drawer ? 'max-w-[460px]' : centered ? 'max-w-4xl overflow-hidden rounded-2xl' : (wide ? 'max-w-4xl rounded-lg' : 'max-w-lg rounded-lg')}`}>
        <div className={`flex items-center justify-between px-5 py-3.5 ${centered ? 'border-b border-primary-100' : 'border-b-2 border-sand-300'}`}>
          <h2 className={`text-lg font-semibold ${centered ? 'font-sans' : ''}`}>{title}</h2>
          <button onClick={onClose} className="rounded p-1 text-ink-soft hover:bg-canvas" aria-label="Close"><X size={18} /></button>
        </div>
        <div data-modal-body className={`overflow-y-auto ${centered ? 'min-h-0 overscroll-contain' : drawer ? 'min-h-0 flex-1 overscroll-contain p-5' : 'max-h-[75vh] p-5'}`}>{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-primary-50 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Stat({ label, value, note, tone }: { label: ReactNode; value?: ReactNode; note?: ReactNode; tone?: string }) {
  return (
    <div className="border-l-2 border-sand-300 bg-white px-4 py-3 shadow-panel">
      <p className="text-[13px] text-ink-soft">{label}</p>
      <p className={`mt-0.5 font-serif text-[26px] font-semibold leading-tight ${tone === 'warn' ? 'text-red-700' : 'text-primary'}`}>{value ?? '-'}</p>
      {note && <p className="text-xs text-ink-faint">{note}</p>}
    </div>
  );
}

type TabItem = string | { value: string; label: ReactNode };
export function Tabs({ tabs, value, onChange }: { tabs: readonly TabItem[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-primary-100" role="tablist">
      {tabs.map((t) => {
        const v = typeof t === 'string' ? t : t.value;
        return (
          <button key={v} role="tab" aria-selected={value === v} onClick={() => onChange(v)}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[14px] font-medium ${value === v ? 'border-sand-400 text-primary' : 'border-transparent text-ink-soft hover:text-primary'}`}>
            {typeof t === 'string' ? t : t.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- formatting ---------- */
type DateLike = string | number | Date | null | undefined;
export const fmtDate = (d: DateLike) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');
export const fmtDateTime = (d: DateLike) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-');
export const inr = (n: unknown) => `Rs. ${Number(n || 0).toLocaleString('en-IN')}`;
export const isoDate = (d: string | number | Date = new Date()) => { const x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export const errMsg = (e: { message?: string }) => toast(e.message || 'Something went wrong', 'error');
