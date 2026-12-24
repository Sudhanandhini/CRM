import { useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import api from '../api';
import { toast } from './ui';

export function PrivateFile({ url, name, children, className }: {
  url: string; name: string; children: ReactNode; className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const response = await api.get(url, { responseType: 'blob' });
      const href = URL.createObjectURL(response.data);
      const link = Object.assign(document.createElement('a'), { href, download: name });
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 30000);
    } catch { toast('Unable to download this file. Check your access and try again.', 'error'); }
    finally { setBusy(false); }
  };
  return <button type="button" disabled={busy} aria-label={`Download ${name}`} onClick={download}
    className={`text-left disabled:opacity-60 ${className || ''}`}>
    <Download size={13} className="mr-1 inline"/>{children}
  </button>;
}
