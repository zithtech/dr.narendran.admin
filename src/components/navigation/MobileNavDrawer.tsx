import { LogOut, X } from 'lucide-react';
import React from 'react';
import { useLocation, useNavigate } from 'react-router';

import brandLogoImg from '../../assets/brand-logo.png';
import { cx } from '../ui/primitives';
import { getMediaProxyUrl } from '../../utils/mediaProxy';
import type { NavCategory, NavModule } from './navigationConfig';

export interface MobileNavDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  categories?: NavCategory[];
  activeCategory: NavCategory | null;
  activeModule: NavModule | null;
  onSelectModule: (module: NavModule) => void;
  currentUsername?: string;
  currentRole?: string;
  userInitials?: string;
  onLogout: () => void;
  brandFirstName?: string;
  brandLastName?: string;
  brandLogoUrl?: string;
}

/**
 * Sub Pages Drawer (opened from Hamburger menu):
 * Shows only the sub pages of the current active category
 * since the category titles are already displayed in the top navbar.
 */
export function MobileNavDrawer({
  isOpen,
  onClose,
  activeCategory,
  activeModule,
  onSelectModule,
  onLogout,
  brandFirstName,
  brandLastName,
  brandLogoUrl,
}: MobileNavDrawerProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [logoError, setLogoError] = React.useState<boolean>(false);

  const firstName =
    brandFirstName && brandFirstName.trim()
      ? brandFirstName.trim()
      : localStorage.getItem('adminFirstName') || 'HMS Admin';

  const lastName =
    brandLastName && brandLastName.trim()
      ? brandLastName.trim()
      : localStorage.getItem('adminLastName') || 'Hospital';

  const logoUrl =
    brandLogoUrl !== undefined
      ? brandLogoUrl
      : localStorage.getItem('adminLogoUrl') || '';

  React.useEffect(() => {
    setLogoError(false);
  }, [logoUrl]);

  const proxiedLogo = React.useMemo(() => getMediaProxyUrl(logoUrl), [logoUrl]);

  if (!isOpen) return null;

  const handleModuleClick = (mod: NavModule) => {
    onSelectModule(mod);
    onClose();
  };

  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  return (
    <div
      className="ui-mobile-drawer-overlay"
      onClick={handleOverlayClick}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      role="presentation"
    >
      <div
        className="ui-mobile-drawer"
        role="dialog"
        aria-label={`${activeCategory?.name || 'Navigation'} Menu`}
        tabIndex={-1}
      >
        {/* Drawer Header */}
        <div className="ui-mobile-drawer-header">
          <div className="ui-sidebar-brand" style={{ padding: 0, height: 'auto', minHeight: 'unset' }}>
            <img
              src={proxiedLogo && !logoError ? proxiedLogo : brandLogoImg}
              alt="Hospital Logo"
              className="w-12 h-12 object-contain shrink-0"
              onError={() => setLogoError(true)}
            />
            <div className="ui-sidebar-brand-text">
              <span className="ui-sidebar-brand-name" title={firstName}>
                {firstName}
              </span>
              <span className="ui-sidebar-brand-sub" title={lastName}>
                {lastName}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="ui-mobile-drawer-close"
            onClick={onClose}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        {/* Section Label */}
        <div className="ui-sidebar-section-title">
          <span>{activeCategory?.name || 'MODULES'}</span>
        </div>

        {/* Sub Pages Navigation List */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '4px 0' }}>
          <nav className="ui-sidebar-nav-list" aria-label="Submodules">
            {activeCategory?.modules && activeCategory.modules.length > 0 ? (
              activeCategory.modules.map((mod) => {
                const isCurrentModule =
                  activeModule?.path === mod.path ||
                  Boolean(mod.aliases?.some((a) => a === activeModule?.path));
                const hasChildren = Boolean(mod.children && mod.children.length > 0);
                const isChildActive = (childPath: string) =>
                  location.pathname === childPath || location.pathname.startsWith(`${childPath}/`);
                const isAnyChildActive = hasChildren && Boolean(mod.children?.some((c) => isChildActive(c.path)));
                const isActive = isCurrentModule || isAnyChildActive;
                const ModIcon = mod.icon;

                return (
                  <div key={mod.path} className="ui-sidebar-nav-group">
                    <button
                      type="button"
                      className={cx('ui-sidebar-nav-item', isActive && 'is-active')}
                      onClick={() => handleModuleClick(mod)}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <span className="ui-sidebar-nav-icon">
                        <ModIcon size={17} strokeWidth={isActive ? 2.2 : 1.8} />
                      </span>
                      <span className="ui-sidebar-nav-label" style={{ flex: 1 }}>{mod.name}</span>
                      {isActive && !hasChildren && <span className="ui-sidebar-active-indicator" />}
                    </button>

                    {hasChildren && (
                      <div className="ui-sidebar-nav-child-list">
                        {mod.children?.map((child) => {
                          const isChildCurrent = isChildActive(child.path);
                          return (
                            <button
                              key={child.path}
                              type="button"
                              className={cx('ui-sidebar-nav-child-item', isChildCurrent && 'is-active')}
                              onClick={(e) => {
                                e.stopPropagation();
                                void navigate(child.path);
                                onClose();
                              }}
                            >
                              <span className="ui-sidebar-nav-child-dot" />
                              <span className="ui-sidebar-nav-child-label">{child.name}</span>
                              {isChildCurrent && <span className="ui-sidebar-active-indicator" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <div style={{ padding: '16px 14px', fontSize: 12, color: '#94a3b8' }}>
                No sub pages available for this category.
              </div>
            )}
          </nav>
        </div>

        {/* Drawer Footer with Sign Out */}
        <div className="ui-sidebar-footer">
          {onLogout && (
            <button
              type="button"
              className="ui-sidebar-logout-btn"
              onClick={onLogout}
              title="Sign out of administrative account"
              aria-label="Sign out"
            >
              <LogOut size={15} />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export const SubPagesDrawer = MobileNavDrawer;
