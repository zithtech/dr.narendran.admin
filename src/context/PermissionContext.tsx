import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Navigate, useNavigate } from 'react-router';
import { Loader2, ShieldAlert } from 'lucide-react';

import api from '../utils/api';
import { NAVIGATION_CATEGORIES } from '../components/navigation/navigationConfig';

export interface PermissionRecord {
  module_slug: string;
  can_read: boolean;
  can_write: boolean;
  can_delete: boolean;
  can_create?: boolean;
  can_update?: boolean;
  can_manage?: boolean;
}

export type PermissionAction =
  | 'view'
  | 'read'
  | 'create'
  | 'update'
  | 'edit'
  | 'delete'
  | 'manage'
  | 'write';

export interface PermissionContextValue {
  roleName: string | null;
  isSystemAdmin: boolean;
  permissions: Record<string, PermissionRecord>;
  isLoading: boolean;
  canView: (moduleSlug: string, fallbackSlugs?: string[]) => boolean;
  canCreate: (moduleSlug: string, fallbackSlugs?: string[]) => boolean;
  canUpdate: (moduleSlug: string, fallbackSlugs?: string[]) => boolean;
  canDelete: (moduleSlug: string, fallbackSlugs?: string[]) => boolean;
  canManage: (moduleSlug: string, fallbackSlugs?: string[]) => boolean;
  hasPermission: (
    moduleSlug: string,
    action: PermissionAction,
    fallbackSlugs?: string[]
  ) => boolean;
  hasRole: (...roles: string[]) => boolean;
  refreshPermissions: () => Promise<void>;
}

const PermissionContext = createContext<PermissionContextValue | null>(null);

const CACHE_KEY = 'adminCachedPermissions';
const ROLE_KEY = 'adminRole';

function isSystemAdminRole(roleName?: string | null): boolean {
  if (!roleName) return false;
  const upper = roleName.trim().toUpperCase();
  return [
    'ADMIN',
    'SUPER_ADMIN',
    'SUPER ADMIN',
    'ADMINISTRATOR',
    'SYSTEM ADMINISTRATOR',
  ].includes(upper);
}

export function isDoctorRole(roleName?: string | null): boolean {
  if (!roleName) return false;
  const upper = roleName.trim().toUpperCase();
  return (
    upper === 'DOCTOR' ||
    upper === 'PHYSICIAN' ||
    upper === 'CLINICIAN' ||
    upper.includes('DOCTOR')
  );
}

export function isPatientRole(roleName?: string | null): boolean {
  if (!roleName) return false;
  const upper = roleName.trim().toUpperCase();
  return upper === 'PATIENT' || upper.includes('PATIENT');
}

/**
 * Normalizes permission rows into a slug-keyed map. `can_write` is only a summary
 * (create OR update): it stands in for the granular flags solely on legacy rows that
 * never set either of them, otherwise a Create-only grant would also unlock Edit.
 * Mirrors normalizePermissionRow in the backend rbac.service.ts.
 */
function toPermissionMap(rows: any[]): Record<string, PermissionRecord> {
  const permMap: Record<string, PermissionRecord> = {};
  for (const p of rows) {
    if (!p?.module_slug) continue;
    const slug = String(p.module_slug).trim().toUpperCase();
    const isLegacyWriteRow = Boolean(p.can_write) && !p.can_create && !p.can_update;
    const createRaw = Boolean(p.can_create) || isLegacyWriteRow;
    const updateRaw = Boolean(p.can_update) || isLegacyWriteRow;
    const canManageRaw =
      p.can_manage !== undefined && p.can_manage !== null
        ? Boolean(p.can_manage)
        : Boolean(p.can_read && createRaw && updateRaw && p.can_delete);
    const canCreateVal = Boolean(canManageRaw || createRaw);
    const canUpdateVal = Boolean(canManageRaw || updateRaw);
    permMap[slug] = {
      module_slug: slug,
      can_read: Boolean(canManageRaw || p.can_read),
      can_write: Boolean(canManageRaw || canCreateVal || canUpdateVal),
      can_delete: Boolean(canManageRaw || p.can_delete),
      can_create: canCreateVal,
      can_update: canUpdateVal,
      can_manage: canManageRaw,
    };
  }
  return permMap;
}

function loadCachedPermissions(): Record<string, PermissionRecord> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function PermissionProvider({ children }: { children: React.ReactNode }) {
  const [roleName, setRoleName] = useState<string | null>(() =>
    localStorage.getItem(ROLE_KEY)
  );
  const [isSystemAdmin, setIsSystemAdmin] = useState<boolean>(() =>
    isSystemAdminRole(localStorage.getItem(ROLE_KEY))
  );
  const [permissions, setPermissions] = useState<Record<string, PermissionRecord>>(
    loadCachedPermissions
  );
  // Starts true for a signed-in user, so guards wait for the server's answer
  // instead of deciding from the cached permissions on the first render.
  const [isLoading, setIsLoading] = useState<boolean>(() =>
    Boolean(localStorage.getItem(ROLE_KEY))
  );
  // True once the backend's effective permission map is loaded; the built-in
  // doctor/patient fallbacks then no longer apply (the server already merged defaults).
  const [hasEffectivePermissions, setHasEffectivePermissions] = useState<boolean>(false);

  const fetchRolePermissions = useCallback(async (currentRole: string | null) => {
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
    if (
      pathname === '/client' ||
      pathname.startsWith('/client/') ||
      pathname === '/portal' ||
      pathname.startsWith('/portal/')
    ) {
      setIsLoading(false);
      return;
    }

    if (!currentRole) {
      setPermissions({});
      setIsSystemAdmin(false);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    let rolePermMap: Record<string, PermissionRecord> | null = null;
    try {
      const res = await api.get(`rbac/roles/${encodeURIComponent(currentRole)}`);
      const rawData = res.data;
      const roleData =
        rawData && typeof rawData === 'object' && 'data' in rawData && rawData.data && !Array.isArray(rawData.data)
          ? (rawData.data as any)
          : rawData;

      const isSys =
        Boolean(roleData?.is_system_role) ||
        isSystemAdminRole(roleData?.name || currentRole);

      setIsSystemAdmin(isSys);

      const permsList: any[] = Array.isArray(roleData?.permissions)
        ? roleData.permissions
        : Array.isArray(rawData?.permissions)
          ? rawData.permissions
          : Array.isArray(rawData?.data)
            ? rawData.data
            : [];

      const permMap = toPermissionMap(permsList);

      // If the role is a Doctor role and permissions dictionary is empty or unconfigured,
      // fallback to default doctor clinical consultation permissions so doctors are never locked out
      const upperRole = (currentRole || '').trim().toUpperCase();
      if (isDoctorRole(upperRole) && Object.keys(permMap).length === 0) {
        const defaultDoctorSlugs = [
          'APPOINTMENTS',
          'TODAYS_SCHEDULE',
          'AVAILABILITY',
          'DOCTORS',
          'PATIENTS',
          'PATIENT_TIMELINES',
          'MEDICAL_RECORDS',
          'PRESCRIPTIONS',
          'DOCTOR_SUPPORT',
          'CHAT',
          'SUPPORT',
          'CHAT',
          'REVIEWS',
          'CHAT',
        ];
        defaultDoctorSlugs.forEach((slug) => {
          permMap[slug] = {
            module_slug: slug,
            can_read: true,
            can_write: true,
            can_delete: false,
            can_create: true,
            can_update: true,
            can_manage: slug === 'AVAILABILITY' || slug === 'APPOINTMENTS' || slug === 'TODAYS_SCHEDULE',
          };
        });
      }

      // If the role is a Patient role and permissions dictionary is empty or unconfigured,
      // fallback to default patient portal permissions (active doctors, availability, booking, support)
      if (isPatientRole(upperRole) && Object.keys(permMap).length === 0) {
        const defaultPatientConfigs: Array<{
          slug: string;
          can_create: boolean;
          can_update: boolean;
          can_write: boolean;
        }> = [
            { slug: 'DOCTORS', can_create: false, can_update: false, can_write: false },
            { slug: 'AVAILABILITY', can_create: false, can_update: false, can_write: false },
            { slug: 'LOCATIONS', can_create: false, can_update: false, can_write: false },
            { slug: 'APPOINTMENTS', can_create: true, can_update: true, can_write: true },
            { slug: 'PRESCRIPTIONS', can_create: false, can_update: false, can_write: false },
            { slug: 'CHAT', can_create: true, can_update: true, can_write: true },
            { slug: 'SUPPORT', can_create: true, can_update: true, can_write: true },
            { slug: 'PATIENT_SUPPORT', can_create: true, can_update: true, can_write: true },
            { slug: 'REVIEWS', can_create: true, can_update: false, can_write: true },
          ];
        defaultPatientConfigs.forEach((cfg) => {
          permMap[cfg.slug] = {
            module_slug: cfg.slug,
            can_read: true,
            can_write: cfg.can_write,
            can_delete: false,
            can_create: cfg.can_create,
            can_update: cfg.can_update,
            can_manage: false,
          };
        });
      }

      rolePermMap = permMap;
    } catch (err) {
      console.error('Failed to load role permissions for:', currentRole, err);
    }

    // The authenticated endpoint returns the EFFECTIVE permissions the backend enforces
    // (enabled Default Modules merged additively with explicit RBAC grants, or full
    // access for system roles). When available it is authoritative, so the UI shows
    // exactly what the API will allow.
    let effective: Record<string, PermissionRecord> | null = null;
    try {
      const portalRes = await api.get('/rbac/portal-modules/me');
      const raw = portalRes.data;
      const body =
        raw && typeof raw === 'object' && raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)
          ? raw.data
          : raw;
      const fullAccess = Boolean(body?.fullAccess) || Boolean(body?.is_system_role);
      if (fullAccess) {
        // System roles: every check goes through the isSystemAdmin branch of checkPerm.
        setIsSystemAdmin(true);
        effective = {};
      } else if (Array.isArray(body?.permissions)) {
        effective = toPermissionMap(body.permissions);
      }
    } catch {
      // Non-blocking: fall back to the role's own permissions below.
    }

    const finalMap = effective ?? rolePermMap;
    if (finalMap) {
      setPermissions(finalMap);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(finalMap));
      } catch {
        // quota exceeded or private mode
      }
    }
    setHasEffectivePermissions(effective !== null);
    setIsLoading(false);
  }, []);

  const refreshPermissions = useCallback(async () => {
    const current = localStorage.getItem(ROLE_KEY);
    setRoleName(current);
    await fetchRolePermissions(current);
  }, [fetchRolePermissions]);

  useEffect(() => {
    const current = localStorage.getItem(ROLE_KEY);
    setRoleName(current);
    void fetchRolePermissions(current);

    const handleAuthChange = () => {
      const updatedRole = localStorage.getItem(ROLE_KEY);
      setRoleName(updatedRole);
      void fetchRolePermissions(updatedRole);
    };

    window.addEventListener('admin-auth-changed', handleAuthChange);
    window.addEventListener('storage', handleAuthChange);

    return () => {
      window.removeEventListener('admin-auth-changed', handleAuthChange);
      window.removeEventListener('storage', handleAuthChange);
    };
  }, [fetchRolePermissions]);

  const evalRecord = (
    rec: PermissionRecord,
    field: 'can_read' | 'can_write' | 'can_delete' | 'can_create' | 'can_update' | 'can_manage'
  ): boolean => {
    if (rec.can_manage) return true;
    switch (field) {
      case 'can_create':
        return Boolean(rec.can_create !== undefined && rec.can_create !== null ? rec.can_create : rec.can_write);
      case 'can_update':
        return Boolean(rec.can_update !== undefined && rec.can_update !== null ? rec.can_update : rec.can_write);
      case 'can_delete':
        return Boolean(rec.can_delete);
      case 'can_manage':
        return Boolean(
          rec.can_manage ??
          (rec.can_read &&
            (rec.can_create ?? rec.can_write) &&
            (rec.can_update ?? rec.can_write) &&
            rec.can_delete),
        );
      case 'can_write':
        return Boolean(rec.can_write || rec.can_create || rec.can_update);
      case 'can_read':
        return Boolean(rec.can_read);
      default:
        return Boolean(rec[field]);
    }
  };

  const checkPerm = useCallback(
    (
      moduleSlug: string,
      field: 'can_read' | 'can_write' | 'can_delete' | 'can_create' | 'can_update' | 'can_manage',
      fallbackSlugs?: string[]
    ): boolean => {
      if (!moduleSlug) return false;

      const key = moduleSlug.toUpperCase();
      const direct = permissions[key];

      if (direct) {
        return evalRecord(direct, field);
      }

      if (fallbackSlugs && fallbackSlugs.length > 0) {
        for (const fb of fallbackSlugs) {
          const fbKey = fb.toUpperCase();
          const fbPerm = permissions[fbKey];
          if (fbPerm && evalRecord(fbPerm, field)) {
            return true;
          }
        }
      }

      if (isSystemAdmin) {
        // Prescription creation is a doctor privilege, not an admin task
        if (key === 'PRESCRIPTIONS' && field === 'can_create') {
          return false;
        }
        return true;
      }

      // Built-in doctor privilege fallback only when role has no explicit permissions configured:
      if (!hasEffectivePermissions && isDoctorRole(roleName) && Object.keys(permissions).length === 0) {
        const doctorAllowedModules = [
          'APPOINTMENTS',
          'TODAYS_SCHEDULE',
          'AVAILABILITY',
          'DOCTORS',
          'PATIENTS',
          'PATIENT_TIMELINES',
          'MEDICAL_RECORDS',
          'PRESCRIPTIONS',
          'LOCATIONS',
          'DOCTOR_SUPPORT',
          'SUPPORT',
          'REVIEWS',
          'CHAT',
        ];
        if (doctorAllowedModules.includes(key)) {
          if (
            field === 'can_read' ||
            field === 'can_create' ||
            field === 'can_update' ||
            field === 'can_write'
          ) {
            return true;
          }
        }
      }

      // Built-in patient privilege fallback only when role has no explicit permissions configured:
      if (!hasEffectivePermissions && isPatientRole(roleName) && Object.keys(permissions).length === 0) {
        const patientAllowedModules = [
          'CHAT',
          'SUPPORT',
          'PATIENT_SUPPORT',
          'REVIEWS',
        ];
        if (patientAllowedModules.includes(key)) {
          if (
            field === 'can_read' ||
            field === 'can_create' ||
            field === 'can_update' ||
            field === 'can_write'
          ) {
            return true;
          }
        }
      }

      return false;
    },
    [hasEffectivePermissions, isSystemAdmin, permissions, roleName]
  );

  // Default Modules are additive (as on the backend): a disabled default only removes
  // its default grant. The effective map from /rbac/portal-modules/me already reflects
  // that, so a module stays visible when it is explicitly granted or the user is admin.
  const canView = useCallback(
    (moduleSlug: string, fallbackSlugs?: string[]): boolean =>
      checkPerm(moduleSlug, 'can_read', fallbackSlugs),
    [checkPerm]
  );

  const canCreate = useCallback(
    (moduleSlug: string, fallbackSlugs?: string[]): boolean => {
      return checkPerm(moduleSlug, 'can_create', fallbackSlugs);
    },
    [checkPerm]
  );

  const canUpdate = useCallback(
    (moduleSlug: string, fallbackSlugs?: string[]): boolean => {
      return checkPerm(moduleSlug, 'can_update', fallbackSlugs);
    },
    [checkPerm]
  );

  const canDelete = useCallback(
    (moduleSlug: string, fallbackSlugs?: string[]): boolean => {
      return checkPerm(moduleSlug, 'can_delete', fallbackSlugs);
    },
    [checkPerm]
  );

  const canManage = useCallback(
    (moduleSlug: string, fallbackSlugs?: string[]): boolean => {
      return checkPerm(moduleSlug, 'can_manage', fallbackSlugs);
    },
    [checkPerm]
  );

  const hasPermission = useCallback(
    (
      moduleSlug: string,
      action: PermissionAction,
      fallbackSlugs?: string[]
    ): boolean => {
      switch (action) {
        case 'view':
        case 'read':
          return canView(moduleSlug, fallbackSlugs);
        case 'create':
          return canCreate(moduleSlug, fallbackSlugs);
        case 'update':
        case 'edit':
          return canUpdate(moduleSlug, fallbackSlugs);
        case 'delete':
          return canDelete(moduleSlug, fallbackSlugs);
        case 'manage':
          return canManage(moduleSlug, fallbackSlugs);
        case 'write':
          return checkPerm(moduleSlug, 'can_write', fallbackSlugs);
        default:
          return false;
      }
    },
    [canView, canCreate, canUpdate, canDelete, canManage, checkPerm]
  );

  const hasRole = useCallback(
    (...roles: string[]): boolean => {
      if (!roleName) return false;
      const current = roleName.trim().toUpperCase();
      return roles.some((r) => r.trim().toUpperCase() === current);
    },
    [roleName]
  );

  const value = useMemo<PermissionContextValue>(
    () => ({
      roleName,
      isSystemAdmin,
      permissions,
      isLoading,
      canView,
      canCreate,
      canUpdate,
      canDelete,
      canManage,
      hasPermission,
      hasRole,
      refreshPermissions,
    }),
    [
      roleName,
      isSystemAdmin,
      permissions,
      isLoading,
      canView,
      canCreate,
      canUpdate,
      canDelete,
      canManage,
      hasPermission,
      hasRole,
      refreshPermissions,
    ]
  );

  return (
    <PermissionContext.Provider value={value}>
      {children}
    </PermissionContext.Provider>
  );
}

export function usePermission(): PermissionContextValue {
  const ctx = useContext(PermissionContext);
  if (!ctx) {
    // Graceful fallback if called outside provider (e.g. unit tests or early mount)
    const role = localStorage.getItem(ROLE_KEY);
    const isSys = isSystemAdminRole(role);
    const allowDefault = role === null || isSys;
    return {
      roleName: role,
      isSystemAdmin: isSys,
      permissions: {},
      isLoading: false,
      canView: () => allowDefault,
      canCreate: () => allowDefault,
      canUpdate: () => allowDefault,
      canDelete: () => allowDefault,
      canManage: () => allowDefault,
      hasPermission: () => allowDefault,
      hasRole: (...roles: string[]) => Boolean(role && roles.some(r => r.toUpperCase() === role.toUpperCase())),
      refreshPermissions: async () => { },
    };
  }
  return ctx;
}

/**
 * Conditionally render action buttons, controls, or sections based on user role permissions.
 */
export function PermissionGate({
  module,
  action,
  allowedRoles,
  fallbackSlugs,
  fallback = null,
  children,
}: {
  module: string;
  action: PermissionAction;
  allowedRoles?: string[];
  fallbackSlugs?: string[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { hasPermission, hasRole } = usePermission();
  const permAllowed = hasPermission(module, action, fallbackSlugs);
  const roleAllowed = allowedRoles && allowedRoles.length > 0 ? hasRole(...allowedRoles) : true;
  if (!permAllowed || !roleAllowed) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
}

/** The first page the user may open, preferring pages listed in the menus. */
export function useFirstAccessibleModule() {
  const { canView } = usePermission();
  return useMemo(() => {
    const allowed = NAVIGATION_CATEGORIES.flatMap((c) => c.modules).filter((item) =>
      canView(item.slug, item.fallbackSlugs),
    );
    return allowed.find((item) => !item.hiddenFromMenu) ?? allowed[0];
  }, [canView]);
}

/**
 * Access restricted screen shown when a user lacks View permissions for a route.
 */
export function AccessDenied({
  moduleName,
  onNavigateHome,
}: {
  moduleName?: string;
  onNavigateHome?: () => void;
}) {
  const navigate = useNavigate();
  const firstAccessible = useFirstAccessibleModule();

  const handleReturn = () => {
    if (onNavigateHome) {
      onNavigateHome();
    } else if (firstAccessible) {
      void navigate(firstAccessible.path);
    } else {
      void navigate('/login');
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '62vh',
        padding: '48px 24px',
        textAlign: 'center',
      }}
    >
      <div
        style={{
          width: 68,
          height: 68,
          borderRadius: 20,
          background: 'linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)',
          color: '#dc2626',
          display: 'grid',
          placeItems: 'center',
          marginBottom: 20,
          boxShadow: '0 8px 20px rgba(220, 38, 38, 0.15)',
        }}
      >
        <ShieldAlert size={34} strokeWidth={2.2} />
      </div>
      <h2
        style={{
          fontSize: 22,
          fontWeight: 700,
          color: '#0f172a',
          margin: '0 0 8px',
          letterSpacing: '-0.02em',
        }}
      >
        Access Restricted
      </h2>
      <p
        style={{
          fontSize: 14,
          color: '#64748b',
          maxWidth: 480,
          margin: '0 0 24px',
          lineHeight: 1.55,
        }}
      >
        Your role does not have permission to view{' '}
        {moduleName ? (
          <strong style={{ color: '#0f172a' }}>{moduleName}</strong>
        ) : (
          'this module'
        )}
        . If you require access to perform your duties, please contact your hospital administrator.
      </p>
      <button
        type="button"
        className="ui-btn ui-btn-primary ui-btn-pill"
        onClick={handleReturn}
        style={{
          padding: '8px 22px',
          fontSize: 13,
          fontWeight: 600,
        }}
      >
        {firstAccessible ? `Go to ${firstAccessible.name}` : 'Return to Login'}
      </button>
    </div>
  );
}

/**
 * Route guard component: enforces View permission on child route.
 */
export function ModuleRouteGuard({
  module,
  title,
  fallbackSlugs,
  children,
}: {
  module: string;
  title: string;
  fallbackSlugs?: string[];
  children: React.ReactNode;
}) {
  const { canView, isLoading } = usePermission();

  if (isLoading) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '50vh',
          gap: 12,
        }}
      >
        <Loader2 size={26} className="is-spinning" style={{ color: '#7c3aed' }} />
        <span style={{ fontSize: 13, color: '#64748b' }}>Checking authorization...</span>
      </div>
    );
  }

  const hasAccess = canView(module, fallbackSlugs);
  if (!hasAccess) {
    return <AccessDenied moduleName={title} />;
  }

  return <>{children}</>;
}

/**
 * Home page ("/", where sign-in lands). Shows the Dashboard when the role has it;
 * otherwise opens the first page the role can use, or Access Restricted if none.
 */
export function HomeRoute({ children }: { children: React.ReactNode }) {
  const { canView, isLoading } = usePermission();
  const firstAccessible = useFirstAccessibleModule();

  if (!isLoading && !canView('DASHBOARD') && firstAccessible) {
    return <Navigate to={firstAccessible.path} replace />;
  }
  return (
    <ModuleRouteGuard module="DASHBOARD" title="Dashboard">
      {children}
    </ModuleRouteGuard>
  );
}

/**
 * The signed-in user's own attendance. Same rule as the attendance API: the
 * Doctor Attendance or Attendance & Shifts module, Read to see it, Create to punch.
 */
export function useOwnAttendanceAccess() {
  const { canView, canCreate } = usePermission();
  return {
    canViewAttendance: canView('DOCTOR_ATTENDANCE', ['ATTENDANCE']),
    canPunch: canCreate('DOCTOR_ATTENDANCE', ['ATTENDANCE']),
  };
}
