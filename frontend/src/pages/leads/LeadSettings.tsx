import { useEffect, useState } from 'react';
import { ArrowUp, ArrowDown, Trash2, Plus, Copy, KeyRound } from 'lucide-react';
import api from '../../api';
import { useFetch, PageHeader, Card, Button, Modal, Field, Input, Select, Loading, Badge, Tabs, fmtDateTime, toast, errMsg } from '../../components/ui';
import { useLeadConfig, LeadTabs, useIsAdmin, type LeadConfig } from './shared';

const SYSTEM_STAGES = ['Untouched', 'Submitted', 'Closed'];
const COLORS = ['red', 'grey', 'amber', 'sand', 'blue', 'green'];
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
  const preview = Array.from({ length: Math.min(6, Math.max(onDuty.length * 2, 0)) }, (_, i) => onDuty[i % onDuty.length]?.user.name);
  const rules = cfg.rules;
  const setRule = (i, patch) => setCfg({ ...cfg, rules: rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card title="Lead owners (round-robin)">
        <p className="mb-4 text-sm text-ink-soft">Each new lead goes to the next person in this list, in turn. With 5 owners, lead 1 goes to the first, lead 2 to the second … lead 6 back to the first. Owners on leave are skipped.</p>
        {!owners.length ? <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">No owners yet. New leads stay unassigned until you add at least one.</p> : (
          <ol className="divide-y divide-primary-50 rounded-md border border-primary-100">
            {owners.map((o, i) => (
              <li key={o.user._id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <span className="w-5 text-right text-sm text-ink-faint">{i + 1}</span>
                <span className="min-w-0 flex-1 basis-[65%] sm:basis-0"><span className="block font-medium [overflow-wrap:anywhere]">{o.user.name}</span><span className="block truncate text-xs text-ink-faint">{o.user.email}</span></span>
                <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={o.active}
                  onChange={(e) => setCfg({ ...cfg, owners: owners.map((x, j) => (j === i ? { ...x, active: e.target.checked } : x)) })} />{o.active ? 'Taking leads' : 'On leave'}</label>
                <button disabled={i === 0} onClick={() => move(i, -1)} className="p-1 text-ink-faint disabled:opacity-30" aria-label="Move up"><ArrowUp size={14} /></button>
                <button disabled={i === owners.length - 1} onClick={() => move(i, 1)} className="p-1 text-ink-faint disabled:opacity-30" aria-label="Move down"><ArrowDown size={14} /></button>
                <button onClick={() => setCfg({ ...cfg, owners: owners.filter((_, j) => j !== i) })} className="p-1 text-ink-faint hover:text-red-700" aria-label={`Remove ${o.user.name}`}><Trash2 size={14} /></button>
              </li>
            ))}
          </ol>
        )}
        <div className="mt-3 flex gap-2">
          <Select value={pick} onChange={(e) => setPick(e.target.value)} placeholder="Add a counsellor…"
            options={(options.data || []).filter((u) => !owners.some((o) => o.user._id === u._id)).map((u) => ({ value: u._id, label: `${u.name} (${u.role}${u.department ? `, ${u.department}` : ''})` }))} />
          <Button variant="secondary" onClick={add} disabled={!pick}><Plus size={15} />Add</Button>
        </div>
        {preview.length > 0 && <p className="mt-3 text-xs text-ink-faint">Next leads go to: {preview.join(' → ')} …</p>}
      </Card>
      <Card title="Assignment rules (optional)" actions={<Button size="sm" variant="secondary" onClick={() => setCfg({ ...cfg, rules: [...rules, { field: 'country', value: '', owners: [] }] })}><Plus size={14} />Add rule</Button>}>
        <p className="mb-4 text-sm text-ink-soft">Leads matching a rule rotate only among that rule's owners, e.g. Country = Nepal to the Nepal team. Other leads use the main list.</p>
        {!rules.length && <p className="text-sm text-ink-faint">No rules. All leads use the main rotation.</p>}
        <div className="space-y-3">
          {rules.map((r, i) => (
            <div key={i} className="rounded-md border border-primary-100 p-3">
              <div className="flex flex-wrap items-end gap-2">
                <Field label="When" className="w-36"><Select value={r.field} onChange={(e) => setRule(i, { field: e.target.value })}
                  options={[{ value: 'country', label: 'Country' }, { value: 'source', label: 'Source' }, { value: 'level', label: 'Program' }, { value: 'course', label: 'Course' }, { value: 'campaign', label: 'Campaign' }]} /></Field>
                <Field label="is" className="min-w-[8rem] flex-1"><Input value={r.value} onChange={(e) => setRule(i, { value: e.target.value })} placeholder="e.g. Nepal" /></Field>
                <button onClick={() => setCfg({ ...cfg, rules: rules.filter((_, j) => j !== i) })} className="mb-2 p-1 text-ink-faint hover:text-red-700" aria-label="Remove rule"><Trash2 size={15} /></button>
              </div>
              <p className="label mt-3">Rotate among</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {owners.map((o) => {
                  const ids = r.owners.map((x) => x?._id || x);
                  return (
                    <label key={o.user._id} className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#062a52]" checked={ids.includes(o.user._id)}
                      onChange={(e) => setRule(i, { owners: e.target.checked ? [...ids, o.user._id] : ids.filter((x) => x !== o.user._id) })} />{o.user.name}</label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function StagesTab({ cfg, setCfg }: { cfg: LeadConfig; setCfg: (c: LeadConfig) => void }) {
  const set = (i, patch) => setCfg({ ...cfg, stages: cfg.stages.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const [src, setSrc] = useState('');
  return (
    <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
      <Card title="Lead stages and sub stages" actions={<Button size="sm" variant="secondary" onClick={() => setCfg({ ...cfg, stages: [...cfg.stages.slice(0, -2), { name: 'New stage', color: 'blue', subStages: ['NA'] }, ...cfg.stages.slice(-2)] })}><Plus size={14} />Add stage</Button>}>
        <p className="mb-4 text-sm text-ink-soft">Sub stages record the reason, e.g. Closed: Not interested. Untouched, Submitted and Closed are used by the system and cannot be renamed or removed.</p>
        <div className="space-y-3">
          {cfg.stages.map((s, i) => (
            <div key={i} className="grid gap-2 rounded-md border border-primary-100 p-3 sm:grid-cols-[1fr_110px_2fr_auto] sm:items-end">
              <Field label="Stage"><Input value={s.name} disabled={SYSTEM_STAGES.includes(s.name)} onChange={(e) => set(i, { name: e.target.value })} /></Field>
              <Field label="Colour"><Select value={s.color || 'grey'} onChange={(e) => set(i, { color: e.target.value })} options={COLORS} /></Field>
              <Field label="Sub stages (comma separated)"><Input value={s.subStages.join(',')} onChange={(e) => set(i, { subStages: e.target.value.split(',') })} /></Field>
              <button disabled={SYSTEM_STAGES.includes(s.name)} onClick={() => setCfg({ ...cfg, stages: cfg.stages.filter((_, j) => j !== i) })}
                className="mb-2 p-1 text-ink-faint hover:text-red-700 disabled:opacity-30" aria-label={`Remove ${s.name}`}><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      </Card>
      <Card title="Lead sources (publishers)">
        <p className="mb-3 text-sm text-ink-soft">Shown in Add lead, import and filters. Leads from APIs can bring their own source names too.</p>
        <div className="flex flex-wrap gap-2">
          {cfg.sources.map((x) => (
            <span key={x} className="inline-flex items-center gap-1 rounded-md bg-primary-50 px-2 py-1 text-sm text-primary">{x}
              <button onClick={() => setCfg({ ...cfg, sources: cfg.sources.filter((y) => y !== x) })} className="text-primary-300 hover:text-red-700" aria-label={`Remove ${x}`}>×</button></span>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <Input value={src} onChange={(e) => setSrc(e.target.value)} placeholder="e.g. CollegeDekho" onKeyDown={(e) => { if (e.key === 'Enter' && src.trim()) { setCfg({ ...cfg, sources: [...new Set([...cfg.sources, src.trim()])] }); setSrc(''); } }} />
          <Button variant="secondary" disabled={!src.trim()} onClick={() => { setCfg({ ...cfg, sources: [...new Set([...cfg.sources, src.trim()])] }); setSrc(''); }}>Add</Button>
        </div>
      </Card>
    </div>
  );
}

const EMAILS = [
  ['welcome', 'Thank-you email to the student', 'When a new lead with an email arrives'],
  ['assigned', 'New lead to the owner', 'When a lead is assigned (one summary email for imports)'],
  ['reminder', 'Follow-up reminder to the owner', '15 minutes before a follow-up is due'],
  ['escalation', 'Untouched leads to admins', 'When a lead is not contacted in time'],
  ['applied', 'Application received to the student', 'When the Form Desk application is submitted'],
  ['paid', 'Payment receipt to the student', 'When the application fee is paid'],
];

function AutomationTab({ cfg, setCfg }: { cfg: LeadConfig; setCfg: (c: LeadConfig) => void }) {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card title="Automatic emails">
        {!cfg.emailEnabled && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Email is not set up on the server, so nothing is sent yet. Add SMTP_HOST, SMTP_USER, SMTP_PASS and SMTP_FROM to the backend .env. In-app notifications work without it.</p>}
        <ul className="space-y-3">
          {EMAILS.map(([k, label, when]) => (
            <li key={k}><label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-[#062a52]" checked={cfg.emails?.[k] !== false} onChange={(e) => setCfg({ ...cfg, emails: { ...cfg.emails, [k]: e.target.checked } })} />
              <span><span className="block font-medium">{label}</span><span className="block text-sm text-ink-soft">{when}</span></span>
            </label></li>
          ))}
        </ul>
      </Card>
      <Card title="Pending activity rules">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Escalate untouched leads after (hours)" hint="Admins get one alert per lead"><Input type="number" min={1} value={cfg.untouchedHours} onChange={(e) => setCfg({ ...cfg, untouchedHours: Number(e.target.value) })} /></Field>
          <Field label="Flag leads with no activity after (days)"><Input type="number" min={1} value={cfg.noActivityDays} onChange={(e) => setCfg({ ...cfg, noActivityDays: Number(e.target.value) })} /></Field>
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
    <div className="grid gap-6 xl:grid-cols-2">
      <Card title="Website enquiry form" className="xl:col-span-2">
        <p className="mb-3 text-sm text-ink-soft">Paste this on any page of the institution website (homepage, enquire pop-up, landing pages). Leads arrive with the page and UTM campaign, and are assigned automatically. If the website is on another domain, add it to CLIENT_URL in the backend .env.</p>
        <Code>{embed}</Code>
      </Card>
      <Card title="Lead API (portals, partners, WhatsApp provider)" actions={admin && <Button size="sm" onClick={() => setForm({ name: '', source: 'Education portal' })}><KeyRound size={14} />New API key</Button>}>
        {!admin && <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Only the Super Admin can create or revoke API keys.</p>}
        <p className="mb-3 text-sm text-ink-soft">Give each partner its own key so you can see where leads come from and revoke one without affecting others.</p>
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
        <Code>{`curl -X POST ${origin}/api/public/leads \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: YOUR_KEY" \\
  -d '{"name":"Priya Sharma","mobile":"9876543210","email":"priya@example.com",
       "course":"BCA","city":"Bengaluru","campaign":"Shiksha Nov"}'`}</Code>
        <p className="mt-2 text-xs text-ink-faint">Response: lead id, whether it was a duplicate, and the assigned owner. Field names are flexible (mobile / phone / phone_number, full_name / name ...).</p>
      </Card>
      <Card title="Facebook and Instagram Lead Ads">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-ink-soft">
          <li>In the Meta developer app, add the <b>Webhooks</b> product, choose <b>Page</b> and subscribe to <b>leadgen</b>.</li>
          <li>Callback URL: <span className="break-all font-mono text-xs text-ink">{origin}/api/public/webhooks/facebook</span></li>
          <li>Verify token: the value of <span className="font-mono text-xs">FB_VERIFY_TOKEN</span> in the backend .env.</li>
          <li>Set <span className="font-mono text-xs">FB_APP_SECRET</span> (signature check) and a long-lived <span className="font-mono text-xs">FB_PAGE_ACCESS_TOKEN</span> with leads_retrieval permission.</li>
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
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button onClick={create} disabled={!form?.name.trim()}>Create key</Button></>}>
        {form && <div className="space-y-4">
          <Field label="Who uses it"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Shiksha, CollegeDekho, WhatsApp (Interakt)" /></Field>
          <Field label="Source for its leads"><Select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} options={cfg.sources} /></Field>
        </div>}
      </Modal>
      <Modal open={!!newKey} onClose={() => setNewKey('')} title="Copy your API key now" footer={<Button onClick={() => setNewKey('')}>I have copied it</Button>}>
        <p className="mb-3 text-sm text-ink-soft">For security this key is shown only once. Store it with the partner's settings.</p>
        <Code>{newKey}</Code>
      </Modal>
    </div>
  );
}

export default function LeadSettings() {
  const { config, loading, error, reload, setData } = useLeadConfig();
  const [cfg, setCfg] = useState<LeadConfig | null>(null);
  const [tab, setTab] = useState('owners');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!loading && !error) setCfg(config); }, [loading, error, config]);
  const dirty = cfg && JSON.stringify(cfg) !== JSON.stringify(config);
  const save = async () => {
    const { owners, rules, stages, sources, untouchedHours, noActivityDays, emails } = cfg!;
    if (![untouchedHours, noActivityDays].every(n => Number.isInteger(n) && n > 0)) {
      setTab('automation');
      return toast('Enter a positive whole number for hours and days', 'error');
    }
    if (rules.some(rule => !rule.value.trim())) {
      setTab('owners');
      return toast('Enter a value for each assignment rule', 'error');
    }
    setBusy(true);
    try {
      const { data } = await api.put('/leads/config', { owners: owners.map((o) => ({ user: o.user._id, active: o.active })), rules, stages, sources, untouchedHours, noActivityDays, emails });
      setData(data); toast('Lead settings saved');
    } catch (e) { errMsg(e); } finally { setBusy(false); }
  };
  return (
    <>
      <LeadTabs />
      <PageHeader title="Settings" subtitle="Who receives leads, the stages they move through, automatic emails and integrations."
        actions={tab !== 'integrations' && <Button onClick={save} loading={busy} disabled={!dirty || loading || !!error}>Save changes</Button>} />
      {error ? <Card><p className="mb-2 text-sm text-red-800">Could not load settings. {error}</p><Button onClick={reload}>Retry</Button></Card> : !cfg ? <Loading /> : (
        <>
          <Tabs value={tab} onChange={next => {
            if (next === 'integrations' && dirty) return toast('Save your changes before opening integrations', 'error');
            setTab(next);
          }} tabs={[{ value: 'owners', label: 'Owners and assignment' }, { value: 'stages', label: 'Stages and sources' }, { value: 'automation', label: 'Automation' }, { value: 'integrations', label: 'Integrations' }]} />
          {tab === 'owners' && <OwnersTab cfg={cfg} setCfg={setCfg} />}
          {tab === 'stages' && <StagesTab cfg={cfg} setCfg={setCfg} />}
          {tab === 'automation' && <AutomationTab cfg={cfg} setCfg={setCfg} />}
          {tab === 'integrations' && <IntegrationsTab cfg={cfg} reload={reload} />}
          {dirty && tab !== 'integrations' && <p className="mt-4 flex items-center gap-2 text-sm text-amber-800"><Badge tone="amber">Unsaved</Badge>Save to apply these changes.</p>}
        </>
      )}
    </>
  );
}
