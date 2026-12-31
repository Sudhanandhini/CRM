import Settings from '../models/Settings.js';

// Sections an admin can open up to another role with full access. Each matches a page path and an API router.
export const SECTIONS = ['leads', 'formdesk', 'documents', 'reports', 'users', 'backups', 'security'];
export const GRANTABLE_ROLES = ['manager', 'counsellor', 'accounts'];

/** Sections granted to a role (empty for admin, who has everything). */
export async function accessFor(role: string): Promise<string[]> {
  if (!GRANTABLE_ROLES.includes(role)) return [];
  return (await Settings.getMain()).permissions?.[role] || [];
}

/** Admins and Admission Managers see every lead and run the lead settings; counsellors work on their own leads. */
export const MANAGERS = ['admin', 'manager'];
export const isManager = (req: { user: { role: string } }) => MANAGERS.includes(req.user.role);
