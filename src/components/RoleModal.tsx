import { App, Switch, Tabs, Tag } from 'antd';
import {
  AlertCircle,
  Check,
  KeyRound,
  Layers,
  LayoutGrid,
  Loader2,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';

import { loadRecent } from '../lib/recentLoads';
import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';
import { NAVIGATION_CATEGORIES, navPages } from './navigation/navigationConfig';
import { Modal } from './ui/Modal';

export interface Permission {
  module_slug: string;
  can_read: boolean;
  can_write?: boolean | undefined;
  can_create?: boolean | undefined;
  can_update?: boolean | undefined;
  can_delete: boolean;
  can_manage?: boolean | undefined;
}

export interface NormalizedPermission {
  module_slug: string;
  can_read: boolean;
  can_write: boolean;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
  can_manage: boolean;
}

type GranularPermInput = Partial<Permission>;

/** Each login type's Default Package. */
type PortalTabKey = 'PATIENT' | 'DOCTOR' | 'ADMIN';
interface PortalConfigRow {
  module_slug: string;
  is_mandatory: boolean;
  is_enabled: boolean;
}
interface PortalModulesPayload {
  portals?: Partial<Record<PortalTabKey, unknown>>;
  configurable?: Partial<Record<PortalTabKey, string[]>>;
}
const PACKAGE_TABS: { key: PortalTabKey; label: string }[] = [
  { key: 'PATIENT', label: 'Patient' },
  { key: 'DOCTOR', label: 'Doctor' },
  { key: 'ADMIN', label: 'Admin' },
];

/**
 * The Default Package that applies to a role, by its name. Mirrors
 * resolvePortalType in the backend's rbac.service.ts, which decides access.
 * Custom staff roles have none: their permissions alone decide access.
 */
export function rolePackageOf(roleName: string): PortalTabKey | null {
  const upper = roleName.trim().toUpperCase();
  if (!upper || ['SUPER_ADMIN', 'SUPER ADMIN', 'SYSTEM ADMINISTRATOR'].includes(upper)) return null;
  if (upper.includes('PATIENT')) return 'PATIENT';
  if (upper === 'PHYSICIAN' || upper === 'CLINICIAN' || upper.includes('DOCTOR')) return 'DOCTOR';
  if (upper === 'ADMIN' || upper === 'ADMINISTRATOR') return 'ADMIN';
  return null;
}

function emptyModulePermission(moduleSlug: string): NormalizedPermission {
  return {
    module_slug: moduleSlug,
    can_read: false,
    can_write: false,
    can_create: false,
    can_update: false,
    can_delete: false,
    can_manage: false,
  };
}

function normalizeModulePermission(
  p: GranularPermInput | undefined,
  moduleSlug: string,
): NormalizedPermission {
  if (!p) return emptyModulePermission(moduleSlug);
  const canReadRaw = Boolean(p.can_read);
  const canWriteLegacy = Boolean(p.can_write);
  const canCreateRaw = p.can_create !== undefined ? Boolean(p.can_create) : canWriteLegacy;
  const canUpdateRaw = p.can_update !== undefined ? Boolean(p.can_update) : canWriteLegacy;
  const canDeleteRaw = Boolean(p.can_delete);
  // Create, Update or Delete imply Read (as the backend resolves a row).
  const canReadImplied = canReadRaw || canCreateRaw || canUpdateRaw || canDeleteRaw;
  // All four together are Manage, as the backend resolves it.
  const canManage =
    Boolean(p.can_manage) || (canReadImplied && canCreateRaw && canUpdateRaw && canDeleteRaw);

  const canRead = canManage || canReadImplied;
  const canCreate = canManage || canCreateRaw;
  const canUpdate = canManage || canUpdateRaw;
  const canDelete = canManage || canDeleteRaw;

  return {
    module_slug: moduleSlug || p.module_slug || '',
    can_read: canRead,
    can_write: canManage || canCreate || canUpdate,
    can_create: canCreate,
    can_update: canUpdate,
    can_delete: canDelete,
    can_manage: canManage,
  };
}

const MODULE_NOUNS: Record<string, { singular: string; plural: string }> = {
  HOSPITALS: { singular: 'hospital', plural: 'hospitals' },
  BRANCHES: { singular: 'branch', plural: 'branches' },
  ROOMS: { singular: 'room', plural: 'rooms' },
  BEDS: { singular: 'bed', plural: 'beds' },
  BED_BOOKINGS: { singular: 'bed booking', plural: 'bed bookings' },
  REFERRALS: { singular: 'referral', plural: 'referrals' },
  DOCTORS: { singular: 'doctor', plural: 'doctors' },
  AVAILABILITY: { singular: 'availability slot', plural: 'availability slots' },
  APPOINTMENTS: { singular: 'appointment', plural: 'appointments' },
  TODAYS_SCHEDULE: { singular: 'schedule entry', plural: "today's schedule" },
  PATIENTS: { singular: 'patient', plural: 'patients' },
  PATIENT_TIMELINES: { singular: 'patient timeline', plural: 'patient timelines' },
  MEDICAL_RECORDS: { singular: 'medical record', plural: 'medical records' },
  LOCATIONS: { singular: 'location', plural: 'locations' },
  PRESCRIPTIONS: { singular: 'prescription', plural: 'prescriptions' },
  PHARMACY: { singular: 'medicine', plural: 'medicines' },
  INVENTORY: { singular: 'inventory item', plural: 'inventory' },
  MEDICINE_PACKAGES: { singular: 'medicine package', plural: 'medicine packages' },
  ORDERS: { singular: 'order', plural: 'orders' },
  LABS: { singular: 'linked lab', plural: 'linked labs' },
  LAB_SERVICES: { singular: 'lab service', plural: 'lab services' },
  LINKED_MEDICALS: { singular: 'linked medical', plural: 'linked medicals' },
  ALLIANCE_DOCTORS: { singular: 'alliance doctor', plural: 'alliance doctors' },
  CLIENT_PORTALS: { singular: 'client portal', plural: 'client portals' },
  USERS: { singular: 'user account', plural: 'user accounts' },
  STAFF: { singular: 'staff member', plural: 'staff members' },
  ATTENDANCE: { singular: 'attendance record', plural: 'attendance records' },
  ROLES: { singular: 'role', plural: 'roles' },
  SETTINGS: { singular: 'setting', plural: 'settings' },
  REVIEWS: { singular: 'review', plural: 'reviews' },
  PATIENT_SUPPORT: { singular: 'patient ticket', plural: 'patient support' },
  DOCTOR_SUPPORT: { singular: 'doctor ticket', plural: 'doctor support' },
  SUPPORT: { singular: 'support ticket', plural: 'support' },
  CHAT: { singular: 'chat conversation', plural: 'chat conversations' },
};

function getModuleNouns(mod: ModuleDef): { singular: string; plural: string } {
  const mapped = MODULE_NOUNS[mod.slug.toUpperCase()];
  if (mapped) return mapped;
  const lower = mod.name.trim().toLowerCase();
  const singular = lower.endsWith('s') ? lower.slice(0, -1) : lower;
  return { singular, plural: lower };
}

export interface Role {
  id?: string;
  name: string;
  description: string;
  is_system_role: boolean;
  permissions: Permission[];
  created_at?: string | null;
}

export interface ModuleDef {
  slug: string;
  name: string;
  description: string;
  category?: string;
}

interface RoleModalProps {
  isOpen: boolean;
  onClose: () => void;
  role: Role | null;
  /** Called once the role is saved, with its name as the server stored it. */
  onSave: (savedName: string) => void;
  /**
   * Sends an edit (in place of a plain PUT), e.g. with the table's view so it need not
   * reload. `name` is the role's name before the edit.
   */
  saveUpdate?: ((name: string, body: Record<string, unknown>) => Promise<{ data: unknown }>) | undefined;
}

const TOP_NAV_DATA = (() => {
  const catMap: Record<string, string> = {};
  const list: ModuleDef[] = [];
  const seen = new Set<string>();

  for (const cat of NAVIGATION_CATEGORIES) {
    // A menu group (Admission) is no permission: its pages are listed instead.
    for (const mod of navPages(cat.modules)) {
      const slug = mod.slug.toUpperCase();
      if (!catMap[slug]) {
        catMap[slug] = cat.name;
      }
      if (!seen.has(slug)) {
        seen.add(slug);
        list.push({
          slug,
          name: mod.name,
          category: cat.name,
          description: mod.description || '',
        });
      }
    }
  }

  return { catMap, list };
})();

const DEFAULT_CATEGORIES: Record<string, string> = {
  ...TOP_NAV_DATA.catMap,
  SUPPORT: 'Support',
};

export const INITIAL_MODULES: ModuleDef[] = TOP_NAV_DATA.list;

/** Modules left out of this drawer for now; a role keeps the permission it has on them. */
const HIDDEN_SLUGS = new Set(
  NAVIGATION_CATEGORIES.flatMap((c) => navPages(c.modules))
    .filter((m) => m.hiddenFromRoles)
    .map((m) => m.slug.toUpperCase()),
);
const isHiddenModule = (slug: string | null | undefined) =>
  HIDDEN_SLUGS.has((slug ?? '').toUpperCase());
/**
 * Permissions are kept under one key per module: its upper-case slug. The API and
 * older rows may use any casing; a second copy under another casing could bring a
 * cleared permission back on save.
 */
const keyOf = (slug: string) => slug.trim().toUpperCase();

/** An explicit denial: saved as an all-off row, which hides the module even when its Default Package would show it. */
const deniedPermission = (slug: string): NormalizedPermission => ({
  module_slug: keyOf(slug),
  can_create: false,
  can_read: false,
  can_update: false,
  can_delete: false,
  can_manage: false,
  can_write: false,
});

const hiddenPermissionsOf = (permissions: Record<string, NormalizedPermission>) =>
  Object.fromEntries(Object.entries(permissions).filter(([slug]) => isHiddenModule(slug)));

export default function RoleModal({ isOpen, onClose, role, onSave, saveUpdate }: RoleModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [permissions, setPermissions] = useState<Record<string, NormalizedPermission>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // Name under which the role is already saved in this drawer session. Set when the role
  // saved but the Default Modules request failed, so a retry updates instead of re-creating.
  const [savedRoleName, setSavedRoleName] = useState<string | null>(null);
  const [modules, setModules] = useState<ModuleDef[]>(INITIAL_MODULES);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const { message } = App.useApp();
  const [portalTab, setPortalTab] = useState<PortalTabKey>('PATIENT');
  const [portalConfigs, setPortalConfigs] = useState<Record<PortalTabKey, PortalConfigRow[]>>({
    PATIENT: [],
    DOCTOR: [],
    ADMIN: [],
  });
  const [portalConfigurable, setPortalConfigurable] = useState<Record<PortalTabKey, string[]>>({
    PATIENT: [
      'DASHBOARD',
      'DOCTORS',
      'AVAILABILITY',
      'APPOINTMENTS',
      'PRESCRIPTIONS',
      'MEDICAL_RECORDS',
    ],
    DOCTOR: [
      'DASHBOARD',
      'TODAYS_SCHEDULE',
      'AVAILABILITY',
      'APPOINTMENTS',
      'PATIENTS',
      'PATIENT_TIMELINES',
      'PRESCRIPTIONS',
      'MEDICAL_RECORDS',
      'ATTENDANCE',
    ],
    ADMIN: [
      'DASHBOARD',
      'HOSPITALS',
      'BRANCHES',
      'DOCTORS',
      'APPOINTMENTS',
      'PATIENTS',
      'PRESCRIPTIONS',
      'MEDICAL_RECORDS',
      'ROLES',
      'USERS',
      'STAFF',
      'ATTENDANCE',
      'SETTINGS',
    ],
  });
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalSaving, setPortalSaving] = useState(false);

  /** The Default Packages as the server has them, per portal: a save sends one only if changed. */
  const savedPortals = useRef<Partial<Record<PortalTabKey, string>>>({});

  /** Loads the Default Packages from a GET or PUT `rbac/portal-modules` response. */
  const applyPortalPayload = (body: unknown) => {
    // Responses come either wrapped as { data: {...} } or bare.
    const wrapped = body as { data?: PortalModulesPayload } | null;
    const payload = wrapped?.data ?? (body as PortalModulesPayload | null);
    if (!payload?.portals) return;
    const list = (key: PortalTabKey): PortalConfigRow[] => {
      const rows = payload.portals?.[key];
      return Array.isArray(rows) ? (rows as PortalConfigRow[]) : [];
    };
    setPortalConfigs({ PATIENT: list('PATIENT'), DOCTOR: list('DOCTOR'), ADMIN: list('ADMIN') });
    savedPortals.current = {
      PATIENT: JSON.stringify(list('PATIENT')),
      DOCTOR: JSON.stringify(list('DOCTOR')),
      ADMIN: JSON.stringify(list('ADMIN')),
    };
    const configurable = payload.configurable;
    if (configurable && typeof configurable === 'object') {
      setPortalConfigurable((prev) => ({
        PATIENT: configurable.PATIENT ?? prev.PATIENT,
        DOCTOR: configurable.DOCTOR ?? prev.DOCTOR,
        ADMIN: configurable.ADMIN ?? prev.ADMIN,
      }));
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (role) {
      const upperRole = (role.name || '').trim().toUpperCase();
      const matchedPortal: PortalTabKey = upperRole.includes('PATIENT')
        ? 'PATIENT'
        : upperRole.includes('DOCTOR')
          ? 'DOCTOR'
          : 'ADMIN';
      setPortalTab(matchedPortal);
    }
    void (async () => {
      try {
        setPortalLoading(true);
        // Shared for a minute (and dropped after any save), so reopening the drawer reuses it.
        const res = await loadRecent('role-form:portal-modules', () => api.get('rbac/portal-modules'));
        applyPortalPayload(res.data);
      } catch {
        // Non-blocking
      } finally {
        setPortalLoading(false);
      }
    })();
  }, [isOpen, role]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await loadRecent('role-form:modules', () => api.get('rbac/modules'));
        const data = Array.isArray(res.data)
          ? res.data
          : Array.isArray((res.data as any)?.data)
            ? (res.data as any).data
            : [];
        if (data.length > 0) {
          // Normalize existing slugs in backend data (case-insensitive check)
          const existingSlugs = new Set(data.map((m: ModuleDef) => (m.slug || '').toUpperCase()));
          // Preserve any system modules defined in INITIAL_MODULES (such as CHAT)
          // that are not yet seeded or returned by the backend database
          const missingModules = INITIAL_MODULES.filter(
            (im) => !existingSlugs.has((im.slug || '').toUpperCase()),
          );
          setModules([...data, ...missingModules]);
        }
      } catch (err) {
        console.error('Failed to fetch RBAC modules', err);
      }
    })();
  }, []);

  useEffect(() => {
    if (role) {
      setName(role.name || '');
      setDescription(role.description || '');
      const permMap: Record<string, NormalizedPermission> = {};
      role.permissions?.forEach((p) => {
        if (p?.module_slug) {
          const key = keyOf(p.module_slug);
          // First row wins if the API ever sends one module under two casings.
          permMap[key] ??= normalizeModulePermission(p, key);
        }
      });
      setPermissions(permMap);
    } else {
      setName('');
      setDescription('');
      setPermissions({});
    }
    setError('');
    setSavedRoleName(null);
    setSearchQuery('');
    setSelectedCategory('ALL');
    setExpandedModules({});
  }, [role, isOpen]);

  // The role's Default Package (by name, as the backend resolves it). Every
  // module switched on there is part of the role automatically and is listed
  // first and tagged in All Modules; every other module stays listed so it can
  // be added. The role sees both sets combined (see getEffectiveAccess).
  const rolePackage = rolePackageOf(name);
  const packageOnModules = useMemo(() => {
    const rows = rolePackage ? portalConfigs[rolePackage] : [];
    if (!rolePackage || rows.length === 0) return new Set<string>();
    const configurable = new Set(
      (portalConfigurable[rolePackage] ?? []).map((s) => s.toUpperCase()),
    );
    return new Set(
      rows
        .filter(
          (r) => configurable.has(r.module_slug.toUpperCase()) && (r.is_enabled || r.is_mandatory),
        )
        .map((r) => r.module_slug.toUpperCase()),
    );
  }, [rolePackage, portalConfigs, portalConfigurable]);

  // Compute resolved modules grouped according to Top Navigation Bar categories
  const resolvedModules = useMemo(() => {
    const allowedSlugs = new Set(INITIAL_MODULES.map((m) => m.slug.toUpperCase()));
    const navNameMap = new Map(INITIAL_MODULES.map((m) => [m.slug.toUpperCase(), m]));
    return modules
      .filter((m) => allowedSlugs.has((m.slug || '').toUpperCase()) && !isHiddenModule(m.slug))
      .map((m) => {
        const upperSlug = (m.slug || '').toUpperCase();
        const navMod = navNameMap.get(upperSlug);
        return {
          ...m,
          slug: upperSlug,
          name: navMod?.name || m.name,
          category: DEFAULT_CATEGORIES[upperSlug] || navMod?.category || 'General',
        };
      });
  }, [modules]);

  // Unique list of categories ordered matching the Top Navigation Bar
  const categories = useMemo(() => {
    const available = new Set(resolvedModules.map((m) => m.category).filter(Boolean));
    return NAVIGATION_CATEGORIES.map((c) => c.name).filter((name) => available.has(name));
  }, [resolvedModules]);

  // Filter and sort modules alphabetically
  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return resolvedModules
      .filter((m) => {
        const matchesCategory = selectedCategory === 'ALL' || m.category === selectedCategory;
        if (!matchesCategory) return false;
        if (!q) return true;
        return (
          m.name.toLowerCase().includes(q) ||
          m.slug.toLowerCase().includes(q) ||
          (m.description && m.description.toLowerCase().includes(q))
        );
      })
      .sort(
        (a, b) =>
          Number(packageOnModules.has(b.slug)) - Number(packageOnModules.has(a.slug)) ||
          a.name.localeCompare(b.name),
      );
  }, [resolvedModules, searchQuery, selectedCategory, packageOnModules]);

  const tabTotalCount = useMemo(() => {
    const base =
      selectedCategory === 'ALL'
        ? resolvedModules
        : resolvedModules.filter((m) => m.category === selectedCategory);
    return base.length * 5;
  }, [resolvedModules, selectedCategory]);

  const tabSelectedCount = useMemo(() => {
    const base =
      selectedCategory === 'ALL'
        ? resolvedModules
        : resolvedModules.filter((m) => m.category === selectedCategory);
    let count = 0;
    for (const m of base) {
      const p = permissions[keyOf(m.slug)];
      if (!p) continue;
      if (p.can_create) count++;
      if (p.can_read) count++;
      if (p.can_update) count++;
      if (p.can_delete) count++;
      if (p.can_manage) count++;
    }
    return count;
  }, [resolvedModules, selectedCategory, permissions]);

  const allExpandedInView = useMemo(
    () =>
      filteredModules.length > 0 && filteredModules.every((m) => Boolean(expandedModules[m.slug])),
    [filteredModules, expandedModules],
  );

  const handleToggleExpandAll = (checked: boolean) => {
    setExpandedModules((prev) => {
      const next = { ...prev };
      filteredModules.forEach((m) => {
        next[m.slug] = checked;
      });
      return next;
    });
  };

  const handleToggle = (
    moduleSlug: string,
    field: 'can_create' | 'can_read' | 'can_update' | 'can_delete' | 'can_manage',
  ) => {
    const key = keyOf(moduleSlug);
    setPermissions((prev) => {
      const current = normalizeModulePermission(prev[key], key);

      if (field === 'can_manage') {
        const nextManage = !current.can_manage;
        return {
          ...prev,
          [key]: {
            module_slug: key,
            can_create: nextManage,
            can_read: nextManage,
            can_update: nextManage,
            can_delete: nextManage,
            can_manage: nextManage,
            can_write: nextManage,
          },
        };
      }

      const updated = {
        ...current,
        [field]: !current[field],
      };
      // Create, Update and Delete need the records in view: they bring Read
      // with them, and clearing Read clears them.
      if (field !== 'can_read' && updated[field]) updated.can_read = true;
      if (field === 'can_read' && !updated.can_read) {
        updated.can_create = false;
        updated.can_update = false;
        updated.can_delete = false;
      }
      const allFour =
        updated.can_create && updated.can_read && updated.can_update && updated.can_delete;
      updated.can_manage = allFour;
      updated.can_write = updated.can_create || updated.can_update || allFour;

      return {
        ...prev,
        [key]: updated,
      };
    });
  };

  const handleToggleModuleAll = (moduleSlug: string) => {
    const key = keyOf(moduleSlug);
    setPermissions((prev) => {
      const current = normalizeModulePermission(prev[key], key);
      const nextAll = !(
        current.can_create &&
        current.can_read &&
        current.can_update &&
        current.can_delete &&
        current.can_manage
      );
      return {
        ...prev,
        [key]: {
          module_slug: key,
          can_create: nextAll,
          can_read: nextAll,
          can_update: nextAll,
          can_delete: nextAll,
          can_manage: nextAll,
          can_write: nextAll,
        },
      };
    });
  };

  const toggleCollapseModule = (moduleSlug: string) => {
    setExpandedModules((prev) => ({
      ...prev,
      [moduleSlug]: !prev[moduleSlug],
    }));
  };

  // Quick batch actions for permissions
  const handleGrantFullAccess = () => {
    const next: Record<string, NormalizedPermission> = hiddenPermissionsOf(permissions);
    // Only the modules listed in the matrix (the role's Default Package applies).
    resolvedModules.forEach((m) => {
      next[keyOf(m.slug)] = {
        module_slug: keyOf(m.slug),
        can_create: true,
        can_read: true,
        can_update: true,
        can_delete: true,
        can_manage: true,
        can_write: true,
      };
    });
    setPermissions(next);
  };

  /**
   * Clear: every listed module gets an explicit all-off row, so the role loses it
   * even where its Default Package would grant it. Leaving the rows out instead
   * would hand those modules back their package default.
   */
  const handleClearAll = () => {
    setPermissions((prev) => {
      const next = hiddenPermissionsOf(prev);
      resolvedModules.forEach((m) => {
        next[keyOf(m.slug)] = deniedPermission(m.slug);
      });
      return next;
    });
  };

  /** Reset to default: the listed modules lose their rows and follow the Default Package again. */
  const handleResetToDefault = (categoryName: string) => {
    const keys = new Set(
      resolvedModules
        .filter((m) => categoryName === 'ALL' || m.category === categoryName)
        .map((m) => keyOf(m.slug)),
    );
    setPermissions((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([key]) => !keys.has(keyOf(key)))),
    );
  };

  // Category-specific batch actions
  const handleCategoryAction = (categoryName: string, action: 'read' | 'full' | 'clear') => {
    const categoryModules = resolvedModules.filter((m) => m.category === categoryName);
    setPermissions((prev) => {
      const next: Record<string, NormalizedPermission> = { ...prev };
      categoryModules.forEach((m) => {
        const key = keyOf(m.slug);
        if (action === 'clear') {
          next[key] = deniedPermission(key);
        } else if (action === 'read') {
          const curr = normalizeModulePermission(next[key], key);
          const allFour = curr.can_create && true && curr.can_update && curr.can_delete;
          next[key] = {
            ...curr,
            can_read: true,
            can_manage: allFour,
            can_write: curr.can_create || curr.can_update || allFour,
          };
        } else if (action === 'full') {
          next[key] = {
            module_slug: key,
            can_create: true,
            can_read: true,
            can_update: true,
            can_delete: true,
            can_manage: true,
            can_write: true,
          };
        }
      });
      return next;
    });
  };

  const activePermissionsCount = useMemo(() => {
    let count = 0;
    Object.values(permissions).forEach((raw) => {
      if (isHiddenModule(raw.module_slug)) return;
      const p = normalizeModulePermission(raw, raw.module_slug);
      if (p.can_create) count++;
      if (p.can_read) count++;
      if (p.can_update) count++;
      if (p.can_delete) count++;
      if (p.can_manage) count++;
    });
    return count;
  }, [permissions]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      setError('Role name is required.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const existingName = role?.name ?? savedRoleName;
      const url = existingName ? `rbac/roles/${encodeURIComponent(existingName)}` : `rbac/roles`;
      const method = existingName ? 'PUT' : 'POST';

      // One row per module the role has a row for: granted, or an explicit all-off
      // denial (Clear). A module without a row (never set, or Reset to default)
      // is left out and follows its Default Package. Keys are already one per module.
      const payloadMap = new Map<string, NormalizedPermission>();
      Object.entries(permissions).forEach(([key, p]) => {
        if (!p) return;
        const slug = keyOf(key);
        if (!payloadMap.has(slug)) payloadMap.set(slug, normalizeModulePermission(p, slug));
      });

      const body = {
        name: name.trim(),
        description: description.trim(),
        permissions: Array.from(payloadMap.values()),
      };
      const saveRes =
        role && saveUpdate
          ? await saveUpdate(role.name, body)
          : await api({ method, url, data: body });

      const savedBody = saveRes?.data as { name?: string; data?: { name?: string } } | undefined;
      const savedName = savedBody?.data?.name ?? savedBody?.name ?? name.trim();
      if (!role) setSavedRoleName(savedName);

      // The Default Package only when it was changed here: saving the same one again
      // changes nothing and announces a permission change to every open session.
      const portalChanged =
        JSON.stringify(portalConfigs[portalTab] ?? []) !== savedPortals.current[portalTab];
      if (role && portalConfigs[portalTab]?.length > 0 && portalChanged) {
        try {
          await api.put(`rbac/portal-modules/${portalTab}`, {
            modules: portalConfigs[portalTab],
          });
        } catch (portalErr: unknown) {
          // Partial failure: the role is saved but the Default Modules are not.
          // Keep the drawer open so the admin sees it and can retry with Save.
          window.dispatchEvent(new Event('rbac-roles-changed'));
          setError(
            `Role saved, but the ${portalTab} Default Modules could not be saved: ${getErrorMessage(
              portalErr,
              'request failed',
            )}. Click Save to retry.`,
          );
          return;
        }
      }

      // Permissions reload in the background. ("admin-auth-changed" is for signing in or out:
      // it shows the loading guard, which unmounted and reloaded the whole page.)
      window.dispatchEvent(new Event('rbac-roles-changed'));
      onSave(savedName);
      onClose();
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to save role permissions.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={loading ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="role-drawer-modal"
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background:
                'linear-gradient(135deg, var(--color-blue-50) 0%, var(--color-blue-100) 100%)',
              color: 'var(--color-blue-600)',
              border: '1px solid var(--color-blue-200)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              boxShadow: '0 2px 6px color-mix(in srgb, var(--color-blue-600) 16%, transparent)',
            }}
          >
            <Shield size={19} style={{ display: 'block', margin: 'auto' }} />
          </div>
          <div>
            <div
              style={{
                fontSize: 16.5,
                fontWeight: 700,
                color: 'var(--ui-text, #0f172a)',
                letterSpacing: '-0.01em',
              }}
            >
              {role ? 'Edit Role & Permissions' : 'Create Role & Permissions'}
            </div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 1 }}>
              {role
                ? `Configuring access control for ${role.name}`
                : 'Define a custom staff role and configure create, read, update, delete, and manage permissions'}
            </div>
          </div>
        </div>
      }
    >
      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="ui-modal-form"
        style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}
      >
        <style>{`
          .role-drawer-modal {
            width: min(860px, 100vw) !important;
            max-width: 860px !important;
            background: #ffffff;
            box-shadow: -12px 0 36px rgba(15, 23, 42, 0.14) !important;
          }
          .role-drawer-modal .ui-modal-head {
            padding: 18px 24px;
            background: linear-gradient(180deg, #faf5ff 0%, #ffffff 100%);
            border-bottom: 1px solid #f1f5f9;
          }
          .role-drawer-modal .ui-modal-body {
            padding: 20px 24px;
            background: #f8fafc;
            display: flex;
            flex-direction: column;
            gap: 14px;
            flex: 1 1 auto;
            min-height: 0;
            overflow-y: auto;
          }
          .role-section-card {
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            padding: 18px 20px;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
            display: flex;
            flex-direction: column;
            gap: 14px;
            flex-shrink: 0;
            transition: border-color 0.15s ease;
          }
          .role-section-card:hover {
            border-color: #cbd5e1;
          }
          .role-section-header {
            display: flex;
            align-items: center;
            gap: 8px;
            padding-bottom: 8px;
            border-bottom: 1px solid #f1f5f9;
          }
          .role-section-badge {
            width: 26px;
            height: 26px;
            border-radius: 7px;
            background: var(--color-blue-50);
            color: var(--color-blue-600);
            border: 1px solid var(--color-blue-100);
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
          }
          .role-section-badge svg {
            display: block;
            margin: auto;
          }
          .role-section-tag {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.06em;
            color: #475569;
            text-transform: uppercase;
          }
          .role-drawer-modal .ui-input,
          .role-drawer-modal .ui-textarea {
            border-radius: 8px;
            border: 1px solid #e2e8f0;
            font-size: 13px;
            padding: 0 12px;
            transition: all 0.15s ease;
          }
          .role-drawer-modal .ui-input {
            height: 38px;
          }
          .role-drawer-modal .ui-textarea {
            padding: 8px 12px;
          }
          .role-drawer-modal .ui-input:focus,
          .role-drawer-modal .ui-textarea:focus {
            border-color: var(--color-blue-600) !important;
            box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-blue-600) 12%, transparent) !important;
            outline: none;
          }
          .role-perm-checkbox {
            width: 17px;
            height: 17px;
            border-radius: 5px;
            border: 1.5px solid #cbd5e1;
            accent-color: var(--color-blue-600);
            cursor: pointer;
            transition: all 0.15s ease;
          }
          .role-quick-btn {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            font-size: 11px;
            font-weight: 600;
            padding: 4px 10px;
            border-radius: 6px;
            border: 1px solid #e2e8f0;
            background: #ffffff;
            color: #475569;
            cursor: pointer;
            transition: all 0.15s ease;
          }
          .role-quick-btn:hover {
            background: #f8fafc;
            border-color: #cbd5e1;
            color: #1e293b;
          }
          .role-category-pill {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            font-size: 11px;
            font-weight: 600;
            padding: 3px 10px;
            border-radius: 20px;
            border: 1px solid #e2e8f0;
            background: #ffffff;
            color: #64748b;
            cursor: pointer;
            transition: all 0.15s ease;
          }
          .role-category-pill:hover {
            border-color: #cbd5e1;
            color: #334155;
          }
          .role-category-pill.active {
            background: #7c3aed;
            color: #ffffff;
            border-color: #7c3aed;
          }
          .role-category-group {
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 10px;
            overflow: hidden;
            margin-bottom: 12px;
          }
          .role-category-group-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 8px 14px;
            background: #f8fafc;
            border-bottom: 1px solid #e2e8f0;
          }
          .role-drawer-modal .ui-modal-foot {
            padding: 14px 24px;
            background: #ffffff;
            border-top: 1px solid #f1f5f9;
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: 10px;
          }
          .role-cat-tabs {
            scrollbar-width: none;
            -webkit-overflow-scrolling: touch;
          }
          .role-cat-tabs::-webkit-scrollbar {
            display: none;
          }
          @media (max-width: 639.98px) {
            .role-drawer-modal .ui-modal-head {
              padding: 14px 16px;
            }
            .role-drawer-modal .ui-modal-body {
              padding: 12px;
              gap: 12px;
            }
            .role-section-card {
              padding: 14px 12px;
            }
            /* 16px stops iOS zooming into the field on focus. */
            .role-drawer-modal .ui-input,
            .role-drawer-modal .ui-textarea {
              font-size: 16px;
            }
            .role-drawer-modal .ui-input {
              height: 40px;
            }
            .role-drawer-modal .role-search-input {
              height: 40px !important;
            }
            .role-select-controls > * {
              height: 40px;
            }
            .role-drawer-modal .role-modal-foot {
              flex-wrap: wrap;
              gap: 8px;
              padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px));
            }
            .role-drawer-modal .role-foot-count {
              width: 100%;
              justify-content: center;
            }
            .role-drawer-modal .role-foot-actions {
              width: 100%;
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 8px;
            }
            .role-drawer-modal .role-foot-actions > button {
              min-height: 42px;
              justify-content: center;
            }
          }
        `}</style>

        <div className="ui-modal-body">
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              <AlertCircle size={15} className="shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Section 1: Role Identity & Overview */}
          <div className="role-section-card">
            <div className="role-section-header">
              <div className="role-section-badge">
                <Shield size={14} />
              </div>
              <span className="role-section-tag">Role Identity</span>
              <span className="ml-auto hidden text-xs text-slate-500 sm:inline">
                Designation title and operational description
              </span>
            </div>

            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="role-name-input"
                  className="mb-1.5 block cursor-pointer text-xs font-semibold text-slate-800"
                >
                  Role Name <span className="font-bold text-rose-500">*</span>
                </label>
                <input
                  id="role-name-input"
                  className="ui-input w-full disabled:bg-slate-100 disabled:text-slate-500"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={Boolean(role)}
                  required
                  placeholder="e.g. Lab Technician, Front Desk Executive, Pharmacist"
                />
                <span className="mt-1 block text-[11px] text-slate-500">
                  {role
                    ? 'Role identifier is locked to preserve assigned staff relations'
                    : 'Unique system identifier used for staff assignment'}
                </span>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-800">
                  Role Description
                </label>
                <textarea
                  className="ui-textarea w-full"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Manages clinical sample reception, test verification, and laboratory reports"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Module Permission Matrix */}
          <div className="role-section-card !gap-0 !p-0">
            {/* Top Category Tabs Bar */}
            <div className="role-cat-tabs flex shrink-0 flex-nowrap items-center gap-1 overflow-x-auto rounded-t-xl border-b border-slate-200 bg-white px-3 pt-2.5 sm:flex-wrap sm:overflow-visible sm:px-4">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                  selectedCategory === 'ALL'
                    ? 'rounded-t-md border-blue-600 bg-blue-50/40 text-blue-600'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid size={13} />
                <span>All</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    selectedCategory === 'ALL'
                      ? 'bg-blue-100 text-blue-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {resolvedModules.length * 5}
                </span>
              </button>

              {categories.map((cat) => {
                const count = resolvedModules.filter((m) => m.category === cat).length * 5;
                const isActive = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                      isActive
                        ? 'rounded-t-md border-blue-600 bg-blue-50/40 text-blue-600'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Layers size={13} />
                    <span>{cat}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        isActive ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Unified Search + Tab Counters + Expand All + Select All + Clear All Toolbar */}
            <div className="space-y-2.5 bg-white px-3 py-3 sm:px-4">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[200px] sm:flex-1">
                  <Search
                    size={14}
                    className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search permission by name, action, or description..."
                    className="ui-input role-search-input h-8 w-full !pr-8 !pl-9 text-xs"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center text-slate-400 hover:text-slate-600"
                      aria-label="Clear search"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <div className="flex w-full flex-wrap items-center gap-2 sm:contents">
                <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50/70 px-3 text-xs font-semibold whitespace-nowrap text-blue-700">
                  <KeyRound size={12} />
                  <span>
                    {tabSelectedCount} / {tabTotalCount} in tab
                  </span>
                </span>

                <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-medium whitespace-nowrap text-slate-600">
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                  <span>
                    {activePermissionsCount} / {resolvedModules.length * 5} total
                  </span>
                </span>
                </div>

                <div className="role-select-controls grid w-full grid-cols-2 gap-2 sm:contents">

                <label className="inline-flex h-8 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium whitespace-nowrap text-slate-700 sm:justify-start sm:px-3">
                  <Switch
                    size="small"
                    checked={allExpandedInView}
                    onChange={handleToggleExpandAll}
                  />
                  <span>Expand all</span>
                </label>

                <button
                  type="button"
                  onClick={() =>
                    selectedCategory === 'ALL'
                      ? handleGrantFullAccess()
                      : handleCategoryAction(selectedCategory, 'full')
                  }
                  className="inline-flex h-8 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:justify-start sm:px-3"
                >
                  <Check size={13} className="text-slate-500" />
                  <span>Select all</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    selectedCategory === 'ALL'
                      ? handleClearAll()
                      : handleCategoryAction(selectedCategory, 'clear')
                  }
                  className="inline-flex h-8 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:justify-start sm:px-3"
                >
                  <span className="inline-block h-3.5 w-3.5 rounded border border-slate-300" />
                  <span>Clear all</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleResetToDefault(selectedCategory)}
                  title="Remove these modules' settings from the role, so each follows its Default Package again"
                  className="inline-flex h-8 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50 sm:justify-start sm:px-3"
                >
                  <RotateCcw size={13} className="text-slate-500" />
                  <span>Reset to default</span>
                </button>
                </div>
              </div>

              <div className="h-[2px] w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{
                    width: `${tabTotalCount > 0 ? Math.min(100, Math.round((tabSelectedCount / tabTotalCount) * 100)) : 0}%`,
                  }}
                />
              </div>
            </div>

            {rolePackage && (
              <div
                className="mx-3 mt-2 rounded-lg border border-blue-100 sm:mx-4 bg-blue-50/60 px-3 py-2 text-[11px] text-blue-800"
                data-testid="role-package-note"
              >
                {packageOnModules.size} module{packageOnModules.size === 1 ? '' : 's'} from the{' '}
                {PACKAGE_TABS.find((t) => t.key === rolePackage)?.label} Default Package are
                included automatically (tagged below). Grant any other module here to add it: the
                role sees both.
              </div>
            )}

            {/* Module-wise Accordion Cards List */}
            <div className="space-y-2 bg-slate-50/40 px-3 pt-2 pb-3 sm:space-y-2.5 sm:px-4 sm:pb-4">
              {modules.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Loading application modules...
                </div>
              ) : filteredModules.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-white py-8 text-center text-xs text-slate-400">
                  No modules match your search &quot;{searchQuery}&quot;.
                </div>
              ) : (
                filteredModules.map((m) => {
                  const perm = normalizeModulePermission(permissions[keyOf(m.slug || '')], m.slug);
                  const nouns = getModuleNouns(m);
                  const selectedCount =
                    (perm.can_create ? 1 : 0) +
                    (perm.can_read ? 1 : 0) +
                    (perm.can_update ? 1 : 0) +
                    (perm.can_delete ? 1 : 0) +
                    (perm.can_manage ? 1 : 0);
                  const hasAny = selectedCount > 0;
                  const hasAll = selectedCount === 5;
                  const isExpanded = Boolean(expandedModules[m.slug]);

                  const actionItems: {
                    field: 'can_create' | 'can_read' | 'can_update' | 'can_delete' | 'can_manage';
                    label: string;
                    sub: string;
                    checked: boolean;
                  }[] = [
                    {
                      field: 'can_create',
                      label: 'Create',
                      sub: `Create ${nouns.plural}`,
                      checked: perm.can_create,
                    },
                    {
                      field: 'can_read',
                      label: 'Read',
                      sub: `View ${nouns.plural}`,
                      checked: perm.can_read,
                    },
                    {
                      field: 'can_update',
                      label: 'Update',
                      sub: `Edit ${nouns.plural}`,
                      checked: perm.can_update,
                    },
                    {
                      field: 'can_delete',
                      label: 'Delete',
                      sub: `Delete ${nouns.plural}`,
                      checked: perm.can_delete,
                    },
                    {
                      field: 'can_manage',
                      label: 'Manage',
                      sub: `Full ${nouns.singular} management`,
                      checked: perm.can_manage,
                    },
                  ];

                  return (
                    <div
                      key={m.slug}
                      className={`overflow-hidden rounded-xl border bg-white transition-all ${
                        isExpanded
                          ? 'border-slate-800 shadow-xs'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 sm:px-4 sm:py-3 ${
                          isExpanded ? 'border-b border-slate-100 bg-slate-50/50' : ''
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                          <button
                            type="button"
                            onClick={() => handleToggleModuleAll(m.slug)}
                            className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded border text-[10px] sm:h-4 sm:w-4 font-bold transition-colors ${
                              hasAll
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : hasAny
                                  ? 'border-blue-500 bg-blue-50 text-blue-600'
                                  : 'border-slate-300 bg-white text-transparent hover:border-slate-400'
                            }`}
                            title={
                              hasAll
                                ? `Clear all 5 permissions for ${m.name}`
                                : `Grant all 5 permissions for ${m.name}`
                            }
                            aria-label={`Toggle all permissions for ${m.name}`}
                          >
                            {hasAll ? (
                              <Check size={11} strokeWidth={3} />
                            ) : hasAny ? (
                              <Minus size={11} strokeWidth={3} />
                            ) : null}
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleCollapseModule(m.slug)}
                            className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded border border-slate-300 bg-white text-slate-500 sm:h-4 sm:w-4 transition-colors hover:border-slate-400 hover:text-slate-700"
                            title={isExpanded ? `Collapse ${m.name}` : `Expand ${m.name}`}
                            aria-label={isExpanded ? `Collapse ${m.name}` : `Expand ${m.name}`}
                          >
                            {isExpanded ? <Minus size={11} /> : <Plus size={11} />}
                          </button>

                          <div
                            className="min-w-0 flex-1 cursor-pointer"
                            onClick={() => toggleCollapseModule(m.slug)}
                          >
                            <div className="flex items-center gap-1.5 truncate text-[13px] leading-tight font-semibold text-slate-900">
                              {m.name}
                              {packageOnModules.has(m.slug) && (
                                <Tag
                                  color="purple"
                                  className="m-0 text-[10px] font-medium"
                                  title={
                                    hasAny
                                      ? 'In the Default Package; these permissions set its actions'
                                      : permissions[keyOf(m.slug)]
                                        ? 'In the Default Package, but denied to this role (Reset to default restores it)'
                                        : 'In the Default Package: included with its default access'
                                  }
                                >
                                  Default Package
                                </Tag>
                              )}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-[11px] leading-tight text-slate-400">
                              {m.slug.toLowerCase()}
                            </div>
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            hasAny
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-slate-100 text-slate-500'
                          }`}
                        >
                          {selectedCount} / 5
                        </span>
                      </div>

                      {isExpanded && (
                        <div className="bg-white px-3 py-3 sm:px-4">
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {actionItems.map((item) => (
                              <label
                                key={item.field}
                                className={`flex min-w-0 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2.5 transition-all select-none sm:gap-2.5 sm:px-3 sm:py-2 ${
                                  item.checked
                                    ? 'border-blue-200 bg-blue-50/50 shadow-2xs'
                                    : 'border-slate-100 hover:border-slate-200 hover:bg-slate-50/80'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  className="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                  checked={item.checked}
                                  onChange={() => handleToggle(m.slug, item.field)}
                                  aria-label={`${item.label} permission for ${m.name}`}
                                />
                                <div className="min-w-0">
                                  <div className="text-xs leading-tight font-semibold text-slate-800">
                                    {item.label}
                                  </div>
                                  <div className="mt-0.5 truncate text-[11px] leading-tight text-slate-500">
                                    {item.sub}
                                  </div>
                                </div>
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Section 3: Default Portal Modules (Patient, Doctor, Admin) */}
          {role && (
            <div className="role-section-card">
              <div className="role-section-header">
                <div className="role-section-badge">
                  <ShieldCheck size={15} />
                </div>
                <span className="role-section-tag">Default Packages</span>
              </div>

              <Tabs
                activeKey={portalTab}
                onChange={(k) => setPortalTab(k as PortalTabKey)}
                items={PACKAGE_TABS.map((t) => ({
                  key: t.key,
                  label: `${t.label} Default Package`,
                }))}
              />

              {portalLoading ? (
                <div className="flex justify-center py-6">
                  <Loader2 size={18} className="animate-spin text-purple-600" />
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                    {modules
                      .filter(
                        (mod) =>
                          !isHiddenModule(mod.slug) &&
                          (portalConfigurable[portalTab] ?? []).includes(mod.slug),
                      )
                      .map((mod) => {
                        const entry = portalConfigs[portalTab]?.find(
                          (e) => e.module_slug === mod.slug,
                        ) ?? {
                          module_slug: mod.slug,
                          is_mandatory: false,
                          is_enabled: false,
                        };
                        return (
                          <div
                            key={mod.slug}
                            className="flex flex-col items-start gap-2 px-3 py-2 hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-slate-900">
                                  {mod.name}
                                </span>
                                {entry.is_mandatory && (
                                  <Tag
                                    color="blue"
                                    className="m-0 inline-flex items-center gap-1 text-[10px]"
                                  >
                                    <Lock size={9} /> Mandatory
                                  </Tag>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400">{mod.slug}</div>
                            </div>

                            <div className="flex shrink-0 items-center gap-4">
                              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
                                <span>Mandatory</span>
                                <Switch
                                  size="small"
                                  checked={entry.is_mandatory}
                                  onChange={(checked) => {
                                    setPortalConfigs((prev) => ({
                                      ...prev,
                                      [portalTab]: prev[portalTab].map((item) =>
                                        item.module_slug === mod.slug
                                          ? {
                                              ...item,
                                              is_mandatory: checked,
                                              is_enabled: checked ? true : item.is_enabled,
                                            }
                                          : item,
                                      ),
                                    }));
                                  }}
                                />
                              </label>
                              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
                                <span>Enabled</span>
                                <Switch
                                  size="small"
                                  disabled={entry.is_mandatory}
                                  checked={entry.is_enabled}
                                  onChange={(checked) => {
                                    const effective = entry.is_mandatory ? true : checked;
                                    setPortalConfigs((prev) => ({
                                      ...prev,
                                      [portalTab]: prev[portalTab].map((item) =>
                                        item.module_slug === mod.slug
                                          ? { ...item, is_enabled: effective }
                                          : item,
                                      ),
                                    }));
                                  }}
                                />
                              </label>
                            </div>
                          </div>
                        );
                      })}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-slate-500">
                      A role sees a module only if it is on in its Default Package and allowed by
                      its permissions. Mandatory modules need no permission.
                    </span>
                    <button
                      type="button"
                      disabled={portalSaving}
                      onClick={async () => {
                        try {
                          setPortalSaving(true);
                          const res = await api.put(`rbac/portal-modules/${portalTab}`, {
                            modules: portalConfigs[portalTab],
                          });
                          applyPortalPayload(res.data);
                          window.dispatchEvent(new Event('rbac-roles-changed'));
                          void message.success(`${portalTab} Default Package saved`);
                        } catch (err: any) {
                          void message.error(
                            err?.response?.data?.error || 'Failed to save default modules',
                          );
                        } finally {
                          setPortalSaving(false);
                        }
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100 disabled:opacity-50"
                    >
                      {portalSaving ? 'Saving...' : `Save ${portalTab} Default Package`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Docked Drawer Footer */}
        <div className="ui-modal-foot role-modal-foot !justify-between">
          <div className="role-foot-count flex items-center gap-1.5 text-xs whitespace-nowrap text-slate-600">
            <KeyRound size={14} className="text-blue-600" />
            <span className="font-bold text-slate-900">{activePermissionsCount}</span>
            <span>permissions selected</span>
          </div>
          <div className="role-foot-actions flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg whitespace-nowrap border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-blue-600 bg-blue-600 px-5 py-2 whitespace-nowrap text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>{role ? 'Save Configuration' : 'Create Role'}</span>
              )}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
