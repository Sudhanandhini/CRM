import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { User } from '../types';

export type SectionTab = [value: string, label: string];

export function sectionTabs(path: string, user: User): SectionTab[] {
  const role = user.actualRole || user.role;
  const manager = role === 'admin' || role === 'manager';
  const tabs: SectionTab[] = [];
  switch (path) {
    case '/':
      tabs.push(['overview', 'Overview']);
      if (role === 'accounts') tabs.push(['payments', 'Waiting for payment']);
      else tabs.push(['attention', 'Needs attention'], ['sources', 'Leads by source'], ['recent', 'Newest leads']);
      break;
    case '/formdesk':
      tabs.push(['submitted', 'Submitted'], ['correction', 'Correction asked'], ['approved', 'Approved'],
        ['rejected', 'Rejected'], ['draft', 'Drafts'], ['all', 'All applications']);
      if (user.access?.includes('formdesk') ? user.access.includes('leads') : manager) tabs.push(['settings', 'Form and fees']);
      break;
    case '/documents':
      tabs.push(['folders', 'Folders'], ['templates', 'Letter templates']);
      break;
    case '/queries':
      tabs.push(['all', 'All queries'], 
        ['pending', 'Awaiting reply'], ['replied', 'Replied']);
      if (role === 'admin') tabs.push(['unassigned', 'Unassigned']);
      break;
    case '/reports':
      tabs.push(['all', 'All reports']);
      if (role !== 'accounts' || user.access?.includes('reports')) tabs.push(['leads', 'Lead reports']);
      if (role !== 'counsellor' || user.access?.includes('reports')) tabs.push(['applications', 'Applications'], ['payments', 'Fee payments']);
      break;
    case '/users':
      tabs.push(['counsellor', 'Counsellors'], ['manager', 'Admission Managers'], ['accounts', 'Accounts'], ['admin', 'Super Admins']);
      break;
    case '/permissions':
      tabs.push(['all', 'All roles'], ['manager', 'Admission Manager'], ['counsellor', 'Counsellor'], ['accounts', 'Accounts']);
      break;
    case '/notifications':
      tabs.push(['unread', 'Unread'], ['all', 'All notifications']);
      break;
  }
  return tabs;
}

export function useSectionTab(path: string) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tabs = sectionTabs(path, user);
  const [value, label] = tabs.find(([key]) => key === params.get('tab')) || tabs[0];
  const select = (next: string) => {
    const updated = new URLSearchParams(params);
    if (next === tabs[0][0]) updated.delete('tab');
    else updated.set('tab', next);
    setParams(updated);
  };
  return { value, label, select, tabs };
}
