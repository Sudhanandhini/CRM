import { NavLink } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useFetch, Badge, toast, type Tone } from '../../components/ui';
import { Copy } from 'lucide-react';

export interface LeadStage { name: string; color?: string; subStages: string[] }
export interface FormField {
  key: string; label: string; type: string; required: boolean; options?: string[];
  step?: string; section?: string; placeholder?: string; hint?: string;
  width?: '' | 'third' | 'half' | 'full' | 'table'; newRow?: boolean;
  showIfKey?: string; showIfValue?: string; accept?: string; maxMB?: number;
}
export interface LeadConfig {
  owners: { user: { _id: string; name: string; email: string }; active: boolean }[];
  rules: { _id?: string; field: string; value: string; owners: any[] }[];
  stages: LeadStage[];
  sources: string[];
  untouchedHours: number;
  noActivityDays: number;
  emails: Record<string, boolean>;
  apiKeys: { _id: string; name: string; prefix: string; source: string; active: boolean; lastUsedAt?: string; createdAt: string }[];
  formTitle: string; formIntro: string; formOpen: boolean;
  formFields: FormField[];
  formTemplate?: FormField[];
  requiredDocs: string[];
  programs: { _id?: string; level?: string; course?: string; fee: number; active: boolean }[];
  defaultFee: number;
  emailEnabled: boolean;
  appUrl: string;
  [k: string]: any;
}

const EMPTY: LeadConfig = { owners: [], rules: [], stages: [], sources: [], untouchedHours: 2, noActivityDays: 5, emails: {}, apiKeys: [],
  formTitle: '', formIntro: '', formOpen: true, formFields: [], requiredDocs: [], programs: [], defaultFee: 0, emailEnabled: false, appUrl: '' };

export function useLeadConfig() {
  const r = useFetch<LeadConfig>('/leads/config');
  return { ...r, config: r.data || EMPTY };
}

/** Managers (admin, or a role granted "leads") see every lead and the settings; others see their own leads. */
export const useIsManager = () => ['admin', 'manager'].includes(useAuth().user.role);
/** Only the Super Admin manages API keys and integrations. */
export const useIsAdmin = () => useAuth().user.role === 'admin';

const STAGE_TONE: Record<string, Tone> = { red: 'red', amber: 'amber', sand: 'sand', blue: 'blue', green: 'green', grey: 'grey' };
export function StageBadge({ stage, config }: { stage?: string; config?: LeadConfig }) {
  const color = config?.stages.find((s) => s.name === stage)?.color;
  return <Badge tone={STAGE_TONE[color || ''] || (stage === 'Untouched' ? 'red' : 'grey')}>{stage || '-'}</Badge>;
}

export const CALL_OUTCOMES = ['Connected', 'Not answered', 'Busy', 'Switched off', 'Wrong number', 'Call back requested'];

export const waLink = (phone?: string, text = '') => {
  const d = String(phone || '').replace(/\D/g, '');
  const num = d.length === 10 ? `91${d}` : d;
  return `https://wa.me/${num}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};

/** Sub-navigation shared by the lead pages. */
export function LeadNumber({ value }: { value: string }) {
  if (!value) return null;
  return <button type="button" title="Copy lead number" aria-label={`Copy ${value}`}
    className="inline-flex items-center gap-1.5 rounded-md bg-primary-50 px-2 py-1 text-xs font-semibold tabular-nums text-primary hover:bg-primary-100"
    onClick={async e => {
      e.stopPropagation();
      try { await navigator.clipboard.writeText(value); toast('Lead number copied'); }
      catch { toast('Unable to copy lead number'); }
    }}>{value}<Copy size={12}/></button>;
}

export function useLeadSections() {
  const manager = useIsManager();
  const { user } = useAuth();
  const tabs: [string, string][] = [
    ['/leads', 'Lead Manager'],
    ['/leads/duplicates', 'Duplicates'],
    ['/leads/pending', 'Pending activity'],
    ['/leads/analytics', 'Analytics'],
  ];
  if (manager || user.access?.includes('leads')) tabs.push(['/leads/settings', 'Settings']);
  return tabs;
}

export function LeadTabs({ right, detail = false }: { right?: ReactNode; detail?: boolean }) {
  const tabs = useLeadSections();
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <nav aria-label="Lead sections" className="flex max-w-full flex-wrap gap-1 rounded-xl bg-white p-1 ring-1 ring-primary-100">
        {tabs.map(([to, label]) => (
          <NavLink key={to} to={to} end={!detail}
            className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-primary text-white' : 'text-ink-soft hover:bg-primary-50'}`}>
            {label}
          </NavLink>
        ))}
      </nav>
      {right}
    </div>
  );
}

/** Horizontal bar list (one series, one hue). Value labels in ink; bar length carries magnitude. */
export function BarList({ rows, max, format = (n: number) => String(n), empty = 'No data for this period' }:
  { rows: { label: ReactNode; value: number; note?: ReactNode; key: string }[]; max?: number; format?: (n: number) => string; empty?: string }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-ink-faint">{empty}</p>;
  const top = max ?? Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} title={`${typeof r.label === 'string' ? r.label : ''}: ${format(r.value)}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="truncate text-ink">{r.label}</span>
            <span className="shrink-0 tabular-nums text-ink-soft"><b className="text-primary">{format(r.value)}</b>{r.note && <span className="ml-2 text-ink-faint">{r.note}</span>}</span>
          </div>
          <div className="h-2 rounded-full bg-primary-50">
            <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.max((r.value / top) * 100, r.value ? 1.5 : 0)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
