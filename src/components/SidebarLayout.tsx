import { useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';

import api from '../utils/api';
import { usePermission } from '../context/PermissionContext';
import { MobileNavDrawer } from './navigation/MobileNavDrawer';
import {
  filterNavigationByPermissions,
  findActiveNavigation,
  NAVIGATION_CATEGORIES,
  type NavCategory,
  type NavModule,
} from './navigation/navigationConfig';
import { SubNavbar } from './navigation/SubNavbar';
import { chatSocket } from '../features/chat/services/chatSocket';
import { TopNavbar } from './navigation/TopNavbar';

export default function SidebarLayout() {
  const navigate = useNavigate();
  const location = useLocation();

  const currentUsername =
    localStorage.getItem('adminUsername') ||
    localStorage.getItem('adminEmail') ||
    'Super Admin';
  const { canView, isSystemAdmin, permissions, roleName } = usePermission();
  const currentRole = roleName || localStorage.getItem('adminRole') || 'System Administrator';

  const userInitials = useMemo(() => {
    const parts = (currentUsername || 'SA')
      .trim()
      .split(/[\s@._]+/)
      .filter(Boolean);
    const first = parts[0];
    const second = parts[1];
    if (first && second && first[0] && second[0]) {
      return (first[0] + second[0]).toUpperCase();
    }
    return (first ? first.slice(0, 2) : 'SA').toUpperCase();
  }, [currentUsername]);

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string | null>(null);

  const allowedSlugs = useMemo(
    () => Object.keys(permissions).filter((slug) => canView(slug)),
    [permissions, canView],
  );

  const deniedSlugs = useMemo(
    () =>
      Object.keys(permissions)
        .filter((slug) => !canView(slug))
        .map((slug) => slug.toUpperCase()),
    [permissions, canView],
  );

  // Filtered categories based on RBAC permissions
  const visibleCategories = useMemo(
    () =>
      filterNavigationByPermissions(
        NAVIGATION_CATEGORIES,
        allowedSlugs,
        isSystemAdmin,
        deniedSlugs,
        canView,
      ),
    [allowedSlugs, isSystemAdmin, deniedSlugs, canView],
  );

  // Determine active category and active module based on current URL path
  const { activeCategory: matchedCategory, activeModule } = useMemo(
    () => findActiveNavigation(location.pathname, visibleCategories),
    [location.pathname, visibleCategories],
  );

  // If user explicitly clicked a category, use it; otherwise use category matching current URL
  const currentCategory = useMemo(() => {
    if (selectedCategoryKey) {
      const found = visibleCategories.find((c) => c.key === selectedCategoryKey);
      if (found) return found;
    }
    return matchedCategory;
  }, [selectedCategoryKey, visibleCategories, matchedCategory]);

  // Sync selectedCategoryKey when route changes outside manual selection
  useEffect(() => {
    if (matchedCategory && matchedCategory.key !== selectedCategoryKey) {
      setSelectedCategoryKey(matchedCategory.key);
    }
  }, [matchedCategory]);

  const [brandLogoUrl, setBrandLogoUrl] = useState<string>(
    () => localStorage.getItem('adminLogoUrl') || '',
  );
  const [brandFirstName, setBrandFirstName] = useState<string>(() => {
    const storedFirst = localStorage.getItem('adminFirstName');
    if (storedFirst !== null && storedFirst.trim()) return storedFirst.trim();
    const storedFull = localStorage.getItem('adminFullName');
    if (storedFull) {
      const parts = storedFull.trim().split(/\s+/);
      if (parts[0]) return parts[0];
    }
    return 'Annaamalai';
  });
  const [brandLastName, setBrandLastName] = useState<string>(() => {
    const storedLast = localStorage.getItem('adminLastName');
    if (storedLast !== null && storedLast.trim()) return storedLast.trim();
    const storedFull = localStorage.getItem('adminFullName');
    if (storedFull) {
      const parts = storedFull.trim().split(/\s+/);
      if (parts.length > 1) return parts.slice(1).join(' ');
    }
    return 'Cancer Center';
  });

  // Sync brand settings & logo from server
  useEffect(() => {
    let ignore = false;
    const loadSettings = async () => {
      try {
        const token = localStorage.getItem('adminToken');
        if (!token) return;
        const res = await api.get('settings');
        if (!ignore && res.data) {
          if (res.data.logoUrl) {
            localStorage.setItem('adminLogoUrl', res.data.logoUrl);
            setBrandLogoUrl(res.data.logoUrl);
          } else {
            localStorage.removeItem('adminLogoUrl');
            setBrandLogoUrl('');
          }
          if (res.data.firstName) {
            localStorage.setItem('adminFirstName', res.data.firstName);
            setBrandFirstName(res.data.firstName);
          }
          if (res.data.lastName) {
            localStorage.setItem('adminLastName', res.data.lastName);
            setBrandLastName(res.data.lastName);
          }
          if (res.data.fullName) {
            localStorage.setItem('adminFullName', res.data.fullName);
          }
          window.dispatchEvent(new Event('admin-settings-changed'));
        }
      } catch (_err) {
        // silent fallback
      }
    };
    void loadSettings();
    return () => {
      ignore = true;
    };
  }, []);

  // Listen to custom settings events
  useEffect(() => {
    const handleSettingsChanged = () => {
      const l = localStorage.getItem('adminLogoUrl') || '';
      const f = localStorage.getItem('adminFirstName');
      const last = localStorage.getItem('adminLastName');
      const full = localStorage.getItem('adminFullName');

      setBrandLogoUrl(l);
      if (f !== null && f.trim()) {
        setBrandFirstName(f.trim());
      } else if (full) {
        const parts = full.trim().split(/\s+/);
        setBrandFirstName(parts[0] || 'HMS Admin');
      }

      if (last !== null && last.trim()) {
        setBrandLastName(last.trim());
      } else if (full) {
        const parts = full.trim().split(/\s+/);
        setBrandLastName(parts.length > 1 ? parts.slice(1).join(' ') : 'Hospital');
      }
    };

    window.addEventListener('admin-settings-changed', handleSettingsChanged);
    window.addEventListener('admin-logo-changed', handleSettingsChanged);
    window.addEventListener('storage', handleSettingsChanged);
    return () => {
      window.removeEventListener('admin-settings-changed', handleSettingsChanged);
      window.removeEventListener('admin-logo-changed', handleSettingsChanged);
      window.removeEventListener('storage', handleSettingsChanged);
    };
  }, []);

  const handleSelectCategory = (category: NavCategory) => {
    setSelectedCategoryKey(category.key);

    // If currently on a path in this category, stay on it; otherwise navigate to first module
    const hasCurrentModule = category.modules.some(
      (m) =>
        m.path === location.pathname || m.aliases?.some((a) => a === location.pathname),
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
    try {
      chatSocket.disconnect();
    } catch {
      // ignore
    }
    localStorage.removeItem('adminToken');
    localStorage.removeItem('adminUsername');
    localStorage.removeItem('adminRole');
    localStorage.removeItem('adminUserId');
    localStorage.removeItem('adminCachedPermissions');
    window.dispatchEvent(new Event('admin-auth-changed'));
    void navigate('/login');
  };

  const isSeamlessMain =
    (location.pathname.startsWith('/patient-timelines/') &&
      location.pathname !== '/patient-timelines') ||
    (location.pathname.startsWith('/patients/') && location.pathname !== '/patients');

  return (
    <div className="ui-app-layout">
      {/* 1. Left Full-Height Sidebar with Brand Header at Top and User Profile + Sign Out at Bottom */}
      <SubNavbar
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

      {/* 2. Right Main Column: TopNavbar on Top + Content Below */}
      <div className="ui-app-right-column">
        <TopNavbar
          categories={visibleCategories}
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
        />

        <main className={`ui-main ${isSeamlessMain ? 'ui-main-seamless' : ''}`}>
          <Outlet />
        </main>
      </div>

      {/* 3. Mobile Responsive Drawer */}
      <MobileNavDrawer
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
        categories={visibleCategories}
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
