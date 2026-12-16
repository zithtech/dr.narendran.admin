import { HeartPulse, LogOut, User } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import brandLogoImg from '../../assets/brand-logo.png';
import { cx } from '../ui/primitives';
import { getMediaProxyUrl } from '../../utils/mediaProxy';
import { getProfilePath, type NavCategory, type NavModule } from './navigationConfig';

interface SubNavbarProps {
  activeCategory: NavCategory | null;
  activeModule: NavModule | null;
  onSelectModule: (module: NavModule) => void;
  currentUsername?: string;
  currentRole?: string;
  userInitials?: string;
  onLogout?: () => void;
  brandFirstName?: string;
  brandLastName?: string;
  brandLogoUrl?: string;
}

export function SubNavbar({
  activeCategory,
  activeModule,
  onSelectModule,
  currentRole,
  onLogout,
  brandFirstName,
  brandLastName,
  brandLogoUrl,
}: SubNavbarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const profilePath = getProfilePath(currentRole);
  const profileTitle = `${currentRole?.toUpperCase() === 'DOCTOR' ? 'Doctor' : 'Patient'} Profile`;

  const [logoError, setLogoError] = useState<boolean>(false);

  const firstName =
    brandFirstName && brandFirstName.trim()
      ? brandFirstName.trim()
      : localStorage.getItem('adminFirstName') || 'Annaamalai';

  const lastName =
    brandLastName && brandLastName.trim()
      ? brandLastName.trim()
      : localStorage.getItem('adminLastName') || 'Cancer Center';

  const logoUrl =
    brandLogoUrl !== undefined
      ? brandLogoUrl
      : localStorage.getItem('adminLogoUrl') || '';

  useEffect(() => {
    setLogoError(false);
  }, [logoUrl]);

  const proxiedLogo = useMemo(() => getMediaProxyUrl(logoUrl), [logoUrl]);

  const activeDisplayLogo = proxiedLogo && !logoError ? proxiedLogo : brandLogoImg;

  const handleBrandClick = () => {
    if (navigate) {
      void navigate('/');
    }
  };

  return (
    <aside className="ui-sidebar" aria-label="Main sidebar navigation">
      {/* 1. Top Sidebar Brand Area */}
      <div
        className="ui-sidebar-brand"
        onClick={handleBrandClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            handleBrandClick();
          }
        }}
        title={`${firstName} - ${lastName}`}
      >
        {activeDisplayLogo ? (
          <img
            src={activeDisplayLogo}
            alt="Hospital Logo"
            className="w-12 h-12 object-contain shrink-0"
            onError={() => setLogoError(true)}
          />
        ) : (
          <div className="ui-sidebar-brand-icon">
            <HeartPulse size={20} strokeWidth={2.4} />
          </div>
        )}
        <div className="ui-sidebar-brand-text">
          <span className="ui-sidebar-brand-name" title={firstName}>
            {firstName}
          </span>
          <span className="ui-sidebar-brand-sub" title={lastName}>
            {lastName}
          </span>
        </div>
      </div>

      {/* 2. Section Label */}
      <div className="ui-sidebar-section-title">
        <span>{activeCategory?.name || 'MODULES'}</span>
      </div>

      {/* 3. Submodules Navigation List */}
      <nav className="ui-sidebar-nav-list">
        {activeCategory?.modules.map((mod) => {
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
                onClick={() => onSelectModule(mod)}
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
        })}
      </nav>

      {/* 4. Footer at the end of sidenav */}
      <div className="ui-sidebar-footer">
        {profilePath && (
          <button
            type="button"
            className="ui-sidebar-logout-btn"
            style={{ marginBottom: 6, color: '#2563eb' }}
            onClick={() => {
              if (navigate) {
                void navigate(profilePath);
              }
            }}
            title={`View ${profileTitle}`}
            aria-label={profileTitle}
          >
            <User size={15} />
            <span>My Profile</span>
          </button>
        )}

        {onLogout && (
          <button
            type="button"
            className="ui-sidebar-logout-btn"
            onClick={onLogout}
            title="Sign out of Admin Portal"
            aria-label="Sign out"
          >
            <LogOut size={15} />
            <span>Sign Out</span>
          </button>
        )}
      </div>
    </aside>
  );
}
