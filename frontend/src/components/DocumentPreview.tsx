import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import api from '../api';
import { PrivateFile } from './PrivateFile';
import { Loading } from './ui';

export interface PreviewFile { url: string; name: string; label: string }

export function DocumentPreview({ file, onClose }: { file: PreviewFile; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<{ image?: string; pdf?: string; text?: string; error?: string }>();
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const controller = new AbortController();
    let href: string | undefined;
    async function load() {
      try {
        const { data } = await api.get<Blob>(file.url, { responseType: 'blob', signal: controller.signal });
        if (controller.signal.aborted) return;
        const type = data.type.split(';')[0];
        if (type === 'text/plain') {
          const text = await data.text();
          if (!controller.signal.aborted) setPreview({ text });
        } else if (['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'].includes(type)) {
          href = URL.createObjectURL(data);
          setPreview(type === 'application/pdf' ? { pdf: href } : { image: href });
        } else {
          setPreview({ error: 'Download this file to open it on your device.' });
        }
      } catch {
        if (!controller.signal.aborted) setPreview({ error: 'Could not load the document. Close the preview and try again.' });
      }
    }
    load();
    return () => {
      controller.abort();
      if (href) URL.revokeObjectURL(href);
      node.close();
    };
  }, [file.url]);

  return (
    <dialog ref={dialog} aria-label="Document preview" className="m-auto w-[96vw] max-w-5xl rounded-xl text-primary shadow-xl backdrop:bg-primary-900/70"
      onCancel={onClose} onKeyDown={e => { if (e.key === 'Escape') e.stopPropagation(); }}>
      <header className="flex items-center gap-3 border-b border-primary-100 p-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold [overflow-wrap:anywhere]">{file.label}</h3>
          <p className="truncate text-xs text-ink-soft" title={file.name}>{file.name}</p>
        </div>
        <PrivateFile url={file.url} name={file.name} className="text-sm font-medium">Download</PrivateFile>
        <button type="button" aria-label="Close preview" onClick={onClose} className="rounded-md p-2 hover:bg-canvas"><X size={18}/></button>
      </header>
      <div className="grid min-h-40 place-items-center bg-canvas">
        {!preview && <Loading/>}
        {preview?.image && <img src={preview.image} alt={file.label} className="max-h-[75dvh] max-w-full object-contain"
          onError={() => setPreview({ error: 'This image could not be displayed.' })}/>}
        {preview?.pdf && <iframe src={preview.pdf} title={file.label} className="h-[75dvh] w-full"/>}
        {preview?.text !== undefined && <pre className="max-h-[75dvh] w-full overflow-auto whitespace-pre-wrap p-4 text-sm [overflow-wrap:anywhere]">{preview.text}</pre>}
        {preview?.error && <p role="alert" className="p-4 text-sm">{preview.error}</p>}
      </div>
    </dialog>
  );
}
