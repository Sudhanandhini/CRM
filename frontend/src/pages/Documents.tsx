import { useSectionTab } from '../components/sectionTabs';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Folder as FolderIcon, FolderPlus, FileText, Upload, Send, Trash2, ChevronRight, Plus, PencilLine } from 'lucide-react';
import api, { fileUrl } from '../api';
import { useAuth } from '../context/AuthContext';
import { useFetch, PageHeader, Card, Button, Modal, Field, Input, Textarea, Tabs, Loading, Empty, FilePicker, fmtDate, toast, errMsg } from '../components/ui';
import { DeletedItems } from '../components/listTools';

const size = (b?: number) => (!b ? '' : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Pick a lead (by name or mobile) and email them a file as an attachment. */
function EmailToLead({ file, onClose }: { file: any; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [list, setList] = useState<any[]>([]);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    if (!file || q.trim().length < 2) { setList([]); return undefined; }
    const t = setTimeout(() => api.get('/leads', { params: { q, limit: 8 } }).then((r) => setList(r.data.items)).catch(() => setList([])), 250);
    return () => clearTimeout(t);
  }, [q, file]);
  const send = async (lead) => {
    setBusy(lead._id);
    try { const { data } = await api.post(`/documents/files/${file._id}/email`, { lead: lead._id }); toast(data.message); onClose(); } catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  return (
    <Modal open={!!file} onClose={onClose} title={file ? `Email "${file.name}"` : ''}>
      <Field label="Find the lead"><Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, mobile or email" /></Field>
      <ul className="mt-3 divide-y divide-primary-50">
        {list.map((l) => (
          <li key={l._id} className="flex items-center justify-between gap-3 py-2">
            <span><span className="font-medium">{l.name}</span><span className="block text-xs text-ink-faint">{l.email || 'No email'} · {l.phone}</span></span>
            <Button size="sm" disabled={!l.email} loading={busy === l._id} onClick={() => send(l)}><Send size={13} />Send</Button>
          </li>
        ))}
      </ul>
      {q.trim().length >= 2 && !list.length && <p className="mt-3 text-sm text-ink-faint">No matching leads you can access.</p>}
    </Modal>
  );
}

function Folders() {
  const { user } = useAuth();
  const admin = ['admin', 'manager'].includes(user.role);
  const [parent, setParent] = useState<string | null>(null);
  const { data, loading, reload } = useFetch<any>('/documents/folders', parent ? { parent } : {});
  const [files, setFiles] = useState<File[]>([]);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [rename, setRename] = useState<any>(null);
  const [emailOf, setEmailOf] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const canCreate = !!parent || admin;

  const upload = async () => {
    const fd = new FormData(); fd.append('folder', parent!); files.forEach((f) => fd.append('files', f));
    setBusy('up');
    try { await api.post('/documents/files', fd); setFiles([]); toast('Uploaded'); reload(); } catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  const createFolder = async () => {
    try { await api.post('/documents/folders', { name: newFolder, parent }); setNewFolder(null); reload(); } catch (e) { errMsg(e); }
  };
  const saveRename = async () => {
    try { await api.put(`/documents/folders/${rename._id}`, { name: rename.name }); setRename(null); reload(); } catch (e) { errMsg(e); }
  };
  const removeFolder = async (f) => {
    if (!window.confirm(`Delete the folder "${f.name}"?`)) return;
    try { await api.delete(`/documents/folders/${f._id}`); reload(); } catch (e) { errMsg(e); }
  };
  const removeFile = async (f) => {
    if (!window.confirm(`Delete "${f.name}"?${admin ? ' You can restore it from Deleted files.' : ''}`)) return;
    try { await api.delete(`/documents/files/${f._id}`); reload(); } catch (e) { errMsg(e); }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Folder path" className="flex flex-wrap items-center gap-1 text-sm">
          <button className={`rounded px-2 py-1 ${parent ? 'text-primary-500 hover:bg-primary-50' : 'font-semibold text-primary'}`} onClick={() => setParent(null)}>All folders</button>
          {(data?.path || []).map((p, i) => (
            <span key={p._id} className="flex items-center gap-1"><ChevronRight size={14} className="text-ink-faint" />
              <button className={`rounded px-2 py-1 ${i === data.path.length - 1 ? 'font-semibold text-primary' : 'text-primary-500 hover:bg-primary-50'}`} onClick={() => setParent(p._id)}>{p.name}</button></span>
          ))}
        </nav>
        <div className="flex gap-2">
          {admin && <DeletedItems base="/documents/files" title="Deleted files" onRestored={reload} label={(f) => <><p className="font-medium">{f.name}</p><p className="text-xs text-ink-faint">{f.folder?.name}</p></>} name={(f) => f.name} />}
          {canCreate && <Button variant="secondary" onClick={() => setNewFolder('')}><FolderPlus size={15} />New folder</Button>}
        </div>
      </div>
      {data?.lead && <p className="mb-4 rounded-md bg-sand-50 px-3 py-2 text-sm ring-1 ring-sand-200">Folder of lead <Link to={`/leads/${data.folder.lead}`} className="font-medium text-primary-500 underline">{data.lead.name}</Link> ({data.lead.phone})</p>}

      {loading && !data ? <Loading /> : (
        <div className="space-y-6">
          {data.folders.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {data.folders.map((f) => (
                <div key={f._id} className="panel group flex items-center gap-3 p-3">
                  <button onClick={() => setParent(f._id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <FolderIcon size={22} className="shrink-0 text-sand-500" />
                    <span className="min-w-0"><span className="block truncate font-medium text-primary">{f.name}</span><span className="block text-xs text-ink-faint">{f.files} file{f.files === 1 ? '' : 's'}</span></span>
                  </button>
                  {(admin || String(f.createdBy?._id) === String(user._id)) && !(f.name === 'Leads' && !f.parent) && (
                    <span className="flex opacity-60 group-hover:opacity-100">
                      <button onClick={() => setRename({ _id: f._id, name: f.name })} className="p-1 text-ink-faint hover:text-primary" aria-label={`Rename ${f.name}`}><PencilLine size={14} /></button>
                      <button onClick={() => removeFolder(f)} className="p-1 text-ink-faint hover:text-red-700" aria-label={`Delete ${f.name}`}><Trash2 size={14} /></button>
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
          {parent && (
            <Card title="Files" pad={false}>
              {!data.files.length ? <Empty title="This folder is empty" hint="Upload brochures, fee structures, forms or student documents." /> : (
                <ul className="divide-y divide-primary-50">
                  {data.files.map((f) => (
                    <li key={f._id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                      <FileText size={17} className="shrink-0 text-primary-400" />
                      <a href={fileUrl(f.path)} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-medium text-primary-500 hover:underline">{f.name}</a>
                      <span className="text-xs text-ink-faint">{size(f.size)} · {f.source === 'applicant' ? 'From applicant' : f.source === 'template' ? 'Generated' : f.uploadedBy?.name} · {fmtDate(f.createdAt)}</span>
                      <Button size="sm" variant="ghost" onClick={() => setEmailOf(f)}><Send size={13} />Email to lead</Button>
                      {(admin || String(f.uploadedBy?._id) === String(user._id)) && <button onClick={() => removeFile(f)} className="p-1 text-ink-faint hover:text-red-700" aria-label={`Delete ${f.name}`}><Trash2 size={14} /></button>}
                    </li>
                  ))}
                </ul>
              )}
              <div className="border-t border-primary-50 p-4">
                <FilePicker label="Upload files here" files={files} onChange={setFiles} />
                {files.length > 0 && <Button className="mt-2" onClick={upload} loading={busy === 'up'}><Upload size={15} />Upload {files.length} file{files.length > 1 ? 's' : ''}</Button>}
              </div>
            </Card>
          )}
          {!parent && !data.folders.length && <Empty title="No folders yet" hint={admin ? 'Create folders such as Brochures and Fee structures. Each lead gets its own folder under Leads automatically.' : 'Your leads\' folders appear here.'} />}
        </div>
      )}

      <Modal open={newFolder !== null} onClose={() => setNewFolder(null)} title="New folder"
        footer={<><Button variant="secondary" onClick={() => setNewFolder(null)}>Cancel</Button><Button onClick={createFolder} disabled={!newFolder?.trim()}>Create</Button></>}>
        <Field label="Folder name"><Input value={newFolder || ''} onChange={(e) => setNewFolder(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && newFolder?.trim() && createFolder()} /></Field>
      </Modal>
      <Modal open={!!rename} onClose={() => setRename(null)} title="Rename folder"
        footer={<><Button variant="secondary" onClick={() => setRename(null)}>Cancel</Button><Button onClick={saveRename}>Save</Button></>}>
        <Field label="Folder name"><Input value={rename?.name || ''} onChange={(e) => setRename({ ...rename, name: e.target.value })} /></Field>
      </Modal>
      <EmailToLead file={emailOf} onClose={() => setEmailOf(null)} />
    </>
  );
}

function Templates() {
  const { user } = useAuth();
  const admin = ['admin', 'manager'].includes(user.role);
  const { data, loading, reload } = useFetch<any>('/documents/templates');
  const [edit, setEdit] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { if (edit._id) await api.put(`/documents/templates/${edit._id}`, edit); else await api.post('/documents/templates', edit); toast('Template saved'); setEdit(null); reload(); }
    catch (err) { errMsg(err); } finally { setBusy(false); }
  };
  const remove = async (t) => {
    if (!window.confirm(`Delete the template "${t.name}"?`)) return;
    try { await api.delete(`/documents/templates/${t._id}`); reload(); } catch (e) { errMsg(e); }
  };
  if (loading) return <Loading />;
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">Create a Word letter for any lead from its page (Documents tab). It is saved in the lead's folder and can be emailed.</p>
        {admin && <Button onClick={() => setEdit({ name: '', title: '', body: '' })}><Plus size={16} />New template</Button>}
      </div>
      {!data.items.length ? <Card><Empty title="No templates yet" /></Card> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.items.map((t) => (
            <Card key={t._id} title={t.name} actions={admin && <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setEdit(t)}>Edit</Button><Button size="sm" variant="danger" onClick={() => remove(t)}>Delete</Button></div>}>
              {t.title && <p className="mb-2 font-medium">{t.title}</p>}
              <p className="line-clamp-6 whitespace-pre-wrap text-sm text-ink-soft">{t.body}</p>
            </Card>
          ))}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} wide title={edit?._id ? 'Edit template' : 'New template'}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button form="tpl" type="submit" loading={busy}>Save</Button></>}>
        {edit && (
          <form id="tpl" onSubmit={save} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Template name"><Input required value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Offer letter" /></Field>
              <Field label="Heading in the letter"><Input value={edit.title || ''} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
            </div>
            <Field label="Letter text" hint={<>Placeholders: {(data.placeholders || []).map((p) => <code key={p} className="mr-1 rounded bg-primary-50 px-1">{`{${p}}`}</code>)}</>}>
              <Textarea rows={12} required value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />
            </Field>
          </form>
        )}
      </Modal>
    </>
  );
}

export default function Documents() {
  const { value: tab, select: setTab } = useSectionTab('/documents');
  return (
    <>
      <PageHeader title="Documents" subtitle="Need folders for brochures, fee structures and every lead's documents, plus letter templates." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'folders', label: 'Folders' }, { value: 'templates', label: 'Letter templates' }]} />
      {tab === 'folders' ? <Folders /> : <Templates />}
    </>
  );
}
