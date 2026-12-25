import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Bell, MessageSquare, CheckCircle2, CreditCard, Eye, EyeOff, FileText, GraduationCap, LayoutDashboard, LogOut, Mail, Menu, X, UserRound, ShieldCheck } from 'lucide-react';
import axios from 'axios';
import DeveloperCredit from '../components/DeveloperCredit';
import ProfileSelect from '../components/ProfileSelect';
import locations from '../data/studentLocations.json';
import { MyCommunications, MyQueries, StudentDashboard } from './StudentTabs';
import Apply from './Apply';

// The institute's programme website supplies the India and Nepal city lists.
const citiesByState: Record<string, string[]> = locations.india;
const countries = ['India', 'Nepal'];
const states = Object.keys(citiesByState);
const provinces = ['Bagmati', 'Gandaki', 'Karnali', 'Koshi', 'Lumbini', 'Madhesh', 'Sudurpashchim'];
const programs = ['MBA', 'BBA', 'MCA', 'BCA'];
const qualifications = ['Appearing in Class 12', 'Completed Class 12', 'Appearing in Graduation', 'Completed Graduation', 'Working Professional', 'Diploma', 'Postgraduate', 'Other'];
const canonical = (value: string, list: string[]) => list.find(item => item.toLowerCase() === value?.trim().toLowerCase()) || '';

const client = axios.create({ baseURL: (import.meta.env.VITE_API_URL || '') + '/api/student' });
client.interceptors.request.use(cfg => {
  cfg.headers['x-student-session'] = sessionStorage.getItem('studentSession') || '';
  return cfg;
});
const tabs = [
  ['Dashboard', LayoutDashboard], ['My Profile', UserRound], ['All Application Forms', FileText],
  ['My Payments', CreditCard], ['My Queries', MessageSquare], ['My Communication', Mail],
] as const;
const input = 'w-full rounded-md border border-primary-100 bg-white px-3 py-2.5 text-sm font-normal text-ink outline-none focus:border-primary disabled:bg-canvas';
const button = 'rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-white hover:bg-primary-800 disabled:opacity-50';
const outline = 'rounded-md border border-primary-100 px-3 py-2 text-sm font-medium text-primary hover:bg-canvas disabled:opacity-50';
const brand = <div className="flex items-center gap-3"><div className="rounded-xl bg-white/10 p-3 text-sand"><GraduationCap size={27}/></div><div className="font-serif text-lg font-semibold leading-tight text-white">Mithila Institute<br/><span className="text-sm">of Management</span></div></div>;

export default function StudentPortal() {
  const nav = useNavigate();
  const [profile, setProfile] = useState<any>(null);
  const [form, setForm] = useState<Record<string,string>>({});
  const location = useLocation();
  const requested = new URLSearchParams(location.search).get('tab');
  const tab = location.pathname.startsWith('/welcome') ? 'Dashboard' : tabs.find(([name]) => name === requested)?.[0] || 'My Profile';
  const [menuOpen, setMenuOpen] = useState(false);
  const setTab = (name: string) => {
    setMenuOpen(false);
    setNotice(''); setError('');
    nav(name === 'Dashboard' ? '/welcome' : name === 'My Profile' ? '/student' : '/student?tab=' + encodeURIComponent(name));
    window.scrollTo(0, 0);
  };
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const logout = () => {
    sessionStorage.removeItem('studentSession');
    setProfile(null); setForm({}); setPassword(''); setEmail(''); setNotice('');
    setCode(''); setSent(false); nav('/student', { replace: true });
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); } catch (e: any) {
      if (e.response?.status === 401) logout();
      setError(e.response?.data?.message || 'Could not reach admissions. Please try again.');
    } finally { setBusy(false); }
  };
  const load = async (initial = false) => {
    const { data } = await client.get('/me');
    setProfile(data);
    if (initial) {
      const { name, city, alternate, qualification } = data;
      const country = canonical(data.country, countries) || data.country || 'India';
      const state = canonical(data.state, country === 'Nepal' ? provinces : states) || data.state;
      const course = canonical(data.course, programs) || (data.app ? data.course : '');
      setForm({ name, country, course, state, alternate: alternate?.replace(/^\+977/, '') || '', alternateCode: alternate?.startsWith('+977') ? '+977' : '+91', qualification,
        city: canonical(city, country === 'Nepal' ? locations.nepal : citiesByState[state] || []) || city });
    }
    return data;
  };
  useEffect(() => { if (sessionStorage.getItem('studentSession')) void run(() => load(true)); }, []);
  const applicationId = profile?.app?._id;
  const applicationStatus = profile?.app?.status;
  useEffect(() => {
    if (!applicationId || applicationStatus === 'draft') return;
    const controller = new AbortController();
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const { data } = await client.get('/application-review', { signal: controller.signal });
        if (controller.signal.aborted || data?._id !== applicationId) return;
        setProfile(current => {
          const app = current?.app;
          if (app?._id !== applicationId || app.status !== applicationStatus ||
              (app.status === data.status && app.reviewedAt === data.reviewedAt)) return current;
          return { ...current, app: { ...app, ...data, reviewRemarks: data.reviewRemarks } };
        });
      } catch { /* Keep the existing alert until the next successful refresh. */ }
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [applicationId, applicationStatus]);
  const alert = (error || notice) && <p role="alert" className={'my-4 rounded-md p-3 text-sm ' + (error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800')}>{error || notice}</p>;
  if (!profile) return <main className="grid min-h-screen place-items-center bg-canvas p-5">
    <section className="grid w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-lg md:grid-cols-2">
      <div className="flex flex-col justify-between gap-4 border-b-4 border-sand bg-primary p-6 text-white md:gap-8 md:p-12">
        <GraduationCap size={52} className="text-sand"/>
        <div><p className="text-xs font-semibold uppercase tracking-widest text-sand">Student portal</p>
          <h1 className="my-4 font-serif text-2xl font-bold leading-tight text-white sm:text-3xl">Mithila Institute<br/>of Management</h1>
          <p className="leading-relaxed text-primary-100">Verify your details, complete your application and track your admission.</p></div>
        <DeveloperCredit className="!items-start border-t border-white/15 !px-0 !pb-0" />
      </div>
      <form className="space-y-5 p-6 md:p-12" onSubmit={e => { e.preventDefault(); setShowPassword(false); void run(async () => {
        const { data } = await client.post('/login', { email, password, fromCredentialLink: location.hash === '#credential' });
        sessionStorage.setItem('studentSession', data.session); setPassword(''); const student = await load(true);
        const destination = requested === 'My Queries' || (student.profileComplete && requested === 'All Application Forms')
          ? '/student?tab=' + encodeURIComponent(requested)
          : student.profileComplete ? '/welcome' : '/student';
        nav(destination, { replace: true });
      }); }}>
        <h2 className="text-2xl font-semibold text-primary">Student sign in</h2>
        <p className="text-sm text-ink-soft">Sign in with your registered email address and the password from your welcome email.</p>
        <label className="block text-sm font-medium">Email address<input required className={input + ' mt-2'} type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)}/></label>
        <div>
          <label htmlFor="student-password" className="block text-sm font-medium">Password</label>
          <div className="relative mt-2">
            <input id="student-password" required className={input + ' pr-12 text-sm [&::-ms-reveal]:hidden'} type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}/>
            <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-controls="student-password"
              className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-ink-soft hover:text-primary focus-visible:ring-2 focus-visible:ring-sand"
              onClick={() => setShowPassword(visible => !visible)}>
              {showPassword ? <EyeOff size={18}/> : <Eye size={18}/>}
            </button>
          </div>
        </div>
        {alert}<button disabled={busy} className={button + ' w-full'}>Sign in</button>
      </form>
    </section>
  </main>;
  const ready = profile.emailVerified;
  const start = () => setTab('All Application Forms');
  const saveProfile = () => run(async () => {
    if (!profile.app && (!form.country || !form.state || !form.city || !form.course || !form.qualification)) {
      setError('Select your country, state or province, city, program and academic qualification.'); return;
    }
    await client.post('/profile', { ...form, alternate: form.alternate && form.alternateCode === '+977' ? '+977' + form.alternate : form.alternate });
    await load(true);
    setTab('Dashboard');
  });
  const app = profile.app;
  const canStart = ready && profile.profileComplete;
  const action = !canStart ? 'Complete My Profile' : !app ? 'Start Your Application' :
    ['draft','correction'].includes(app.status) ? 'Continue Your Application' : 'View Your Application';
  const applicationButton = <button disabled={busy} className={button + ' inline-flex items-center gap-2'} onClick={() => canStart ? start() : setTab('My Profile')}>
    {action}<ArrowRight size={16}/></button>;
  const field = (key: string, title: string, required = true) => <label className="grid gap-2 text-sm font-medium">
    {title + (required ? ' *' : '')}<input className={input} required={required} disabled={!!app} value={form[key] || ''} onChange={e => setForm({ ...form, [key]: e.target.value })}/></label>;
  const dropdown = (key: string, label: string, options: string[], required = false, dependsOn?: string, allowCustom = false) =>
    <ProfileSelect key={key} label={label} required={required} options={options} value={form[key] || ''}
      disabled={!!app || !!(dependsOn && !form[dependsOn])} allowCustom={allowCustom}
      placeholder={dependsOn && !form[dependsOn] ? 'Select ' + (form.country === 'Nepal' ? 'province' : 'state') + ' first' : undefined}
      onChange={value => {
        if (value === form[key]) return;
        const reset: Record<string, string> = key === 'country' ? { state: '', city: '' } : key === 'state' ? { city: '' } : {};
        setForm({ ...form, [key]: value, ...reset });
      }}/>;
  const emailField = <div className="space-y-2">
    <div className="text-sm font-medium">Email address</div>
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary-100 py-1 pl-3 pr-1">
      <span className="min-w-0 flex-1 break-all text-sm">{profile.email}</span>
      {profile.emailVerified ? <span className="flex items-center gap-1 p-2 text-sm text-emerald-700"><CheckCircle2 size={15}/>Verified</span> :
        <button type="button" disabled={busy} className={outline} onClick={() => run(async () => {
          const {data} = await client.post('/otp/send', { channel: 'email' });
          setSent(true);
          setNotice(data.status === 'preview' ? 'Development mode. The code is in the private local preview folder.' : 'Code sent. It expires in five minutes.');
        })}>{sent ? 'Resend' : 'Send'} email OTP</button>}
    </div>
    {sent && !profile.emailVerified && <div className="flex gap-2">
      <input className={input} aria-label="Email address OTP" inputMode="numeric" maxLength={6} placeholder="6-digit code" value={code} onChange={e => setCode(e.target.value)}/>
      <button className={button} type="button" disabled={busy || code.length !== 6} onClick={() => run(async () => {
        await client.post('/otp/verify', { channel: 'email', code }); await load();
      })}>Verify</button></div>}
  </div>;
  return <div className="min-h-screen bg-canvas text-ink lg:flex">
    <aside className="flex flex-col bg-primary p-4 text-white lg:p-6 lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:overflow-y-auto">
      <div className="flex items-center justify-between">{brand}
        <button className="rounded-md p-2 hover:bg-white/10 lg:hidden" aria-label="Student menu" aria-expanded={menuOpen} aria-controls="student-nav" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X/> : <Menu/>}</button>
      </div>
      <div id="student-nav" className={menuOpen ? 'block' : 'hidden lg:block'}>
      <nav className="my-6 flex flex-wrap gap-1 lg:grid">{tabs.map(([label, Icon]) => <button key={label} aria-current={label === tab ? 'page' : undefined} className={'flex items-center gap-3 rounded-md border-l-[3px] px-3 py-3 text-left text-sm ' + (label === tab ? 'border-sand bg-white/15 font-semibold text-white' : 'border-transparent text-primary-100 hover:bg-white/10 hover:text-white')} onClick={() => setTab(label)}><Icon size={17}/>{label}</button>)}</nav>
      <button className="flex items-center gap-2 self-start rounded-md border border-white/30 px-3 py-2 text-sm font-medium text-white hover:bg-white/10" onClick={() => run(async () => { try { await client.post('/logout'); } finally { logout(); } })}><LogOut size={16}/>Sign out</button>
      </div>
      <div className="-mx-6 -mb-6 mt-auto hidden pt-6 lg:block"><DeveloperCredit className="border-t border-white/15" /></div>
    </aside>
    <main className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 p-4 sm:p-5 lg:p-7">
      <header className="mb-6 flex items-center justify-between gap-2"><div className="min-w-0 [overflow-wrap:anywhere]"><h1 className="text-xl sm:text-2xl font-semibold text-primary">{tab}</h1><p className="mt-1 text-sm">Welcome, {profile.name.split(' ')[0]}</p></div>
        <div className="flex items-center gap-3">
          <button aria-label={applicationStatus === 'correction' ? 'View communications, 1 correction requested' : 'View communications'} className={outline + ' relative bg-white'} onClick={() => setTab('My Communication')}>
            <Bell size={18}/>
            {applicationStatus === 'correction' && <span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-red-600 text-xs font-semibold text-white">1</span>}
          </button>
          <button aria-label="My profile" onClick={() => setTab('My Profile')} className="grid h-10 w-10 place-items-center rounded-full border-2 border-sand bg-white font-semibold text-primary">
            {profile.name.trim().split(/\s+/).slice(0,2).map(part => part[0]).join('').toUpperCase()}
          </button>
        </div></header>
      {alert}
      {applicationStatus === 'correction' && tab !== 'All Application Forms' && (
        <section role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="min-w-0 flex-1 basis-64 [overflow-wrap:anywhere]">
            <h2 className="font-semibold">Correction requested · {app.applicationNo}</h2>
            <p className="mt-1 whitespace-pre-wrap">{app.reviewRemarks}</p>
          </div>
          <button className={button} onClick={start}>Correct and resubmit</button>
        </section>
      )}
      {!ready && <div className="mb-5 flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><ShieldCheck size={19}/>Verify your email in My Profile to start your application.</div>}
      {tab === 'Dashboard' ? <StudentDashboard profile={profile} action={applicationButton} navigate={setTab}/> : tab === 'My Profile' ? <>
        <form className="grid items-start gap-6 rounded-xl border border-primary-100 bg-white p-4 shadow-sm sm:p-6 md:grid-cols-2" onSubmit={e => {e.preventDefault();if (app) start(); else saveProfile();}}>
          {field('name','Full name')}{emailField}
          <label className="grid gap-2 text-sm font-medium">Mobile number<input className={input} readOnly value={'+91 ' + profile.phone}/></label>
          <div className="grid gap-2 text-sm font-medium">
            <label htmlFor="alternate-number">Alternate mobile number</label>
            <div className="flex">
              <select aria-label="Alternate country code" disabled={!!app} className={input + ' !w-24 rounded-r-none border-r-0'} value={form.alternateCode} onChange={e => setForm({...form, alternateCode:e.target.value})}>
                <option value="+91">+91</option><option value="+977">+977</option>
              </select>
              <input id="alternate-number" type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" disabled={!!app} className={input + ' min-w-0 rounded-l-none'} value={form.alternate || ''} onChange={e => setForm({...form, alternate:e.target.value})}/>
            </div>
          </div>
          {dropdown('country', 'Country', countries, true)}
          {form.country === 'Nepal' ? dropdown('state', 'Province', provinces, true) : dropdown('state', 'State', states, true)}
          {dropdown('city', 'City', form.country === 'Nepal' ? locations.nepal : citiesByState[form.state] || [], true, 'state', true)}
          {dropdown('course', 'Program', programs, true)}
          {dropdown('qualification', 'Academic qualification', qualifications, true, undefined, true)}
          <div className="flex justify-end gap-3 border-t border-primary-100 pt-6 md:col-span-2"><button className={outline} type="button" onClick={() => run(() => load(true))}>Cancel</button><button className={button} disabled={!ready || busy}>{app ? 'Open application' : 'Save & Continue'}</button></div>
        </form></> : tab === 'My Queries' ? <MyQueries client={client} profile={profile} reload={() => load()}/>
        : tab === 'My Communication' ? <MyCommunications key={app?.reviewedAt} client={client} profile={profile}/>
        : tab === 'All Application Forms' && canStart ? <Apply key={applicationStatus === 'correction' ? 'correction' : 'application'} portal={{
          profile,
          open: async () => (await client.post('/application', {})).data.token,
          onChange: application => setProfile(current => current && ({ ...current, app: application })),
        }}/> :
        <section className="space-y-4 rounded-xl bg-white p-6 shadow-sm">
          <><h2 className="text-lg font-semibold">{profile.course} admission {app?.applicationNo}</h2>
          <p>{app ? 'Application status · ' + app.status : profile.profileComplete ? 'Your profile is complete. You can now start your application.' : 'Complete your profile to begin your application.'}</p>
          {app && <p>Application fee ₹{app.fee} · Payment {app.payment.status} {app.payment.receiptNo}</p>}
          {applicationButton}</>
        </section>}
    </main>
    <DeveloperCredit className="lg:hidden" />
  </div>;
}
