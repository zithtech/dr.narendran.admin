import { App, Badge, Button, Space } from 'antd';
import { MessageSquare } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';

import api from '../utils/api';
import { clearMediaTokens } from '../utils/mediaAuth';
import { isDoctorRole, isPatientRole, usePermission } from '../context/PermissionContext';
import { useSidebarCollapsed } from '../hooks/useSidebarCollapsed';
import { MobileNavDrawer } from './navigation/MobileNavDrawer';
import {
  activeChildOf,
  buildPatientNavCategories,
  DOCTOR_OWN_DATA_SLUGS,
  filterNavigationByPermissions,
  findActiveNavigation,
  NAVIGATION_CATEGORIES,
  type NavCategory,
  type NavModule,
  removeHiddenModules,
  withDoctorOwnPages,
} from './navigation/navigationConfig';
import { SubNavbar } from './navigation/SubNavbar';
import { useChatUnreadCount } from '../features/chat/hooks/useChatUnreadCount';
import { chatSocket } from '../features/chat/services/chatSocket';
import { TopNavbar } from './navigation/TopNavbar';
import { NotificationBell } from '../features/notifications/components/NotificationBell';
import {
  useNotificationRealtime,
  useUnreadCount,
} from '../features/notifications/hooks/useNotifications';
import { useOpenNotification } from '../features/notifications/hooks/useOpenNotification';
import {
  claimNotification,
  desktopPermission,
  requestDesktopPermission,
  showDesktopNotification,
  tabIsInFront,
} from '../features/notifications/lib/desktopNotifications';
import {
  flashTabTitle,
  resetTabAttention,
  setTabUnreadCount,
} from '../features/notifications/lib/tabAttention';
import { displayTitle } from '../features/notifications/components/NotificationItem';
import type { AppNotification } from '../features/notifications/api/notificationsApi';

const SIDEBAR_ID = 'admin-sidebar';
const DESKTOP_PROMPTED_KEY = 'hmsDesktopAlertsPrompted';

export default function SidebarLayout() {
  const navigate = useNavigate();
  const location = useLocation();

  const currentUsername =
    localStorage.getItem('adminUsername') ||
    localStorage.getItem('adminEmail') ||
    'Super Admin';
  const { canView, isSystemAdmin, permissions, explicitSlugs, roleName } = usePermission();
  const currentRole = roleName || localStorage.getItem('adminRole') || 'System Administrator';
  const isPatient = isPatientRole(currentRole);
  const isDoctor = isDoctorRole(currentRole);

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

  // Live notifications over the existing socket, for the whole signed-in session.
  const { notification: toast } = App.useApp();
  const openNotification = useOpenNotification();
  const showToast = useCallback(
    (n: AppNotification) => {
      toast.info({
        message: displayTitle(n.title),
        description: n.body,
        placement: 'bottomRight',
        duration: 5,
      });
    },
    [toast],
  );
  // Arrived while this tab was hidden and could not be alerted on the desktop
  // (permission not given): shown as soon as the user comes back.
  const missedRef = useRef<AppNotification[]>([]);
  const announce = useCallback(
    (n: AppNotification) => {
      const visible = document.visibilityState === 'visible';
      if (visible && location.pathname !== '/notifications') showToast(n);
      if (tabIsInFront()) {
        // The user is looking at this tab: no desktop alert here or in other tabs.
        claimNotification(n.id);
        return;
      }
      // Another tab, another window or a minimised browser: alert on the desktop,
      // and make the tab itself blink in the tab strip.
      if (!visible) flashTabTitle(displayTitle(n.title));
      void showDesktopNotification(n, () => {
        void openNotification(n);
      }).then((result) => {
        if (result === 'unavailable' && !visible) missedRef.current.push(n);
      });
    },
    [showToast, location.pathname, openNotification],
  );
  useNotificationRealtime(Boolean(localStorage.getItem('adminToken')), announce);

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== 'visible' || missedRef.current.length === 0) return;
      const missed = missedRef.current;
      missedRef.current = [];
      if (location.pathname === '/notifications') return;
      const key = 'notifications-missed';
      // A click here is the user gesture browsers require to ask for permission.
      const enableDesktop =
        desktopPermission() === 'default' ? (
          <Button
            size="small"
            onClick={() => {
              toast.destroy(key);
              void requestDesktopPermission();
            }}
          >
            Turn on desktop alerts
          </Button>
        ) : null;
      if (missed.length === 1) {
        toast.info({
          key,
          message: displayTitle(missed[0]!.title),
          description: missed[0]!.body,
          placement: 'bottomRight',
          duration: enableDesktop ? 8 : 5,
          actions: enableDesktop,
        });
        return;
      }
      toast.info({
        key,
        message: `${missed.length} new notifications while you were away`,
        description: displayTitle(missed[missed.length - 1]!.title),
        placement: 'bottomRight',
        duration: 8,
        actions: (
          <Space size={8}>
            {enableDesktop}
            <Button
              type="primary"
              size="small"
              onClick={() => {
                toast.destroy(key);
                void navigate('/notifications');
              }}
            >
              View all
            </Button>
          </Space>
        ),
      });
    };
    document.addEventListener('visibilitychange', onReturn);
    return () => document.removeEventListener('visibilitychange', onReturn);
  }, [location.pathname, navigate, toast]);

  // Unread count in the tab title and a dot on the favicon, so the tab strip
  // shows it from any other tab or window.
  const unreadCount = useUnreadCount().data ?? 0;
  useEffect(() => setTabUnreadCount(unreadCount), [unreadCount]);
  useEffect(() => resetTabAttention, []);

  // Desktop alerts are the only way to show a notification on top of another
  // tab or window, and browsers allow them only after the user agrees, from a
  // click. Offer it once after sign-in (the bell and preferences offer it too).
  useEffect(() => {
    if (desktopPermission() !== 'default' || localStorage.getItem(DESKTOP_PROMPTED_KEY)) return;
    const key = 'desktop-alerts-offer';
    const decide = (turnOn: boolean) => {
      localStorage.setItem(DESKTOP_PROMPTED_KEY, '1');
      toast.destroy(key);
      if (turnOn) void requestDesktopPermission();
    };
    const timer = setTimeout(() => {
      toast.open({
        key,
        message: 'Get notified in other tabs and windows',
        description:
          'Allow desktop alerts to see new notifications even while you are using another tab or window.',
        placement: 'bottomRight',
        duration: 0,
        actions: (
          <Space size={8}>
            <Button size="small" onClick={() => decide(false)}>
              Not now
            </Button>
            <Button type="primary" size="small" onClick={() => decide(true)}>
              Turn on
            </Button>
          </Space>
        ),
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [toast]);

  const [isSidebarCollapsed, toggleSidebar] = useSidebarCollapsed();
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

  const navSourceCategories = useMemo(
    () =>
      isPatient
        ? buildPatientNavCategories({
            showAvailabilityPage: explicitSlugs.includes('AVAILABILITY'),
          })
        : isDoctor
          ? withDoctorOwnPages(NAVIGATION_CATEGORIES)
          : NAVIGATION_CATEGORIES,
    [isPatient, isDoctor, explicitSlugs],
  );

  // Filtered categories based on RBAC permissions
  const visibleCategories = useMemo(
    () =>
      filterNavigationByPermissions(
        navSourceCategories,
        allowedSlugs,
        isSystemAdmin,
        deniedSlugs,
        // A doctor's own pages need no module permission.
        (slug) => DOCTOR_OWN_DATA_SLUGS.has(slug) || canView(slug),
      ),
    [navSourceCategories, allowedSlugs, isSystemAdmin, deniedSlugs, canView],
  );

  // What the menus list. Hidden modules stay in visibleCategories so that opening
  // one by link or from the dashboard still highlights its category.
  const menuCategories = useMemo(
    () => removeHiddenModules(visibleCategories),
    [visibleCategories],
  );

  // The chat shortcut beside the bell: only for people whose menu has the Chat page.
  const chatModule = useMemo(
    () => menuCategories.flatMap((c) => c.modules).find((m) => m.slug === 'CHAT'),
    [menuCategories],
  );
  const chatUnread = useChatUnreadCount(Boolean(chatModule));

  // Determine active category and active module based on current URL path
  const { activeCategory: matchedCategory, activeModule } = useMemo(
    () => findActiveNavigation(location.pathname, visibleCategories),
    [location.pathname, visibleCategories],
  );

  // If user explicitly clicked a category, use it; otherwise use category matching current URL
  const currentCategory = useMemo(() => {
    if (selectedCategoryKey) {
      const found = menuCategories.find((c) => c.key === selectedCategoryKey);
      if (found) return found;
    }
    return menuCategories.find((c) => c.key === matchedCategory?.key) ?? menuCategories[0] ?? null;
  }, [selectedCategoryKey, menuCategories, matchedCategory]);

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
        const res = await api.get(isPatient ? 'settings/public-branding' : 'settings');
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
  }, [isPatient]);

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
    try {
      chatSocket.disconnect();
    } catch {
      // ignore
    }
    localStorage.removeItem('adminToken');
    clearMediaTokens('admin');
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
    <div className="ui-app-layout ui-nav-dark">
      {/* 1. Left Full-Height Sidebar with Brand Header at Top and User Profile + Sign Out at Bottom */}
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

      {/* 2. Right Main Column: TopNavbar on Top + Content Below */}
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
          trailingActions={
            <>
              {chatModule && (
                <button
                  type="button"
                  className="ui-notification-bell"
                  onClick={() => handleSelectModule(chatModule)}
                  aria-label={chatUnread > 0 ? `Open chat, ${chatUnread} unread` : 'Open chat'}
                  aria-current={activeModule?.slug === 'CHAT' ? 'page' : undefined}
                  title="Chat"
                >
                  <Badge count={chatUnread} size="small" overflowCount={99}>
                    <MessageSquare size={18} aria-hidden="true" />
                  </Badge>
                </button>
              )}
              <NotificationBell />
            </>
          }
        />

        <main className={`ui-main ${isSeamlessMain ? 'ui-main-seamless' : ''}`}>
          <Outlet />
        </main>
      </div>

      {/* 3. Mobile Responsive Drawer */}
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
