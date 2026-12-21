import { useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';

import { useSidebarCollapsed } from '../hooks/useSidebarCollapsed';
import api from '../utils/api';
import { clearMediaTokens } from '../utils/mediaAuth';
import { MobileNavDrawer } from './navigation/MobileNavDrawer';
import {
  findActiveNavigation,
  LAB_CLIENT_NAV_CATEGORIES,
  type NavCategory,
  type NavModule,
} from './navigation/navigationConfig';
import { SubNavbar } from './navigation/SubNavbar';
import { TopNavbar } from './navigation/TopNavbar';

const SIDEBAR_ID = 'lab-client-sidebar';
const HOME_PATH = '/client/dashboard';

/** The text, or the fallback when it is missing or blank. */
function textOr(value: string | null | undefined, fallback: string): string {
  const text = value?.trim();
  return text?.length ? text : fallback;
}

function readStored<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/**
 * The lab client portal, in the Web App's own shell: the same sidebar, top
 * navigation, mobile drawer, dark navigation theme and hospital branding, with the
 * lab's pages placed under the Web App's categories.
 */
export default function LabClientLayout() {
  const navigate = useNavigate();
  const location = useLocation();

  const user = readStored<{ username?: string; role?: string }>('labClientUser');
  const lab = readStored<{ name?: string }>('labClientLab');
  const username = textOr(user?.username, 'Lab User');
  const labName = textOr(lab?.name, 'Lab');

  const [firstPart, secondPart] = username.split(/[\s@._-]+/).filter(Boolean);
  const userInitials = (
    firstPart?.[0] && secondPart?.[0]
      ? firstPart[0] + secondPart[0]
      : (firstPart?.slice(0, 2) ?? 'LU')
  ).toUpperCase();

  const [isSidebarCollapsed, toggleSidebar] = useSidebarCollapsed();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string | null>(null);

  const { activeCategory: matchedCategory, activeModule } = useMemo(
    () => findActiveNavigation(location.pathname, LAB_CLIENT_NAV_CATEGORIES),
    [location.pathname],
  );

  const currentCategory = useMemo(() => {
    if (selectedCategoryKey) {
      const found = LAB_CLIENT_NAV_CATEGORIES.find((c) => c.key === selectedCategoryKey);
      if (found) return found;
    }
    return matchedCategory ?? LAB_CLIENT_NAV_CATEGORIES[0] ?? null;
  }, [selectedCategoryKey, matchedCategory]);

  // Follow the page when the route changes other than from the menu.
  const [followedKey, setFollowedKey] = useState<string | null>(null);
  if (matchedCategory && matchedCategory.key !== followedKey) {
    setFollowedKey(matchedCategory.key);
    setSelectedCategoryKey(matchedCategory.key);
  }

  // The hospital's branding, as the Web App shows it (public: no staff sign-in needed).
  const [brandLogoUrl, setBrandLogoUrl] = useState<string>(
    () => localStorage.getItem('adminLogoUrl') ?? '',
  );
  const [brandFirstName, setBrandFirstName] = useState<string>(() =>
    textOr(localStorage.getItem('adminFirstName'), 'Annaamalai'),
  );
  const [brandLastName, setBrandLastName] = useState<string>(() =>
    textOr(localStorage.getItem('adminLastName'), 'Cancer Center'),
  );
  useEffect(() => {
    let ignore = false;
    api
      .get<{ logoUrl?: string; firstName?: string; lastName?: string }>('settings/public-branding')
      ?.then((res) => {
        if (ignore || !res.data) return;
        if (res.data.logoUrl) setBrandLogoUrl(res.data.logoUrl);
        if (res.data.firstName) setBrandFirstName(res.data.firstName);
        if (res.data.lastName) setBrandLastName(res.data.lastName);
      })
      .catch(() => undefined);
    return () => {
      ignore = true;
    };
  }, []);

  const handleSelectCategory = (category: NavCategory) => {
    setSelectedCategoryKey(category.key);
    const onThisCategory = category.modules.some(
      (m) => m.path === location.pathname || m.aliases?.includes(location.pathname),
    );
    const first = category.modules[0];
    if (!onThisCategory && first) void navigate(first.path);
  };

  const handleSelectModule = (mod: NavModule) => {
    const parent = LAB_CLIENT_NAV_CATEGORIES.find((cat) =>
      cat.modules.some((m) => m.path === mod.path),
    );
    if (parent) setSelectedCategoryKey(parent.key);
    void navigate(mod.path);
  };

  const handleLogout = () => {
    localStorage.removeItem('labClientToken');
    clearMediaTokens('lab');
    localStorage.removeItem('labClientUser');
    localStorage.removeItem('labClientLab');
    void navigate('/client/login');
  };

  return (
    <div className="ui-app-layout ui-nav-dark">
      <SubNavbar
        id={SIDEBAR_ID}
        collapsed={isSidebarCollapsed}
        homePath={HOME_PATH}
        activeCategory={currentCategory}
        activeModule={activeModule}
        onSelectModule={handleSelectModule}
        currentUsername={username}
        currentRole={labName}
        userInitials={userInitials}
        onLogout={handleLogout}
        brandFirstName={brandFirstName}
        brandLastName={brandLastName}
        brandLogoUrl={brandLogoUrl}
      />

      <div className="ui-app-right-column">
        <TopNavbar
          categories={LAB_CLIENT_NAV_CATEGORIES}
          activeCategory={currentCategory}
          activeModule={activeModule}
          onSelectCategory={handleSelectCategory}
          onSelectModule={handleSelectModule}
          currentUsername={username}
          currentRole={labName}
          userInitials={userInitials}
          onLogout={handleLogout}
          isMobileMenuOpen={isMobileMenuOpen}
          onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
          sidebarToggle={{
            collapsed: isSidebarCollapsed,
            onToggle: toggleSidebar,
            controls: SIDEBAR_ID,
          }}
        />

        <main className="ui-main">
          <Outlet />
        </main>
      </div>

      <MobileNavDrawer
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
        categories={LAB_CLIENT_NAV_CATEGORIES}
        activeCategory={currentCategory}
        activeModule={activeModule}
        onSelectModule={handleSelectModule}
        currentUsername={username}
        currentRole={labName}
        userInitials={userInitials}
        onLogout={handleLogout}
        brandFirstName={brandFirstName}
        brandLastName={brandLastName}
        brandLogoUrl={brandLogoUrl}
      />
    </div>
  );
}
