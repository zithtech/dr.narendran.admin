import { useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';

import { usePermission } from '../context/PermissionContext';
import { NotificationBell } from '../features/notifications/components/NotificationBell';
import { useSidebarCollapsed } from '../hooks/useSidebarCollapsed';
import api from '../utils/api';
import { clearMediaTokens } from '../utils/mediaAuth';
import { MobileNavDrawer } from './navigation/MobileNavDrawer';
import {
  activeChildOf,
  buildPatientNavCategories,
  filterNavigationByPermissions,
  findActiveNavigation,
  type NavCategory,
  type NavModule,
  PATIENT_OWN_DATA_SLUGS,
  removeHiddenModules,
} from './navigation/navigationConfig';
import { SubNavbar } from './navigation/SubNavbar';
import { TopNavbar } from './navigation/TopNavbar';

/** Opened from the user card and the sidebar footer, not listed as a module. */
const PROFILE_PATH = '/patient/profile';
const SIDEBAR_ID = 'patient-sidebar';

export default function PatientPortalLayout() {
  const navigate = useNavigate();
  const location = useLocation();

  const { canView, isSystemAdmin, permissions, explicitSlugs, roleName } = usePermission();
  const currentRole = roleName || localStorage.getItem('adminRole') || 'Patient';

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

  // The same navigation as the HMS: a sidebar that folds to icons, remembered in this browser.
  const [isSidebarCollapsed, toggleSidebar] = useSidebarCollapsed();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string | null>(null);

  const allowedSlugs = useMemo(
    () => Object.keys(permissions).filter((slug) => canView(slug)),
    [permissions, canView],
  );

  const patientCategories = useMemo(
    () =>
      buildPatientNavCategories({
        showAvailabilityPage: explicitSlugs.includes('AVAILABILITY'),
      }),
    [explicitSlugs],
  );

  const visibleCategories = useMemo(
    () =>
      filterNavigationByPermissions(
        patientCategories,
        allowedSlugs,
        isSystemAdmin,
        [],
        // The patient's own data (My Admission) needs no module permission.
        (slug) => PATIENT_OWN_DATA_SLUGS.has(slug) || canView(slug),
      ),
    [patientCategories, allowedSlugs, isSystemAdmin, canView],
  );

  const menuCategories = useMemo(() => removeHiddenModules(visibleCategories), [visibleCategories]);

  const { activeCategory: matchedCategory, activeModule } = useMemo(
    () => findActiveNavigation(location.pathname, visibleCategories),
    [location.pathname, visibleCategories],
  );

  const currentCategory = useMemo(() => {
    if (selectedCategoryKey) {
      const found = menuCategories.find((c) => c.key === selectedCategoryKey);
      if (found) return found;
    }
    return menuCategories.find((c) => c.key === matchedCategory?.key) ?? menuCategories[0] ?? null;
  }, [selectedCategoryKey, menuCategories, matchedCategory]);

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
      .catch(() => {});

    api
      .get('patient-portal/me')
      ?.then((res) => {
        const name = res.data?.data?.name;
        if (!ignore && name && typeof name === 'string') {
          setCurrentUsername(name);
        }
      })
      .catch(() => {});

    return () => {
      ignore = true;
    };
  }, []);

  const handleSelectCategory = (category: NavCategory) => {
    setSelectedCategoryKey(category.key);
    const hasCurrentModule =
      location.pathname !== PROFILE_PATH &&
      category.modules.some(
        (m) =>
          m.path === location.pathname ||
          Boolean(m.aliases?.includes(location.pathname)) ||
          Boolean(activeChildOf(m.children, location.pathname)),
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
    clearMediaTokens('admin');
    localStorage.removeItem('adminUsername');
    localStorage.removeItem('adminRole');
    localStorage.removeItem('adminUserId');
    localStorage.removeItem('adminEmail');
    localStorage.removeItem('adminCachedPermissions');
    window.dispatchEvent(new Event('admin-auth-changed'));
    void navigate('/login');
  };

  return (
    <div className="ui-app-layout ui-nav-dark is-patient-portal">
      <SubNavbar
        id={SIDEBAR_ID}
        collapsed={isSidebarCollapsed}
        activeCategory={currentCategory}
        activeModule={activeModule}
        onSelectModule={handleSelectModule}
        currentUsername={currentUsername}
        currentRole={currentRole}
        userInitials={userInitials}
        onLogout={handleLogout}
        brandFirstName={brandFirstName}
        brandLastName={brandLastName}
        brandLogoUrl={brandLogoUrl}
      />

      <div className="ui-app-right-column">
        <TopNavbar
          categories={menuCategories}
          activeCategory={currentCategory}
          activeModule={activeModule}
          onSelectCategory={handleSelectCategory}
          onSelectModule={handleSelectModule}
          currentUsername={currentUsername}
          currentRole={currentRole}
          userInitials={userInitials}
          onLogout={handleLogout}
          isMobileMenuOpen={isMobileMenuOpen}
          onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
          sidebarToggle={{
            collapsed: isSidebarCollapsed,
            onToggle: toggleSidebar,
            controls: SIDEBAR_ID,
          }}
          trailingActions={<NotificationBell />}
        />

        <main className="ui-main">
          <Outlet />
        </main>
      </div>

      <MobileNavDrawer
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
        categories={menuCategories}
        activeCategory={currentCategory}
        activeModule={activeModule}
        onSelectModule={handleSelectModule}
        currentUsername={currentUsername}
        currentRole={currentRole}
        userInitials={userInitials}
        onLogout={handleLogout}
        brandFirstName={brandFirstName}
        brandLastName={brandLastName}
        brandLogoUrl={brandLogoUrl}
      />
    </div>
  );
}
