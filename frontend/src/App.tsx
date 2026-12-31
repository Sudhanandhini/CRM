import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { lazy, Suspense, type ReactNode } from 'react';
import { useAuth, useAuthState, AsAdmin } from './context/AuthContext';
import type { Role } from './types';
import Layout from './components/Layout';
import { Loading } from './components/ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import UsersPage from './pages/Users';
import Notifications from './pages/Notifications';
import Reports from './pages/Reports';
import Profile from './pages/Profile';
import Permissions from './pages/Permissions';
import Backups from './pages/Backups';
import Security from './pages/Security';
import LeadManager from './pages/leads/LeadManager';
import LeadDetails from './pages/leads/LeadDetails';
import LeadPending from './pages/leads/LeadPending';
import LeadDuplicates from './pages/leads/LeadDuplicates';
import LeadAnalytics from './pages/leads/LeadAnalytics';
import LeadSettings from './pages/leads/LeadSettings';
import FormDesk from './pages/FormDesk';
import Documents from './pages/Documents';
import Queries from './pages/Queries';
import Apply from './pages/Apply';

const StudentPortal = lazy(() => import('./pages/StudentPortal'));

// `section`: if the admin granted it to this user's role (Permissions page), the page opens with admin access.
function Guard({ roles, section, children }: { roles?: Role[]; section?: string; children: ReactNode }) {
  const { user } = useAuth();
  if (section && user.access?.includes(section)) return <AsAdmin>{children}</AsAdmin>;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

const LEAD_ROLES: Role[] = ['admin', 'manager', 'counsellor'];

export default function App() {
  const { user, ready } = useAuthState();
  const { pathname } = useLocation();
  if (['/student', '/student/', '/welcome', '/welcome/'].includes(pathname)) return <Suspense fallback={<Loading />}><StudentPortal /></Suspense>;
  // Form Desk for students works without signing in
  if (pathname === '/apply' || pathname.startsWith('/apply/')) {
    return <Routes><Route path="/apply" element={<Apply />} /><Route path="/apply/:token" element={<Apply />} /></Routes>;
  }
  if (!ready) return <Loading />;
  if (!user) {
    return <Routes><Route path="/login" element={<div className="login-page contents"><Login /></div>} /><Route path="*" element={<Navigate to="/login" replace />} /></Routes>;
  }
  if (user.mustChangePassword) return <main className="mx-auto max-w-5xl p-6"><p role="alert" className="mb-6 rounded-md bg-amber-50 px-4 py-3 text-amber-900">Your current password is too short for the live site. Choose a new one below to continue.</p><Profile /></main>;
  return (
    <Routes>
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="leads" element={<Guard section="leads" roles={LEAD_ROLES}><LeadManager /></Guard>} />
        <Route path="leads/duplicates" element={<Guard section="leads" roles={LEAD_ROLES}><LeadDuplicates /></Guard>} />
        <Route path="leads/pending" element={<Guard section="leads" roles={LEAD_ROLES}><LeadPending /></Guard>} />
        <Route path="leads/analytics" element={<Guard section="leads" roles={LEAD_ROLES}><LeadAnalytics /></Guard>} />
        <Route path="leads/settings" element={<Guard section="leads" roles={['admin', 'manager']}><LeadSettings /></Guard>} />
        <Route path="leads/:id" element={<Guard section="leads" roles={LEAD_ROLES}><LeadDetails /></Guard>} />
        <Route path="formdesk" element={<Guard section="formdesk" roles={['admin', 'manager', 'accounts']}><FormDesk /></Guard>} />
        <Route path="documents" element={<Guard section="documents" roles={LEAD_ROLES}><Documents /></Guard>} />
        <Route path="queries" element={<Guard roles={LEAD_ROLES}><Queries /></Guard>} />
        <Route path="reports" element={<Guard section="reports"><Reports /></Guard>} />
        <Route path="users" element={<Guard section="users" roles={['admin', 'manager']}><UsersPage /></Guard>} />
        <Route path="permissions" element={<Guard roles={['admin']}><Permissions /></Guard>} />
        <Route path="backups" element={<Guard section="backups" roles={['admin']}><Backups /></Guard>} />
        <Route path="security" element={<Guard section="security" roles={['admin']}><Security /></Guard>} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
