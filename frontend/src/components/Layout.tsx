import DeveloperCredit from './DeveloperCredit';
import { useLeadSections } from '../pages/leads/shared';
import { useEffect, useState } from 'react';
import { sectionTabs } from './sectionTabs';
import { Outlet, Link, useLocation } from 'react-router-dom';
import {
  ChevronDown, DatabaseBackup,
  LayoutDashboard, Users, FileSpreadsheet, Bell, Menu, X, LogOut, UserCircle, ShieldCheck, ShieldAlert, Target, ClipboardCheck, FolderOpen, MessagesSquare, type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../api';

type NavItem = [to: string, label: string, icon: LucideIcon];
const NAV: Record<string, NavItem[]> = {
  admin: [
    ['/', 'Dashboard', LayoutDashboard], ['/leads', 'Leads', Target], ['/formdesk', 'Admission Forms', ClipboardCheck], ['/documents', 'Documents', FolderOpen],
    ['/queries', 'Queries', MessagesSquare], ['/reports', 'Reports', FileSpreadsheet], ['/users', 'Users', Users], ['/permissions', 'Permissions', ShieldCheck],
    ['/backups', 'Backups', DatabaseBackup], ['/security', 'Security', ShieldAlert],
  ],
  manager: [
    ['/', 'Dashboard', LayoutDashboard], ['/leads', 'Leads', Target], ['/formdesk', 'Admission Forms', ClipboardCheck], ['/documents', 'Documents', FolderOpen],
    ['/queries', 'Assigned queries', MessagesSquare], ['/reports', 'Reports', FileSpreadsheet], ['/users', 'Team', Users], ['/notifications', 'Notifications', Bell],
  ],
  counsellor: [
    ['/', 'Dashboard', LayoutDashboard], ['/leads', 'My leads', Target], ['/documents', 'Documents', FolderOpen],
    ['/queries', 'Assigned queries', MessagesSquare], ['/reports', 'Reports', FileSpreadsheet], ['/notifications', 'Notifications', Bell],
  ],
  accounts: [
    ['/', 'Dashboard', LayoutDashboard], ['/formdesk', 'Admission Forms', ClipboardCheck], ['/reports', 'Reports', FileSpreadsheet], ['/notifications', 'Notifications', Bell],
  ],
};
/**
 * The role's own links, plus the admin's link for each section granted to that role (section = path
 * without the slash). A granted section the role already has, e.g. faculty "Students", takes the admin label.
 */
function navFor(user) {
  const base = NAV[user.role] || [];
  const granted = NAV.admin.filter(([to]) => user.access?.includes(to.slice(1)));
  if (!granted.length) return base;
  const links = base.map((l) => granted.find(([to]) => to === l[0]) || l);
  const extra = granted.filter(([to]) => !base.some(([b]) => b === to));
  const at = links.findIndex(([to]) => to === '/reports');
  return at < 0 ? [...links, ...extra] : [...links.slice(0, at), ...extra, ...links.slice(at)];
}

const ROLE_LABEL = { admin: 'Super Admin', manager: 'Admission Manager', counsellor: 'Counsellor', accounts: 'Accounts' };

export function Wordmark({ light = false }: { light?: boolean }) {
  return (
    <span className={`font-serif text-[22px] font-semibold tracking-tight ${light ? 'text-white' : 'text-primary'}`}>
      Vidyq<span className="text-sand">o</span>ra
    </span>
  );
}

function SidebarMenu({ item: [path, label, Icon], unread, close, expanded, toggle }: {
  item: NavItem; unread: number; close: () => void; expanded: boolean; toggle: () => void;
}) {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  const leads = useLeadSections();
  const isLeads = path === '/leads';
  const active = pathname === path || (isLeads && pathname.startsWith('/leads/'));
  const links = isLeads ? leads : sectionTabs(path, user);
  const itemClass = `flex w-full items-stretch rounded-md border-l-[3px] text-sm ${active
    ? 'border-sand bg-primary-600 font-medium text-white' : 'border-transparent text-primary-200 hover:bg-primary-600/60 hover:text-white'}`;
  const current = isLeads ? pathname : new URLSearchParams(search).get('tab');
  const selected = links.find(([key]) => key === current) || links[0];
  const id = (path.slice(1) || 'dashboard') + '-submenu';

  return (
    <div>
      <div className={itemClass}>
        <Link to={path} onClick={close} aria-current={active && !links.length ? 'page' : undefined}
          className="flex flex-1 items-center gap-3 py-2 pl-3">
          <Icon size={17} strokeWidth={1.8} />{label}
          {path === '/notifications' && unread > 0 && <span className="rounded-full bg-sand px-1.5 text-xs font-bold text-primary">{unread > 99 ? '99+' : unread}</span>}
        </Link>
        {links.length > 0 && <button type="button" aria-label={label + ' submenu'} aria-expanded={expanded} aria-controls={id}
          onClick={toggle} className="grid w-10 place-items-center rounded-md hover:bg-white/10">
          <ChevronDown size={16} className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>}
      </div>
      {links.length > 0 && <ul id={id} hidden={!expanded} className="my-1 ml-6 space-y-0.5 border-l border-white/20 pl-2">
        {links.map(([key, title], i) => {
          const to = isLeads ? key : i === 0 ? path : path + '?tab=' + key;
          const chosen = active && selected[0] === key;
          return <li key={key}>
            <Link to={to} onClick={close} aria-current={chosen ? 'page' : undefined}
              className={`block rounded-md px-3 py-1.5 text-[13px] ${chosen
                ? 'bg-white/10 font-semibold text-sand' : 'text-primary-200 hover:bg-primary-600/60 hover:text-white'}`}>
              {title}
            </Link>
          </li>;
        })}
      </ul>}
    </div>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const loc = useLocation();
  const section = '/' + loc.pathname.split('/')[1];
  const [expanded, setExpanded] = useState<string | null>(section);

  useEffect(() => {
    setOpen(false);
    setExpanded(section);
  }, [loc.key, section]);
  useEffect(() => {
    let alive = true;
    const poll = () => api.get('/notifications', { params: { limit: 1 } }).then((r) => alive && setUnread(r.data.unread)).catch(() => {});
    poll();
    const t = setInterval(poll, 60000);
    window.addEventListener('notifications:changed', poll);
    return () => { alive = false; clearInterval(t); window.removeEventListener('notifications:changed', poll); };
  }, [loc.pathname]);

  const links = navFor(user);
  return (
    <div className="min-h-screen xl:flex">
      <aside className={`fixed inset-y-0 left-0 z-40 flex h-dvh w-64 max-w-[85vw] shrink-0 flex-col bg-primary text-primary-100 transition-transform xl:sticky xl:top-0 xl:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between px-6 pb-5 pt-6">
          <Link to="/"><Wordmark light /></Link>
          <button className="-m-3 p-3 text-primary-200 xl:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X size={20} /></button>
        </div>
        <p className="mx-6 mb-3 border-t border-primary-600 pt-3 text-xs text-primary-300">{ROLE_LABEL[user.role]}</p>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
          {links.map(item => (
            <SidebarMenu key={item[0]} item={item} unread={unread} close={() => setOpen(false)}
              expanded={expanded === item[0]}
              toggle={() => setExpanded(current => current === item[0] ? null : item[0])} />
          ))}
        </nav>
        <button onClick={logout} className="mx-3 mb-2 flex items-center gap-3 rounded-md px-3 py-2 text-[14px] text-primary-200 hover:bg-primary-600/60 hover:text-white">
          <LogOut size={17} strokeWidth={1.8} />Sign out
        </button>
        <DeveloperCredit className="border-t border-white/15 [@media(max-height:500px)]:hidden" />
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-primary-900/40 xl:hidden" onClick={() => setOpen(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-primary-100 bg-white/95 px-4 backdrop-blur sm:px-6">
          <button className="-ml-3 p-3 text-primary xl:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={22} /></button>
          <div className="hidden xl:block" />
          <div className="flex items-center gap-1">
            <Link to="/notifications" className="relative rounded-md p-2 text-primary hover:bg-primary-50" aria-label={`Notifications, ${unread} unread`}>
              <Bell size={19} />
              {unread > 0 && <span className="absolute right-1 top-1 min-w-[17px] rounded-full bg-sand px-1 text-center text-[10.5px] font-bold leading-[17px] text-primary">{unread > 99 ? '99+' : unread}</span>}
            </Link>
            <Link to="/profile" className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-primary-50">
              <UserCircle size={22} className="text-primary-400" />
              <span className="hidden text-left sm:block">
                <span className="block text-[13.5px] font-medium leading-tight text-primary">{user.name}</span>
                <span className="block text-[11.5px] leading-tight text-ink-faint">{user.rollNo || user.employeeId || user.email}</span>
              </span>
            </Link>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 min-[1800px]:max-w-[1600px] py-6 sm:px-6 xl:px-8"><Outlet /></main>
        <DeveloperCredit className="xl:hidden" />
      </div>
    </div>
  );
}
