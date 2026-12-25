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

import type { Permission, Role } from '../components/RoleModal';
import type { StatItem } from '../components/ui/StatStrip';
import type { ListFigures } from '../hooks/useServerResource';
import { type EmailCounts, listStats } from './listStats';
import { addedLately, entryStats, percent, plural, readFigures } from './networkStats';

/** The six figures above each Administration list. They cover every record, whatever is filtered. */

export function portalStats(list: ListFigures, now: Date): StatItem[] {
  const { total, count, stat } = readFigures(list);
  const loggedIn = count('login', 'used');
  return [
    ...entryStats(list, 'portals', Globe, now),
    {
      id: 'labs',
      label: 'Labs connected',
      value: stat('labs'),
      note: `${plural(stat('withoutLab'), 'portal')} without a lab`,
      icon: Building2,
    },
    {
      id: 'logged-in',
      label: 'Have logged in',
      value: loggedIn,
      note: `${percent(loggedIn, total)}% of portals`,
      icon: LogIn,
    },
    {
      id: 'never',
      label: 'Never logged in',
      value: count('login', 'never'),
      note: 'Invitation not used yet',
      icon: UserX,
      tone: 'attention',
    },
  ];
}

export function userStats(list: ListFigures, emails: EmailCounts, now: Date): StatItem[] {
  const { total, stat } = readFigures(list);
  const doctors = stat('doctors');
  const patients = stat('patients');
  return [
    ...listStats(list, 'accounts', emails, now).map((item) =>
      item.id === 'total'
        ? { ...item, note: `${plural(stat('roles'), 'role')} in use` }
        : item,
    ),
    {
      id: 'admin',
      label: 'Admin & staff logins',
      value: total - doctors - patients,
      note: `${plural(doctors, 'doctor')}, ${plural(patients, 'patient')}`,
      icon: UserCog,
    },
  ];
}

/**
 * `withShifts` is false when the user may not see shift assignments; the shift figure is then
 * replaced by the inactive count.
 */
export function staffStats(list: ListFigures, now: Date, withShifts: boolean): StatItem[] {
  const { total, count, stat } = readFigures(list);
  const active = count('status', 'ACTIVE');
  const withoutDocuments = stat('withoutDocuments');
  return [
    ...entryStats(list, 'staff', UserRound, now),
    {
      id: 'hospitals',
      label: 'Hospitals staffed',
      value: stat('hospitals'),
      note: plural(stat('branches'), 'branch', 'branches'),
      icon: Building2,
    },
    withShifts
      ? {
          id: 'no-shift',
          label: 'No shift today',
          value: total - stat('onShift') - stat('weekOff'),
          note: `${stat('onShift')} on shift, ${stat('weekOff')} weekly off`,
          icon: CalendarX,
          tone: 'attention' as const,
        }
      : {
          id: 'inactive',
          label: 'Inactive',
          value: total - active,
          note: `${active} active`,
          icon: UserX,
        },
    {
      id: 'no-documents',
      label: 'No documents',
      value: withoutDocuments,
      note: `${total - withoutDocuments} with documents`,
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

export function roleStats(list: ListFigures, now: Date): StatItem[] {
  const { total, months, count, stat } = readFigures(list);
  const system = count('type', 'System');
  const { thisMonth, lastMonth } = addedLately(months, now);
  return [
    {
      id: 'total',
      label: 'Total roles',
      value: total,
      note: `${total - system} custom`,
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
      value: thisMonth,
      note: `${lastMonth} last month`,
      icon: CalendarPlus,
    },
    {
      id: 'editors',
      label: 'Can change data',
      value: count('access', 'edit'),
      note: `${count('access', 'view')} view only`,
      icon: ShieldCheck,
    },
    {
      id: 'modules',
      label: 'Modules covered',
      value: stat('modules'),
      note: 'Open to at least one role',
      icon: Layers,
    },
    {
      id: 'no-access',
      label: 'No access',
      value: count('access', 'none'),
      note: 'No module selected',
      icon: ShieldOff,
      tone: 'attention',
    },
  ];
}
