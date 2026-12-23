import { useSectionTab } from '../components/sectionTabs';
import { useState } from 'react';
import { Plus, RotateCcw, ArrowLeft, Search, Pencil, Trash2 } from 'lucide-react';
import api from '../api';
import { useAuth } from '../context/AuthContext';
import { useFetch, Card, Empty, Pagination, usePaged, Button, Modal, Field, Input, Select, Badge, Loading, toast, errMsg } from '../components/ui';
import { PhoneInput, NAME_PATTERN, ACTIVE_OPTIONS, DeletedBadge, useTrash, deleteWithRestore, matches } from '../components/listTools';

export const ROLES = [
  { value: 'counsellor', label: 'Counsellors', one: 'Counsellor', note: 'Lead owners. Work on the leads assigned to them.' },
  { value: 'manager', label: 'Admission Managers', one: 'Admission Manager', note: 'See every lead, re-assign, set owners and stages, review applications.' },
  { value: 'accounts', label: 'Accounts', one: 'Accounts', note: 'View applications, record fee payments, payment reports.' },
  { value: 'admin', label: 'Super Admins', one: 'Super Admin', note: 'Everything, including users, permissions and API keys.' },
];
const BLANK = { name: '', email: '', role: 'counsellor', phone: '', department: 'Admissions', designation: '', employeeId: '', password: '' };

/** Team accounts. Counsellors added here can then be made lead owners under Leads > Settings. */
export default function Users() {
  const { user } = useAuth();
  const canEdit = user.role === 'admin';
  const { value: role, select: setRole } = useSectionTab('/users');
  const [q, setQ] = useState('');
  const [active, setActive] = useState('');
  const showDeleted = active === 'deleted';
  const directory = useFetch<any[]>(showDeleted ? null : '/users', { role, q, active });
  const deletedCount = useFetch<any[]>(canEdit ? '/users/deleted' : null, { role });
  const { data, loading, error, reload } = showDeleted ? deletedCount : directory;
  const refresh = () => { directory.reload(); deletedCount.reload(); };
  const trash = useTrash('/users', refresh);
  const [edit, setEdit] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const rows = (data || []).filter((u) => !showDeleted || matches(q, u.name, u.email, u.phone, u.employeeId));
  const paged = usePaged(rows);
  const roleInfo = ROLES.find((r) => r.value === role)!;

  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const body = { ...edit }; if (!body.password) delete body.password;
      if (edit._id) await api.put(`/users/${edit._id}`, body); else await api.post('/users', body);
      toast(edit._id ? 'User updated' : `User added${edit.password ? '' : '. Temporary password: Welcome@123'}${edit.role === 'counsellor' ? '. Add them as a lead owner under Leads > Settings' : ''}`);
      setEdit(null);
      if (showDeleted) setActive('');
      if (edit.role !== role) { setRole(edit.role); setQ(''); }
      else reload();
    } catch (err) { errMsg(err); } finally { setBusy(false); }
  };
  const toggle = async (u) => {
    if (u.active && !window.confirm(`Deactivate ${u.name}? They will lose sign-in access until reactivated.`)) return;
    try { await api.put(`/users/${u._id}`, { active: !u.active }); toast(u.active ? 'User deactivated' : 'User activated'); reload(); } catch (e) { errMsg(e); }
  };
  const remove = async (u) => {
    if (!window.confirm(`Delete ${u.name}? They will not be able to sign in until restored. Their leads keep them as owner until you re-assign.`)) return;
    await deleteWithRestore('/users', u, `${u.name} deleted`, refresh);
  };
  const set = (k) => (e) => setEdit({ ...edit, [k]: e.target.value });

  return (
    <>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-sans text-xl font-semibold">{canEdit ? 'Users' : 'Team'}</h1>
          <p className="mt-1 text-sm text-ink-soft">{canEdit ? 'Manage staff accounts, roles and sign-in access.' : 'Find team members by role or contact details.'}</p>
        </div>
        {canEdit && <div className="flex flex-wrap gap-2">
          {showDeleted
            ? <Button variant="secondary" onClick={() => setActive('')}><ArrowLeft size={15}/>Back to users</Button>
            : <Button variant="secondary" onClick={() => { setQ(''); setActive('deleted'); }}><RotateCcw size={15}/>Deleted{deletedCount.data?.length ? ` (${deletedCount.data.length})` : ''}</Button>}
          <Button onClick={() => setEdit({ ...BLANK, role })}><Plus size={16}/>Add user</Button>
        </div>}
      </header>
      <nav aria-label="Staff roles" className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-primary-100 bg-white p-1 sm:grid-cols-4">
        {ROLES.map(r => <button key={r.value} aria-pressed={role === r.value} onClick={() => setRole(r.value)}
          className={`rounded-lg px-2 py-2 text-[13px] font-medium sm:text-sm ${role === r.value ? 'bg-primary text-white' : 'hover:bg-primary-50'}`}>{r.label}</button>)}
      </nav>
      <Card pad={false} className="rounded-xl">
        <div className="flex flex-wrap items-center gap-2 p-3">
          <div className="relative min-w-0 basis-full sm:flex-1">
            <Search size={16} className="absolute left-3 top-3 text-ink-soft"/>
            <Input type="search" aria-label="Search users" placeholder="Name, email, phone or staff ID" className="!pl-9" value={q} onChange={e => setQ(e.target.value)}/>
          </div>
          <Select aria-label="Account status" className="!w-40" value={active} onChange={e => setActive(e.target.value)} placeholder="All statuses" options={canEdit ? ACTIVE_OPTIONS : ACTIVE_OPTIONS.slice(0, 2)}/>
          {(q || active) && <Button variant="ghost" size="sm" onClick={() => { setQ(''); setActive(''); }}>Clear</Button>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 bg-primary-50 px-4 py-2 text-[13px] text-ink-soft">
          <span>{showDeleted ? 'Restore an account or permanently delete it.' : roleInfo.note}</span>
          {!loading && !error && <strong aria-live="polite">{rows.length}{rows.length === 500 ? '+' : ''} {rows.length === 1 ? 'user' : 'users'}</strong>}
        </div>
        {error ? <Empty title="Could not load users" action={<Button onClick={reload}>Retry</Button>}/> : loading ? <Loading/> :
          !rows.length ? <Empty title={q ? 'No matching users' : `No ${showDeleted ? 'deleted ' : ''}${roleInfo.label.toLowerCase()}`} hint={q || active ? 'Try another role or clear the filters.' : undefined}/> :
          <div className="divide-y divide-primary-100">
            {paged.items.map(u => (
              <article key={u._id} className="grid items-center gap-3 px-4 py-3 text-sm [overflow-wrap:anywhere] sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_auto]">
                <div className="flex items-center gap-3">
                  <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-50 font-semibold text-primary">{u.name?.slice(0, 1).toUpperCase()}</span>
                  <div>
                    <p className="font-semibold">{u.name}{u._id === user._id && ' (you)'}</p>
                    <a className="text-[13px] text-ink-soft hover:underline" href={`mailto:${u.email}`}>{u.email}</a>
                  </div>
                </div>
                <div>
                  <p>{u.department || 'No department'}</p>
                  <p className="text-[13px] text-ink-soft">{[u.employeeId, u.designation].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {u.phone && <a className="hover:underline" href={`tel:${u.phone}`}>{u.phone}</a>}
                  {u.deletedAt ? <DeletedBadge item={u}/> : <Badge tone={u.active ? 'green' : 'grey'}>{u.active ? 'Active' : 'Inactive'}</Badge>}
                </div>
                {canEdit && <div className="flex flex-wrap gap-2 sm:justify-end xl:min-w-[218px] [&>div]:flex-wrap">
                  {u.deletedAt ? trash.actions(u, u.name) : <>
                    <Button size="sm" variant="secondary" onClick={() => setEdit({ ...BLANK, ...u, password: '' })}><Pencil size={13}/>Edit</Button>
                    {u._id !== user._id && <>
                      <Button size="sm" variant="secondary" onClick={() => toggle(u)}>{u.active ? 'Deactivate' : 'Activate'}</Button>
                      <Button size="sm" variant="ghost" className="text-red-700" aria-label={`Delete ${u.name}`} title="Delete user" onClick={() => remove(u)}><Trash2 size={15}/></Button>
                    </>}
                  </>}
                </div>}
              </article>
            ))}
            <Pagination paged={paged}/>
          </div>}
      </Card>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?._id ? 'Edit user' : 'Add user'}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button form="user-form" type="submit" loading={busy}>{edit?._id ? 'Save changes' : 'Add user'}</Button></>}>
        {edit && (
          <form id="user-form" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" hint="Letters, spaces and dots only" className="sm:col-span-2"><Input required {...NAME_PATTERN} value={edit.name} onChange={set('name')} /></Field>
            <Field label="Email"><Input type="email" required value={edit.email} onChange={set('email')} /></Field>
            <Field label="Role"><Select disabled={edit._id === user._id} value={edit.role} onChange={set('role')} options={ROLES.map((r) => ({ value: r.value, label: r.one }))} /></Field>
            <Field label="Phone" hint="10 digits"><PhoneInput value={edit.phone || ''} onChange={set('phone')} /></Field>
            <Field label="Employee ID"><Input value={edit.employeeId || ''} onChange={set('employeeId')} /></Field>
            <Field label="Department"><Input value={edit.department || ''} onChange={set('department')} /></Field>
            <Field label="Designation"><Input value={edit.designation || ''} onChange={set('designation')} /></Field>
            <Field label={edit._id ? 'Reset password' : 'Password'} hint={edit._id ? 'Leave blank to keep the current password' : 'Leave blank to use Welcome@123'} className="sm:col-span-2">
              <Input type="password" autoComplete="new-password" minLength={6} value={edit.password} onChange={set('password')} />
            </Field>
          </form>
        )}
      </Modal>
    </>
  );
}
