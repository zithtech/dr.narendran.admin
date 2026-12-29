import { Loader2, ShieldAlert } from 'lucide-react';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Navigate, useNavigate } from 'react-router';

import {
  buildPatientNavCategories,
  NAVIGATION_CATEGORIES,
  navPages,
} from '../components/navigation/navigationConfig';
import { chatSocket } from '../features/chat/services/chatSocket';
import { ACCESS_CHANGED_EVENT, PERMISSION_DENIED_EVENT } from '../lib/permissionEvents';
import api from '../utils/api';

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
  'view' | 'read' | 'create' | 'update' | 'edit' | 'delete' | 'manage' | 'write';

export interface PermissionContextValue {
  roleName: string | null;
  isSystemAdmin: boolean;
  permissions: Record<string, PermissionRecord>;
  explicitSlugs: string[];
  isLoading: boolean;
  canView: (moduleSlug: string, fallbackSlugs?: string[]) => boolean;
  canCreate: (moduleSlug: string, fallbackSlugs?: string[]) => boolean;
  canUpdate: (moduleSlug: string, fallbackSlugs?: string[]) => boolean;
  canDelete: (moduleSlug: string, fallbackSlugs?: string[]) => boolean;
  canManage: (moduleSlug: string, fallbackSlugs?: string[]) => boolean;
  hasPermission: (
    moduleSlug: string,
    action: PermissionAction,
    fallbackSlugs?: string[],
  ) => boolean;
  /**
   * The permission rule the API applies when other modules may stand in for one
   * (rbacService.hasPermission in the backend), for checks whose fallbacks match
   * the API's. A row on the module that grants anything decides alone; with
   * `respectDenial`, a module cleared in the role or off in its Default Package
   * stays closed; otherwise any fallback module granting the action opens it.
   * (canView and the like ignore their fallback lists.)
   */
  canWithFallback: (
    moduleSlug: string,
    action: FallbackAction,
    fallbackSlugs: string[],
    options?: { respectDenial?: boolean },
  ) => boolean;
  hasRole: (...roles: string[]) => boolean;
  refreshPermissions: () => Promise<void>;
}

export type FallbackAction = 'can_read' | 'can_create' | 'can_update' | 'can_delete' | 'can_manage';

const PermissionContext = createContext<PermissionContextValue | null>(null);

const CACHE_KEY = 'adminCachedPermissions';
const ROLE_KEY = 'adminRole';
/** 403-triggered re-checks closer together than this are skipped. */
const PERMISSION_RECHECK_MIN_GAP_MS = 10_000;
/**
 * A role saved in this tab is announced twice: by the tab itself, then by the server's
 * notice a moment later. A notice this soon after the tab's own re-check adds nothing.
 */
const OWN_CHANGE_NOTICE_MS = 1_000;

function isSystemAdminRole(roleName?: string | null): boolean {
  if (!roleName) return false;
  const upper = roleName.trim().toUpperCase();
  return ['ADMIN', 'SUPER_ADMIN', 'SUPER ADMIN', 'ADMINISTRATOR', 'SYSTEM ADMINISTRATOR'].includes(
    upper,
  );
}

export function isDoctorRole(roleName?: string | null): boolean {
  if (!roleName) return false;
  const upper = roleName.trim().toUpperCase();
  return (
    upper === 'DOCTOR' || upper === 'PHYSICIAN' || upper === 'CLINICIAN' || upper.includes('DOCTOR')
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
    // Create, Update or Delete imply Read, and Read + Create + Update + Delete
    // together resolve to Manage, exactly as the backend's normalizePermissionRow does.
    const readRaw = Boolean(p.can_read || createRaw || updateRaw || p.can_delete);
    const canManageRaw =
      Boolean(p.can_manage) || Boolean(readRaw && createRaw && updateRaw && p.can_delete);
    const canCreateVal = Boolean(canManageRaw || createRaw);
    const canUpdateVal = Boolean(canManageRaw || updateRaw);
    permMap[slug] = {
      module_slug: slug,
      can_read: Boolean(canManageRaw || readRaw),
      can_write: Boolean(canManageRaw || canCreateVal || canUpdateVal),
      can_delete: Boolean(canManageRaw || p.can_delete),
      can_create: canCreateVal,
      can_update: canUpdateVal,
      can_manage: canManageRaw,
    };
  }
  return permMap;
}

function grantsAnything(rec: PermissionRecord): boolean {
  return [rec.can_read, rec.can_create, rec.can_update, rec.can_write, rec.can_delete, rec.can_manage].some(
    Boolean,
  );
}

/** Upper-cased module slugs from an API list; anything else is ignored. */
function slugList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((slug): slug is string => typeof slug === 'string')
    .map((slug) => slug.trim().toUpperCase())
    .filter(Boolean);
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
  const [roleName, setRoleName] = useState<string | null>(() => localStorage.getItem(ROLE_KEY));
  const [isSystemAdmin, setIsSystemAdmin] = useState<boolean>(() =>
    isSystemAdminRole(localStorage.getItem(ROLE_KEY)),
  );
  const [permissions, setPermissions] =
    useState<Record<string, PermissionRecord>>(loadCachedPermissions);
  const [explicitSlugs, setExplicitSlugs] = useState<string[]>([]);
  // Modules denied on purpose: every action cleared in the role, or off in its Default Package.
  const [deniedSlugs, setDeniedSlugs] = useState<string[]>([]);
  // Starts true for a signed-in user, so guards wait for the server's answer
  // instead of deciding from the cached permissions on the first render.
  const [isLoading, setIsLoading] = useState<boolean>(() =>
    Boolean(localStorage.getItem(ROLE_KEY))
  );
  // Each fetch takes a number; only the latest may change state or the cache, so a
  // slow reply can never overwrite newer permissions or another account's.
  const latestFetchRef = useRef(0);

  // `silent`: a background re-check. It keeps the current page mounted (no
  // loading state) and keeps the current permissions if the request fails.
  const fetchRolePermissions = useCallback(async (currentRole: string | null, silent = false) => {
    const fetchId = ++latestFetchRef.current;
    // Still the newest fetch, for the role that is signed in now.
    const isCurrent = () =>
      fetchId === latestFetchRef.current && localStorage.getItem(ROLE_KEY) === currentRole;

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
      setExplicitSlugs([]);
      setDeniedSlugs([]);
      setIsSystemAdmin(false);
      setIsLoading(false);
      try {
        // Signed out: the next account must not start from these permissions.
        localStorage.removeItem(CACHE_KEY);
      } catch {
        // private mode
      }
      return;
    }

    if (!silent) setIsLoading(true);
    let rolePermMap: Record<string, PermissionRecord> | null = null;
    let roleExplicitSlugs: string[] = [];
    let roleDeniedSlugs: string[] = [];
    let roleIsSystem: boolean | null = null;
    // The authenticated endpoint returns the EFFECTIVE permissions the backend enforces
    // (enabled Default Modules merged additively with explicit RBAC grants, or full
    // access for system roles). When available it is authoritative, so the UI shows
    // exactly what the API will allow.
    let effective: Record<string, PermissionRecord> | null = null;
    let portalExplicitSlugs: string[] | null = null;
    let portalDeniedSlugs: string[] | null = null;
    let fullAccess = false;
    try {
      const portalRes = await api.get('/rbac/portal-modules/me');
      const raw = portalRes.data;
      const body =
        raw &&
        typeof raw === 'object' &&
        raw.data &&
        typeof raw.data === 'object' &&
        !Array.isArray(raw.data)
          ? raw.data
          : raw;
      fullAccess = Boolean(body?.fullAccess) || Boolean(body?.is_system_role);
      if (Array.isArray(body?.explicitModules)) {
        portalExplicitSlugs = body.explicitModules
          .map((s: unknown) =>
            String(s || '')
              .trim()
              .toUpperCase(),
          )
          .filter(Boolean);
      }
      const denialLists = body as { deniedModules?: unknown; disabledModules?: unknown } | null;
      if (Array.isArray(denialLists?.deniedModules) || Array.isArray(denialLists?.disabledModules)) {
        portalDeniedSlugs = [
          ...slugList(denialLists?.deniedModules),
          ...slugList(denialLists?.disabledModules),
        ];
      }
      if (fullAccess) {
        // System roles: every check goes through the isSystemAdmin branch of checkPerm.
        effective = {};
      } else if (Array.isArray(body?.permissions)) {
        effective = toPermissionMap(body.permissions);
      }
    } catch {
      // Non-blocking: fall back to the role's own permissions below.
    }

    // The role's own permissions are needed only when the effective answer is missing:
    // the request failed, or it lacks the per-module lists (an older backend, or a role
    // it could not find). Asking for both every time was one extra request per check.
    const answerComplete =
      effective !== null &&
      (fullAccess || (portalExplicitSlugs !== null && portalDeniedSlugs !== null));
    if (!answerComplete) {
      try {
        const res = await api.get(`rbac/roles/${encodeURIComponent(currentRole)}`);
        const rawData = res.data;
        const roleData =
          rawData &&
          typeof rawData === 'object' &&
          'data' in rawData &&
          rawData.data &&
          !Array.isArray(rawData.data)
            ? (rawData.data as any)
            : rawData;

        roleIsSystem =
          Boolean(roleData?.is_system_role) || isSystemAdminRole(roleData?.name || currentRole);

        const permsList: any[] = Array.isArray(roleData?.permissions)
          ? roleData.permissions
          : Array.isArray(rawData?.permissions)
            ? rawData.permissions
            : Array.isArray(rawData?.data)
              ? rawData.data
              : [];

        const permMap = toPermissionMap(permsList);
        roleExplicitSlugs = Object.keys(permMap).filter((slug) => {
          const rec = permMap[slug];
          return Boolean(
            rec &&
            (rec.can_read ||
              rec.can_create ||
              rec.can_update ||
              rec.can_write ||
              rec.can_delete ||
              rec.can_manage),
          );
        });

        rolePermMap = permMap;
        roleDeniedSlugs = Object.keys(permMap).filter(
          (slug) => !roleExplicitSlugs.includes(slug),
        );
      } catch (err) {
        console.error('Failed to load role permissions for:', currentRole, err);
      }
    }

    // A newer fetch, or a sign-in as another role, has started since: its result wins.
    if (!isCurrent()) return;

    if (fullAccess || roleIsSystem !== null) setIsSystemAdmin(fullAccess || Boolean(roleIsSystem));
    const finalMap = effective ?? rolePermMap;
    if (silent && !finalMap) {
      setIsLoading(false);
      return;
    }
    if (finalMap) {
      setPermissions(finalMap);
      setExplicitSlugs(portalExplicitSlugs ?? roleExplicitSlugs);
      setDeniedSlugs(portalDeniedSlugs ?? roleDeniedSlugs);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(finalMap));
      } catch {
        // quota exceeded or private mode
      }
    }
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

    // The backend checks every request, so this copy only decides what the UI shows.
    // It is loaded again when it may have changed, instead of on a timer: a role saved in
    // this tab, the server's `rbac:changed` notice (a role or this account changed
    // anywhere), a socket reconnect (notices may have been missed), or a 403 from the API.
    let lastDeniedRefresh = 0;
    const silentRefresh = () => {
      void fetchRolePermissions(localStorage.getItem(ROLE_KEY), true);
    };
    let ownChangeAt = 0;
    const handleOwnChange = () => {
      ownChangeAt = Date.now();
      silentRefresh();
    };
    const handleNotice = () => {
      if (Date.now() - ownChangeAt < OWN_CHANGE_NOTICE_MS) return;
      silentRefresh();
    };
    const handleDenied = () => {
      // A page can fail several requests at once; one re-check covers them.
      if (Date.now() - lastDeniedRefresh < PERMISSION_RECHECK_MIN_GAP_MS) return;
      lastDeniedRefresh = Date.now();
      silentRefresh();
    };
    // The first connect is the page load, which already loaded permissions above.
    let connectedBefore = chatSocket.isConnected();
    const handleConnect = () => {
      if (connectedBefore) silentRefresh();
      connectedBefore = true;
    };

    window.addEventListener('admin-auth-changed', handleAuthChange);
    window.addEventListener('storage', handleAuthChange);
    window.addEventListener('rbac-roles-changed', handleOwnChange);
    window.addEventListener(PERMISSION_DENIED_EVENT, handleDenied);
    chatSocket.on(ACCESS_CHANGED_EVENT, handleNotice);
    chatSocket.on('connect', handleConnect);

    return () => {
      window.removeEventListener('admin-auth-changed', handleAuthChange);
      window.removeEventListener('storage', handleAuthChange);
      window.removeEventListener('rbac-roles-changed', handleOwnChange);
      window.removeEventListener(PERMISSION_DENIED_EVENT, handleDenied);
      chatSocket.off(ACCESS_CHANGED_EVENT, handleNotice);
      chatSocket.off('connect', handleConnect);
    };
  }, [fetchRolePermissions]);

  const evalRecord = (
    rec: PermissionRecord,
    field: 'can_read' | 'can_write' | 'can_delete' | 'can_create' | 'can_update' | 'can_manage',
  ): boolean => {
    if (rec.can_manage) return true;
    switch (field) {
      case 'can_create':
        return Boolean(
          rec.can_create !== undefined && rec.can_create !== null ? rec.can_create : rec.can_write,
        );
      case 'can_update':
        return Boolean(
          rec.can_update !== undefined && rec.can_update !== null ? rec.can_update : rec.can_write,
        );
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
      _fallbackSlugs?: string[],
    ): boolean => {
      if (!moduleSlug) return false;

      const key = moduleSlug.trim().toUpperCase();
      const direct = permissions[key];

      if (direct) {
        return evalRecord(direct, field);
      }

      if (isSystemAdmin) {
        // Prescription creation is a doctor privilege, not an admin task
        if (key === 'PRESCRIPTIONS' && field === 'can_create') {
          return false;
        }
        return true;
      }

      return false;
    },
    [isSystemAdmin, permissions],
  );

  const canWithFallback = useCallback(
    (
      moduleSlug: string,
      action: FallbackAction,
      fallbackSlugs: string[],
      options: { respectDenial?: boolean } = {},
    ): boolean => {
      if (!moduleSlug) return false;
      const key = moduleSlug.trim().toUpperCase();
      const direct = permissions[key];
      if (direct && grantsAnything(direct)) return evalRecord(direct, action);
      if (isSystemAdmin) return checkPerm(key, action);
      if (options.respectDenial && deniedSlugs.includes(key)) return false;
      return fallbackSlugs.some((slug) => {
        const rec = permissions[slug.trim().toUpperCase()];
        return Boolean(rec && evalRecord(rec, action));
      });
    },
    [permissions, isSystemAdmin, deniedSlugs, checkPerm],
  );

  // Default Modules are additive (as on the backend): a disabled default only removes
  // its default grant. The effective map from /rbac/portal-modules/me already reflects
  // that, so a module stays visible when it is explicitly granted or the user is admin.
  const canView = useCallback(
    (moduleSlug: string, fallbackSlugs?: string[]): boolean =>
      checkPerm(moduleSlug, 'can_read', fallbackSlugs),
    [checkPerm],
  );

  const canCreate = useCallback(
    (moduleSlug: string, fallbackSlugs?: string[]): boolean => {
      return checkPerm(moduleSlug, 'can_create', fallbackSlugs);
    },
    [checkPerm],
  );

  const canUpdate = useCallback(
    (moduleSlug: string, fallbackSlugs?: string[]): boolean => {
      return checkPerm(moduleSlug, 'can_update', fallbackSlugs);
    },
    [checkPerm],
  );

  const canDelete = useCallback(
    (moduleSlug: string, fallbackSlugs?: string[]): boolean => {
      return checkPerm(moduleSlug, 'can_delete', fallbackSlugs);
    },
    [checkPerm],
  );

  const canManage = useCallback(
    (moduleSlug: string, fallbackSlugs?: string[]): boolean => {
      return checkPerm(moduleSlug, 'can_manage', fallbackSlugs);
    },
    [checkPerm],
  );

  const hasPermission = useCallback(
    (moduleSlug: string, action: PermissionAction, fallbackSlugs?: string[]): boolean => {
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
    [canView, canCreate, canUpdate, canDelete, canManage, checkPerm],
  );

  const hasRole = useCallback(
    (...roles: string[]): boolean => {
      if (!roleName) return false;
      const current = roleName.trim().toUpperCase();
      return roles.some((r) => r.trim().toUpperCase() === current);
    },
    [roleName],
  );

  const value = useMemo<PermissionContextValue>(
    () => ({
      roleName,
      isSystemAdmin,
      permissions,
      explicitSlugs,
      isLoading,
      canView,
      canCreate,
      canUpdate,
      canDelete,
      canManage,
      hasPermission,
      canWithFallback,
      hasRole,
      refreshPermissions,
    }),
    [
      roleName,
      isSystemAdmin,
      permissions,
      explicitSlugs,
      isLoading,
      canView,
      canCreate,
      canUpdate,
      canDelete,
      canManage,
      hasPermission,
      canWithFallback,
      hasRole,
      refreshPermissions,
    ],
  );

  return <PermissionContext.Provider value={value}>{children}</PermissionContext.Provider>;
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
      explicitSlugs: [],
      isLoading: false,
      canView: () => allowDefault,
      canCreate: () => allowDefault,
      canUpdate: () => allowDefault,
      canDelete: () => allowDefault,
      canManage: () => allowDefault,
      hasPermission: () => allowDefault,
      canWithFallback: () => allowDefault,
      hasRole: (...roles: string[]) =>
        Boolean(role && roles.some((r) => r.toUpperCase() === role.toUpperCase())),
      refreshPermissions: async () => {},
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
  const { canView, explicitSlugs, roleName } = usePermission();
  return useMemo(() => {
    const categories = isPatientRole(roleName)
      ? buildPatientNavCategories({ showAvailabilityPage: explicitSlugs.includes('AVAILABILITY') })
      : NAVIGATION_CATEGORIES;
    const allowed = categories
      .flatMap((c) => navPages(c.modules))
      .filter((item) => canView(item.slug));
    return allowed.find((item) => !item.hiddenFromMenu) ?? allowed[0];
  }, [canView, explicitSlugs, roleName]);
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
        {moduleName ? <strong style={{ color: '#0f172a' }}>{moduleName}</strong> : 'this module'}.
        If you require access to perform your duties, please contact your hospital administrator.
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
  const { canView, canWithFallback, isLoading } = usePermission();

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

  // A fallback list here must match the API route's (see canWithFallback).
  const hasAccess = fallbackSlugs?.length
    ? canWithFallback(module, 'can_read', fallbackSlugs)
    : canView(module);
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
 * The signed-in user's own attendance, for any role. Same rule as the attendance
 * API (attendance.routes.ts): Attendance & Shifts in Roles & Permissions, Read to
 * see it, Create to clock in, take breaks, clock out and send requests. Doctor
 * Attendance is no longer in the role editor, but roles saved before that still hold
 * it: it opens a user's own attendance while the role has nothing on ATTENDANCE.
 */
export function useOwnAttendanceAccess() {
  const { canWithFallback } = usePermission();
  return {
    canViewAttendance: canWithFallback('ATTENDANCE', 'can_read', OWN_ATTENDANCE_FALLBACK),
    canPunch: canWithFallback('ATTENDANCE', 'can_create', OWN_ATTENDANCE_FALLBACK),
  };
}

/** For a user's own attendance only, never for the Attendance & Shifts admin page. */
export const OWN_ATTENDANCE_FALLBACK = ['DOCTOR_ATTENDANCE'];
