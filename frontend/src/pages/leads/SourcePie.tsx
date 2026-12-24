import { useState } from 'react';

type LeadSource = { source: string; leads: number; applied: number; paid: number; conversion: number };
const sliceColors = ['#1d528b', '#0f857c', '#a34e11', '#7546b7', '#be365f', '#44742b'];

export default function SourcePie({ sources }: { sources: LeadSource[] }) {
  const [active, setActive] = useState<number | null>(null);
  const total = sources.reduce((sum, s) => sum + s.leads, 0);
  if (!total) return <p className="text-sm text-ink-soft">No sources for this period.</p>;

  const turn = 2 * Math.PI;
  const point = (angle: number, radius = 96) =>
    [100 + radius * Math.sin(angle), 100 - radius * Math.cos(angle)];
  let count = 0;
  const slices = sources.map((s, i) => {
    const start = turn * count / total;
    count += s.leads;
    const end = turn * count / total;
    const [x, y] = point((start + end) / 2, s.leads === total ? 0 : 63);
    const path = `M100 100 L${point(start)} A96 96 0 ${s.leads > total / 2 ? 1 : 0} 1 ${point(end)} Z`;
    const color = sliceColors[i] ?? `hsl(${(i * 137.5) % 360} 55% 36%)`;
    return { ...s, path, color, x, y, share: Math.round(100 * s.leads / total) + "%" };
  });

  return <div className="flex flex-wrap items-center justify-center gap-4" onPointerLeave={() => setActive(null)}>
    <svg viewBox="0 0 200 200" role="img" aria-label={`Lead source distribution, ${total} leads`} className="w-48 max-w-full">
      {slices.map((s, i) => <g key={i} fill={s.color} onPointerEnter={() => setActive(i)}
        className="transition-opacity" opacity={active === null || active === i ? 1 : 0.55}>
        <title>{s.source} · {s.leads} ({s.share})</title>
        {s.leads === total ? <circle cx="100" cy="100" r="96" /> :
          <path d={s.path} stroke="white" strokeWidth="1.5" />}
        {s.leads / total >= 0.1 && <text x={s.x} y={s.y} textAnchor="middle" dominantBaseline="central"
          fill="white" fontSize="13" fontWeight="600">{s.share}</text>}
      </g>)}
    </svg>
    <ul className="min-w-0 flex-[1_1_15rem] divide-y divide-primary-50">
      {slices.map((s, i) => <li key={i} onPointerEnter={() => setActive(i)}
        className={`rounded-md px-2 py-2 ${active === i ? 'bg-primary-50' : ''}`}>
        <div className="flex flex-wrap items-center justify-between gap-1 text-sm font-medium">
          <span className="flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />{s.source}
          </span>
          <span className="tabular-nums">{s.leads} {s.leads === 1 ? 'lead' : 'leads'} · {s.share}</span>
        </div>
        <p className="mt-1 pl-5 text-xs text-ink-soft">{s.applied} applied · {s.paid} paid · {s.conversion}% application rate</p>
      </li>)}
    </ul>
  </div>;
}
