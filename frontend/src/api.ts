import axios from 'axios';

const api = axios.create({ baseURL: `${import.meta.env.VITE_API_URL || ''}/api` });

api.interceptors.request.use((cfg) => {
  if (cfg.url?.startsWith('/public/apply/') || cfg.url?.startsWith('/student/')) {
    const session = sessionStorage.getItem('studentSession');
    if (session) cfg.headers['x-student-session'] = session;
    return cfg;
  }
  if (!cfg.url?.startsWith('/public/')) {
    cfg.withCredentials = true;
    cfg.headers['X-CRM-Request'] = '1';
  }
  return cfg;
});

api.interceptors.response.use(
  (r) => r,
  async (err) => {
    if (err.response?.status === 401 && !/^\/(auth\/(login|logout|me)|public\/|student\/)/.test(err.config?.url || '')) {
      sessionStorage.removeItem('vq_lead_nav');
      window.location.assign('/login');
    }
    // Blob errors (Excel downloads) carry JSON text
    if (err.response?.data instanceof Blob) {
      try { err.response.data = JSON.parse(await err.response.data.text()); } catch { /* ignore */ }
    }
    err.message = err.response?.data?.message || err.message;
    return Promise.reject(err);
  },
);

export async function download(url: string, params?: Record<string, unknown>, fallbackName = 'report') {
  const res = await api.get(url, { params, responseType: 'blob' });
  const name = /filename="(.+?)"/.exec(res.headers['content-disposition'] || '')?.[1] || `${fallbackName}.xlsx`;
  const href = URL.createObjectURL(res.data);
  const a = Object.assign(document.createElement('a'), { href, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(href);
}

export default api;
