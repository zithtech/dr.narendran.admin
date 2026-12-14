import { CalendarDays, FileText, LayoutDashboard, Stethoscope } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';

import { usePermission } from '../context/PermissionContext';
import api from '../utils/api';
import { MobileNavDrawer } from './navigation/MobileNavDrawer';
import {
  filterNavigationByPermissions,
  findActiveNavigation,
  type NavCategory,
  type NavModule,
} from './navigation/navigationConfig';
import { SubNavbar } from './navigation/SubNavbar';
import { TopNavbar } from './navigation/TopNavbar';

/** Opened from the user card and the sidebar footer, not listed as a module. */
const PROFILE_PATH = '/patient/profile';

const PATIENT_NAV_CATEGORIES: NavCategory[] = [
  {
    key: 'patient-dashboard',
    name: 'Dashboard',
    icon: LayoutDashboard,
    description: 'Overview of upcoming visits, prescriptions, and quick doctor booking',
    defaultPath: '/patient/dashboard',
    modules: [
      {
        name: 'Patient Dashboard',
        path: '/patient/dashboard',
        icon: LayoutDashboard,
        slug: 'DASHBOARD',
        fallbackSlugs: ['APPOINTMENTS', 'DOCTORS'],
        aliases: [PROFILE_PATH],
        description: 'Personalized patient health and appointment overview',
      },
    ],
  },
  {
    key: 'patient-booking',
    name: 'Appointments',
    icon: Stethoscope,
    description: 'Find active doctors, view available slots, and manage your appointments',
    defaultPath: '/patient/doctors',
    modules: [
      {
        name: 'Doctors & Booking',
        path: '/patient/doctors',
        icon: Stethoscope,
        slug: 'DOCTORS',
        fallbackSlugs: ['APPOINTMENTS', 'AVAILABILITY'],
        description: 'Browse active doctors, check availability & book slots',
      },
      {
        name: 'My Appointments',
        path: '/patient/appointments',
        icon: CalendarDays,
        slug: 'APPOINTMENTS',
        description: 'View upcoming consultations, tokens & visit history',
      },
    ],
  },
  {
    key: 'patient-prescriptions',
    name: 'Prescriptions',
    icon: FileText,
    description: 'View prescriptions issued by your doctors and download PDFs',
    defaultPath: '/patient/prescriptions',
    modules: [
      {
        name: 'My Prescriptions',
        path: '/patient/prescriptions',
        icon: FileText,
        slug: 'PRESCRIPTIONS',
        fallbackSlugs: ['APPOINTMENTS'],
        aliases: ['/patient/prescriptions'],
        description: 'View your prescriptions & download official A4 letterhead PDFs',
      },
      {
        name: 'Medical Records',
        path: '/patient/medical-records',
        icon: FileText,
        slug: 'MEDICAL_RECORDS',
        fallbackSlugs: ['PRESCRIPTIONS', 'APPOINTMENTS'],
        aliases: ['/patient/medical-records'],
        description: 'View lab reports and medical documents linked to your prescriptions',
      },
    ],
  },
];

export default function PatientPortalLayout() {
  const navigate = useNavigate();
  const location = useLocation();

  const { canView, isSystemAdmin, permissions } = usePermission();

  const [currentUsername, setCurrentUsername] = useState<string>(
    () => localStorage.getItem('adminUsername') || localStorage.getItem('adminEmail') || 'Patient',
  );

  const userInitials = useMemo(() => {
    const parts = (currentUsername || 'PT')
      .trim()
      .split(/[\s@._]+/)
      .filter(Boolean);
    const first = parts[0];
    const second = parts[1];
    if (first && second && first[0] && second[0]) {
      return (first[0] + second[0]).toUpperCase();
    }
    return (first ? first.slice(0, 2) : 'PT').toUpperCase();
  }, [currentUsername]);

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string | null>(null);

  const allowedSlugs = useMemo(
    () => Object.keys(permissions).filter((slug) => canView(slug)),
    [permissions, canView],
  );

  const visibleCategories = useMemo(
    () =>
      filterNavigationByPermissions(
        PATIENT_NAV_CATEGORIES,
        allowedSlugs,
        isSystemAdmin,
        [],
        canView,
      ),
    [allowedSlugs, isSystemAdmin, canView],
  );

  const { activeCategory: matchedCategory, activeModule } = useMemo(
    () => findActiveNavigation(location.pathname, visibleCategories),
    [location.pathname, visibleCategories],
  );

  const currentCategory = useMemo(() => {
    if (selectedCategoryKey) {
      const found = visibleCategories.find((c) => c.key === selectedCategoryKey);
      if (found) return found;
    }
    return matchedCategory;
  }, [selectedCategoryKey, visibleCategories, matchedCategory]);

  useEffect(() => {
    if (matchedCategory && matchedCategory.key !== selectedCategoryKey) {
      setSelectedCategoryKey(matchedCategory.key);
    }
  }, [matchedCategory]);

  const [brandLogoUrl, setBrandLogoUrl] = useState<string>(
    () => localStorage.getItem('adminLogoUrl') || '',
  );
  const [brandFirstName, setBrandFirstName] = useState<string>(
    () => localStorage.getItem('adminFirstName') || 'Annaamalai',
  );
  const [brandLastName, setBrandLastName] = useState<string>(
    () => localStorage.getItem('adminLastName') || 'Cancer Center',
  );

  useEffect(() => {
    let ignore = false;
    api
      .get('settings/public-branding')
      ?.then((res) => {
        if (!ignore && res.data) {
          if (res.data.logoUrl) setBrandLogoUrl(res.data.logoUrl);
          if (res.data.firstName) setBrandFirstName(res.data.firstName);
          if (res.data.lastName) setBrandLastName(res.data.lastName);
        }
      })
      .catch(() => { });

    api
      .get('patient-portal/me')
      ?.then((res) => {
        const name = res.data?.data?.name;
        if (!ignore && name && typeof name === 'string') {
          setCurrentUsername(name);
        }
      })
      .catch(() => { });

    return () => {
      ignore = true;
    };
  }, []);

  const handleSelectCategory = (category: NavCategory) => {
    setSelectedCategoryKey(category.key);
    const hasCurrentModule =
      location.pathname !== PROFILE_PATH &&
      category.modules.some(
        (m) => m.path === location.pathname || m.aliases?.some((a) => a === location.pathname),
      );
    if (!hasCurrentModule && category.modules.length > 0 && category.modules[0]) {
      void navigate(category.modules[0].path);
    }
  };

  const handleSelectModule = (mod: NavModule) => {
    const parentCategory = visibleCategories.find((cat) =>
      cat.modules.some((m) => m.path === mod.path),
    );
    if (parentCategory) {
      setSelectedCategoryKey(parentCategory.key);
    }
    void navigate(mod.path);
  };

  const handleLogout = () => {
    localStorage.removeItem('adminToken');
    localStorage.removeItem('adminUsername');
    localStorage.removeItem('adminRole');
    localStorage.removeItem('adminUserId');
    localStorage.removeItem('adminEmail');
    localStorage.removeItem('adminCachedPermissions');
    window.dispatchEvent(new Event('admin-auth-changed'));
    void navigate('/login');
  };

  return (
    <div className="ui-app-layout">
      <SubNavbar
        activeCategory={currentCategory}
        activeModule={activeModule}
        onSelectModule={handleSelectModule}
        currentUsername={currentUsername}
        currentRole="Patient"
        userInitials={userInitials}
        onLogout={handleLogout}
        brandFirstName={brandFirstName}
        brandLastName={brandLastName}
        brandLogoUrl={brandLogoUrl}
      />

      <div className="ui-app-right-column">
        <TopNavbar
          categories={visibleCategories}
          activeCategory={currentCategory}
          activeModule={activeModule}
          onSelectCategory={handleSelectCategory}
          onSelectModule={handleSelectModule}
          currentUsername={currentUsername}
          currentRole="Patient"
          userInitials={userInitials}
          onLogout={handleLogout}
          isMobileMenuOpen={isMobileMenuOpen}
          onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
        />

        <main className="ui-main">
          <Outlet />
        </main>
      </div>

      <MobileNavDrawer
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
        categories={visibleCategories}
        activeCategory={currentCategory}
        activeModule={activeModule}
        onSelectModule={handleSelectModule}
        currentUsername={currentUsername}
        currentRole="Patient"
        userInitials={userInitials}
        onLogout={handleLogout}
        brandFirstName={brandFirstName}
        brandLastName={brandLastName}
        brandLogoUrl={brandLogoUrl}
      />
    </div>
  );
}
