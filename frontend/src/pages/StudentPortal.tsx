import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, CreditCard, FileText, GraduationCap, LayoutDashboard, LogOut, Mail, UserRound, ShieldCheck } from 'lucide-react';
import axios from 'axios';
import ProfileSelect from '../components/ProfileSelect';
import locations from '../data/studentLocations.json';

// The institute's programme website supplies the India and Nepal city lists.
const citiesByState: Record<string, string[]> = locations.india;
const states = Object.keys(citiesByState);
const indianCities = [...new Set(Object.values(citiesByState).flat())].sort((a, b) => a.localeCompare(b));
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
  ['My Payments', CreditCard], ['My Communication', Mail],
] as const;
const input = 'w-full rounded-md border border-primary-100 bg-white px-3 py-2.5 text-sm font-normal text-ink outline-none focus:border-primary disabled:bg-canvas';
const button = 'rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-white hover:bg-primary-800 disabled:opacity-50';
const outline = 'rounded-md border border-primary-100 px-3 py-2 text-sm font-medium text-primary hover:bg-canvas disabled:opacity-50';
const brand = <div className="flex items-center gap-3"><div className="rounded-xl bg-primary p-3 text-sand"><GraduationCap size={27}/></div><div className="font-serif text-lg font-semibold leading-tight text-primary">Mithila Institute<br/><span className="text-sm">of Management</span></div></div>;

export default function StudentPortal() {
  const nav = useNavigate();
  const [profile, setProfile] = useState<any>(null);
  const [form, setForm] = useState<Record<string,string>>({});
  const [tab, setTab] = useState('My Profile');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const logout = () => {
    sessionStorage.removeItem('studentSession');
    setProfile(null); setForm({}); setPassword(''); setEmail(''); setNotice('');
    setCode(''); setSent(false); setTab('My Profile');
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
      const state = canonical(data.state, states);
      setForm({ name, course, level, state, alternate, qualification, programFB, qualificationFB, countryFB, cityFB,
        city: canonical(city, citiesByState[state] || []) || city });
    }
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
        <p className="text-xs text-primary-100">Admissions Office &nbsp; / &nbsp; Madhubani, Bihar</p>
      </div>
      <form className="space-y-5 p-8 md:p-12" onSubmit={e => { e.preventDefault(); void run(async () => {
        const { data } = await client.post('/login', { email, password });
        sessionStorage.setItem('studentSession', data.session); setPassword(''); await load(true);
      }); }}>
        <h2 className="text-2xl font-semibold text-primary">Student sign in</h2>
        <p className="text-sm text-ink-soft">Use the password sent to your email. If it has expired, request a new one below.</p>
        <label className="block text-sm font-medium">Email address<input required className={input + ' mt-2'} type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)}/></label>
        <label className="block text-sm font-medium">Password<input required className={input + ' mt-2'} type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}/></label>
        {alert}<button disabled={busy} className={button + ' w-full'}>Sign in</button>
        <button type="button" className="text-sm text-primary underline" disabled={!email || busy} onClick={() => run(async () => {
          await client.post('/resend', { email }); setNotice('If your account uses a temporary password, check your email for a replacement.');
        })}>Resend temporary password</button>
      </form>
    </section>
  </main>;
  const ready = profile.emailVerified;
  const start = () => run(async () => {
    if (!profile.app && (!form.state || !form.city || !form.level || !form.course || !form.qualification)) {
      setError('Select your state, city, program, course and academic qualification.'); return;
    }
    const { data } = await client.post('/profile', form); nav('/apply/' + data.token);
  });
  const app = profile.app;
  const field = (key: string, title: string, required = true) => <label className="grid gap-2 text-sm font-medium">
    {title + (required ? ' *' : '')}<input className={input} required={required} disabled={!!app} value={form[key] || ''} onChange={e => setForm({ ...form, [key]: e.target.value })}/></label>;
  const dropdown = (key: string, label: string, options: string[], required = false, dependsOn?: string, allowCustom = false) =>
    <ProfileSelect key={key} label={label} required={required} options={options} value={form[key] || ''}
      disabled={!!app || !!(dependsOn && !form[dependsOn])} allowCustom={allowCustom}
      placeholder={dependsOn && !form[dependsOn] ? 'Select ' + (dependsOn === 'countryFB' ? 'Country FB' : dependsOn) + ' first' : undefined}
      onChange={value => {
        if (value === form[key]) return;
        const reset = { state: 'city', level: 'course', countryFB: 'cityFB' }[key];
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
    <aside className="border-r border-primary-100 bg-white p-6 lg:min-h-screen lg:w-64">{brand}
      <nav className="my-6 flex flex-wrap gap-1 lg:grid">{tabs.map(([label, Icon]) => <button key={label} className={'flex items-center gap-3 rounded-md px-3 py-3 text-left text-sm ' + (label === tab ? 'bg-primary text-white' : 'text-primary hover:bg-canvas')} onClick={() => {setTab(label);setNotice('');setError('');}}><Icon size={17}/>{label}</button>)}</nav>
      <button className={outline + ' flex items-center gap-2'} onClick={() => run(async () => { try { await client.post('/logout'); } finally { logout(); } })}><LogOut size={16}/>Sign out</button>
    </aside>
    <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 p-5 lg:p-9">
      <header className="mb-6 flex items-center justify-between"><div><h1 className="text-2xl font-semibold text-primary">{tab}</h1><p className="mt-1 text-sm">Welcome, {profile.name}</p></div>
        <span className="grid h-11 w-11 place-items-center rounded-full border-2 border-sand bg-white font-semibold text-primary">{profile.name.slice(0,2).toUpperCase()}</span></header>
      {alert}
      {!ready && <div className="mb-5 flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><ShieldCheck size={19}/>Verify your email in My Profile to start your application.</div>}
      {tab === 'My Profile' ? <>
        <form className="grid items-start gap-6 rounded-xl border border-primary-100 bg-white p-6 shadow-sm md:grid-cols-2" onSubmit={e => {e.preventDefault();start();}}>
          {field('name','Full name')}{emailField}
          <label className="grid gap-2 text-sm font-medium">Mobile number<input className={input} readOnly value={'+91 ' + profile.phone}/></label>
          {field('alternate','Alternate mobile number',false)}
          {dropdown('state', 'State', states, true)}
          {dropdown('city', 'City', citiesByState[form.state] || [], true, 'state', true)}
          {dropdown('level', 'Program', ['UG', 'PG'], true)}
          {dropdown('course', 'Course', courses[form.level] || [], true, 'level')}
          {dropdown('qualification', 'Academic qualification', qualifications, true, undefined, true)}
          {dropdown('programFB', 'Program FB', [...courses.PG, ...courses.UG, 'Not Sure - Help Me Choose'])}
          {dropdown('qualificationFB', 'Qualification FB', qualifications.slice(0, 5))}
          {dropdown('countryFB', 'Country FB', ['India', 'Nepal'])}
          {dropdown('cityFB', 'City FB', form.countryFB === 'Nepal' ? locations.nepal : indianCities, false, 'countryFB', true)}
          <div className="flex justify-end gap-3 border-t border-primary-100 pt-6 md:col-span-2"><button className={outline} type="button" onClick={() => run(() => load(true))}>Cancel</button><button className={button} disabled={!ready || busy}>{app ? 'Open application' : 'Save & Continue'}</button></div>
        </form></> :
        <section className="space-y-4 rounded-xl bg-white p-6 shadow-sm">
          {tab === 'My Communication' ? profile.messages.map(m => <div className="border-b border-primary-100 pb-4" key={m._id}>{m.title}<p className="text-sm text-ink-soft">{new Date(m.createdAt).toLocaleString()} · {m.meta.status}</p></div>) :
          <><h2 className="text-lg font-semibold">{profile.course} admission {app?.applicationNo}</h2>
          <p>{app ? 'Application status · ' + (app.awaitingPayment ? 'Awaiting payment' : app.status) : 'Complete your profile to begin your application.'}</p>
          {app && <p>Application fee ₹{app.fee} · Payment {app.payment.status} {app.payment.receiptNo}</p>}
          <button disabled={busy} className={button} onClick={() => app && ready ? start() : setTab('My Profile')}>{app && ready ? 'Open application' : 'Go to my profile'}</button></>}
        </section>}
    </main>
  </div>;
}
