import { useState } from 'react';
import type { ReactNode } from 'react';
import { GripVertical, Lock, ArrowUp, ArrowDown, Info, X, LayoutPanelTop, LayoutGrid, SlidersHorizontal, ArrowRightLeft } from 'lucide-react';

/**
 * Each user's own layout of the Lead Details page: order of the tabs, which actions sit in the side panel
 * and which in the top bar, and the order (and open / closed state) of the side cards.
 * Kept in this browser, per user.
 */
export type Prefs = { tabs: string[]; side: string[]; head: string[]; cards: string[]; collapsed: string[] };
export const MAX_HEAD = 3;
export const LOCKED_TAB = 'details';
export const LOCKED_CARD = 'profile';

export const TAB_LABELS: Record<string, string> = {
  details: 'Lead Details', timeline: 'Timeline', calendar: 'Follow-ups', notes: 'Notes', comm: 'Communication Logs', docs: 'Documents', calls: 'Call Logs',
};
export const ACTION_LABELS: Record<string, string> = {
  stage: 'Change Stage', event: 'Add Event', note: 'View Notes', email: 'Communicate (Email)', call: 'Call', whatsapp: 'WhatsApp', sms: 'SMS',
  logcall: 'Log a Call', reassign: 'Re-assign Lead', applink: 'Send Apply / Payment Link', edit: 'Edit Details',
};
export const CARD_LABELS: Record<string, string> = {
  profile: 'Applicant Info', score: 'Lead Strength/Score', assignment: 'Assignment Details', dates: 'Important Dates', engagement: 'Engagement Stats',
};
const COLLAPSIBLE = ['assignment', 'dates', 'engagement'];

export const DEFAULT_PREFS: Prefs = {
  tabs: ['details', 'timeline', 'calendar', 'notes', 'comm', 'docs', 'calls'],
  side: ['reassign', 'event', 'note', 'email', 'call', 'stage', 'whatsapp', 'sms', 'logcall', 'applink', 'edit'],
  head: ['event', 'applink'],
  cards: ['profile', 'score', 'assignment', 'dates', 'engagement'],
  collapsed: [],
};

/** Saved prefs, repaired: unknown keys dropped, keys added in a later version appended. */
function clean(p: Partial<Prefs> | null): Prefs {
  const fix = (list: string[] | undefined, all: string[], extra: string[] = []) => {
    const out = (list || []).filter((k) => all.includes(k) && !extra.includes(k));
    return [...new Set(out)];
  };
  const tabs = fix(p?.tabs, DEFAULT_PREFS.tabs);
  const head = fix(p?.head, Object.keys(ACTION_LABELS)).slice(0, MAX_HEAD);
  const side = fix(p?.side, Object.keys(ACTION_LABELS));
  const cards = fix(p?.cards, DEFAULT_PREFS.cards);
  const r: Prefs = {
    tabs: [LOCKED_TAB, ...tabs.filter((k) => k !== LOCKED_TAB), ...DEFAULT_PREFS.tabs.filter((k) => !tabs.includes(k) && k !== LOCKED_TAB)],
    head: p ? head : DEFAULT_PREFS.head,
    side: [],
    cards: [LOCKED_CARD, ...cards.filter((k) => k !== LOCKED_CARD), ...DEFAULT_PREFS.cards.filter((k) => !cards.includes(k) && k !== LOCKED_CARD)],
    collapsed: (p?.collapsed || []).filter((k) => COLLAPSIBLE.includes(k)),
  };
  r.side = p ? [...side, ...Object.keys(ACTION_LABELS).filter((k) => !side.includes(k))] : DEFAULT_PREFS.side;
  return r;
}
const keyOf = (userId: string) => `vq_lead_prefs_${userId}`;
export function loadPrefs(userId: string): Prefs {
  try { return clean(JSON.parse(localStorage.getItem(keyOf(userId)) || 'null')); } catch { return clean(null); }
}
export function savePrefs(userId: string, p: Prefs) {
  try { localStorage.setItem(keyOf(userId), JSON.stringify(p)); } catch { /* private mode */ }
}

/* ---------- drag-and-drop rows ---------- */

type Drag = { list: string; key: string } | null;

function Row({ label, icon, n, locked, dragging, onDragStart, onDragEnd, onDrop, onUp, onDown, extra }: {
  label: string; icon?: ReactNode; n: number; locked?: boolean; dragging?: boolean;
  onDragStart?: () => void; onDragEnd?: () => void; onDrop?: () => void; onUp?: () => void; onDown?: () => void; extra?: ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    <li draggable={!locked} onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart?.(); }} onDragEnd={onDragEnd}
      onDragOver={(e) => { if (!locked) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); onDrop?.(); }}
      className={`group flex items-center gap-2 rounded-md border bg-white px-3 py-2.5 text-[14px] transition
        ${locked ? 'border-primary-50 bg-canvas/60 text-ink-faint' : 'cursor-grab border-primary-100 text-ink active:cursor-grabbing'}
        ${over ? 'border-blue-400 ring-2 ring-blue-100' : ''} ${dragging ? 'opacity-40' : ''}`}>
      {locked ? <Lock size={14} /> : <GripVertical size={15} className="text-ink-faint" />}
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {extra}
      {!locked && (
        <span className="flex opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
          <button type="button" onClick={onUp} disabled={!onUp} className="p-0.5 text-ink-faint hover:text-ink disabled:opacity-30" aria-label={`Move ${label} up`}><ArrowUp size={13} /></button>
          <button type="button" onClick={onDown} disabled={!onDown} className="p-0.5 text-ink-faint hover:text-ink disabled:opacity-30" aria-label={`Move ${label} down`}><ArrowDown size={13} /></button>
        </span>
      )}
      <span className="ml-1 inline-flex h-6 min-w-[24px] items-center justify-center rounded border border-primary-100 bg-canvas px-1 text-[12px] text-ink-soft">{n}</span>
    </li>
  );
}

const move = <T,>(arr: T[], from: number, to: number) => { const a = [...arr]; const [x] = a.splice(from, 1); a.splice(to, 0, x); return a; };

/** A list that can be reordered by dragging (or the arrow buttons); `lockedFirst` keeps item 0 in place. */
function SortList({ name, items, labels, lockedFirst, drag, setDrag, onChange, extra }: {
  name: string; items: string[]; labels: Record<string, string>; lockedFirst?: boolean; drag: Drag; setDrag: (d: Drag) => void;
  onChange: (items: string[]) => void; extra?: (k: string) => ReactNode;
}) {
  const min = lockedFirst ? 1 : 0;
  const dropAt = (to: number) => {
    if (!drag || drag.list !== name) return;
    const from = items.indexOf(drag.key);
    onChange(move(items, from, Math.max(min, to)));
    setDrag(null);
  };
  return (
    <ul className="space-y-2">
      {items.map((k, i) => (
        <Row key={k} label={labels[k]} n={i + 1} locked={lockedFirst && i === 0} dragging={drag?.key === k}
          onDragStart={() => setDrag({ list: name, key: k })} onDragEnd={() => setDrag(null)} onDrop={() => dropAt(i)}
          onUp={i > min ? () => onChange(move(items, i, i - 1)) : undefined} onDown={i < items.length - 1 ? () => onChange(move(items, i, i + 1)) : undefined}
          extra={extra?.(k)} />
      ))}
    </ul>
  );
}

/* ---------- the "Customize Preference" window ---------- */

export function PrefsModal({ open, prefs, onClose, onSave, canReassign }: { open: boolean; prefs: Prefs; onClose: () => void; onSave: (p: Prefs) => void; canReassign: boolean }) {
  const [tab, setTab] = useState<'tabs' | 'actions' | 'cards'>('tabs');
  const [p, setP] = useState<Prefs>(prefs);
  const [drag, setDrag] = useState<Drag>(null);
  const [wasOpen, setWasOpen] = useState(false);
  if (open && !wasOpen) { setWasOpen(true); setP(prefs); }
  if (!open && wasOpen) setWasOpen(false);
  if (!open) return null;

  const actionLabels = { ...ACTION_LABELS };
  const visibleSide = p.side.filter((k) => canReassign || k !== 'reassign');
  // Every action stays in the side panel; up to 3 of them are also shown in the top bar.
  const toHead = (key: string, index?: number) => {
    if (p.head.includes(key) || p.head.length >= MAX_HEAD) return;
    const head = [...p.head]; head.splice(index ?? head.length, 0, key);
    setP({ ...p, head });
  };
  const fromHead = (key: string) => setP({ ...p, head: p.head.filter((k) => k !== key) });
  const dropOnList = (to: 'side' | 'head', index?: number) => {
    if (!drag) return;
    if (drag.list === to && index !== undefined) {
      const list = to === 'head' ? p.head : p.side;
      setP({ ...p, [to]: move(list, list.indexOf(drag.key), index) });
    } else if (drag.list === 'side' && to === 'head') toHead(drag.key, index);
    else if (drag.list === 'head' && to === 'side') fromHead(drag.key);
    setDrag(null);
  };
  const resetPart = () => setP(tab === 'tabs' ? { ...p, tabs: DEFAULT_PREFS.tabs } : tab === 'actions' ? { ...p, side: DEFAULT_PREFS.side, head: DEFAULT_PREFS.head } : { ...p, cards: DEFAULT_PREFS.cards, collapsed: [] });
  const word = { tabs: 'Tabs', actions: 'Actions', cards: 'Cards' }[tab];

  const actionList = (list: 'side' | 'head', items: string[]) => (
    <ul className="min-h-[60px] space-y-2 rounded-md" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); dropOnList(list); }}>
      {items.map((k, i) => (
        <Row key={k} label={actionLabels[k]} n={i + 1} dragging={drag?.key === k}
          onDragStart={() => setDrag({ list, key: k })} onDragEnd={() => setDrag(null)} onDrop={() => dropOnList(list, i)}
          onUp={i > 0 ? () => setP({ ...p, [list]: move(items, i, i - 1) }) : undefined}
          onDown={i < items.length - 1 ? () => setP({ ...p, [list]: move(items, i, i + 1) }) : undefined}
          extra={list === 'head'
            ? <button type="button" onClick={() => fromHead(k)} className="p-0.5 text-ink-faint hover:text-red-600" title="Remove from the top bar" aria-label={`Remove ${actionLabels[k]} from the top bar`}><X size={13} /></button>
            : !p.head.includes(k) && p.head.length < MAX_HEAD
              ? <button type="button" onClick={() => toHead(k)} className="p-0.5 text-ink-faint opacity-0 hover:text-blue-600 group-hover:opacity-100 focus:opacity-100" title="Also show in the top bar" aria-label={`Show ${actionLabels[k]} in the top bar`}><ArrowRightLeft size={13} /></button>
              : null} />
      ))}
      {!items.length && <li className="rounded-md border border-dashed border-primary-200 px-3 py-4 text-center text-[13px] text-ink-faint">Drag actions here</li>}
    </ul>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal aria-labelledby="prefs-title" className="flex max-h-[92vh] w-full max-w-[600px] flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="h-1 bg-gradient-to-r from-transparent via-blue-600 to-transparent" />
        <div className="flex items-start gap-3 px-6 pt-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-100"><SlidersHorizontal size={18} /></span>
          <div className="flex-1">
            <h2 id="prefs-title" className="font-sans text-[19px] font-medium text-ink">Customize Preference</h2>
            <p className="text-[12.5px] text-ink-soft">Configure your workspace layout, actions &amp; cards</p>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-ink-soft hover:bg-canvas" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="px-6 pt-4">
          <div className="inline-flex rounded-lg bg-canvas p-1 ring-1 ring-primary-50" role="tablist">
            {([['tabs', 'Tabs', LayoutPanelTop], ['actions', 'Actions', LayoutGrid], ['cards', 'Cards', LayoutGrid]] as const).map(([v, l, Icon]) => (
              <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)}
                className={`flex items-center gap-1.5 rounded-md px-4 py-1.5 text-[14px] ${tab === v ? 'bg-white text-blue-600 shadow-sm ring-1 ring-primary-100' : 'text-ink-soft hover:text-ink'}`}><Icon size={15} />{l}</button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          {tab === 'tabs' && <>
            <p className="mb-3 text-[13px] text-ink-soft">Drag to reorder navigations. Locked items remain fixed.</p>
            <SortList name="tabs" items={p.tabs} labels={TAB_LABELS} lockedFirst drag={drag} setDrag={setDrag} onChange={(tabs) => setP({ ...p, tabs })} />
          </>}

          {tab === 'actions' && <>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-wide text-ink">Sidebar Actions</p>
                <p className="mb-2 text-[12.5px] text-ink-soft">Shown in the left side panel</p>
                {actionList('side', visibleSide)}
              </div>
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-wide text-ink">Head Actions</p>
                <p className="mb-2 text-[12.5px] text-ink-soft">Shown in the top bar ({p.head.length}/{MAX_HEAD})</p>
                {actionList('head', p.head)}
              </div>
            </div>
            <p className="mt-4 flex items-center gap-2 rounded-md border border-blue-100 bg-blue-50 px-3 py-2.5 text-[13px] text-blue-700"><Info size={16} className="shrink-0" />Drag up to {MAX_HEAD} actions here to display them as Head Actions. The first 5 sidebar actions show as buttons; the rest are under ⋯.</p>
          </>}

          {tab === 'cards' && <>
            <SortList name="cards" items={p.cards} labels={CARD_LABELS} lockedFirst drag={drag} setDrag={setDrag} onChange={(cards) => setP({ ...p, cards })}
              extra={(k) => (COLLAPSIBLE.includes(k) ? (
                <label className="flex items-center gap-2 border-r border-primary-50 pr-3 text-[13px] text-blue-600" onMouseDown={(e) => e.stopPropagation()}>
                  Expand
                  <input type="checkbox" role="switch" className="peer sr-only" checked={!p.collapsed.includes(k)}
                    onChange={(e) => setP({ ...p, collapsed: e.target.checked ? p.collapsed.filter((x) => x !== k) : [...p.collapsed, k] })} />
                  <span className="relative h-5 w-9 rounded-full bg-primary-100 transition peer-checked:bg-blue-600 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-300 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-4" />
                </label>
              ) : null)} />
            <p className="mt-4 flex items-start gap-2 rounded-md border border-blue-100 bg-blue-50 px-3 py-2.5 text-[13px] text-blue-700"><Info size={16} className="mt-0.5 shrink-0" />Open cards load expanded on the page. Closed cards load collapsed; you can still expand them by hand.</p>
          </>}
        </div>

        <div className="flex items-center gap-3 border-t border-primary-50 bg-canvas/60 px-6 py-3.5">
          <span className="text-[12.5px] text-ink-soft">Drag rows to reorder · Changes apply on save</span>
          <button type="button" onClick={resetPart} className="ml-auto rounded-md bg-white px-3 py-2 text-[13px] text-ink-soft ring-1 ring-primary-100 hover:bg-canvas">Reset {word}</button>
          <button type="button" onClick={() => onSave(p)} className="rounded-md bg-blue-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-blue-700">Save {word}</button>
        </div>
      </div>
    </div>
  );
}
