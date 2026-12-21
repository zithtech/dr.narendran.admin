import {
  BedDouble,
  BedSingle,
  Boxes,
  Building2,
  CalendarClock,
  CalendarDays,
  Clock,
  FileText,
  FlaskConical,
  GitBranch,
  Globe,
  HeartPulse,
  History,
  Hotel,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  type LucideIcon,
  MapPin,
  MessageSquare,
  Package,
  PackageMinus,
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
 * 2. Clinical: Doctors, Availability & Slots, Patients, Appointments, Today's Schedule, Wards, Rooms, Beds, Bed Booking, Ratings & Reviews
 * 3. Network: Hospitals, Branches, Linked Labs, Linked Medicals
 * 4. Operations: Pharmacy, Medicine Inventory, Medicine Package, Prescription, Orders, Lab Services
 * 5. Administration: Client Portals, User Accounts, Staff Management, Roles & Permissions
 * 6. Support: Patient Support, Doctor Support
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
        name: 'Doctors',
        path: '/doctors',
        icon: Stethoscope,
        slug: 'DOCTORS',
        description: 'Specialists, profiles, timings & availability',
        aliases: ['/doctor/profile', '/profile'],
      },
      {
        name: 'Availability & Slots',
        path: '/availability',
        icon: CalendarClock,
        slug: 'AVAILABILITY',
        description: 'Consultation hours, slot durations & blocked dates',
        aliases: ['/doctor-availability'],
      },
      {
        name: 'Patients',
        path: '/patients',
        icon: HeartPulse,
        slug: 'PATIENTS',
        description: 'Patient registry, medical records & demographic data',
        aliases: ['/existing-patients'],
        children: [
          {
            name: 'All Patients',
            path: '/patients',
            slug: 'PATIENTS',
            description: 'All hospital patient records',
          },
          {
            name: 'Existing Patients',
            path: '/existing-patients',
            slug: 'PATIENTS',
            description: 'Onboarded hospital existing patients & historical records',
            aliases: ['/patients/existing'],
          },
        ],
      },
      {
        name: 'Patient Timelines',
        path: '/patient-timelines',
        icon: History,
        slug: 'PATIENT_TIMELINES',
        description: 'Patient timelines, medical history & health records',
      },
      {
        name: 'Medical Records',
        path: '/medical-records',
        icon: HeartPulse,
        slug: 'MEDICAL_RECORDS',
        description: 'Patient health records, medical history & health records',
      },
      {
        name: 'Location Management',
        path: '/locations',
        icon: MapPin,
        slug: 'LOCATIONS',
        description: 'Location management, clinics & facilities',
      },
      {
        name: 'Appointments',
        path: '/appointments',
        icon: CalendarDays,
        slug: 'APPOINTMENTS',
        description: 'All patient appointments, bookings & rescheduling',
      },
      {
        name: "Today's Schedule",
        path: '/appointments/today',
        icon: CalendarClock,
        slug: 'TODAYS_SCHEDULE',
        description: 'Doctor day-sheet, live consultation queues & status',
      },
      {
        name: 'Doctor Attendance',
        path: '/doctor/attendance',
        icon: UserCheck,
        slug: 'DOCTOR_ATTENDANCE',
        description: 'Doctor personal shift, check-in/out and duty history',
        hiddenFromMenu: true,
      },
      {
        name: 'Ward Management',
        path: '/wards',
        icon: LayoutGrid,
        slug: 'ROOMS',
        description: 'Wards in each branch, with their rooms and bed occupancy',
      },
      {
        name: 'Room Management',
        path: '/rooms',
        icon: Hotel,
        slug: 'ROOMS',
        description: 'Hospital rooms, room types, floors & availability',
      },
      {
        name: 'Bed Management',
        path: '/beds',
        icon: BedDouble,
        slug: 'BEDS',
        description: 'Beds in each room & their current status',
      },
      {
        name: 'Bed Booking',
        path: '/bed-bookings',
        icon: BedSingle,
        slug: 'BED_BOOKINGS',
        description: 'Patient admissions, discharges & bed bookings',
      },
      {
        name: 'Ratings & Reviews',
        path: '/reviews',
        icon: Star,
        slug: 'REVIEWS',
        description: 'Patient feedback, doctor ratings & review approvals',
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
        name: 'Hospitals',
        path: '/hospitals',
        icon: Building2,
        slug: 'HOSPITALS',
        description: 'Hospital entities, accreditations & facility details',
      },
      {
        name: 'Branches',
        path: '/branches',
        icon: GitBranch,
        slug: 'BRANCHES',
        description: 'Hospital branch locations, contacts & operation units',
      },
      {
        name: 'Linked Labs',
        path: '/labs',
        icon: FlaskConical,
        slug: 'LABS',
        description: 'Partner pathology & diagnostic laboratory centers',
      },
      {
        name: 'Linked Medicals',
        path: '/linked-medicals',
        icon: Stethoscope,
        slug: 'LINKED_MEDICALS',
        description: 'Affiliated clinics, dispensaries & healthcare hubs',
      },
      {
        name: 'Referrals',
        path: '/referrals',
        icon: UserCheck,
        slug: 'REFERRALS',
        description: 'Referral partners, specialists, and medical directory',
        aliases: ['/referral'],
      },
      {
        name: 'Alliances – Doctor Management',
        path: '/alliances/doctors',
        icon: UserCheck,
        slug: 'ALLIANCE_DOCTORS',
        description: 'Alliance doctors, external medical specialists & partner network',
        aliases: ['/alliance-doctors'],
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
        description: 'Medicine formulations catalog, dosage & pricing',
      },
      {
        name: 'Medicine Inventory',
        path: '/inventory',
        icon: Boxes,
        slug: 'INVENTORY',
        description: 'Physical stock levels, batch tracking & stock adjustments',
      },
      {
        name: 'Reduce Medicine',
        path: '/reduce-medicine',
        icon: PackageMinus,
        slug: 'INVENTORY',
        description: 'Dispense tablets, record patient issues & reduce inventory stock',
        aliases: ['/inventory/reduce', '/reduce-stock'],
      },
      {
        name: 'Medicine Package',
        path: '/medicine-packages',
        icon: Package,
        slug: 'MEDICINE_PACKAGES',
        description: 'Pre-configured medicine kits & treatment bundles',
        aliases: ['/medicine-package', '/packages'],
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
      {
        name: 'Lab Services',
        path: '/lab-services',
        icon: FlaskConical,
        slug: 'LAB_SERVICES',
        description: 'Diagnostic test menu, pricing & test packages',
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
        name: 'Client Portals',
        path: '/client-portals',
        icon: Globe,
        slug: 'CLIENT_PORTALS',
        description: 'External partner portals, credentials & invitations',
      },
      {
        name: 'User Accounts',
        path: '/users',
        icon: UserCog,
        slug: 'USERS',
        description: 'System user credentials, access status & logins',
      },
      {
        name: 'Staff Management',
        path: '/staff',
        icon: Users,
        slug: 'STAFF',
        description: 'Hospital staff profiles, roles, work days & documents',
      },
      {
        name: 'Attendance & Shifts',
        path: '/attendance',
        icon: Clock,
        slug: 'ATTENDANCE',
        description: 'Hospital attendance dashboard, shift management & payroll reports',
      },
      {
        name: 'Shift Management',
        path: '/shifts',
        icon: CalendarClock,
        slug: 'SHIFT_MANAGEMENT',
        description: 'Shift definitions, assignments, rotations & shift calendar',
      },
      {
        name: 'Roles & Permissions',
        path: '/roles',
        icon: Shield,
        slug: 'ROLES',
        description: 'RBAC role definitions, module permissions & access matrices',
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
        name: 'Patient Support',
        path: '/support',
        icon: LifeBuoy,
        slug: 'PATIENT_SUPPORT',
        description: 'Patient helpdesk, ticketing, chat & issue resolution',
      },
      {
        name: 'Doctor Support',
        path: '/doctor-support',
        icon: Stethoscope,
        slug: 'DOCTOR_SUPPORT',
        description: 'Physician assistance, technical queries & escalation tickets',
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
      name: 'Doctors & Booking',
      path: '/patient/doctors',
      icon: Stethoscope,
      slug: 'DOCTORS',
      description: 'Browse active doctors, check availability & book slots',
    },
    {
      name: 'My Appointments',
      path: '/patient/appointments',
      icon: CalendarDays,
      slug: 'APPOINTMENTS',
      description: 'View upcoming consultations, tokens & visit history',
    },
    {
      name: 'Medical Records',
      path: '/patient/medical-records',
      icon: HeartPulse,
      slug: 'MEDICAL_RECORDS',
      description: 'View lab reports and medical documents linked to your prescriptions',
    },
    {
      name: 'My Admission',
      path: '/patient/admission',
      icon: BedDouble,
      slug: 'MY_ADMISSION',
      description:
        'Your hospital stay: ward, room and bed, transfers, discharge and past admissions',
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
      name: 'Patient Support',
      path: '/patient/support',
      icon: LifeBuoy,
      slug: 'PATIENT_SUPPORT',
      description: 'Raise support tickets and follow replies from our team',
    },
    {
      name: 'Patient Chat',
      path: '/patient/chat',
      icon: MessageSquare,
      slug: 'CHAT',
      description: 'Direct messaging with doctors and hospital staff',
    },
  ]),
];

/**
 * Patient pages that show only the patient's own data, like the profile: every patient
 * sees them, without a module permission. The backend reads them for the signed-in
 * patient only.
 */
export const PATIENT_OWN_DATA_SLUGS = new Set(['MY_ADMISSION']);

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
 * Full navigation tree for a Patient role: keeps dedicated `/patient/*` pages
 * from `PATIENT_NAV_CATEGORIES` for the Patient portal modules, and merges all
 * remaining modules from `NAVIGATION_CATEGORIES` so any additional modules
 * enabled under RBAC "All Modules" become visible in the same top categories.
 */
export function buildPatientNavCategories(options?: {
  showAvailabilityPage?: boolean;
}): NavCategory[] {
  const showAvailabilityPage = Boolean(options?.showAvailabilityPage);

  return NAVIGATION_CATEGORIES.map((staffCat) => {
    const patientCat = PATIENT_NAV_CATEGORIES.find((c) => c.key === staffCat.key);
    const patientModules = patientCat ? patientCat.modules : [];
    const extraModules = staffCat.modules.filter((mod) => {
      const upper = mod.slug.toUpperCase();
      if (PATIENT_OVERRIDE_SLUGS.has(upper)) return false;
      if (upper === 'AVAILABILITY' && !showAvailabilityPage) return false;
      return true;
    });

    const modules = [...patientModules, ...extraModules];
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
        modules: cat.modules
          .filter((mod) => canViewFn(mod.slug))
          .map((mod) =>
            mod.children
              ? {
                  ...mod,
                  children: mod.children.filter((child) => canViewFn(child.slug)),
                }
              : mod,
          ),
      }))
      .filter((cat) => cat.modules.length > 0);
  }

  if (isSystemAdmin) {
    return categories;
  }

  return categories
    .map((cat) => {
      const filteredModules = cat.modules
        .filter((mod) => {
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
  portalCategory('administration', 'Your sign-in details and password', [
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
  ]),
];
