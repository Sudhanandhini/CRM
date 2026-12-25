import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown, CalendarDays, Search, Check } from 'lucide-react';

/** Closes a popover when the user clicks outside it or presses Escape. */
export function usePopover(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current?.querySelector<HTMLElement>(':scope > .absolute');
    if (!open || !panel) return;
    const fit = () => {
      // Position against the page even if autofocus has scrolled a wide menu into view.
      panel.style.left = '';
      panel.style.right = '';
      const left = panel.getBoundingClientRect().left + window.scrollX;
      const maxLeft = document.documentElement.clientWidth - panel.offsetWidth - 12;
      const offset = Math.max(12, Math.min(left, maxLeft)) - left;
      if (offset) {
        panel.style.left = `${panel.offsetLeft + offset}px`;
        panel.style.right = 'auto';
      }
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open, close]);
  return ref;
}

/** The box with the small label sitting on its top border ("Lead Stage / Select Here"). */
function Trigger({ label, text, active, open, onClick, icon }: { label: string; text: string; active: boolean; open: boolean; onClick: () => void; icon?: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={open} aria-haspopup="listbox"
      className={`relative flex h-[38px] w-[150px] items-center justify-between gap-1 rounded-md border bg-white px-3 text-left text-[14px] transition-colors
        ${open ? 'border-blue-500' : active ? 'border-blue-300' : 'border-primary-100 hover:border-primary-200'}`}>
      <span className="pointer-events-none absolute -top-2 left-2 bg-white px-1 text-[11px] leading-none text-ink-soft">{label}</span>
      <span className={`truncate ${active ? 'font-medium text-ink' : 'text-ink-faint'}`}>{text}</span>
      {icon || <ChevronDown size={15} className={`shrink-0 text-ink-soft transition-transform ${open ? 'rotate-180' : ''}`} />}
    </button>
  );
}

const Footer = ({ onReset, onApply }: { onReset: () => void; onApply: () => void }) => (
  <div className="flex items-center justify-between gap-2 border-t border-primary-50 p-2">
    <button type="button" onClick={onReset} className="rounded-full px-4 py-1.5 text-[13px] text-ink-soft ring-1 ring-primary-100 hover:bg-canvas">Reset</button>
    <button type="button" onClick={onApply} className="rounded-full bg-blue-600 px-4 py-1.5 text-[13px] font-medium text-white hover:bg-blue-700">Apply</button>
  </div>
);

export type Opt = { value: string; label: string };

/** Multi-select filter: search, tick several, Apply. Value is a comma-separated list (what the API expects). */
export function MultiFilter({ label, value, options, onChange }: { label: string; value: string; options: (string | Opt)[]; onChange: (v: string) => void }) {
  const opts: Opt[] = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  const chosen = value ? value.split(',') : [];
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<string[]>(chosen);
  const [q, setQ] = useState('');
  const ref = usePopover(open, () => setOpen(false));
  const toggle = () => { if (!open) { setPick(chosen); setQ(''); } setOpen(!open); };
  const shown = opts.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()));
  const text = !chosen.length ? 'Select Here' : chosen.length === 1 ? (opts.find((o) => o.value === chosen[0])?.label || chosen[0]) : `${chosen.length} selected`;
  const flip = (v: string) => setPick(pick.includes(v) ? pick.filter((x) => x !== v) : [...pick, v]);
  return (
    <div ref={ref} className="relative">
      <Trigger label={label} text={text} active={chosen.length > 0} open={open} onClick={toggle} />
      {open && (
        <div className="absolute left-0 z-40 mt-1 w-64 rounded-lg bg-white shadow-xl ring-1 ring-primary-100">
          {opts.length > 6 && (
            <div className="relative border-b border-primary-50 p-2">
              <Search size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label={`Search ${label}`}
                className="w-full rounded-md border border-primary-100 py-1.5 pl-7 pr-2 text-[13px] focus:border-blue-400 focus:outline-none" />
            </div>
          )}
          <ul role="listbox" aria-multiselectable className="max-h-64 overflow-y-auto p-1">
            {shown.map((o) => (
              <li key={o.value} role="option" aria-selected={pick.includes(o.value)} title={o.label}>
                <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[14px] hover:bg-blue-50">
                  <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={pick.includes(o.value)} onChange={() => flip(o.value)} />
                  <span className="truncate">{o.label}</span>
                </label>
              </li>
            ))}
          </ul>
          {!shown.length && <p className="px-3 py-3 text-center text-[13px] text-ink-faint">{opts.length ? 'No match' : 'Nothing to choose yet'}</p>}
          {shown.length > 1 && (
            <div className="flex gap-3 border-t border-primary-50 px-3 py-1.5 text-[12.5px]">
              <button type="button" className="text-blue-600 hover:underline" onClick={() => setPick([...new Set([...pick, ...shown.map((o) => o.value)])])}>Select all</button>
              <button type="button" className="text-ink-soft hover:underline" onClick={() => setPick([])}>Clear</button>
            </div>
          )}
          <Footer onReset={() => { setPick([]); onChange(''); setOpen(false); }} onApply={() => { onChange(pick.join(',')); setOpen(false); }} />
        </div>
      )}
    </div>
  );
}

/* ---------- registration date ---------- */

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const DATE_PRESETS: Record<string, () => [string, string]> = {
  Today: () => { const t = new Date(); return [ymd(t), ymd(t)]; },
  Yesterday: () => { const y = addDays(new Date(), -1); return [ymd(y), ymd(y)]; },
  'Last 7 Days': () => [ymd(addDays(new Date(), -6)), ymd(new Date())],
  'Last 30 Days': () => [ymd(addDays(new Date(), -29)), ymd(new Date())],
  'This Month': () => { const t = new Date(); return [ymd(new Date(t.getFullYear(), t.getMonth(), 1)), ymd(t)]; },
  'Last Month': () => { const t = new Date(); return [ymd(new Date(t.getFullYear(), t.getMonth() - 1, 1)), ymd(new Date(t.getFullYear(), t.getMonth(), 0))]; },
};
/** For lists with due dates, which also look ahead. */
export const DUE_PRESETS: Record<string, () => [string, string]> = {
  Today: DATE_PRESETS.Today,
  Tomorrow: () => { const t = addDays(new Date(), 1); return [ymd(t), ymd(t)]; },
  'Next 7 Days': () => [ymd(new Date()), ymd(addDays(new Date(), 6))],
  'Next 30 Days': () => [ymd(new Date()), ymd(addDays(new Date(), 29))],
  Yesterday: DATE_PRESETS.Yesterday,
  'Last 7 Days': DATE_PRESETS['Last 7 Days'],
  'Last 30 Days': DATE_PRESETS['Last 30 Days'],
};
const short = (s: string) => (s ? s.split('-').reverse().slice(0, 2).join('/') : '');

/** Date range filter with quick presets. `range` holds the preset name so saved views stay relative ("Today" stays today). */
export function DateFilter({ label, from, to, range, onChange, presets = DATE_PRESETS }: { presets?: typeof DATE_PRESETS; label: string; from: string; to: string; range: string; onChange: (v: { from: string; to: string; range: string }) => void }) {
  const [open, setOpen] = useState(false);
  const [p, setP] = useState({ range, from, to });
  const ref = usePopover(open, () => setOpen(false));
  const toggle = () => { if (!open) setP({ range: range || (from || to ? 'Custom Range' : ''), from, to }); setOpen(!open); };
  const text = range && range !== 'Custom Range' ? range : from || to ? `${short(from) || '…'} - ${short(to) || '…'}` : 'Select Here';
  const apply = () => {
    if (p.range && presets[p.range]) { const [f, t] = presets[p.range](); onChange({ from: f, to: t, range: p.range }); }
    else if (p.from && p.to && p.from > p.to) onChange({ from: p.to, to: p.from, range: 'Custom Range' }); // entered in reverse
    else onChange({ from: p.from, to: p.to, range: p.from || p.to ? 'Custom Range' : '' });
    setOpen(false);
  };
  return (
    <div ref={ref} className="relative">
      <Trigger label={label} text={text} active={!!(from || to)} open={open} onClick={toggle} icon={<CalendarDays size={15} className="shrink-0 text-ink-soft" />} />
      {open && (
        <div className="absolute left-0 z-40 mt-1 w-56 rounded-lg bg-white shadow-xl ring-1 ring-primary-100">
          <ul className="p-1.5">
            {[...Object.keys(presets), 'Custom Range'].map((k) => (
              <li key={k}>
                <button type="button" onClick={() => setP({ ...p, range: k })}
                  className={`flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left text-[14px] ${p.range === k ? 'bg-blue-50 font-medium text-blue-700 ring-1 ring-blue-200' : 'text-ink-soft hover:bg-canvas'}`}>
                  {k}{p.range === k && <Check size={14} />}
                </button>
              </li>
            ))}
          </ul>
          {p.range === 'Custom Range' && (
            <div className="grid gap-2 border-t border-primary-50 p-2 text-[12px] text-ink-soft">
              <label>From<input type="date" className="field mt-0.5 !py-1" value={p.from} onChange={(e) => setP({ ...p, from: e.target.value })} /></label>
              <label>To<input type="date" className="field mt-0.5 !py-1" value={p.to} min={p.from} onChange={(e) => setP({ ...p, to: e.target.value })} /></label>
            </div>
          )}
          <Footer onReset={() => { onChange({ from: '', to: '', range: '' }); setOpen(false); }} onApply={apply} />
        </div>
      )}
    </div>
  );
}

/** Small popover menu (row actions, Add Lead options). */
export function Menu({ button, children, align = 'left' }: { button: (toggle: () => void, open: boolean) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = usePopover(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative inline-block">
      {button(() => setOpen(!open), open)}
      {open && <div className={`absolute z-40 mt-1 min-w-[180px] rounded-lg bg-white p-1 shadow-xl ring-1 ring-primary-100 ${align === 'right' ? 'right-0' : 'left-0'}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}
export const MenuItem = ({ onClick, children, danger }: { onClick: () => void; children: ReactNode; danger?: boolean }) => (
  <button type="button" onClick={onClick} className={`flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-[13.5px] ${danger ? 'text-red-700 hover:bg-red-50' : 'text-ink hover:bg-blue-50'}`}>{children}</button>
);
