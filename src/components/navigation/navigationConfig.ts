import {
  BedDouble,
  Boxes,
  Building2,
  CalendarClock,
  CalendarDays,
  FileText,
  FlaskConical,
  Handshake,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  type LucideIcon,
  MessageSquare,
  Pill,
  Settings,
  Shield,
  ShoppingBag,
  Star,
  Stethoscope,
  User,
  UserCheck,
  UserCog,
  Users,
} from 'lucide-react';

export interface NavChildModule {
  name: string;
  path: string;
  slug: string;
  fallbackSlugs?: string[];
  description?: string;
  aliases?: string[];
  /**
   * The page's name in the role editor, when the menu label differs (the menu says
   * "All Patients" inside the Patients group; the permission stays "Patients").
   */
  permissionName?: string;
  /**
   * Another menu's page, offered here too (Bed Booking under Patients as well as under
   * Admission). It keeps that page's permission, and the role editor lists it only once,
   * where it belongs.
   */
  shortcut?: boolean;
}

export interface NavModule {
  name: string;
  path: string;
  icon: LucideIcon;
  slug: string;
  fallbackSlugs?: string[];
  description?: string;
  aliases?: string[];
  children?: NavChildModule[];
  /**
   * A menu group only (like Admission): its children are pages with permissions of
   * their own. The group is shown when the user may see any child, opens the first
   * such child, and is no permission itself (the role editor lists the children).
   */
  group?: boolean;
  /** Left out of the navigation menus only. The page, its route and its permissions keep working. */
  hiddenFromMenu?: boolean;
  /** Left out of the role editor only. Roles keep the permission they already have. */
  hiddenFromRoles?: boolean;
}

export interface NavCategory {
  key: string;
  name: string;
  icon: LucideIcon;
  description: string;
  defaultPath: string;
  modules: NavModule[];
}

/**
 * Top Navigation Restructuring:
 * 1. Dashboard: Dashboard
 * 2. Clinical: Doctors Hub (Doctors, Availability & Slots, Ratings & Reviews), Patients (All Patients,
 *    Existing Patients, Patient Timelines, Medical Records), Appointments (All Appointments,
 *    Today's Schedule), Admission (Wards, Rooms, Beds, Bed Booking)
 * 3. Network: Facilities (Hospitals, Branches, Location Management), Partners (Linked Labs,
 *    Lab Services, Linked Medicals), Referrals & Alliances (Referrals, Alliance Doctors)
 * 4. Operations: Pharmacy (Medicine Catalog, Medicine Inventory, Reduce Medicine,
 *    Medicine Package), Prescription, Orders (hidden)
 * 5. Administration: Users & Access (User Accounts, Roles & Permissions, Client Portals),
 *    Workforce (Staff Management, Attendance & Shifts, Shift Management), Settings
 * 6. Support: Help Desk (Patient Support, Doctor Support), Chat
 */
export const NAVIGATION_CATEGORIES: NavCategory[] = [
  {
    key: 'dashboard',
    name: 'Dashboard',
    icon: LayoutDashboard,
    description: 'System-wide analytics, key metrics, and activity overview',
    defaultPath: '/',
    modules: [
      {
        name: 'Dashboard',
        path: '/',
        icon: LayoutDashboard,
        slug: 'DASHBOARD',
        description: 'Executive overview, stats, and quick actions',
        aliases: ['/dashboard'],
      },
    ],
  },
  {
    key: 'clinical',
    name: 'Clinical',
    icon: Stethoscope,
    description: 'Doctor schedules, patient records, appointments & feedback',
    defaultPath: '/doctors',
    modules: [
      {
        name: 'Doctors Hub',
        path: '/doctors',
        icon: Stethoscope,
        slug: 'DOCTORS',
        description: 'Doctors, consultation slots and patient ratings',
        group: true,
        children: [
          {
            name: 'Doctors',
            path: '/doctors',
            slug: 'DOCTORS',
            description: 'Specialists, profiles, timings & availability',
            aliases: ['/doctor/profile', '/profile'],
          },
          {
            name: 'Availability & Slots',
            path: '/availability',
            slug: 'AVAILABILITY',
            description: 'Consultation hours, slot durations & blocked dates',
            aliases: ['/doctor-availability'],
          },
          {
            name: 'Ratings & Reviews',
            path: '/reviews',
            slug: 'REVIEWS',
            description: 'Patient feedback, doctor ratings & review approvals',
          },
        ],
      },
      {
        name: 'Patients',
        path: '/patients',
        icon: HeartPulse,
        slug: 'PATIENTS',
        description: 'Patient registry, timelines and medical records',
        group: true,
        children: [
          {
            name: 'All Patients',
            permissionName: 'Patients',
            path: '/patients',
            slug: 'PATIENTS',
            description: 'Patient registry, medical records & demographic data',
          },
          {
            name: 'Existing Patients',
            path: '/existing-patients',
            slug: 'PATIENTS',
            description: 'Onboarded hospital existing patients & historical records',
            aliases: ['/patients/existing'],
          },
          {
            name: 'Patient Timelines',
            path: '/patient-timelines',
            slug: 'PATIENT_TIMELINES',
            description: 'Patient timelines, medical history & health records',
          },
          {
            name: 'Medical Records',
            path: '/medical-records',
            slug: 'MEDICAL_RECORDS',
            description: 'Patient health records, medical history & health records',
          },
          {
            name: 'Bed Booking',
            path: '/patients/bed-booking',
            slug: 'BED_BOOKINGS',
            description: 'Book a bed for a patient: the Bed Booking page of Admission',
            shortcut: true,
          },
        ],
      },
      {
        name: 'Appointments',
        path: '/appointments',
        icon: CalendarDays,
        slug: 'APPOINTMENTS',
        description: "Patient appointments and today's consultation schedule",
        group: true,
        children: [
          {
            name: 'All Appointments',
            permissionName: 'Appointments',
            path: '/appointments',
            slug: 'APPOINTMENTS',
            description: 'All patient appointments, bookings & rescheduling',
          },
          {
            name: "Today's Schedule",
            path: '/appointments/today',
            slug: 'TODAYS_SCHEDULE',
            description: 'Doctor day-sheet, live consultation queues & status',
          },
        ],
      },
      {
        name: 'Doctor Attendance',
        path: '/doctor/attendance',
        icon: UserCheck,
        slug: 'DOCTOR_ATTENDANCE',
        description: 'Doctor personal shift, check-in/out and duty history',
        hiddenFromMenu: true,
        // Not in Roles & Permissions: a user's own attendance follows Attendance & Shifts.
        hiddenFromRoles: true,
      },
      {
        name: 'Admission',
        path: '/wards',
        icon: BedDouble,
        slug: 'ROOMS',
        description: 'Wards, rooms, beds and patient bed bookings',
        group: true,
        children: [
          {
            name: 'Ward Management',
            path: '/wards',
            slug: 'ROOMS',
            description: 'Wards in each branch, with their rooms and bed occupancy',
          },
          {
            name: 'Room Management',
            path: '/rooms',
            slug: 'ROOMS',
            description: 'Hospital rooms, room types, floors & availability',
          },
          {
            name: 'Bed Management',
            path: '/beds',
            slug: 'BEDS',
            description: 'Beds in each room & their current status',
          },
          {
            name: 'Bed Booking',
            path: '/bed-bookings',
            slug: 'BED_BOOKINGS',
            description: 'Patient admissions, discharges & bed bookings',
          },
        ],
      },
    ],
  },
  {
    key: 'network',
    name: 'Network',
    icon: Building2,
    description: 'Hospitals, branches, diagnostic labs & medical partners',
    defaultPath: '/hospitals',
    modules: [
      {
        name: 'Facilities',
        path: '/hospitals',
        icon: Building2,
        slug: 'HOSPITALS',
        description: 'Hospitals, branches and clinic locations',
        group: true,
        children: [
          {
            name: 'Hospitals',
            path: '/hospitals',
            slug: 'HOSPITALS',
            description: 'Hospital entities, accreditations & facility details',
          },
          {
            name: 'Branches',
            path: '/branches',
            slug: 'BRANCHES',
            description: 'Hospital branch locations, contacts & operation units',
          },
          {
            name: 'Location Management',
            path: '/locations',
            slug: 'LOCATIONS',
            description: 'Location management, clinics & facilities',
          },
        ],
      },
      {
        name: 'Partners',
        path: '/labs',
        icon: Handshake,
        slug: 'LABS',
        description: 'Linked labs and their services, and linked medicals',
        group: true,
        children: [
          {
            name: 'Linked Labs',
            path: '/labs',
            slug: 'LABS',
            description: 'Partner pathology & diagnostic laboratory centers',
          },
          {
            name: 'Lab Services',
            path: '/lab-services',
            slug: 'LAB_SERVICES',
            description: 'Diagnostic test menu, pricing & test packages',
          },
          {
            name: 'Linked Medicals',
            path: '/linked-medicals',
            slug: 'LINKED_MEDICALS',
            description: 'Affiliated clinics, dispensaries & healthcare hubs',
          },
        ],
      },
      {
        name: 'Referrals & Alliances',
        path: '/referrals',
        icon: UserCheck,
        slug: 'REFERRALS',
        description: 'Referral partners and alliance doctors',
        group: true,
        children: [
          {
            name: 'Referrals',
            path: '/referrals',
            slug: 'REFERRALS',
            description: 'Referral partners, specialists, and medical directory',
            aliases: ['/referral'],
          },
          {
            name: 'Alliance Doctors',
            permissionName: 'Alliances – Doctor Management',
            path: '/alliances/doctors',
            slug: 'ALLIANCE_DOCTORS',
            description: 'Alliance doctors, external medical specialists & partner network',
            aliases: ['/alliance-doctors'],
          },
        ],
      },
    ],
  },
  {
    key: 'operations',
    name: 'Operations',
    icon: Boxes,
    description: 'Pharmacy inventory, prescriptions, medicine packaging & orders',
    defaultPath: '/pharmacy',
    modules: [
      {
        name: 'Pharmacy',
        path: '/pharmacy',
        icon: Pill,
        slug: 'PHARMACY',
        description: 'Medicine catalog, stock, dispensing and medicine packages',
        group: true,
        children: [
          {
            name: 'Medicine Catalog',
            permissionName: 'Pharmacy',
            path: '/pharmacy',
            slug: 'PHARMACY',
            description: 'Medicine formulations catalog, dosage & pricing',
          },
          {
            name: 'Medicine Inventory',
            path: '/inventory',
            slug: 'INVENTORY',
            description: 'Physical stock levels, batch tracking & stock adjustments',
          },
          {
            name: 'Reduce Medicine',
            path: '/reduce-medicine',
            slug: 'INVENTORY',
            description: 'Dispense tablets, record patient issues & reduce inventory stock',
            aliases: ['/inventory/reduce', '/reduce-stock'],
          },
          {
            name: 'Medicine Package',
            path: '/medicine-packages',
            slug: 'MEDICINE_PACKAGES',
            description: 'Pre-configured medicine kits & treatment bundles',
            aliases: ['/medicine-package', '/packages'],
          },
        ],
      },
      {
        name: 'Prescription',
        path: '/prescriptions',
        icon: FileText,
        slug: 'PRESCRIPTIONS',
        description: 'Doctor prescriptions, clinical templates & PDF exports',
      },
      {
        name: 'Orders',
        path: '/orders',
        icon: ShoppingBag,
        slug: 'ORDERS',
        description: 'Pharmacy orders, fulfilment pipeline & deliveries',
        // Hidden for now: remove both lines to bring Orders back.
        hiddenFromMenu: true,
        hiddenFromRoles: true,
      },
    ],
  },
  {
    key: 'administration',
    name: 'Administration',
    icon: Shield,
    description: 'System access, staff credentials & role permissions',
    defaultPath: '/users',
    modules: [
      {
        name: 'Users & Access',
        path: '/users',
        icon: UserCog,
        slug: 'USERS',
        description: 'User accounts, roles & permissions and client portals',
        group: true,
        children: [
          {
            name: 'User Accounts',
            path: '/users',
            slug: 'USERS',
            description: 'System user credentials, access status & logins',
          },
          {
            name: 'Roles & Permissions',
            path: '/roles',
            slug: 'ROLES',
            description: 'RBAC role definitions, module permissions & access matrices',
          },
          {
            name: 'Client Portals',
            path: '/client-portals',
            slug: 'CLIENT_PORTALS',
            description: 'External partner portals, credentials & invitations',
          },
        ],
      },
      {
        name: 'Workforce',
        path: '/staff',
        icon: Users,
        slug: 'STAFF',
        description: 'Staff profiles, attendance and shifts',
        group: true,
        children: [
          {
            name: 'Staff Management',
            path: '/staff',
            slug: 'STAFF',
            description: 'Hospital staff profiles, roles, work days & documents',
          },
          {
            name: 'Attendance & Shifts',
            path: '/attendance',
            slug: 'ATTENDANCE',
            description: 'Hospital attendance dashboard, shift management & payroll reports',
          },
          {
            name: 'Shift Management',
            path: '/shifts',
            slug: 'SHIFT_MANAGEMENT',
            description: 'Shift definitions, assignments, rotations & shift calendar',
          },
        ],
      },
      {
        name: 'Settings',
        path: '/settings',
        icon: Settings,
        slug: 'SETTINGS',
        description: 'Hospital branding, admin profile & portal preferences',
      },
    ],
  },
  {
    key: 'support',
    name: 'Support',
    icon: LifeBuoy,
    description: 'Customer service, patient queries & doctor assistance',
    defaultPath: '/support',
    modules: [
      {
        name: 'Help Desk',
        path: '/support',
        icon: LifeBuoy,
        slug: 'PATIENT_SUPPORT',
        description: 'Patient and doctor support tickets',
        group: true,
        children: [
          {
            name: 'Patient Support',
            path: '/support',
            slug: 'PATIENT_SUPPORT',
            description: 'Patient helpdesk, ticketing, chat & issue resolution',
          },
          {
            name: 'Doctor Support',
            path: '/doctor-support',
            slug: 'DOCTOR_SUPPORT',
            description: 'Physician assistance, technical queries & escalation tickets',
          },
        ],
      },
      {
        name: 'Chat',
        path: '/support/chat',
        icon: MessageSquare,
        slug: 'CHAT',
        description: 'Direct messaging and real-time communication',
        aliases: ['/chat'],
      },
    ],
  },
];

/**
 * Matches a URL pathname against navigation modules to find the active category and active module.
 */
export function findActiveNavigation(
  pathname: string,
  categories: NavCategory[],
): {
  activeCategory: NavCategory | null;
  activeModule: NavModule | null;
} {
  // Normalize pathname (remove trailing slash except for root)
  const cleanPath =
    pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;

  // 1. Exact match against module path or child module path
  for (const cat of categories) {
    for (const mod of cat.modules) {
      if (mod.path === cleanPath) {
        return { activeCategory: cat, activeModule: mod };
      }
      if (mod.children) {
        for (const child of mod.children) {
          if (child.path === cleanPath || child.aliases?.includes(cleanPath)) {
            return { activeCategory: cat, activeModule: mod };
          }
        }
      }
    }
  }

  // 2. Exact match against aliases
  for (const cat of categories) {
    for (const mod of cat.modules) {
      if (mod.aliases?.includes(cleanPath)) {
        return { activeCategory: cat, activeModule: mod };
      }
    }
  }

  // 3. Prefix match with longest matching path
  let bestMatch: { cat: NavCategory; mod: NavModule; length: number } | null = null;
  for (const cat of categories) {
    for (const mod of cat.modules) {
      if (mod.path !== '/' && cleanPath.startsWith(mod.path)) {
        if (!bestMatch || mod.path.length > bestMatch.length) {
          bestMatch = { cat, mod, length: mod.path.length };
        }
      }
      if (mod.aliases) {
        for (const alias of mod.aliases) {
          if (alias !== '/' && cleanPath.startsWith(alias)) {
            if (!bestMatch || alias.length > bestMatch.length) {
              bestMatch = { cat, mod, length: alias.length };
            }
          }
        }
      }
      // A sub page's own pages (e.g. /rooms/…) belong to its parent menu.
      for (const child of mod.children ?? []) {
        if (cleanPath.startsWith(`${child.path}/`) && (!bestMatch || child.path.length > bestMatch.length)) {
          bestMatch = { cat, mod, length: child.path.length };
        }
      }
    }
  }

  if (bestMatch) {
    return { activeCategory: bestMatch.cat, activeModule: bestMatch.mod };
  }

  // 4. Fallback to first category and first module if cleanPath is root or unknown
  if (categories.length > 0 && categories[0]) {
    const firstCat = categories[0];
    const firstMod = firstCat.modules[0] || null;
    return { activeCategory: firstCat, activeModule: firstMod };
  }

  return { activeCategory: null, activeModule: null };
}

/** The signed-in user's own profile page; null for roles without one. */
export function getProfilePath(role?: string | null): string | null {
  const key = role?.toUpperCase();
  if (key === 'DOCTOR') return '/doctor/profile';
  if (key === 'PATIENT') return '/patient/profile';
  return null;
}

/** Drops modules marked `hiddenFromMenu`, and any category left with nothing to show. */
export function removeHiddenModules(categories: NavCategory[]): NavCategory[] {
  return categories
    .map((cat) => ({ ...cat, modules: cat.modules.filter((mod) => !mod.hiddenFromMenu) }))
    .filter((cat) => cat.modules.length > 0);
}

/**
 * A menu category as staff see it (same key, name and icon), holding a portal's own
 * pages, so every portal's top menu looks like the Web App's.
 */
function portalCategory(
  key: string,
  description: string,
  modules: [NavModule, ...NavModule[]],
): NavCategory {
  const staff = NAVIGATION_CATEGORIES.find((c) => c.key === key);
  if (!staff) throw new Error(`Unknown navigation category: ${key}`);
  return { ...staff, description, defaultPath: modules[0].path, modules };
}

/**
 * Patient portal navigation. It uses the staff categories so the top menu looks the
 * same for every role, with each page under the category where staff find that module.
 * Categories with no patient page (Network, Administration) are left out.
 */
export const PATIENT_NAV_CATEGORIES: NavCategory[] = [
  portalCategory(
    'dashboard',
    'Overview of upcoming visits, prescriptions, and quick doctor booking',
    [
      {
        name: 'Patient Dashboard',
        path: '/patient/dashboard',
        icon: LayoutDashboard,
        slug: 'DASHBOARD',
        description: 'Personalized patient health and appointment overview',
      },
    ],
  ),
  portalCategory('clinical', 'Find doctors, manage appointments and view your medical records', [
    {
      name: 'Doctors & Appointments',
      path: '/patient/doctors',
      icon: Stethoscope,
      slug: 'DOCTORS',
      description: 'Find a doctor, book a visit and follow your appointments',
      group: true,
      children: [
        {
          name: 'Doctors & Booking',
          path: '/patient/doctors',
          slug: 'DOCTORS',
          description: 'Browse active doctors, check availability & book slots',
        },
        {
          name: 'My Appointments',
          path: '/patient/appointments',
          slug: 'APPOINTMENTS',
          description: 'View upcoming consultations, tokens & visit history',
        },
      ],
    },
    {
      name: 'My Health',
      path: '/patient/medical-records',
      icon: HeartPulse,
      slug: 'MEDICAL_RECORDS',
      description: 'Your medical records and hospital stays',
      group: true,
      children: [
        {
          name: 'Medical Records',
          path: '/patient/medical-records',
          slug: 'MEDICAL_RECORDS',
          description: 'View lab reports and medical documents linked to your prescriptions',
        },
        {
          name: 'My Admission',
          path: '/patient/admission',
          slug: 'MY_ADMISSION',
          description:
            'Your hospital stay: ward, room and bed, transfers, discharge and past admissions',
        },
      ],
    },
    {
      name: 'My Reviews',
      path: '/patient/reviews',
      icon: Star,
      slug: 'MY_REVIEWS',
      description: 'Your ratings and reviews of the doctors you consulted',
    },
  ]),
  portalCategory('operations', 'View prescriptions issued by your doctors and download PDFs', [
    {
      name: 'My Prescriptions',
      path: '/patient/prescriptions',
      icon: FileText,
      slug: 'PRESCRIPTIONS',
      description: 'View your prescriptions & download official A4 letterhead PDFs',
    },
  ]),
  portalCategory('support', 'Get help from the support team and message your doctors', [
    {
      name: 'Help & Messages',
      path: '/patient/support',
      icon: LifeBuoy,
      slug: 'PATIENT_SUPPORT',
      description: 'Support tickets and messages with doctors and staff',
      group: true,
      children: [
        {
          name: 'Patient Support',
          path: '/patient/support',
          slug: 'PATIENT_SUPPORT',
          description: 'Raise support tickets and follow replies from our team',
        },
        {
          name: 'Patient Chat',
          path: '/patient/chat',
          slug: 'CHAT',
          description: 'Direct messaging with doctors and hospital staff',
        },
      ],
    },
  ]),
];

/**
 * Patient pages that show only the patient's own data, like the profile: every patient
 * sees them, without a module permission. The backend reads them for the signed-in
 * patient only.
 */
export const PATIENT_OWN_DATA_SLUGS = new Set(['MY_ADMISSION', 'MY_REVIEWS']);

/**
 * Pages of a doctor's own data, like My Profile: every doctor sees them, without a module
 * permission, and nobody else does. They are not modules, so the role editor (which lists
 * NAVIGATION_CATEGORIES) does not offer them.
 */
const DOCTOR_OWN_PAGES: { category: string; module: NavModule }[] = [
  {
    category: 'clinical',
    module: {
      name: 'My Ratings & Reviews',
      path: '/doctor/reviews',
      icon: Star,
      slug: 'MY_DOCTOR_REVIEWS',
      description: 'Ratings and reviews patients gave you after their visits',
    },
  },
];

export const DOCTOR_OWN_DATA_SLUGS = new Set(DOCTOR_OWN_PAGES.map((p) => p.module.slug));

/** The staff menu with a doctor's own pages added to their categories. */
export function withDoctorOwnPages(categories: NavCategory[]): NavCategory[] {
  return categories.map((cat) => {
    const own = DOCTOR_OWN_PAGES.filter((p) => p.category === cat.key).map((p) => p.module);
    return own.length > 0 ? { ...cat, modules: [...cat.modules, ...own] } : cat;
  });
}

const PATIENT_OVERRIDE_SLUGS = new Set([
  'DASHBOARD',
  'DOCTORS',
  'APPOINTMENTS',
  'MEDICAL_RECORDS',
  'PRESCRIPTIONS',
  // A patient sees only their own tickets, never the staff ticket queue.
  'PATIENT_SUPPORT',
]);

/**
 * Staff menu groups whose pages join a patient group when the patient's role grants
 * them (Availability & Slots from Doctors Hub joins Doctors & Appointments).
 */
const PATIENT_GROUP_SOURCES: Record<string, string[]> = {
  'Doctors & Appointments': ['Doctors Hub', 'Appointments'],
  'My Health': ['Patients', 'Admission'],
  'Help & Messages': ['Help Desk'],
};

/**
 * Full navigation tree for a Patient role: the patient's own groups from
 * `PATIENT_NAV_CATEGORIES` (Doctors & Appointments, My Health, Help & Messages), then
 * the remaining staff modules from `NAVIGATION_CATEGORIES`, so modules enabled under
 * RBAC "All Modules" show in the same tabs. A staff page the patient has its own page
 * for (Doctors, Appointments, Patient Support...) is left out; other staff pages of a
 * group listed in PATIENT_GROUP_SOURCES join that patient group.
 */
export function buildPatientNavCategories(options?: {
  showAvailabilityPage?: boolean;
}): NavCategory[] {
  const showAvailabilityPage = Boolean(options?.showAvailabilityPage);
  const keep = (slug: string) => {
    const upper = slug.toUpperCase();
    if (PATIENT_OVERRIDE_SLUGS.has(upper)) return false;
    if (upper === 'AVAILABILITY' && !showAvailabilityPage) return false;
    return true;
  };

  return NAVIGATION_CATEGORIES.map((staffCat) => {
    const patientCat = PATIENT_NAV_CATEGORIES.find((c) => c.key === staffCat.key);
    const patientModules = patientCat ? patientCat.modules : [];
    const joining = new Map<string, NavChildModule[]>();

    const extraModules = staffCat.modules.flatMap((mod): NavModule[] => {
      if (!mod.group) return keep(mod.slug) ? [mod] : [];
      const kept = visibleGroup(mod, keep);
      if (!kept) return [];
      const into = patientModules.find((p) => PATIENT_GROUP_SOURCES[p.name]?.includes(mod.name));
      if (!into) return [kept];
      // Not the shortcuts: the page itself joins from its own group (Bed Booking, Admission).
      const pages = (kept.children ?? []).filter((child) => !child.shortcut);
      joining.set(into.name, [...(joining.get(into.name) ?? []), ...pages]);
      return [];
    });

    const ownModules = patientModules.map((mod) => {
      const more = joining.get(mod.name);
      return more ? { ...mod, children: [...(mod.children ?? []), ...more] } : mod;
    });
    const modules = [...ownModules, ...extraModules];
    return {
      ...staffCat,
      description: patientCat?.description ?? staffCat.description,
      defaultPath: modules[0]?.path ?? staffCat.defaultPath,
      modules,
    };
  }).filter((cat) => cat.modules.length > 0);
}

/**
 * Filters navigation items strictly according to the role's RBAC permissions.
 */
export function filterNavigationByPermissions(
  categories: NavCategory[],
  allowedSlugs: string[],
  isSystemAdmin: boolean,
  deniedSlugs: string[] = [],
  canViewFn?: (moduleSlug: string, fallbackSlugs?: string[]) => boolean,
): NavCategory[] {
  if (canViewFn) {
    return categories
      .map((cat) => ({
        ...cat,
        modules: cat.modules.flatMap((mod) => {
          if (mod.group) {
            const group = visibleGroup(mod, (slug) => canViewFn(slug));
            return group ? [group] : [];
          }
          if (!canViewFn(mod.slug)) return [];
          return [
            mod.children
              ? { ...mod, children: mod.children.filter((child) => canViewFn(child.slug)) }
              : mod,
          ];
        }),
      }))
      .filter((cat) => cat.modules.length > 0);
  }

  if (isSystemAdmin) {
    return categories;
  }

  return categories
    .map((cat) => {
      const allowed = (slug: string) => !deniedSlugs.includes(slug) && allowedSlugs.includes(slug);
      const filteredModules = cat.modules
        .map((mod) => (mod.group ? visibleGroup(mod, allowed) : mod))
        .filter((mod): mod is NavModule => mod !== null)
        .filter((mod) => {
          if (mod.group) return true;
          if (mod.slug === 'DASHBOARD') return true;
          if (deniedSlugs.includes(mod.slug)) return false;
          return allowedSlugs.includes(mod.slug);
        })
        .map((mod) => {
          if (!mod.children) return mod;
          const filteredChildren = mod.children.filter((child) => {
            if (deniedSlugs.includes(child.slug)) return false;
            return allowedSlugs.includes(child.slug);
          });
          return {
            ...mod,
            children: filteredChildren,
          };
        });

      return {
        ...cat,
        modules: filteredModules,
      };
    })
    .filter((cat) => cat.modules.length > 0);
}

/**
 * A menu group as this user sees it: only the children they may see, opening the
 * first of them (its path and slug). null when they may see none.
 */
export function visibleGroup(
  mod: NavModule,
  canSee: (slug: string, fallbackSlugs?: string[]) => boolean,
): NavModule | null {
  const children = (mod.children ?? []).filter((child) => canSee(child.slug, child.fallbackSlugs));
  const first = children[0];
  if (!first) return null;
  return { ...mod, path: first.path, slug: first.slug, children };
}

/**
 * The pages to list one by one (role editor, first page to open): a menu group's
 * children, with the group's icon; any other module as it is.
 */
export function navPages(modules: NavModule[]): NavModule[] {
  return modules.flatMap((mod) =>
    mod.group
      ? (mod.children ?? [])
          .filter((child) => !child.shortcut)
          .map(({ permissionName, shortcut: _shortcut, ...child }) => ({
            ...child,
            name: permissionName ?? child.name,
            icon: mod.icon,
            ...(mod.hiddenFromMenu ? { hiddenFromMenu: true } : {}),
          }))
      : [mod],
  );
}

/**
 * The submenu page the user is on: an exact path or alias first, else the longest
 * path the URL sits under. /appointments/today is Today's Schedule only, not also
 * All Appointments (/appointments).
 */
export function activeChildOf<T extends Pick<NavChildModule, 'path' | 'aliases'>>(
  children: readonly T[] | undefined,
  pathname: string,
): T | undefined {
  const list = children ?? [];
  const exact = list.find((c) => c.path === pathname || Boolean(c.aliases?.includes(pathname)));
  if (exact) return exact;
  let best: T | undefined;
  for (const child of list) {
    if (pathname.startsWith(`${child.path}/`) && (!best || child.path.length > best.path.length)) {
      best = child;
    }
  }
  return best;
}

/**
 * Lab client portal (/client/*) navigation, on the staff categories like the patient
 * portal: each lab page sits where staff find that kind of module. The portal has no
 * RBAC; the slugs only identify the pages.
 */
export const LAB_CLIENT_NAV_CATEGORIES: NavCategory[] = [
  portalCategory('dashboard', 'Your lab at a glance: profile readiness, services and timings', [
    {
      name: 'Dashboard',
      path: '/client/dashboard',
      icon: LayoutDashboard,
      slug: 'LAB_CLIENT_DASHBOARD',
      description: 'Key metrics, profile readiness, and operating schedule',
    },
  ]),
  portalCategory('network', 'How patients and doctors find your lab', [
    {
      name: 'Lab Profile',
      path: '/client/profile',
      icon: Building2,
      slug: 'LAB_CLIENT_PROFILE',
      description: 'Laboratory details, operating timings & facilities',
    },
  ]),
  portalCategory('operations', 'Tests prescribed to your lab, their reports and your catalog', [
    {
      name: 'Upcoming Tests',
      path: '/client/upcoming-tests',
      icon: CalendarClock,
      slug: 'LAB_CLIENT_UPCOMING_TESTS',
      description: 'Upcoming laboratory tests prescribed by doctors for your lab',
      aliases: ['/client/upcoming'],
    },
    {
      name: 'Test Reports',
      path: '/client/reports',
      icon: FileText,
      slug: 'LAB_CLIENT_REPORTS',
      description: 'Doctor prescribed test orders and patient medical reports',
    },
    {
      name: 'Services & Tests',
      path: '/client/services',
      icon: FlaskConical,
      slug: 'LAB_CLIENT_SERVICES',
      description: 'Diagnostic investigation catalog and pricing',
    },
  ]),
  portalCategory('administration', 'Your sign-in details, password and portal settings', [
    {
      name: 'My Account',
      path: '/client/account',
      icon: User,
      slug: 'LAB_CLIENT_ACCOUNT',
      description: 'Username and account contact information',
    },
    {
      name: 'Change Password',
      path: '/client/change-password',
      icon: KeyRound,
      slug: 'LAB_CLIENT_PASSWORD',
      description: 'Account security and credential updates',
    },
    {
      name: 'Settings',
      path: '/client/settings',
      icon: Settings,
      slug: 'LAB_CLIENT_SETTINGS',
      description: 'Your Client Portal logo',
    },
  ]),
];
