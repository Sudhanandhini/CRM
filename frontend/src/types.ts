/** admin = Super Admin, manager = Admission Manager, counsellor = lead owner, accounts = fee payments. */
export type Role = 'admin' | 'manager' | 'counsellor' | 'accounts';

/** The signed-in user, as returned by /auth/login and /auth/me. */
export interface User {
  _id: string;
  name: string;
  email: string;
  role: Role;
  /** Real role when a granted section runs with admin access (see AsAdmin). */
  actualRole?: Role;
  /** Sections the admin granted to this user's role. */
  access?: string[];
  /** Signed in with a short or demo password on the live site: only the password page opens. */
  mustChangePassword?: boolean;
  phone?: string;
  department?: string;
  designation?: string;
  employeeId?: string;
  active?: boolean;
  [key: string]: any;
}
