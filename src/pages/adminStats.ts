import {
  Building2,
  CalendarPlus,
  CalendarX,
  FileX,
  Globe,
  Layers,
  Lock,
  LogIn,
  Shield,
  ShieldCheck,
  ShieldOff,
  UserCog,
  UserRound,
  UserX,
} from 'lucide-react';

import type { ClientPortalUser } from '../components/ClientPortalModal';
import type { Permission, Role } from '../components/RoleModal';
import type { StatItem } from '../components/ui/StatStrip';
import type { UserAccount } from '../components/UserModal';
import { monthKey } from '../lib/format';
import type { StaffMember } from '../types/staff';
import { type EmailStatusOf, listStats } from './listStats';
import { distinct, entryStats, percent, plural } from './networkStats';
import type { Resolution } from './shifts/shiftTypes';

/** The six figures above each Administration list. They cover every record, whatever is filtered. */

export function portalStats(portals: ClientPortalUser[], now: Date): StatItem[] {
  const labs = distinct(portals.map((p) => p.lab_id));
  const loggedIn = portals.filter((p) => p.last_login_at).length;
  return [
    ...entryStats(portals, 'portals', Globe, now),
    {
      id: 'labs',
      label: 'Labs connected',
      value: labs,
      note: `${plural(portals.filter((p) => !p.lab_id).length, 'portal')} without a lab`,
      icon: Building2,
    },
    {
      id: 'logged-in',
      label: 'Have logged in',
      value: loggedIn,
      note: `${percent(loggedIn, portals.length)}% of portals`,
      icon: LogIn,
    },
    {
      id: 'never',
      label: 'Never logged in',
      value: portals.filter((p) => !p.last_login_at && !p.legacy).length,
      note: 'Invitation not used yet',
      icon: UserX,
      tone: 'attention',
    },
  ];
}

const isAppUser = (role: string, of: 'DOCTOR' | 'PATIENT') => role.trim().toUpperCase() === of;

export function userStats(
  users: UserAccount[],
  emailStatusOf: EmailStatusOf,
  now: Date,
): StatItem[] {
  const doctors = users.filter((u) => isAppUser(u.role, 'DOCTOR')).length;
  const patients = users.filter((u) => isAppUser(u.role, 'PATIENT')).length;
  const roles = plural(distinct(users.map((u) => u.role)), 'role');
  return [
    ...listStats(
      users.map((u) => ({ ...u, hospital_id: '' })),
      'accounts',
      emailStatusOf,
      now,
    ).map((item) => (item.id === 'total' ? { ...item, note: `${roles} in use` } : item)),
    {
      id: 'admin',
      label: 'Admin & staff logins',
      value: users.length - doctors - patients,
      note: `${plural(doctors, 'doctor')}, ${plural(patients, 'patient')}`,
      icon: UserCog,
    },
  ];
}

/**
 * `todayShifts` (staff id → today's shift) is left out when the user may not see shift
 * assignments; the shift figure is then replaced by the inactive count.
 */
export function staffStats(
  staff: StaffMember[],
  now: Date,
  todayShifts?: ReadonlyMap<string, Resolution>,
): StatItem[] {
  const statusOf = (s: StaffMember) => todayShifts?.get(s.id)?.status;
  const count = (status: Resolution['status']) => staff.filter((s) => statusOf(s) === status).length;
  const inactive = staff.filter((s) => s.status !== 'ACTIVE').length;
  const withoutDocuments = staff.filter((s) => !s.documents?.length).length;
  return [
    ...entryStats(staff, 'staff', UserRound, now),
    {
      id: 'hospitals',
      label: 'Hospitals staffed',
      value: distinct(staff.map((s) => s.hospitalName)),
      note: plural(distinct(staff.map((s) => s.branchId ?? s.branchName)), 'branch', 'branches'),
      icon: Building2,
    },
    todayShifts
      ? {
          id: 'no-shift',
          label: 'No shift today',
          value: staff.length - count('ASSIGNED') - count('WEEK_OFF'),
          note: `${count('ASSIGNED')} on shift, ${count('WEEK_OFF')} weekly off`,
          icon: CalendarX,
          tone: 'attention' as const,
        }
      : {
          id: 'inactive',
          label: 'Inactive',
          value: inactive,
          note: `${staff.length - inactive} active`,
          icon: UserX,
        },
    {
      id: 'no-documents',
      label: 'No documents',
      value: withoutDocuments,
      note: `${staff.length - withoutDocuments} with documents`,
      icon: FileX,
      tone: 'attention',
    },
  ];
}

const canChange = (p: Permission) =>
  [p.can_manage, p.can_create, p.can_update, p.can_delete, p.can_write].includes(true);

/** What a role may open, and in how many of those modules it may change data. */
export function accessOf(role: Pick<Role, 'is_system_role' | 'permissions'>) {
  const permissions = role.permissions ?? [];
  const modules = permissions.filter((p) => p.can_read || canChange(p)).length;
  return {
    /** A system role without its own list of modules may open all of them. */
    isFull: role.is_system_role && permissions.length === 0,
    modules,
    editable: permissions.filter(canChange).length,
  };
}

export function roleStats(roles: Role[], now: Date): StatItem[] {
  const system = roles.filter((r) => r.is_system_role).length;
  const access = roles.map(accessOf);
  const inMonth = (monthsAgo: number) => {
    const key = monthKey(new Date(now.getFullYear(), now.getMonth() - monthsAgo, 1).toISOString());
    return roles.filter((r) => monthKey(r.created_at) === key).length;
  };
  const viewOnly = access.filter((a) => a.modules > 0 && a.editable === 0).length;
  return [
    {
      id: 'total',
      label: 'Total roles',
      value: roles.length,
      note: `${roles.length - system} custom`,
      icon: Shield,
    },
    {
      id: 'system',
      label: 'System roles',
      value: system,
      note: 'Built into the app',
      icon: Lock,
    },
    {
      id: 'new',
      label: 'New this month',
      value: inMonth(0),
      note: `${inMonth(1)} last month`,
      icon: CalendarPlus,
    },
    {
      id: 'editors',
      label: 'Can change data',
      value: access.filter((a) => a.isFull || a.editable > 0).length,
      note: `${viewOnly} view only`,
      icon: ShieldCheck,
    },
    {
      id: 'modules',
      label: 'Modules covered',
      value: new Set(
        roles.flatMap((r) =>
          (r.permissions ?? []).filter((p) => p.can_read || canChange(p)).map((p) => p.module_slug),
        ),
      ).size,
      note: 'Open to at least one role',
      icon: Layers,
    },
    {
      id: 'no-access',
      label: 'No access',
      value: access.filter((a) => !a.isFull && a.modules === 0).length,
      note: 'No module selected',
      icon: ShieldOff,
      tone: 'attention',
    },
  ];
}
