import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

type Props = {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  allowCustom?: boolean;
  placeholder?: string;
};

export default function ProfileSelect({ label, value, options, onChange, required, disabled, allowCustom, placeholder }: Props) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [limit, setLimit] = useState(80);
  const term = query.trim().toLowerCase();
  const matches = open ? options.filter(item => item.toLowerCase().includes(term)) : [];
  const choices = matches.slice(0, limit);
  const custom = allowCustom && term && !options.some(o => o.toLowerCase() === term) ? query.trim() : '';
  if (custom) choices.push(custom);
  if (!required && !term) choices.unshift('');
  const show = () => {
    const rect = trigger.current!.getBoundingClientRect();
    setAbove(window.innerHeight - rect.bottom < 270 && rect.top > 270);
    setQuery(''); setIndex(0); setLimit(80); setOpen(true);
  };
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const pick = (item: string) => { onChange(item); close(); };
  useEffect(() => {
    if (open) document.getElementById(id + '-' + index)?.scrollIntoView({ block: 'nearest' });
  }, [open, index, query, id]);

  return <div className="relative min-w-0 text-sm" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
  }}>
    <span id={id + '-label'} className="mb-2 block font-medium">{label}{required && <span className="text-red-600"> *</span>}</span>
    <button ref={trigger} type="button" aria-labelledby={id + '-label ' + id + '-value'} aria-haspopup="listbox"
      aria-expanded={open} disabled={disabled} onClick={() => open ? close() : show()}
      onMouseDown={e => { if (open) e.preventDefault(); }}
      onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); show(); } }}
      className="flex w-full items-center justify-between gap-3 rounded-md border border-primary-100 bg-white px-3 py-2.5 text-left focus:border-primary disabled:bg-canvas">
      <span id={id + '-value'} className={'truncate ' + (value ? 'text-ink' : 'text-ink-soft')}>{value || placeholder || 'Select ' + label}</span>
      <ChevronDown size={16} className="shrink-0 text-ink-soft"/>
    </button>
    {open && <div className={'absolute inset-x-0 z-30 overflow-hidden rounded-md border border-primary-100 bg-white shadow-lg ' + (above ? 'bottom-[46px]' : 'top-full mt-1')}>
      <div className="flex items-center gap-2 border-b border-primary-100 px-3">
        <input autoFocus role="combobox" aria-label={'Search ' + label} aria-expanded="true" aria-controls={id}
          aria-activedescendant={choices.length ? id + '-' + index : undefined}
          autoComplete="off" maxLength={100} placeholder="Search..." className="w-full py-2.5 outline-none"
          value={query} onChange={e => { setQuery(e.target.value); setIndex(0); setLimit(80); }}
          onKeyDown={e => {
            if (e.key === 'Escape') { e.preventDefault(); close(); }
            if (e.key === 'Enter') { e.preventDefault(); if (choices[index] !== undefined) pick(choices[index]); }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              if (index >= limit - 2) setLimit(limit + 80);
              setIndex(Math.max(0, Math.min(choices.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1))));
            }
          }}/>
        <Search size={15} className="text-ink-soft"/>
      </div>
      <ul id={id} role="listbox" aria-label={label} className="max-h-48 overflow-auto overscroll-contain"
        onScroll={e => { const el = e.currentTarget; if (matches.length > limit && el.scrollTop + el.clientHeight >= el.scrollHeight - 60) setLimit(limit + 80); }}>
        {choices.map((item, i) => <li key={item} id={id + '-' + i} role="option" aria-selected={item === value}
          onMouseDown={e => e.preventDefault()} onClick={() => pick(item)}
          className={'flex cursor-pointer items-center justify-between gap-2 px-3 py-2.5 hover:bg-primary-50 ' + (index === i ? 'bg-canvas text-primary' : 'text-ink')}>
          {custom && item === custom ? 'Use “' + item + '”' : item || 'Select ' + label}
          {item && item === value && <Check size={15}/>}
        </li>)}
        {!choices.length && <li className="p-3 text-ink-soft">No matches found</li>}
      </ul>
    </div>}
  </div>;
}
