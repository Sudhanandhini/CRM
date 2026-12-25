import { PrivateFile } from '../components/PrivateFile';
import { DocumentPreview, type PreviewFile } from '../components/DocumentPreview';
import { useSectionTab } from '../components/sectionTabs';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Folder as FolderIcon, FolderPlus, FileText, Upload, Send, Trash2, ChevronRight, Plus, PencilLine, Search, Eye, Copy, RefreshCw, KeyRound } from 'lucide-react';
import api from '../api';
import { useAuth } from '../context/AuthContext';
import { useFetch, usePaged, Pagination, Card, Button, Modal, Field, Input, Textarea, Loading, Empty, FilePicker, fmtDate, toast, errMsg } from '../components/ui';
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
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  const [withFiles, setWithFiles] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { data, loading, error, reload } = useFetch<any>('/documents/folders', parent ? { parent } : {});
  const [files, setFiles] = useState<File[]>([]);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [rename, setRename] = useState<any>(null);
  const [emailOf, setEmailOf] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const canCreate = !!parent || admin;
  useEffect(() => {
    if (loading || busy || preview) return;
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload, loading, busy, preview]);

  const navigate = (id: string | null) => {
    if (parent === id || busy) return;
    if (files.length && !window.confirm('Leave this folder and clear the files waiting to upload?')) return;
    setFiles([]);
    setWithFiles(false);
    setUploadOpen(false);
    setQuery('');
    setParent(id);
  };
  const term = query.trim().toLowerCase();
  const folders = (data?.folders || []).filter(f => (!withFiles || f.files > 0) &&
    [f.name, f.student?.name, f.student?.phone, f.student?.leadNo].some(value => value?.toLowerCase().includes(term)))
    .sort((a, b) => Number(!!b.files) - Number(!!a.files));
  const documents = (data?.files || []).filter(f => f.name.toLowerCase().includes(term));
  const folderPages = usePaged<any>(folders);
  const filePages = usePaged<any>(documents);
  const totalFiles = folders.reduce((sum, f) => sum + f.files, documents.length);
  const studentFolders = data?.folders.some(f => f.student);
  const upload = async () => {
    const fd = new FormData(); fd.append('folder', parent!); files.forEach((f) => fd.append('files', f));
    setBusy('up');
    try { await api.post('/documents/files', fd); setFiles([]); setQuery(''); toast('Uploaded'); reload(); } catch (e) { errMsg(e); } finally { setBusy(''); }
  };
  const createFolder = async () => {
    try { await api.post('/documents/folders', { name: newFolder, parent }); setNewFolder(null); setQuery(''); reload(); } catch (e) { errMsg(e); }
  };
  const saveRename = async () => {
    try { await api.put(`/documents/folders/${rename._id}`, { name: rename.name }); setRename(null); setQuery(''); reload(); } catch (e) { errMsg(e); }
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
        <nav aria-label="Folder path" className="flex flex-wrap items-center gap-1 text-sm [overflow-wrap:anywhere]">
          <button className={`rounded px-2 py-1 ${parent ? 'text-primary-500 hover:bg-primary-50' : 'font-semibold text-primary'}`} onClick={() => navigate(null)}>All folders</button>
          {(data?.path || []).map((p, i) => (
            <span key={p._id} className="flex items-center gap-1"><ChevronRight size={14} className="text-ink-faint" />
              <button className={`rounded px-2 py-1 ${i === data.path.length - 1 ? 'font-semibold text-primary' : 'text-primary-500 hover:bg-primary-50'}`} onClick={() => navigate(p._id)}>{p.name}</button></span>
          ))}
        </nav>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={loading} onClick={reload} aria-label="Refresh documents" title="Refresh documents"><RefreshCw size={15} className={loading ? 'animate-spin' : ''}/></Button>
          {admin && <DeletedItems base="/documents/files" title="Deleted files" onRestored={reload} label={(f) => <><p className="font-medium">{f.name}</p><p className="text-xs text-ink-faint">{f.folder?.name}</p></>} name={(f) => f.name} />}
          {canCreate && <Button variant="primary" onClick={() => setNewFolder('')}><FolderPlus size={15} />New folder</Button>}
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-primary-100 bg-white p-3">
        <div className="relative min-w-0 basis-full sm:flex-1">
          <Search size={16} className="absolute left-3 top-3 text-ink-soft"/>
          <Input type="search" className="!pl-9" aria-label="Search this folder" placeholder={studentFolders ? 'Name, lead number, mobile or file' : parent ? 'Find files or subfolders here' : 'Search folders'} value={query} onChange={e => setQuery(e.target.value)}/>
        </div>
        {!!data?.folders.length && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={withFiles} onChange={e => setWithFiles(e.target.checked)}/>Hide empty folders</label>}
        {!loading && !error && <span aria-live="polite" className="text-sm text-ink-soft">{folders.length} {folders.length === 1 ? 'folder' : 'folders'} · {totalFiles} {totalFiles === 1 ? 'file' : 'files'}{folders.length > 0 && ' in total'}</span>}
      </div>
      {!loading && !error && data?.lead && <p className="mb-4 rounded-md bg-sand-50 px-3 py-2 text-sm ring-1 ring-sand-200">Folder of lead <Link to={`/leads/${data.folder.lead}`} className="font-medium text-primary-500 underline">{data.lead.name}</Link> ({data.lead.phone})</p>}

      {error ? <Empty title="Could not load this folder" action={<Button onClick={reload}>Retry</Button>}/> : loading || !data ? <Loading /> : (
        <div className="space-y-4">
          {folders.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {folderPages.items.map((f) => (
                <div key={f._id} className="panel flex items-center gap-2 rounded-xl p-3 hover:ring-1 hover:ring-primary-200">
                  <button onClick={() => navigate(f._id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${f.files ? 'bg-teal-50 text-teal-700' : 'bg-primary-50 text-primary-400'}`}><FolderIcon size={21}/></span>
                    <span className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
                      <span className="block font-semibold text-primary">{f.student && f.name.endsWith(' - ' + f.student.phone) ? f.student.name : f.name}</span>
                      {f.student && <span className="block text-xs text-ink-soft">{f.student.leadNo} · {f.student.phone}</span>}
                      <span className={`block text-xs ${f.files ? 'font-medium text-teal-700' : 'text-ink-soft'}`}>
                        {f.subfolders > 0 && `${f.subfolders} subfolder${f.subfolders === 1 ? '' : 's'} · `}{f.files} file{f.files === 1 ? '' : 's'}
                      </span>
                    </span>
                  </button>
                  {(admin || String(f.createdBy?._id) === String(user._id)) && !(f.name === 'Leads' && !f.parent) && (
                    <span className="flex shrink-0 [&>button]:rounded-md [&>button]:p-2 [&>button:hover]:bg-primary-50">
                      <button onClick={() => setRename({ _id: f._id, name: f.name })} className="p-1 text-ink-faint hover:text-primary" aria-label={`Rename ${f.name}`}><PencilLine size={14} /></button>
                      <button onClick={() => removeFolder(f)} className="p-1 text-ink-faint hover:text-red-700" aria-label={`Delete ${f.name}`}><Trash2 size={14} /></button>
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
          <Pagination paged={folderPages} className="rounded-xl border border-primary-100 bg-white"/>
          {parent && !data.files.length && !!data.folders.length && !uploadOpen &&
            <Button variant="secondary" onClick={() => setUploadOpen(true)}><Upload size={15}/>Upload to this folder</Button>}
          {parent && (!!data.files.length || !data.folders.length || uploadOpen) && (
            <Card title="Files" pad={false}>
              {!documents.length ? <p className="px-4 py-3 text-sm text-ink-soft">{term ? 'No matching files here.' : 'Choose files below or drag them into the upload area.'}</p> : (
                <ul className="divide-y divide-primary-50">
                  {filePages.items.map((f) => (
                    <li key={f._id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                      <FileText size={17} className="shrink-0 text-primary-400" />
                      <span className="min-w-0 flex-1 basis-[75%] font-medium [overflow-wrap:anywhere] md:basis-0">{f.name}</span>
                      <span className="text-xs text-ink-faint">{size(f.size)} · {f.source === 'applicant' ? 'From applicant' : f.source === 'template' ? 'Generated' : f.uploadedBy?.name} · {fmtDate(f.createdAt)}</span>
                      {/\.(pdf|png|jpe?g|webp|gif|txt)$/i.test(f.name) && <Button size="sm" variant="secondary" onClick={() => setPreview({ url: '/documents/files/' + f._id + '/download', name: f.name, label: f.name })}><Eye size={14}/>View</Button>}
                      <PrivateFile url={'/documents/files/' + f._id + '/download'} name={f.name} className="text-sm text-blue-700 hover:underline">Download</PrivateFile>
                      <Button size="sm" variant="ghost" onClick={() => setEmailOf(f)}><Send size={13} />Email to lead</Button>
                      {(admin || String(f.uploadedBy?._id) === String(user._id)) && <button onClick={() => removeFile(f)} className="p-1 text-ink-faint hover:text-red-700" aria-label={`Delete ${f.name}`}><Trash2 size={14} /></button>}
                    </li>
                  ))}
                </ul>
              )}
              <Pagination paged={filePages}/>
              <div className="border-t border-primary-50 p-4">
                <FilePicker label="Upload files here" files={files} onChange={setFiles} />
                {files.length > 0 && <Button className="mt-2" onClick={upload} loading={busy === 'up'}><Upload size={15} />Upload {files.length} file{files.length > 1 ? 's' : ''}</Button>}
              </div>
            </Card>
          )}
          {!!data.folders.length && !folders.length && !documents.length && (term || withFiles) && <Empty title="No matching folders" action={<Button onClick={() => { setQuery(''); setWithFiles(false); }}>Clear filters</Button>}/>}
          {!parent && !data.folders.length && !term && <Empty title="No folders yet" hint={admin ? 'Create folders such as Brochures and Fee structures. Each lead gets its own folder under Leads automatically.' : 'Your leads\' folders appear here.'} />}
        </div>
      )}

      {preview && <DocumentPreview file={preview} onClose={() => setPreview(null)}/>}
      <Modal open={newFolder !== null} onClose={() => setNewFolder(null)} title="New folder"
        footer={<><Button variant="secondary" onClick={() => setNewFolder(null)}>Cancel</Button><Button onClick={createFolder} disabled={!newFolder?.trim()}>Create</Button></>}>
        <Field label="Folder name"><Input value={newFolder || ''} onChange={(e) => setNewFolder(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && newFolder?.trim() && createFolder()} /></Field>
      </Modal>
      <Modal open={!!rename} onClose={() => setRename(null)} title="Rename folder"
        footer={<><Button variant="secondary" onClick={() => setRename(null)}>Cancel</Button><Button disabled={!rename?.name.trim()} onClick={saveRename}>Save</Button></>}>
        <Field label="Folder name"><Input value={rename?.name || ''} onChange={(e) => setRename({ ...rename, name: e.target.value })} /></Field>
      </Modal>
      {emailOf && <EmailToLead file={emailOf} onClose={() => setEmailOf(null)} />}
    </>
  );
}

function Templates() {
  const { user } = useAuth();
  const admin = ['admin', 'manager'].includes(user.role);
  const { data, loading, error, reload } = useFetch<any>('/documents/templates');
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const insert = (key: string) => {
    const field = document.querySelector<HTMLTextAreaElement>('#tpl textarea');
    if (!field) return;
    const token = `{${key}}`;
    const start = field.selectionStart;
    setEdit({ ...edit, body: edit.body.slice(0, start) + token + edit.body.slice(field.selectionEnd) });
    requestAnimationFrame(() => { field.focus(); field.setSelectionRange(start + token.length, start + token.length); });
  };
  const [edit, setEdit] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { if (edit._id) await api.put(`/documents/templates/${edit._id}`, edit); else await api.post('/documents/templates', edit); toast('Template saved'); setQuery(''); setEdit(null); reload(); }
    catch (err) { errMsg(err); } finally { setBusy(false); }
  };
  const remove = async (t) => {
    if (!window.confirm(`Delete the template "${t.name}"?`)) return;
    try { await api.delete(`/documents/templates/${t._id}`); reload(); } catch (e) { errMsg(e); }
  };
  const emails = !data ? [] : [
    { ...data.loginEmail, icon: KeyRound, keywords: 'login user name credentials welcome email',
      description: 'New students receive their registered email as the username, a generated password and a link to sign in.' },
    { ...data.verificationEmail, icon: Send, keywords: 'OTP verification',
      description: 'Students receive a verification code when they request one in the portal. The code expires in 5 minutes.' },
    { ...data.correctionEmail, icon: PencilLine, keywords: 'admission correction email',
      description: 'When a reviewer asks for corrections, the student receives the remarks and a link to update and resubmit the application.' },
    { ...data.queryReplyEmail, icon: Send, keywords: 'queries reply notification email',
      description: 'Students receive a link to My Queries when an admin replies to their question.' },
  ].filter(t => t.name);
  const templates = [...emails, ...(data?.items || [])].filter(t => [t.name, t.title, t.body, t.keywords, t.description]
    .some(v => v?.toLowerCase().includes(query.trim().toLowerCase())));
  const paged = usePaged<any>(templates, t => t._id || t.name);
  const emailPreview = !!preview?.icon;
  if (error) return <Empty title="Could not load templates" action={<Button onClick={reload}>Retry</Button>}/>;
  if (loading || !data) return <Loading />;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-primary-100 bg-white p-3">
        <div className="relative min-w-0 basis-full sm:flex-1">
          <Search size={16} className="absolute left-3 top-3 text-ink-soft"/>
          <Input type="search" aria-label="Search templates" className="!pl-9" placeholder="Find a template or phrase" value={query} onChange={e => setQuery(e.target.value)}/>
        </div>
        <span className="text-sm text-ink-soft">{templates.length} {templates.length === 1 ? 'template' : 'templates'}</span>
        {admin && <Button onClick={() => setEdit({ name: '', title: '', body: '' })}><Plus size={16}/>New template</Button>}
      </div>
      {!templates.length ? <Card><Empty title={query ? 'No matching templates' : 'No templates yet'} action={query && <Button onClick={() => setQuery('')}>Clear search</Button>}/></Card> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {paged.items.map(t => t.icon ? (
            <article key={t.name} className="panel flex flex-col rounded-xl">
              <div className="flex items-center gap-3 border-b border-primary-50 px-4 py-3">
                <span className="rounded-lg bg-teal-50 p-2 text-teal-700"><t.icon size={18}/></span>
                <h2 className="font-sans text-base font-semibold">{t.name}</h2>
              </div>
              <div className="grow p-4 text-sm">
                <p className="text-ink-soft">{t.description}</p>
              </div>
              <footer className="flex flex-wrap items-center gap-3 border-t border-primary-50 px-4 py-3">
                <Button size="sm" variant="secondary" onClick={() => setPreview(t)}><Eye size={14}/>Preview email</Button>
                <span className="rounded-full bg-teal-50 px-2 py-1 text-xs font-medium text-teal-800">Automatic email</span>
              </footer>
            </article>
          ) : (
            <article key={t._id} className="panel flex flex-col rounded-xl">
              <div className="flex items-center gap-3 border-b border-primary-50 px-4 py-3">
                <span className="rounded-lg bg-primary-50 p-2"><FileText size={18}/></span>
                <h2 className="font-sans text-base font-semibold">{t.name}</h2>
              </div>
              <div className="grow p-4 text-sm">
                {t.title && <p className="mb-2 font-medium">{t.title}</p>}
                <p className="line-clamp-3 text-ink-soft">{t.body}</p>
              </div>
              <footer className="flex flex-wrap items-center gap-2 border-t border-primary-50 px-4 py-3">
                <Button size="sm" variant="secondary" onClick={() => setPreview(t)}><Eye size={14}/>Preview</Button>
                {admin && <>
                  <Button size="sm" variant="ghost" onClick={() => setEdit(t)}><PencilLine size={14}/>Edit</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEdit({ name: t.name + ' (copy)', title: t.title, body: t.body })}><Copy size={14}/>Duplicate</Button>
                  <Button size="sm" variant="ghost" className="ml-auto text-red-700" aria-label={`Delete ${t.name}`} title="Delete template" onClick={() => remove(t)}><Trash2 size={15}/></Button>
                </>}
              </footer>
            </article>
          ))}
        </div>
      )}
      <Pagination paged={paged} className="mt-4 rounded-xl border border-primary-100 bg-white"/>
      <Modal open={emailPreview} onClose={() => setPreview(null)} wide title="Student email preview">
        <p className="mb-1 text-sm font-semibold">{preview?.title}</p>
        <p className="mb-3 text-sm text-ink-soft">The portal fills in the placeholders when it sends this email.</p>
        {preview?.html ? <iframe title="Student email preview" sandbox="" className="h-[60dvh] w-full rounded-lg border border-primary-100"
          srcDoc={'<style>body{margin:0}a{pointer-events:none}@media(max-width:500px){div{padding:10px!important}td{padding:6px}table{width:100%}}</style>' + preview.html}/>
          : <p className="whitespace-pre-wrap rounded-lg border border-primary-100 p-4 text-sm leading-6 [overflow-wrap:anywhere]">{preview?.body}</p>}
      </Modal>
      <Modal open={!!preview && !emailPreview} onClose={() => setPreview(null)} title="Letter preview"
        footer={<><Button variant="secondary" onClick={() => setPreview(null)}>Close</Button>{admin && <Button onClick={() => { setEdit(preview); setPreview(null); }}>Edit template</Button>}</>}>
        <p className="mb-4 text-xs text-ink-soft">Placeholders are filled when you generate a letter for a lead.</p>
        <article className="rounded-lg border border-primary-100 p-4 [overflow-wrap:anywhere]">
          <h2 className="mb-4 text-center text-lg font-semibold">{preview?.title}</h2>
          <p className="whitespace-pre-wrap text-sm leading-6">{preview?.body}</p>
        </article>
      </Modal>
      <Modal open={!!edit} onClose={() => setEdit(null)} wide title={edit?._id ? 'Edit template' : 'New template'}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button form="tpl" type="submit" loading={busy}>Save</Button></>}>
        {edit && (
          <form id="tpl" onSubmit={save} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Template name"><Input required value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Offer letter" /></Field>
              <Field label="Heading in the letter"><Input value={edit.title || ''} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-2 text-sm">Insert into letter</span>
              {(data.placeholders || []).map(key => <button type="button" key={key} className="rounded-md bg-primary-50 px-2 py-1 font-mono text-xs hover:bg-primary-100" onClick={() => insert(key)}>{`{${key}}`}</button>)}
            </div>
            <Field label="Letter text">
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
    <div className="[overflow-wrap:anywhere]">
      <h1 className="font-sans text-xl font-semibold">Documents</h1>
      <p className="mb-4 mt-1 text-sm text-ink-soft">{tab === 'folders' ? 'Organise shared files and student documents. Open a folder to upload files.' : 'Generate a Word letter from the Documents tab on a lead’s page. Each letter is saved in that lead’s folder.'}</p>
      <nav aria-label="Documents" className="mb-4 inline-flex gap-1 rounded-xl border border-primary-100 bg-white p-1">
        {['folders', 'templates'].map(key => <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}
          className={`flex items-center gap-1.5 rounded-lg px-2 py-2 text-[13px] font-medium sm:px-4 sm:text-sm ${tab === key ? 'bg-primary text-white' : 'hover:bg-primary-50'}`}>
          {key === 'folders' ? <><FolderIcon size={15}/>Folders</> : <><FileText size={15}/>Letter templates</>}
        </button>)}
      </nav>
      {tab === 'folders' ? <Folders /> : <Templates />}
    </div>
  );
}
