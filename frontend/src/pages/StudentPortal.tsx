import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Bell, MessageSquare, CheckCircle2, CreditCard, FileText, GraduationCap, LayoutDashboard, LogOut, Mail, Menu, X, UserRound, ShieldCheck } from 'lucide-react';
import axios from 'axios';
import DeveloperCredit from '../components/DeveloperCredit';
import ProfileSelect from '../components/ProfileSelect';
import locations from '../data/studentLocations.json';

// The institute's programme website supplies the India and Nepal city lists.
const citiesByState: Record<string, string[]> = locations.india;
const states = Object.keys(citiesByState);
const courses = { UG: ['BBA', 'BCA'], PG: ['MBA', 'MCA'] };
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
  const [question, setQuestion] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const logout = () => {
    sessionStorage.removeItem('studentSession');
    setProfile(null); setForm({}); setPassword(''); setEmail(''); setNotice('');
    setQuestion(''); setCode(''); setSent(false); nav('/student', { replace: true });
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
      const { name, course, city, alternate, qualification, programFB, qualificationFB, countryFB, cityFB } = data;
      const level = courses.UG.includes(course) ? 'UG' : courses.PG.includes(course) ? 'PG' : '';
      const state = canonical(data.state, states) || (data.app ? data.state : '');
      setForm({ name, course, level, state, alternate: alternate?.replace(/^\+977/, '') || '', alternateCode: alternate?.startsWith('+977') ? '+977' : '+91', qualification, programFB, qualificationFB, countryFB, cityFB,
        city: canonical(city, citiesByState[state] || []) || city });
    }
    return data;
  };
  useEffect(() => { if (sessionStorage.getItem('studentSession')) void run(() => load(true)); }, []);
  const alert = (error || notice) && <p role="alert" className={'my-4 rounded-md p-3 text-sm ' + (error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800')}>{error || notice}</p>;
  if (!profile) return <main className="grid min-h-screen place-items-center bg-canvas p-5">
    <section className="grid w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-lg md:grid-cols-2">
      <div className="flex flex-col justify-between gap-8 border-b-4 border-sand bg-primary p-9 text-white md:p-12">
        <GraduationCap size={52} className="text-sand"/>
        <div><p className="text-xs font-semibold uppercase tracking-widest text-sand">Student portal</p>
          <h1 className="my-4 font-serif text-3xl leading-tight">Mithila Institute<br/>of Management</h1>
          <p className="leading-relaxed text-primary-100">Verify your details, complete your application and track your admission.</p></div>
        <DeveloperCredit className="!items-start border-t border-white/15 !px-0 !pb-0" />
      </div>
      <form className="space-y-5 p-8 md:p-12" onSubmit={e => { e.preventDefault(); void run(async () => {
        const { data } = await client.post('/login', { email, password, fromCredentialLink: location.hash === '#credential' });
        sessionStorage.setItem('studentSession', data.session); setPassword(''); const student = await load(true);
        nav(student.profileComplete ? '/welcome' : '/student', { replace: true });
      }); }}>
        <h2 className="text-2xl font-semibold text-primary">Student sign in</h2>
        <p className="text-sm text-ink-soft">Sign in with your registered email address and the password from your welcome email.</p>
        <label className="block text-sm font-medium">Email address<input required className={input + ' mt-2'} type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)}/></label>
        <label className="block text-sm font-medium">Password<input required className={input + ' mt-2'} type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}/></label>
        {alert}<button disabled={busy} className={button + ' w-full'}>Sign in</button>
      </form>
    </section>
  </main>;
  const ready = profile.emailVerified;
  const start = () => run(async () => {
    const { data } = await client.post('/application', {});
    nav('/apply/' + data.token);
  });
  const saveProfile = () => run(async () => {
    if (!profile.app && (!form.state || !form.city || !form.level || !form.course || !form.qualification)) {
      setError('Select your state, city, program, course and academic qualification.'); return;
    }
    await client.post('/profile', { ...form, alternate: form.alternate && form.alternateCode === '+977' ? '+977' + form.alternate : form.alternate });
    await load(true);
    setTab('Dashboard');
  });
  const app = profile.app;
  const canStart = ready && profile.profileComplete;
  const action = !canStart ? 'Complete My Profile' : !app ? 'Start Your Application' : app.awaitingPayment ? 'Complete Payment' :
    ['draft','correction'].includes(app.status) ? 'Continue Your Application' : 'View Your Application';
  const applicationButton = <button disabled={busy} className={button + ' inline-flex items-center gap-2'} onClick={() => canStart ? start() : setTab('My Profile')}>
    {action}<ArrowRight size={16}/></button>;
  const field = (key: string, title: string, required = true) => <label className="grid gap-2 text-sm font-medium">
    {title + (required ? ' *' : '')}<input className={input} required={required} disabled={!!app} value={form[key] || ''} onChange={e => setForm({ ...form, [key]: e.target.value })}/></label>;
  const dropdown = (key: string, label: string, options: string[], required = false, dependsOn?: string, allowCustom = false) =>
    <ProfileSelect key={key} label={label} required={required} options={options} value={form[key] || ''}
      disabled={!!app || !!(dependsOn && !form[dependsOn])} allowCustom={allowCustom}
      placeholder={dependsOn && !form[dependsOn] ? 'Select ' + (dependsOn === 'level' ? 'program' : 'state') + ' first' : undefined}
      onChange={value => {
        if (value === form[key]) return;
        const reset = { state: 'city', level: 'course' }[key];
        setForm({ ...form, [key]: value, ...(reset ? { [reset]: '' } : {}) });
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
    <main className="mx-auto w-full min-w-0 flex-1 p-5 lg:p-7">
      <header className="mb-6 flex items-center justify-between gap-2"><div className="min-w-0 [overflow-wrap:anywhere]"><h1 className="text-xl sm:text-2xl font-semibold text-primary">{tab}</h1><p className="mt-1 text-sm">Welcome, {profile.name.split(' ')[0]}</p></div>
        <div className="flex items-center gap-3">
          <button aria-label="View communications" className={outline + ' bg-white'} onClick={() => setTab('My Communication')}><Bell size={18}/></button>
          <button aria-label="My profile" onClick={() => setTab('My Profile')} className="grid h-10 w-10 place-items-center rounded-full border-2 border-sand bg-white font-semibold text-primary">
            {profile.name.trim().split(/\s+/).slice(0,2).map(part => part[0]).join('').toUpperCase()}
          </button>
        </div></header>
      {alert}
      {!ready && <div className="mb-5 flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><ShieldCheck size={19}/>Verify your email in My Profile to start your application.</div>}
      {tab === 'Dashboard' ? <section className="rounded-lg border border-primary-100 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-xl font-semibold text-primary">Dashboard</h2>
        <p className="mb-4 text-sm leading-relaxed">Welcome, {profile.name}! {app
          ? `Your ${profile.course} application is ${app.awaitingPayment ? 'awaiting payment' : app.status === 'draft' ? 'in progress' : app.status === 'correction' ? 'ready for corrections' : app.status}.`
          : 'Your journey to Mithila Institute of Management starts here.'}</p>
        {applicationButton}
      </section> : tab === 'My Profile' ? <>
        <form className="grid items-start gap-6 rounded-xl border border-primary-100 bg-white p-6 shadow-sm md:grid-cols-2" onSubmit={e => {e.preventDefault();if (app) start(); else saveProfile();}}>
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
          {dropdown('state', 'State', states, true)}
          {dropdown('city', 'City', citiesByState[form.state] || [], true, 'state', true)}
          {dropdown('level', 'Program', ['UG', 'PG'], true)}
          {dropdown('course', 'Course', courses[form.level] || [], true, 'level')}
          {dropdown('qualification', 'Academic qualification', qualifications, true, undefined, true)}
          {dropdown('programFB', 'Program FB', [...courses.PG, ...courses.UG, 'Not Sure - Help Me Choose'])}
          {dropdown('qualificationFB', 'Qualification FB', qualifications.slice(0, 5))}
          {dropdown('countryFB', 'Country FB', ['India', 'Nepal'])}
          <label className="grid gap-2 text-sm font-medium">City FB
            <input type="text" className={input} placeholder="Enter city" maxLength={200} disabled={!!app}
              value={form.cityFB || ''} onChange={e => setForm({ ...form, cityFB: e.target.value })}/>
          </label>
          <div className="flex justify-end gap-3 border-t border-primary-100 pt-6 md:col-span-2"><button className={outline} type="button" onClick={() => run(() => load(true))}>Cancel</button><button className={button} disabled={!ready || busy}>{app ? 'Open application' : 'Save & Continue'}</button></div>
        </form></> : tab === 'My Queries' ? <section className="space-y-5 rounded-lg border border-primary-100 bg-white p-5 shadow-sm">
          <form className="space-y-3" onSubmit={e => { e.preventDefault(); void run(async () => {
            await client.post('/queries', { body: question }); setQuestion(''); await load(); setNotice('Your question has been recorded for the admissions team.');
          }); }}>
            <label className="grid gap-2 font-medium">Ask the admissions team
              <textarea className={input} rows={4} required value={question} maxLength={1000} onChange={e => setQuestion(e.target.value)}/>
            </label>
            <button className={button} disabled={!ready || busy || !question.trim()}>Submit Query</button>
          </form>
          {profile.queries?.map(q => <article className="border-t border-primary-100 pt-4" key={q._id}>
            <time className="text-xs text-ink-soft">{new Date(q.createdAt).toLocaleString()}</time>
            <p className="whitespace-pre-wrap break-words">{q.body}</p>
          </article>)}
        </section> :
        <section className="space-y-4 rounded-xl bg-white p-6 shadow-sm">
          {tab === 'My Communication' ? profile.messages.map(m => <div className="border-b border-primary-100 pb-4" key={m._id}>{m.title}<p className="text-sm text-ink-soft">{new Date(m.createdAt).toLocaleString()} · {m.meta.status}</p></div>) :
          <><h2 className="text-lg font-semibold">{profile.course} admission {app?.applicationNo}</h2>
          <p>{app ? 'Application status · ' + (app.awaitingPayment ? 'Awaiting payment' : app.status) : profile.profileComplete ? 'Your profile is complete. You can now start your application.' : 'Complete your profile to begin your application.'}</p>
          {app && <p>Application fee ₹{app.fee} · Payment {app.payment.status} {app.payment.receiptNo}</p>}
          {applicationButton}</>}
        </section>}
    </main>
    <DeveloperCredit className="lg:hidden" />
  </div>;
}
