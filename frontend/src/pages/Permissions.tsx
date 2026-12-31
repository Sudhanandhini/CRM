import { useSectionTab } from '../components/sectionTabs';
import { useEffect, useState } from 'react';
import api from '../api';
import { useFetch, PageHeader, Card, Table, Button, Loading, toast, errMsg } from '../components/ui';

// What a grant adds on top of what each role can already do. Keys match the backend SECTIONS.
const SECTIONS = [
  { key: 'leads', label: 'Leads', grants: 'Every lead, re-assign owners, lead settings, API keys and integrations.',
    manager: 'Every lead and lead settings (not API keys)', counsellor: 'Their own leads', accounts: 'Not available' },
  { key: 'formdesk', label: 'Admissions', grants: 'Review, approve and reject applications; record fee payments; delete applications.',
    manager: 'Review applications', counsellor: 'Their leads\' applications (on the lead page)', accounts: 'View applications and record payments' },
  { key: 'documents', label: 'Documents', grants: 'Every folder, top-level folders, letter templates, restore deleted files.',
    manager: 'Every folder and templates', counsellor: 'Shared folders and their own leads\' folders', accounts: 'Not available' },
  { key: 'reports', label: 'Reports', grants: 'Every report, for all leads.',
    manager: 'Every lead and application report', counsellor: 'Reports on their own leads', accounts: 'Application and payment reports' },
  { key: 'users', label: 'Users', grants: 'Add, edit, deactivate, delete and restore users. Super Admin accounts stay admin-only.',
    manager: 'View the team', counsellor: 'Not available', accounts: 'Not available' },
  { key: 'backups', label: 'Backups', grants: 'Backup status, create today\'s backup, download encrypted copies of the whole database.',
    manager: 'Not available', counsellor: 'Not available', accounts: 'Not available' },
  { key: 'security', label: 'Security', grants: 'The full activity log of all staff and students, and signing everyone else out, including Super Admins.',
    manager: 'Not available', counsellor: 'Not available', accounts: 'Not available' },
];
const ROLES = [{ value: 'manager', label: 'Admission Manager' }, { value: 'counsellor', label: 'Counsellor' }, { value: 'accounts', label: 'Accounts' }];

export default function Permissions() {
  const { value, label } = useSectionTab('/permissions');
  const { data, loading } = useFetch('/permissions');
  const [perm, setPerm] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setPerm(data); }, [data]);

  const toggle = (role, key) => setPerm({ ...perm, [role]: perm[role].includes(key) ? perm[role].filter((k) => k !== key) : [...perm[role], key] });
  const changed = data && perm && ROLES.some(({ value }) => [...data[value]].sort().join() !== [...perm[value]].sort().join());
  const save = async () => {
    setBusy(true);
    try { setPerm((await api.put('/permissions', perm)).data); toast('Permissions saved. They apply the next time those users sign in or reload the page.'); }
    catch (e) { errMsg(e); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title={value === 'all' ? 'Permissions' : `Permissions · ${label}`} subtitle="Give a role full Super Admin access to a section. Unticked, the role keeps its usual access shown in grey."
        actions={<Button onClick={save} loading={busy} disabled={!changed}>Save changes</Button>} />
      {loading || !perm ? <Loading /> : (
        <Card pad={false} className="stack-table">
          <Table rows={SECTIONS.map((s) => ({ ...s, _id: s.key }))} columns={[
            { label: 'Section', render: (s) => <><p className="font-medium">{s.label}</p><p className="max-w-sm text-xs text-ink-faint">With full access: {s.grants}</p></> },
            ...ROLES.filter(r => value === 'all' || r.value === value).map((r) => ({
              label: r.label,
              render: (s) => (
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#062a52]" checked={perm[r.value].includes(s.key)} onChange={() => toggle(r.value, s.key)} />
                  <span><span className="font-medium"><span className="md:hidden">{r.label}: </span>Full access</span><span className="block text-xs text-ink-faint">Usual: {s[r.value]}</span></span>
                </label>
              ),
            })),
          ]} />
        </Card>
      )}
      <p className="mt-4 text-xs text-ink-faint">Only Super Admins open this page, and only they create or change Super Admin accounts.</p>
    </>
  );
}
