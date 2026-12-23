import { Mail, Phone, type LucideIcon } from 'lucide-react';

export function CountFilter({ label, count, icon: Icon, selected, onSelect, urgent }: {
  label: string; count?: number; icon: LucideIcon; selected: boolean; onSelect: () => void; urgent?: boolean;
}) {
  return (
    <button type="button" aria-pressed={selected} onClick={onSelect}
      className={`flex min-w-0 flex-col gap-1.5 rounded-xl border p-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 ${selected
        ? 'border-primary bg-primary text-white' : 'border-primary-100 bg-white text-primary hover:border-primary-300 hover:bg-primary-50'}`}>
      <span className="flex w-full items-center justify-between">
        <span className={`text-xl font-semibold tabular-nums ${!selected && urgent && count ? 'text-red-700' : ''}`}>{count ?? '–'}</span>
        <Icon size={18} aria-hidden className={selected ? 'text-primary-100' : urgent && count ? 'text-red-700' : 'text-ink-soft'} />
      </span>
      <span className="text-[13px] font-medium leading-tight">{label}</span>
    </button>
  );
}

export function LeadContact({ phone, email }: { phone?: string; email?: string }) {
  return <div className="space-y-1 text-sm">
    {phone && <a href={`tel:${phone}`} className="flex w-fit items-center gap-2 hover:underline"><Phone size={14} className="shrink-0 text-ink-soft"/>{phone}</a>}
    {email && <a href={`mailto:${email}`} className="flex w-fit max-w-full items-center gap-2 text-ink-soft hover:underline"><Mail size={14} className="shrink-0"/><span className="min-w-0 [overflow-wrap:anywhere]">{email}</span></a>}
    {!phone && !email && <p className="text-ink-soft">No contact details</p>}
  </div>;
}
