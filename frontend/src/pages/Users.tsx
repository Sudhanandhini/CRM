import { useSectionTab } from '../components/sectionTabs';
import { useState } from 'react';
import { Plus, RotateCcw, ArrowLeft } from 'lucide-react';
import api from '../api';
import { useAuth } from '../context/AuthContext';
import { useFetch, PageHeader, Card, Table, Button, Modal, Field, Input, Select, Badge, Tabs, Loading, toast, errMsg } from '../components/ui';
import { PhoneInput, NAME_PATTERN, FilterBar, SearchBox, FilterSelect, ACTIVE_OPTIONS, DeletedBadge, useTrash, deleteWithRestore, matches } from '../components/listTools';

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
  const { data, loading, reload } = useFetch<any[]>(showDeleted ? '/users/deleted' : '/users', showDeleted ? { role } : { role, q, active });
  const deletedCount = useFetch<any[]>(canEdit ? '/users/deleted' : null, { role });
  const refresh = () => { reload(); deletedCount.reload(); };
  const trash = useTrash('/users', refresh);
  const [edit, setEdit] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const rows = (data || []).filter((u) => !showDeleted || matches(q, u.name, u.email, u.phone, u.employeeId));
  const roleInfo = ROLES.find((r) => r.value === role)!;

  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const body = { ...edit }; if (!body.password) delete body.password;
      if (edit._id) await api.put(`/users/${edit._id}`, body); else await api.post('/users', body);
      toast(edit._id ? 'User updated' : `User added${edit.password ? '' : '. Temporary password: Welcome@123'}${edit.role === 'counsellor' ? '. Add them as a lead owner under Leads > Settings' : ''}`);
      setEdit(null); reload();
    } catch (err) { errMsg(err); } finally { setBusy(false); }
  };
  const toggle = async (u) => {
    try { await api.put(`/users/${u._id}`, { active: !u.active }); toast(u.active ? 'User deactivated' : 'User activated'); reload(); } catch (e) { errMsg(e); }
  };
  const remove = async (u) => {
    if (!window.confirm(`Delete ${u.name}? They will not be able to sign in until restored. Their leads keep them as owner until you re-assign.`)) return;
    await deleteWithRestore('/users', u, `${u.name} deleted`, refresh);
  };
  const set = (k) => (e) => setEdit({ ...edit, [k]: e.target.value });

  return (
    <>
      <PageHeader title={canEdit ? 'Users' : 'Team'} subtitle="Super Admins, Admission Managers, Counsellors and Accounts."
        actions={canEdit && <>
          {showDeleted
            ? <Button variant="secondary" onClick={() => setActive('')}><ArrowLeft size={16} />Back to all users</Button>
            : <Button variant="secondary" onClick={() => setActive('deleted')}><RotateCcw size={15} />Restore deleted{deletedCount.data?.length ? ` (${deletedCount.data.length})` : ''}</Button>}
          <Button onClick={() => setEdit({ ...BLANK, role })}><Plus size={16} />Add user</Button>
        </>} />
      {showDeleted && <p className="mb-4 rounded-md bg-red-50 px-4 py-2.5 text-sm text-red-800">Showing deleted users. Use <b>Restore</b> to bring one back, or <b>Delete permanently</b> to remove them for good.</p>}
      <Tabs tabs={ROLES} value={role} onChange={setRole} />
      <p className="-mt-2 mb-4 text-sm text-ink-soft">{roleInfo.note}</p>
      <Card pad={false}>
        <FilterBar>
          <SearchBox placeholder="Search by name, email, phone or employee ID" value={q} onChange={(e) => setQ(e.target.value)} />
          <FilterSelect label="Status" value={active} onChange={(e) => setActive(e.target.value)} placeholder="All statuses" options={canEdit ? ACTIVE_OPTIONS : ACTIVE_OPTIONS.slice(0, 2)} />
        </FilterBar>
        {loading ? <Loading /> : (
          <Table rows={rows} empty={`No ${roleInfo.label.toLowerCase()} yet`} columns={[
            { label: 'Name', render: (u) => <><p className="font-medium">{u.name}</p><p className="text-xs text-ink-faint">{u.email}</p></> },
            { label: 'Employee ID', render: (u) => u.employeeId || '-' },
            { label: 'Department', render: (u) => <>{u.department || '-'}{u.designation && <p className="text-xs text-ink-faint">{u.designation}</p>}</> },
            { label: 'Phone', render: (u) => u.phone || '-' },
            { label: 'Status', render: (u) => (u.deletedAt ? <DeletedBadge item={u} /> : <Badge tone={u.active ? 'green' : 'grey'}>{u.active ? 'Active' : 'Inactive'}</Badge>) },
            ...(canEdit ? [{ label: '', className: 'text-right', render: (u) => (u.deletedAt ? trash.actions(u, u.name) : (
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" onClick={() => setEdit({ ...BLANK, ...u, password: '' })}>Edit</Button>
                <Button size="sm" variant="secondary" onClick={() => toggle(u)}>{u.active ? 'Deactivate' : 'Activate'}</Button>
                {u._id !== user._id && <Button size="sm" variant="danger" onClick={() => remove(u)}>Delete</Button>}
              </div>)) }] : []),
          ]} />
        )}
      </Card>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?._id ? 'Edit user' : 'Add user'}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button form="user-form" type="submit" loading={busy}>{edit?._id ? 'Save changes' : 'Add user'}</Button></>}>
        {edit && (
          <form id="user-form" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" hint="Letters, spaces and dots only" className="sm:col-span-2"><Input required {...NAME_PATTERN} value={edit.name} onChange={set('name')} /></Field>
            <Field label="Email"><Input type="email" required value={edit.email} onChange={set('email')} /></Field>
            <Field label="Role"><Select value={edit.role} onChange={set('role')} options={ROLES.map((r) => ({ value: r.value, label: r.one }))} /></Field>
            <Field label="Phone" hint="10 digits"><PhoneInput value={edit.phone || ''} onChange={set('phone')} /></Field>
            <Field label="Employee ID"><Input value={edit.employeeId || ''} onChange={set('employeeId')} /></Field>
            <Field label="Department"><Input value={edit.department || ''} onChange={set('department')} /></Field>
            <Field label="Designation"><Input value={edit.designation || ''} onChange={set('designation')} /></Field>
            <Field label={edit._id ? 'Reset password' : 'Password'} hint={edit._id ? 'Leave blank to keep the current password' : 'Leave blank to use Welcome@123'} className="sm:col-span-2">
              <Input type="text" minLength={6} value={edit.password} onChange={set('password')} />
            </Field>
          </form>
        )}
      </Modal>
    </>
  );
}
