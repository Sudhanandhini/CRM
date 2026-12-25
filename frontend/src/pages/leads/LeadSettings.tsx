import { useState } from 'react';
import { ArrowUp, ArrowDown, Trash2, Plus, Copy, KeyRound, Users, Layers, Zap, Plug, Pencil, X, Save, Lock, Check } from 'lucide-react';
import api from '../../api';
import { useFetch, PageHeader, Card, Button, Modal, Field, Input, Select, Loading, Badge, Textarea, fmtDateTime, toast, errMsg } from '../../components/ui';
import { useLeadConfig, LeadTabs, useIsAdmin, StageBadge, type LeadConfig, type LeadStage } from './shared';

const SYSTEM_STAGES = ['Untouched', 'Submitted', 'Closed'];
const COLORS = { red: 'bg-red-500', grey: 'bg-slate-500', amber: 'bg-amber-500', sand: 'bg-sand-400', blue: 'bg-blue-500', green: 'bg-emerald-600' };
const API_ORIGIN = () => import.meta.env.VITE_API_URL || window.location.origin;
const copy = (t: string) => navigator.clipboard?.writeText(t).then(() => toast('Copied'), () => toast('Copy failed; select and copy the text', 'error'));

function Code({ children }: { children: string }) {
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-md bg-primary-900 p-3 pr-12 text-[12px] leading-relaxed text-primary-100">{children}</pre>
      <button onClick={() => copy(children)} className="absolute right-2 top-2 rounded p-1.5 text-primary-200 hover:bg-primary-700" aria-label="Copy"><Copy size={14} /></button>
    </div>
  );
}

const RULE_FIELDS = [
  { value: 'country', label: 'Country' }, { value: 'source', label: 'Source' },
  { value: 'level', label: 'Program' }, { value: 'course', label: 'Course' },
  { value: 'campaign', label: 'Campaign' },
];
type Rule = LeadConfig['rules'][number];
const ownerIds = (rule: Rule) => rule.owners.map(o => o?._id || o).filter(Boolean);

function RuleValue({ rule, choices, onChange }: { rule: Rule; choices: string[]; onChange: (value: string) => void }) {
  const [custom, setCustom] = useState(false);
  const label = RULE_FIELDS.find(f => f.value === rule.field)?.label || 'Value';
  const values = [...new Set([...choices, rule.value].filter(Boolean))];
  return (
    <div className="min-w-0">
      <Field label={label}>
        <Select value={custom ? '__other__' : rule.value} placeholder={`Select ${label.toLowerCase()}`}
          options={[...values, { value: '__other__', label: 'Enter a different value…' }]}
          onChange={e => {
            const other = e.target.value === '__other__';
            setCustom(other);
            if (!other) onChange(e.target.value);
          }} />
      </Field>
      {custom && <Input autoFocus className="mt-2" aria-label={`Custom ${label.toLowerCase()}`}
        placeholder={`Enter ${label.toLowerCase()}`} value={rule.value} onChange={e => onChange(e.target.value)} />}
    </div>
  );
}

function OwnersTab({ cfg, setCfg }: { cfg: LeadConfig; setCfg: (c: LeadConfig) => void }) {
  const options = useFetch<any[]>('/leads/owner-options');
  const [pick, setPick] = useState('');
  const owners = cfg.owners;
  const move = (i: number, d: number) => { const o = [...owners]; [o[i], o[i + d]] = [o[i + d], o[i]]; setCfg({ ...cfg, owners: o }); };
  const add = () => {
    const u = options.data?.find((x) => x._id === pick);
    if (!u) return;
    setCfg({ ...cfg, owners: [...owners, { user: u, active: true }] }); setPick('');
  };
  const onDuty = owners.filter((o) => o.active);
  const rules = cfg.rules;
  const { data: existing } = useFetch<Record<string, string[]>>(rules.length ? '/leads/filter-options' : null);
  const choices: Record<string, string[]> = {
    country: ['India', 'Nepal'], source: cfg.sources,
    level: ['UG', 'PG', ...cfg.programs.flatMap(p => p.level ? [p.level] : [])],
    course: ['MBA', 'BBA', 'MCA', 'BCA', ...cfg.programs.flatMap(p => p.course ? [p.course] : [])],
    campaign: [],
  };
  const removeOwner = (id: string) => setCfg({
    ...cfg, owners: owners.filter(o => o.user._id !== id),
    rules: rules.map(rule => ({ ...rule, owners: ownerIds(rule).filter(key => key !== id) })),
  });
  const setRule = (i, patch) => setCfg({ ...cfg, rules: rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <Card title="Lead rotation" actions={<Badge tone={onDuty.length ? 'green' : 'amber'}>{onDuty.length} of {owners.length} active</Badge>}>
        <p className="mb-4 text-sm text-ink-soft">New leads go to each active owner in turn. Use the arrows to change the order.</p>
        {!owners.length ? <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">No owners yet. New leads stay unassigned until you add at least one.</p> : (
          <ol className="divide-y divide-primary-50 rounded-md border border-primary-100">
            {owners.map((o, i) => (
              <li key={o.user._id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-primary-50 text-xs font-semibold">{i + 1}</span>
                <span className="min-w-0 flex-1 basis-[65%] sm:basis-0"><span className="block font-medium [overflow-wrap:anywhere]">{o.user.name}</span><span className="block truncate text-xs text-ink-faint">{o.user.email}</span></span>
                <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={o.active}
                  onChange={(e) => setCfg({ ...cfg, owners: owners.map((x, j) => (j === i ? { ...x, active: e.target.checked } : x)) })} />{o.active ? 'Taking leads' : 'On leave'}</label>
                <button disabled={i === 0} onClick={() => move(i, -1)} className="p-2.5 text-ink-faint disabled:opacity-30 lg:p-1" aria-label={`Move ${o.user.name} up`}><ArrowUp size={14} /></button>
                <button disabled={i === owners.length - 1} onClick={() => move(i, 1)} className="p-2.5 text-ink-faint disabled:opacity-30 lg:p-1" aria-label={`Move ${o.user.name} down`}><ArrowDown size={14} /></button>
                <button onClick={() => removeOwner(o.user._id)} className="p-2.5 text-ink-faint hover:text-red-700 lg:p-1" aria-label={`Remove ${o.user.name}`}><Trash2 size={14} /></button>
              </li>
            ))}
          </ol>
        )}
        <div className="mt-3 flex gap-2">
          <Select className="min-w-0" aria-label="Add a counsellor" value={pick} onChange={(e) => setPick(e.target.value)} placeholder="Add a counsellor…"
            options={(options.data || []).filter((u) => !owners.some((o) => o.user._id === u._id)).map((u) => ({ value: u._id, label: `${u.name} (${u.role}${u.department ? `, ${u.department}` : ''})` }))} />
          <Button variant="secondary" onClick={add} disabled={!pick}><Plus size={15} />Add</Button>
        </div>
        {!!owners.length && !onDuty.length && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Everyone is on leave. New leads will stay unassigned.</p>}
        {options.error && <p role="alert" className="mt-2 text-sm text-red-700">Could not load counsellors. <button className="underline" onClick={options.reload}>Retry</button></p>}
      </Card>
      <Card title="Assignment rules" actions={<Button size="sm" variant="secondary" onClick={() => setCfg({ ...cfg, rules: [...rules, { field: 'country', value: '', owners: [] }] })}><Plus size={14} />Add rule</Button>}>
        <p className="mb-4 text-sm text-ink-soft">The first matching rule with available owners takes priority. Other leads follow the main rotation.</p>
        {!rules.length && <p className="rounded-xl border border-dashed border-primary-200 bg-slate-50 p-5 text-center text-sm text-ink-soft">All leads use the main rotation. Add a rule to route a course, country, program, campaign or source to specific owners.</p>}
        <div className="space-y-3">
          {rules.map((r, i) => {
            const ids = ownerIds(r);
            const selected = owners.filter(o => ids.includes(o.user._id));
            return (
              <section key={r._id || i} className="rounded-xl border border-primary-100 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="font-sans text-sm font-semibold">Rule {i + 1}</h3>
                  <button onClick={() => setCfg({ ...cfg, rules: rules.filter((_, j) => j !== i) })}
                    className="inline-flex items-center gap-1 rounded p-1 text-xs text-ink-soft hover:text-red-700" aria-label={`Remove rule ${i + 1}`}>
                    <Trash2 size={14}/>Remove
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                  <Field label="Match by">
                    <Select value={r.field} options={RULE_FIELDS} onChange={e => setRule(i, { field: e.target.value, value: '' })}/>
                  </Field>
                  <RuleValue key={r.field} rule={r} choices={[...choices[r.field], ...(existing?.[r.field] || [])]}
                    onChange={value => setRule(i, { value })} />
                </div>
                <fieldset className="mt-4">
                  <legend className="label">Assign to · {selected.length} selected</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {owners.map(o => {
                      const id = o.user._id;
                      const checked = ids.includes(id);
                      return <label key={id} className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm ${checked ? 'border-primary-200 bg-primary-50' : 'border-primary-100'}`}>
                        <input type="checkbox" className="h-4 w-4 shrink-0 accent-primary" checked={checked}
                          onChange={e => setRule(i, { owners: e.target.checked ? [...ids, id] : ids.filter(x => x !== id) })}/>
                        <span className="[overflow-wrap:anywhere]">{o.user.name}{!o.active && <span className="block text-xs text-ink-soft">On leave</span>}</span>
                      </label>;
                    })}
                  </div>
                  {!selected.length ? <p className="mt-2 text-xs text-amber-800">{owners.length ? 'Select at least one owner.' : 'Add a lead owner first.'}</p>
                    : !selected.some(o => o.active) && <p className="mt-2 text-xs text-amber-800">All selected owners are on leave. This rule will be skipped.</p>}
                </fieldset>
              </section>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

function StagesTab({ cfg, setCfg }: { cfg: LeadConfig; setCfg: (c: LeadConfig) => void }) {
  const [editor, setEditor] = useState<{ index: number; stage: LeadStage } | null>(null);
  const [src, setSrc] = useState('');
  const duplicate = cfg.sources.some(s => s.toLowerCase() === src.trim().toLowerCase());
  const name = editor?.stage.name.trim() || '';
  const locked = editor && SYSTEM_STAGES.includes(cfg.stages[editor.index]?.name);
  const conflict = cfg.stages.some((s, i) => i !== editor?.index && s.name.toLowerCase() === name.toLowerCase());
  const update = (patch: Partial<LeadStage>) => {
    if (editor) setEditor({ ...editor, stage: { ...editor.stage, ...patch } });
  };
  const apply = () => {
    if (!editor || !name || conflict) return;
    const stages = [...cfg.stages];
    const subStages = [...new Set(editor.stage.subStages.map(s => s.trim()).filter(Boolean))];
    const stage = { ...editor.stage, name, subStages };
    if (editor.index < 0) stages.splice(stages.findIndex(s => s.name === 'Submitted'), 0, stage);
    else stages[editor.index] = stage;
    setCfg({ ...cfg, stages });
    setEditor(null);
  };
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[1.55fr_1fr]">
      <Card title="Lead stages" actions={<Button size="sm" variant="secondary" onClick={() => setEditor({ index: -1, stage: { name: '', color: 'blue', subStages: [] } })}><Plus size={14} />Add stage</Button>}>
        <p className="mb-3 text-sm text-ink-soft">Edit a stage to change its colour or sub-stages. System stages keep their names.</p>
        <ul className="divide-y divide-primary-100">
          {cfg.stages.map((s, index) => (
            <li key={s.name} className="py-3 last:pb-0">
              <div className="flex flex-wrap items-center gap-2">
                <StageBadge stage={s.name} config={cfg} />
                {SYSTEM_STAGES.includes(s.name) && <span className="inline-flex items-center gap-1 text-xs text-ink-soft"><Lock size={12}/>System</span>}
                <button className="ml-auto inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium hover:bg-primary-50" aria-label={`Edit ${s.name}`} onClick={() => setEditor({ index, stage: s })}><Pencil size={14}/>Edit</button>
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {s.subStages.map(sub => <span key={sub} className="rounded-md bg-slate-100 px-2 py-1 text-[13px] text-ink-soft">{sub}</span>)}
                {!s.subStages.length && <span className="text-xs text-ink-soft">No sub-stages</span>}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Lead sources" actions={<Badge tone="blue">{cfg.sources.length} sources</Badge>}>
        <p className="mb-3 text-sm text-ink-soft">These options appear when adding, importing or filtering leads. API imports can also supply a source.</p>
        <form className="flex gap-2" onSubmit={e => {
          e.preventDefault();
          if (!src.trim() || duplicate) return;
          setCfg({ ...cfg, sources: [...cfg.sources, src.trim()] });
          setSrc('');
        }}>
          <Input className="min-w-0" value={src} onChange={e => setSrc(e.target.value)} aria-label="New source" placeholder="Enter source name" />
          <Button type="submit" variant="secondary" disabled={!src.trim() || duplicate}><Plus size={14}/>Add</Button>
        </form>
        {duplicate && <p role="alert" className="mt-2 text-sm text-amber-800">This source already exists.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {cfg.sources.map(x => (
            <span key={x} className="inline-flex max-w-full items-center gap-1 rounded-lg border border-primary-100 bg-primary-50 pl-2.5 text-sm">
              <span className="min-w-0">{x}</span>
              <button onClick={() => setCfg({ ...cfg, sources: cfg.sources.filter(y => y !== x) })} className="rounded-md p-2 text-ink-soft hover:bg-red-50 hover:text-red-700" aria-label={`Remove ${x}`}><X size={14}/></button>
            </span>
          ))}
        </div>
      </Card>
      <Modal open={!!editor} title={editor?.index === -1 ? 'Add stage' : 'Edit stage'} onClose={() => setEditor(null)}
        footer={<><Button variant="secondary" onClick={() => setEditor(null)}>Cancel</Button><Button disabled={!name || conflict} onClick={apply}>Apply to draft</Button></>}>
        {editor && <div className="space-y-4">
          <Field label="Stage name">
            <Input autoFocus={!locked} disabled={!!locked} value={editor.stage.name} onChange={e => update({ name: e.target.value })} />
          </Field>
          {conflict && <p role="alert" className="text-sm text-red-700">Choose a different name. This stage already exists.</p>}
          <fieldset>
            <legend className="label">Colour</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(COLORS).map(([color, bg]) => (
                <label key={color} className="flex cursor-pointer items-center gap-2 rounded-lg border border-primary-100 p-2 text-sm capitalize has-[:checked]:border-primary has-[:checked]:bg-primary-50 focus-within:ring-2">
                  <input className="sr-only" type="radio" name="stageColor" checked={(editor.stage.color || 'grey') === color} onChange={() => update({ color })}/>
                  <span className={`grid h-4 w-4 place-items-center rounded-full ${bg}`}>{(editor.stage.color || 'grey') === color && <Check size={12} className="text-white"/>}</span>{color}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Sub-stages" hint="Enter one per line. The first is the default.">
            <Textarea rows={6} value={editor.stage.subStages.join('\n')} onChange={e => update({ subStages: e.target.value.split('\n') })}/>
          </Field>
          {!locked && editor.index >= 0 && <Button variant="danger" size="sm" onClick={() => {
            setCfg({ ...cfg, stages: cfg.stages.filter((_, i) => i !== editor.index) });
            setEditor(null);
          }}><Trash2 size={14}/>Remove stage</Button>}
        </div>}
      </Modal>
    </div>
  );
}

const EMAILS = [
  ['welcome', 'Thank-you email to the student', 'When a new lead with an email arrives'],
  ['assigned', 'Assignment notice for the owner', 'When a lead is assigned (one summary email for imports)'],
  ['reminder', 'Follow-up reminder to the owner', '15 minutes before a follow-up is due'],
  ['escalation', 'Untouched lead alert for admins', 'When a lead is not contacted in time'],
  ['applied', 'Application confirmation for the student', 'When a student submits an application'],
  ['paid', 'Payment receipt to the student', 'When the application fee is paid'],
];

function AutomationTab({ cfg, setCfg }: { cfg: LeadConfig; setCfg: (c: LeadConfig) => void }) {
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <Card title="Automatic emails" actions={<Badge tone={cfg.emailEnabled ? 'green' : 'amber'}>{cfg.emailEnabled ? 'Email configured' : 'Setup required'}</Badge>}>
        {!cfg.emailEnabled && <details className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <summary className="cursor-pointer font-medium">Email delivery is off. View setup instructions</summary>
          <p className="mt-2">Set SMTP_HOST, SMTP_USER, SMTP_PASS and SMTP_FROM in the backend .env. In-app notifications still work.</p>
        </details>}
        <ul className="divide-y divide-primary-50">
          {EMAILS.map(([k, label, when]) => (
            <li key={k}><label className="flex cursor-pointer flex-row-reverse items-center justify-between gap-3 py-3">
              <input type="checkbox" role="switch" aria-label={label} className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-slate-300 p-1 transition-colors before:block before:h-4 before:w-4 before:rounded-full before:bg-white before:transition-transform checked:bg-teal-700 checked:before:translate-x-5 focus-visible:ring-2" checked={cfg.emails?.[k] !== false} onChange={(e) => setCfg({ ...cfg, emails: { ...cfg.emails, [k]: e.target.checked } })} />
              <span><span className="block font-medium">{label}</span><span className="block text-sm text-ink-soft">{when}</span></span>
            </label></li>
          ))}
        </ul>
      </Card>
      <Card title="Pending activity">
        <div className="space-y-4">
          <Field label="Contact deadline (hours)" hint="Admins get one alert per lead"><Input type="number" min={1} value={cfg.untouchedHours || ''} onChange={(e) => setCfg({ ...cfg, untouchedHours: Number(e.target.value) })} /></Field>
          <Field label="Inactivity limit (days)" hint="Leads with no activity for this long appear in Pending activity."><Input type="number" min={1} value={cfg.noActivityDays || ''} onChange={(e) => setCfg({ ...cfg, noActivityDays: Number(e.target.value) })} /></Field>
        </div>
      </Card>
    </div>
  );
}

function IntegrationsTab({ cfg, reload }: { cfg: LeadConfig; reload: () => void }) {
  const admin = useIsAdmin();
  const [form, setForm] = useState<{ name: string; source: string } | null>(null);
  const [newKey, setNewKey] = useState('');
  const origin = API_ORIGIN();
  const create = async () => {
    try { const { data } = await api.post('/leads/config/api-keys', form); setNewKey(data.key); setForm(null); reload(); } catch (e) { errMsg(e); }
  };
  const revoke = async (k) => {
    if (!window.confirm(`Revoke the key "${k.name}"? Anything using it will stop sending leads.`)) return;
    try { await api.delete(`/leads/config/api-keys/${k._id}`); reload(); } catch (e) { errMsg(e); }
  };
  const embed = `<form id="vq-enquiry">
  <input name="name" placeholder="Full name" required>
  <input name="mobile" placeholder="Mobile number" required>
  <input name="email" type="email" placeholder="Email">
  <input name="course" placeholder="Course interested">
  <input name="city" placeholder="City">
  <input name="company_website" style="display:none" tabindex="-1" autocomplete="off">
  <button type="submit">Enquire now</button>
</form>
<script>
document.getElementById('vq-enquiry').addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  const q = new URLSearchParams(location.search);
  Object.assign(data, { utm_source: q.get('utm_source') || 'Website', utm_medium: q.get('utm_medium') || 'organic',
    utm_campaign: q.get('utm_campaign') || location.pathname, landing_page: location.href });
  const r = await fetch('${origin}/api/public/enquiry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  e.target.innerHTML = r.ok ? '<p>Thank you! Our counsellor will call you shortly.</p>' : '<p>Please try again.</p>';
});
</script>`;
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <Card title="Website enquiry form" className="xl:col-span-2">
        <p className="mb-3 text-sm text-ink-soft">Paste this on any page of the institution website (homepage, enquire pop-up, landing pages). Leads arrive with the page and UTM campaign, and are assigned automatically. If the website is on another domain, add it to CLIENT_URL in the backend .env.</p>
        <details><summary className="cursor-pointer text-sm font-medium text-primary">View website code</summary>
          <div className="mt-3"><Code>{embed}</Code></div>
        </details>
      </Card>
      <Card title="Partner API" actions={admin && <Button size="sm" onClick={() => setForm({ name: '', source: cfg.sources.includes('Education portal') ? 'Education portal' : cfg.sources[0] || '' })}><KeyRound size={14} />New API key</Button>}>
        {!admin && <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Only the Super Admin can create or revoke API keys.</p>}
        <p className="mb-3 text-sm text-ink-soft">Use a separate key for each partner. Creating or revoking a key takes effect immediately.</p>
        {!cfg.apiKeys.length ? <p className="text-sm text-ink-faint">No keys yet.</p> : (
          <ul className="mb-4 divide-y divide-primary-50 rounded-md border border-primary-100">
            {cfg.apiKeys.map((k) => (
              <li key={k._id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 basis-[65%] sm:basis-0"><span className="font-medium">{k.name}</span> <span className="text-ink-faint">source: {k.source}</span>
                  <span className="block font-mono text-xs text-ink-faint">{k.prefix}…  {k.lastUsedAt ? `last used ${fmtDateTime(k.lastUsedAt)}` : 'never used'}</span></span>
                {admin && <Button size="sm" variant="danger" onClick={() => revoke(k)}>Revoke</Button>}
              </li>
            ))}
          </ul>
        )}
        <details><summary className="mb-2 cursor-pointer text-sm font-medium text-primary">View example request</summary>
        <Code>{`curl -X POST ${origin}/api/public/leads \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: YOUR_KEY" \\
  -d '{"name":"Priya Sharma","mobile":"9876543210","email":"priya@example.com",
       "course":"BCA","city":"Bengaluru","campaign":"Shiksha Nov"}'`}</Code>
        <p className="mt-2 text-xs text-ink-faint">Response: lead id, whether it was a duplicate, and the assigned owner. Field names are flexible (mobile / phone / phone_number, full_name / name ...).</p></details>
      </Card>
      <Card title="Facebook and Instagram Lead Ads">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-ink-soft">
          <li>In the Meta developer app, add the <b>Webhooks</b> product, choose <b>Page</b> and subscribe to <b>leadgen</b>.</li>
          <li>Callback URL: <span className="break-all font-mono text-xs text-ink">{origin}/api/public/webhooks/facebook</span></li>
          <li>Verify token: the value of <span className="font-mono text-xs">FB_VERIFY_TOKEN</span> in the backend .env.</li>
          <li>Set <span className="font-mono text-xs">FB_APP_SECRET</span> (required: without it, leads from Meta are refused) and a long-lived <span className="font-mono text-xs">FB_PAGE_ACCESS_TOKEN</span> with leads_retrieval permission.</li>
          <li>Subscribe the Page to the app. Leads arrive within seconds with the campaign name; Instagram leads are tagged Instagram.</li>
        </ol>
      </Card>
      <Card title="Google Ads lead forms">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-ink-soft">
          <li>In the lead form asset, open <b>Lead delivery → Webhook integration</b>.</li>
          <li>Webhook URL: <span className="break-all font-mono text-xs text-ink">{origin}/api/public/webhooks/google</span></li>
          <li>Key: the value of <span className="font-mono text-xs">GOOGLE_LEAD_KEY</span> in the backend .env.</li>
          <li>Click <b>Send test data</b>; a test lead appears in the Lead Manager.</li>
        </ol>
      </Card>
      <Card title="Online payment (Razorpay)">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-ink-soft">
          <li>Add <span className="font-mono text-xs">RAZORPAY_KEY_ID</span> and <span className="font-mono text-xs">RAZORPAY_KEY_SECRET</span> to the backend .env.</li>
          <li>In the Razorpay dashboard, add a webhook for <b>payment.captured</b> to <span className="break-all font-mono text-xs text-ink">{origin}/api/public/webhooks/razorpay</span> and put its secret in <span className="font-mono text-xs">RAZORPAY_WEBHOOK_SECRET</span>.</li>
          <li>Without keys, the Form Desk records a test payment (not in production).</li>
        </ol>
      </Card>

      <Modal open={!!form} onClose={() => setForm(null)} title="New API key"
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button onClick={create} disabled={!form?.name.trim() || !form.source}>Create key</Button></>}>
        {form && <div className="space-y-4">
          <Field label="Who uses it"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Shiksha, CollegeDekho, WhatsApp (Interakt)" /></Field>
          <Field label="Source for its leads"><Select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} options={cfg.sources} /></Field>
          {!cfg.sources.length && <p role="alert">Add and save a lead source before creating a key.</p>}
        </div>}
      </Modal>
      <Modal open={!!newKey} onClose={() => setNewKey('')} title="Copy your API key now" footer={<Button onClick={() => setNewKey('')}>I have copied it</Button>}>
        <p className="mb-3 text-sm text-ink-soft">For security this key is shown only once. Store it with the partner's settings.</p>
        <Code>{newKey}</Code>
      </Modal>
    </div>
  );
}

const sections = [
  { id: 'owners', label: 'Owners and assignment', icon: Users },
  { id: 'stages', label: 'Stages and sources', icon: Layers },
  { id: 'automation', label: 'Automation', icon: Zap },
  { id: 'integrations', label: 'Integrations', icon: Plug },
];

export default function LeadSettings() {
  const { config, data, loading, error, reload, setData } = useLeadConfig();
  const [draft, setCfg] = useState<LeadConfig | null>(null);
  const cfg = draft ?? config;
  const [tab, setTab] = useState('owners');
  const [busy, setBusy] = useState(false);
  const dirty = draft && JSON.stringify(draft) !== JSON.stringify(config);
  const save = async () => {
    const { owners, rules, stages, sources, untouchedHours, noActivityDays, emails } = cfg;
    if (![untouchedHours, noActivityDays].every(n => Number.isInteger(n) && n > 0)) {
      setTab('automation');
      return toast('Enter a positive whole number for hours and days', 'error');
    }
    if (rules.some(rule => !owners.some(o => ownerIds(rule).includes(o.user._id)))) {
      setTab('owners');
      return toast('Select at least one owner for each assignment rule', 'error');
    }
    if (rules.some(rule => !rule.value.trim())) {
      setTab('owners');
      return toast('Enter a value for each assignment rule', 'error');
    }
    setBusy(true);
    try {
      const { data } = await api.put('/leads/config', { owners: owners.map((o) => ({ user: o.user._id, active: o.active })), rules, stages, sources, untouchedHours, noActivityDays, emails });
      setData(data); setCfg(null); toast('Lead settings saved');
    } catch (e) { errMsg(e); } finally { setBusy(false); }
  };
  return (
    <>
      <LeadTabs />
      <PageHeader title="Lead settings" subtitle="Manage lead routing, stages, notifications and connected services."
        actions={(tab !== 'integrations' || dirty) && <>
          {dirty && <Button variant="secondary" disabled={busy} onClick={() => {
            if (window.confirm('Discard unsaved changes across all settings tabs?')) setCfg(null);
          }}>Discard</Button>}
          <Button onClick={save} loading={busy} disabled={!dirty || loading || !!error}>{!busy && <Save size={15}/>}Save changes</Button>
        </>} />
      {error ? <Card><p className="mb-2 text-sm text-red-800">Could not load settings. {error}</p><Button onClick={reload}>Retry</Button></Card> : !data ? <Loading /> : (
        <>
          <nav aria-label="Lead settings" className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-primary-100 bg-white p-1 md:grid-cols-4">
            {sections.map(({ id, label, icon: Icon }) => (
              <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}
                className={`flex items-center justify-center gap-2 rounded-lg px-1 py-2.5 text-[13px] font-medium sm:text-sm ${tab === id ? 'bg-primary text-white' : 'text-ink-soft hover:bg-primary-50'}`}>
                <Icon size={16} className="hidden shrink-0 sm:block"/>{label}
              </button>
            ))}
          </nav>
          {dirty && <p role="status" className="mb-3 text-sm text-amber-800">Unsaved changes · Saving applies edits across all tabs.</p>}
          <fieldset disabled={busy} className="min-w-0 [overflow-wrap:anywhere] [&_.panel]:min-w-0 [&_.panel]:rounded-xl [&_.panel>div:first-child]:flex-wrap [&_h2]:font-sans">
            {tab === 'owners' && <OwnersTab cfg={cfg} setCfg={setCfg} />}
            {tab === 'stages' && <StagesTab cfg={cfg} setCfg={setCfg} />}
            {tab === 'automation' && <AutomationTab cfg={cfg} setCfg={setCfg} />}
            {tab === 'integrations' && <IntegrationsTab cfg={config} reload={reload} />}
          </fieldset>
        </>
      )}
    </>
  );
}
